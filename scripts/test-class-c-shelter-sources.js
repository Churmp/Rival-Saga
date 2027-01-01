'use strict';
const {test,before,after}=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const {startTemporaryServer,stopTemporaryServer}=require('./token-controller-test-fixture');
const {fixture}=require('./route-encounter-test-fixture');
const store=require('../game-record-store').createStore();
let server,owner,breeder;
async function post(url,body,cookie=''){
  const response=await fetch(server.baseUrl+'/api/'+url,{method:'POST',headers:{'content-type':'application/json',cookie},body:JSON.stringify(body)});
  const result=await response.json();
  assert.ok(response.ok,result.error||response.statusText);
  return {...result,cookie:response.headers.get('set-cookie')?.split(';')[0]};
}
before(async()=>{
  server=await startTemporaryServer('shelter-sources');
  const signup=id=>post('users',{loginId:id,displayName:id,password:'test-password',createOnly:true});
  owner=await signup('release-owner');breeder=await signup('release-breeder');
});
after(()=>stopTemporaryServer(server));
for(const source of ['quick-ball','spider-web'])for(const choice of ['claim','pass']){
  test(source+' '+choice+' through signed-in source, Referee and host undo endpoints',async()=>{
    const id='shelter-'+source+'-'+choice,base='games/'+id+'/';
    await post('games',{id},owner.cookie);
    const file=path.join(server.dataDir,'games',id+'.json'),game=store.read(file);
    const s=fixture().state;game.state=s;
    s.players[0].siteUserId=owner.user.id;Object.assign(s.players[1],{siteUserId:breeder.user.id,trainerClass:'Breeder'});
    game.members.push({userId:breeder.user.id,role:'player'});
    let request={command:'quick-ball',playerId:'a',tokenId:'quick',targetId:'b',releaseId:'a'};
    if(source==='spider-web'){
      s.liveTable={currentPendingEventId:'root'};
      s.currentPhase='battle-results';s.phaseState={'Kanto:G3':{currentPhase:'battle-results',flowState:'victoryRoad'}};
      s.gymResults=[{id:'result',key:'Kanto:G3',series:'Kanto',gym:3,finalizedAt:'now'}];
      s.lingeringStatuses=[{id:'web',sourceEffectId:'root',type:'arena-trap',status:'expired',expiredAtPhase:'battle-results',series:'Kanto',gym:3,targetPlayerId:'a',targetPokemonId:'a',payload:{sourceType:'spiderWeb'}}];
      s.interactionEvents=[{id:'root',sourceType:'token-use',payload:{choiceKind:'spider-web',tokenId:'arena-trap'},status:'resolved',series:'Kanto',gym:3}];
      request={command:'spider-web-end',choice:'release',playerId:'a',sourceStatusId:'web'};
    }
    store.write(file,game);
    const read=()=>store.read(file);
    const send=(url,body,cookie,key)=>post(base+url,{...body,expectedVersion:read().version,requestId:key},cookie);
    const endpoint=source==='quick-ball'?'encounter-token':'player-teams';
    await send(endpoint,request,owner.cookie,'declare');
    const event=read().state.interactionEvents.find(e=>e.sourceType==='rescue-shelter-choice');
    assert.equal(event.payload.playerId,'b');
    await send('roster',{command:'shelter-response',playerId:'b',activityId:event.id,choice},breeder.cookie,'respond');
    const done=read(),mon=done.state.pokemonRecords.find(p=>p.id==='a');
    assert.equal(mon.rosterType,choice==='claim'?'Daycare':'Released');
    const decisions=done.undoFoundation.decisions;
    for(const decision of decisions.slice().reverse()){
      await send('undo',{command:'undo',decisionId:decision.id},owner.cookie,'undo-'+decision.id);
    }
    assert.deepEqual(read().state.pokemonRecords,s.pokemonRecords);
    assert.deepEqual(read().state.players,s.players);
    assert.ok(!read().state.interactionEvents.some(e=>e.id===event.id));
  });
}

for(const slice of ['inheritance','dna-splice'])for(const choice of ['claim','pass','replace','abandon']){
 test(slice+' '+choice+' through Victory Road, Live Referee and authenticated undo endpoints',async()=>{
  const id='shelter-'+slice+'-'+choice,base='games/'+id+'/';
  await post('games',{id},owner.cookie);
  const file=path.join(server.dataDir,'games',id+'.json'),game=store.read(file),s=fixture().state;
  game.state=s;game.members.push({userId:breeder.user.id,role:'player'});
  s.players[0].siteUserId=owner.user.id;Object.assign(s.players[1],{siteUserId:breeder.user.id,trainerClass:'Breeder'});
  Object.assign(s.players[0],{trainerClass:'Fisherman',trainerClassInstanceId:'fish'});
  s.classStateByPlayerId={a:{className:'Fisherman',instanceId:'fish'}};
  s.pokemonRecords[0].name='Kingdra';
  s.phaseState={'Kanto:G3':{currentPhase:'battle-results',flowState:'victoryRoad'}};
  s.gymResults=[{id:'paid',key:'Kanto:G3',finalizedAt:'now',placements:[{playerId:'a',rank:1},{playerId:'b',rank:2}]}];
  for(const p of s.pokemonRecords)p.rosterType='Active';
  s.pokemonRecords.push({id:'recipient',name:'Lucario',trainerId:'a',rosterType:'Active',status:'Active',effectBuffs:[]});
  const reselect=['replace','abandon'].includes(choice);
  if(reselect)s.pokemonRecords.push({id:'second',name:'Gengar',trainerId:'a',rosterType:'Active',status:'Active',effectBuffs:[]});
  if(reselect&&slice==='inheritance'){
    const insurance=require('../insurance-policy').apply({...s,gym:2},{id:'policy',playerId:'a'},'now');
    (s.lingeringStatuses||=[]).push(insurance.effect);
  }
  const ledger=require('../victory-road-ledger'),values=[.36,.99];
  const started=ledger.start(game,{playerId:'a',expectedVersion:game.version,requestId:'start'},{now:'now',random:()=>values.shift()});
  assert.ok(started.ok,started.reason);game.victoryRoad=started.ledger;
  const rollId=started.roll.id;
  const selected=ledger.select(game,{playerId:'a',rollId,expectedVersion:game.version,requestId:'select'},{now:'now',eligibility:()=>true,random:()=>slice==='inheritance'?.12:.8});
  assert.ok(selected.ok,selected.reason);assert.equal(selected.roll.sliceId,slice);game.victoryRoad=selected.ledger;store.write(file,game);
  const read=()=>store.read(file);
  const send=(endpoint,command,cookie,requestId)=>post(base+endpoint,{...command,requestId,expectedVersion:read().version},cookie);
  const donor=require('../victory-road-dna-splice').candidates(s,'a').find(row=>row.pokemonId==='a');
  const choices=[{donorId:'a',pokemonId:'recipient',...(slice==='dna-splice'?{move:donor.moves[0],ability:donor.abilities[0]}:{})}];
  await send('victory-road',{command:'claim',rollId,choices,playerId:'a'},owner.cookie,'declare');
  const pending=read(),event=pending.state.interactionEvents[0];assert.equal(pending.version,game.version+1);
  await send('roster',{command:'shelter-response',choice:reselect?'claim':choice,activityId:event.id,playerId:'b'},breeder.cookie,'response');
  if(reselect&&slice==='inheritance'){
    const defense=read().state.interactionEvents.find(e=>e.id===event.id);
    assert.equal(defense.payload.defenseKind,'insurance');
    assert.equal(defense.payload.replacement,undefined);
    await send('roster',{command:'shelter-response',choice:'allow',activityId:event.id,playerId:'a'},owner.cookie,'decline');
  }
  if(reselect){
    const g=read(),e=g.state.interactionEvents.find(row=>row.id===event.id);
    assert.ok(e.payload.replacement);assert.equal(e.payload.playerId,'a');assert.equal(e.payload.responsesAllowed,false);
    assert.equal(g.victoryRoad.rolls[0].rewardStatus,'pending');
    const helper=require('../shelter-replacement');
    assert.equal(helper.view(g,['b']),undefined);
    const menu=helper.view(g,['a']),row=menu.donors.find(r=>r.id==='recipient');
    assert.ok(row);assert.ok(!menu.donors.some(r=>r.id==='a'));
    const replacement={donorId:row.id,recipientId:'second',...(slice==='dna-splice'?{move:row.moves[0],ability:row.abilities[0]}:{})};
    const cmd={command:'shelter-response',choice,activityId:event.id,playerId:'a',...(choice==='replace'?{replacement}:{})};
    const check=(body,cookie)=>fetch(server.baseUrl+'/api/'+base+'roster',{method:'POST',headers:{cookie,'content-type':'application/json'},
      body:JSON.stringify({...body,requestId:'invalid',expectedVersion:g.version})});
    assert.equal((await check(cmd,breeder.cookie)).status,403);
    assert.equal((await check({...cmd,choice:'replace',replacement:{...replacement,donorId:'a'}},owner.cookie)).status,409);
    assert.equal(read().version,g.version);
    await send('roster',cmd,owner.cookie,'decision');
    const v=read().version;
    await send('roster',cmd,owner.cookie,'decision');assert.equal(read().version,v);
    const mons=read().state.pokemonRecords;
    assert.equal(mons.find(p=>p.id==='recipient').rosterType,choice==='replace'?'Released':'Active');
    assert.equal(mons.find(p=>p.id==='second').effectBuffs.length>0,choice==='replace');
  }
  const resolved=read();assert.equal(resolved.victoryRoad.rolls[0].rewardStatus,'completed');
  assert.equal(resolved.state.pokemonRecords[0].rosterType,choice==='pass'?'Released':'Daycare');
  const award=resolved.coldStorageAwards?.[0];
  assert.equal(Boolean(award),choice==='pass');
  if(award){
   await send('player-teams',{command:'cold-storage',playerId:'a',awardId:award.id,inventoryId:'honey'},owner.cookie,'protect');
   const blocked=await fetch(server.baseUrl+'/api/'+base+'victory-road',{method:'POST',headers:{cookie:owner.cookie,'content-type':'application/json'},body:JSON.stringify({command:'undo-reward',rollId,playerId:'a',requestId:'early',expectedVersion:read().version})});
   assert.equal(blocked.status,409);
   await send('undo',{command:'undo',decisionId:read().undoFoundation.decisions.at(-1).id},owner.cookie,'undo-protection');
  }
  await send('victory-road',{command:'undo-reward',rollId,playerId:'a'},owner.cookie,'reopen-reward');
  assert.equal(read().coldStorageAwards?.length||0,0);
  for(const d of resolved.undoFoundation.decisions.slice().reverse())await send('undo',{command:'undo',decisionId:d.id},owner.cookie,'undo-'+d.id);
  assert.deepEqual(read().state.pokemonRecords,s.pokemonRecords);
  assert.equal(read().victoryRoad.rolls[0].id,rollId);assert.equal(read().victoryRoad.rolls[0].rewardStatus,'pending');
 });
}

for(const service of ['estate-office','blood-price','heir'])for(const choice of ['claim','pass','substitute','replace']){
 test(service+' donor release, '+choice+', retry and ordered Activity Log undo through HTTP',async()=>{
  const estate=service==='estate-office',location=estate?service:'dragons-den';
  const id='shelter-'+service+'-'+choice,base='games/'+id+'/';
  await post('games',{id},owner.cookie);
  const file=path.join(server.dataDir,'games',id+'.json'),read=()=>store.read(file),g=read();
  const timing=require('../provisional-declaration-runtime'),runtime=require('../temporary-action-runtime');
  const s=g.state={series:'Kanto',gym:3,currentPhase:'action',phaseState:{phase:'action'},log:[],
   players:[{id:'a',name:'Trainer',siteUserId:owner.user.id,balance:10000,inventory:[],badgePoints:0},{id:'b',siteUserId:breeder.user.id,trainerClass:'Breeder',name:'Breeder',inventory:[],balance:0}],
   pokemonRecords:['Lucario','Kingdra'].map((name,i)=>({id:i?'donor':'recipient',name,trainerId:'a',status:'Active',rosterType:'Active',effectBuffs:[]}))};
  Object.assign(s.players[0],{trainerClass:'Fisherman',trainerClassInstanceId:'fish',inventory:[{id:'owned',type:'TOKEN',name:'Honey',canonicalId:'honey-token'}]});
  s.classStateByPlayerId={a:{className:'Fisherman',instanceId:'fish'}};
  if(choice==='replace')s.pokemonRecords.push({...s.pokemonRecords[1],id:'backup',effectBuffs:[]});
  if(choice==='substitute')s.lingeringStatuses=[{id:'shield',type:'substitute-attached',targetPokemonId:'donor',status:'active',series:'Kanto',gym:3,payload:{blocksNextAffectingEffect:true}}];
  g.members.push({role:'player',userId:breeder.user.id});
  const gym=timing.actionGymState(s,{create:true});gym.turnOrderPlayerIds=['a','b'];
  gym.destinationCommit={id:'reserve',playerId:'a',status:timing.DESTINATION_STATES.ACCEPTED,locationId:location,serviceId:location+'-visit',actionNumber:1};
  runtime.grant(s,{id:'grant',type:location,playerId:'a',sourceId:'setup',startsAtGym:3,now:'now'});
  const common={grantId:'grant',playerId:'a'};
  let input={...common,command:'visit',pokemonId:'donor',targetPokemonId:'recipient'};
  if(!estate){
    const rolls=[0,(require('../temporary-offer-data').dragons.findIndex(o=>o.id===service)+.1)/12,0,0];
    g.temporaryOfferReplays={'["grant",1]':require('../temporary-dragon-deals').prepare(s,'a',()=>rolls.shift(),'now')};
  }
  store.write(file,g);
  const send=(url,c,cookie,key)=>post(base+url,{...c,expectedVersion:read().version,requestId:key},cookie);
  if(!estate){
   await send('temporary-action',{...common,command:'start'},owner.cookie,'enter');
   const session=read().state.actionServiceSessions[0],d=session.choices.donors[0];
   input={...common,command:'resolve',sessionId:session.id,offerId:service,donorId:d.id,moveNames:[d.moves[0]],...(service==='heir'?{abilityName:d.abilities[0]}:{})};
  }
  await send('temporary-action',input,owner.cookie,'donate');
  const pending=read(),event=pending.state.interactionEvents.find(e=>e.sourceType==='rescue-shelter-choice');
  assert.ok((await send('temporary-action',input,owner.cookie,'donate')).duplicate);
  const cancelPath=estate?'action-destination-commits/reserve/release':'undo';
  const cancel=estate?{}:{command:'undo',decisionId:pending.undoFoundation.decisions[0].id,requestId:'early-undo'};
  const refused=await fetch(server.baseUrl+'/api/'+base+cancelPath,{method:'POST',headers:{cookie:owner.cookie,'content-type':'application/json'},
    body:JSON.stringify({...cancel,expectedVersion:pending.version})});
  assert.equal(refused.status,409);assert.match((await refused.json()).error,/Rescue Shelter/);
  assert.equal(pending.state.players[0].balance,10000);assert.deepEqual(pending.state.pokemonRecords,s.pokemonRecords);
  const reply={command:'shelter-response',playerId:'b',activityId:event.id,choice:choice==='pass'?'pass':'claim'};
  await send('roster',reply,breeder.cookie,'respond');
  assert.ok((await send('roster',reply,breeder.cookie,'respond')).duplicate);
  if(choice==='replace'){
    const menu=require('../shelter-replacement').view(read(),['a']);
    const row=menu.donors.find(d=>d.id==='backup');
    const replacement={donorId:row.id,...(estate?{recipientId:'recipient'}:{move:row.moves[0],ability:row.abilities?.[0]})};
    await send('roster',{...reply,playerId:'a',choice:'replace',replacement},owner.cookie,'replace');
    assert.equal(read().state.pokemonRecords.find(p=>p.id==='backup').status,'Released');
  }
  const done=read(),mon=done.state.pokemonRecords.find(p=>p.id==='donor');
  assert.equal(mon.rosterType,['replace','claim'].includes(choice)?'Daycare':'Released');
  assert.equal(done.state.players[0].balance,service==='blood-price'?10000:8000);
  assert.equal(done.state.pokemonRecords.find(p=>p.id==='recipient').effectBuffs.length>0,choice!=='claim');
  if(choice==='substitute')assert.notEqual(done.state.lingeringStatuses[0].status,'active');
  assert.equal(timing.actionUsed(timing.actionGymState(done.state),'a',done.state),1);
  const decisions=done.undoFoundation.decisions,undo=d=>send('undo',{command:'undo',decisionId:d.id},owner.cookie,'undo-'+d.id);
  const awards=done.coldStorageAwards||[];
  assert.equal(awards.length,choice==='claim'?0:1);
  if(awards.length){
    const take={command:'cold-storage',playerId:'a',awardId:awards[0].id,inventoryId:'owned'};
    await send('player-teams',take,owner.cookie,'protect');
    assert.ok((await send('player-teams',take,owner.cookie,'protect')).duplicate);
    assert.equal(read().state.players[0].inventory[0].coldStorageProtection.sourceId,awards[0].id);
    await undo(read().undoFoundation.decisions.at(-1));
  }
  await undo(decisions.at(-1));await undo(decisions.at(-2));
  if(choice==='replace')await undo(decisions.at(-3));
  assert.equal(read().coldStorageAwards?.length||0,0);
  if(choice==='substitute')assert.deepEqual(read().state.lingeringStatuses,s.lingeringStatuses);
  assert.deepEqual(read().state.interactionEvents[0],event);assert.equal(read().state.players[0].balance,10000);
  await send('roster',{...reply,choice:'pass'},breeder.cookie,'replay-answer');
  assert.equal(read().state.pokemonRecords.find(p=>p.id==='donor').rosterType,'Released');
  for(const d of read().undoFoundation.decisions.filter(d=>d.status==='available').reverse())await undo(d);
  assert.deepEqual(read().state.pokemonRecords,s.pokemonRecords);assert.equal(read().state.players[0].balance,10000);
 });
}
