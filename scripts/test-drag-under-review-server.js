'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {startTemporaryServer,stopTemporaryServer} = require('./token-controller-test-fixture');
const format = require('./format-replacement-test-fixture');
function wheel(kind) {
  let game = format.fixture();
  if(kind === 'Format') {
    game = require('../format-replacement-commands').execute(game,'a',format.command(game),new Date().toISOString()).game;
    const replacementId = game.formatReplacementLedger.records[0].id;
    game = require('../format-replacement-spin-commands').execute(game,'a',{command:'draw-format-spin',requestId:'init',replacementId,expectedVersion:game.version},new Date().toISOString()).game;
    return {game,source:{replacementId},draws:g=>g.formatReplacementLedger.records[0].draws};
  }
  if(kind==='Victory Road Class')game.state.gym=1;
  game.state.players[0].trainerClass='Sage';
  game.state.players[1].trainerClass='Youngster';
  const event={id:'rebrand',status:'resolved',actorPlayerId:'a',payload:{tokenId:'rebrand',consumptionRecordId:'spent',targetPlayerId:'b'}};
  game.state.interactionEvents=[event];
  game.refereeDeclarationReceipts={rebrand:{identity:JSON.stringify(['rebrand','spent','a'])}};
  const rebrand=require('../rebrand-acquisition');
  const opened=rebrand.open(game,event),sessionId=opened.session.id;
  game=rebrand.execute(opened.game,'a',{command:'roll',playerId:'a',requestId:'init',sessionId,expectedVersion:opened.game.version}).game;
  return {game,source:{sessionId},draws:g=>g.state.classAcquisitions[0].rolls};
}
for(const kind of ['Class','Format','Victory Road Class','Shelter Class'])test('Drag Under on a rival '+kind+' wheel resumes review and supports host undo and replay',async()=>{
  const server=await startTemporaryServer('drag-review');
  try {
    const {read,write,base,request,host,owner,other}=await require('./class-d-payout-fixture').seed(server,'drag-review');
    const {game,source,draws}=wheel(kind);
    const saved=read(),users={a:owner,b:host,c:other};
    Object.assign(saved,game,{id:saved.id,members:saved.members});
    for(const p of saved.state.players)p.siteUserId=users[p.id].body.user.id;
    Object.assign(saved.state.players[2],{trainerClass:'Fisherman',trainerClassInstanceId:'fish'});
    saved.state.classStateByPlayerId={...saved.state.classStateByPlayerId,c:{className:'Fisherman',instanceId:'fish'}};
    saved.state.pokemonRecords.push({id:'donor',name:'Seel',status:'Active',trainerId:'c'});
    if(kind==='Class')saved.state.players[2].inventory.push({id:'honey',name:'Honey',type:'TOKEN'});
    if(kind==='Shelter Class')saved.state.players[0].trainerClass='Breeder';
    write(saved);
    const post=async(path,data,user,status=200)=>{
      const r=await request(base+path,{expectedVersion:read().version,...data},user.cookie);
      assert.equal(r.status,status,path+' '+JSON.stringify(r.body).slice(0,300));return r.body;
    };
    const picker=async user=>(await request(base+'/state',undefined,user.cookie)).body.privateGameplay.dragUnderOptions;
    assert.deepEqual(await picker(owner),[]);
    const [option]=(await picker(other))[0].rolls;
    assert.deepEqual(option,{...source,revision:1,trainer:'a'});
    let firstResult;
    for(const attempt of [1,2]) {
      const cmd={command:'drag-under',playerId:'c',pokemonId:'donor',requestId:'drag'+attempt,...source,revision:1};
      if(attempt===1){
        await post('/player-teams',{...cmd,revision:2,requestId:'stale'},other,409);
        assert.equal(read().state.pokemonRecords.find(p=>p.id==='donor').status,'Active');
      }
      await post('/player-teams',cmd,other);
      assert.ok((await post('/player-teams',cmd,other)).duplicate);
      if(kind==='Format')await post('/format-replacements',{command:'accept-format-spin',...source,requestId:'early'},owner,409);
      else await post('/rebrand',{command:'lock',playerId:'a',...source,requestId:'early'},owner,409);
      if(kind==='Shelter Class'){
        const shelter=read().state.interactionEvents.find(e=>e.sourceType==='rescue-shelter-choice' && e.status==='open');
        assert.equal(read().state.pokemonRecords.find(p=>p.id==='donor').status,'Active');
        await post('/roster',{command:'shelter-response',choice:'pass',playerId:'a',activityId:shelter.id,requestId:'release'+attempt},owner);
      }
      const id=read().state.interactionEvents.find(e=>e.payload?.classAbility==='drag-under').id;
      const priority=require('../referee-priority');
      for(let i=0;i<4;i++){
        const game=read(),event=game.state.interactionEvents.find(e=>e.id===id),step=priority.currentInteractionPromptStep(event);
        const order=priority.ensureInteractionPromptPriority(event,step,game.state);
        if(order.complete)break;
        await post('/referee/pass',{activityId:id,promptId:step.id,playerId:order.currentPriorityPlayerId,requestId:'pass'+attempt+i},users[order.currentPriorityPlayerId]);
      }
      await post('/referee/resolve',{activityId:id,promptId:'event:'+id,playerId:'c',requestId:'resolve'+attempt},other);
      if(kind==='Class'){
        const award=read().coldStorageAwards.at(-1);
        assert.equal(read().state.liveTable.currentPendingEventId,award.id);
        await post('/player-teams',{command:'cold-storage',playerId:'c',inventoryId:'honey',awardId:award.id,requestId:'protect'+attempt},other);
      }
      assert.equal(read().state.liveTable.currentPendingEventId,Object.values(source)[0]);
      assert.equal(draws(read()).length,2);
      if(attempt===2){
        assert.equal(draws(read())[1].result,firstResult);
        if(kind==='Format'){
          await post('/format-replacements',{command:'accept-format-spin',...source,requestId:'accept'},owner);
          assert.equal(read().formatReplacementLedger.records[0].acceptedSliceId,firstResult);
        }
        break;
      }
      firstResult=draws(read())[1].result;
      for(const d of read().undoFoundation.decisions.filter(d=>d.status==='available' && (d.activityId===id || d.sourceId===id || d.type==='undoShelterChoice')).reverse())
        await post('/undo',{command:'undo',decisionId:d.id,requestId:'undo'+d.id},host);
      assert.equal(read().state.pokemonRecords.find(p=>p.id==='donor').status,'Active');
      assert.equal(draws(read()).length,1);
    }
  } finally {await stopTemporaryServer(server);}
});
for(const kind of ['Class','Format'])test('House Odds resumes '+kind+' review with private delivery and authenticated host correction',async()=>{
  const server=await startTemporaryServer('odds-review');
  try{
    const {read,write,base,request,host,owner,other}=await require('./class-d-payout-fixture').seed(server,'odds-review');
    const {game,source,draws}=wheel(kind),saved=read(),users={a:owner,b:host,c:other};
    Object.assign(saved,game,{id:saved.id,members:saved.members});
    for(const p of saved.state.players)p.siteUserId=users[p.id].body.user.id;
    const token={id:'exact',name:'Reroll',type:'TOKEN',tokenDefinitionId:'reroll-token'};
    Object.assign(saved.state.players[2],{trainerClass:'Gambler',trainerClassInstanceId:'g',inventory:[token]});
    saved.state.classStateByPlayerId={...saved.state.classStateByPlayerId,c:{className:'Gambler',instanceId:'g'}};
    write(saved);
    const picker=async user=>(await request(base+'/state',undefined,user.cookie)).body.privateGameplay.houseOdds;
    assert.deepEqual(await picker(owner),[]);
    assert.deepEqual(await picker(host),[]);
    const [choice]=await picker(other);
    const post=async(path,data,user)=>{
      const r=await request(base+path,{expectedVersion:read().version,...data},user.cookie);
      assert.equal(r.status,200,path+' '+JSON.stringify(r.body).slice(0,300));
    };
    const cmd={command:'house-odds',playerId:'c',requestId:'play',tokenId:'exact',rollKey:choice.rolls[0].key};
    await post('/player-teams',cmd,other);
    await post('/player-teams',cmd,other);
    const id=read().state.interactionEvents[0].id;
    const priority=require('../referee-priority');
    for(let i=0;i<4;i++){
      const g=read(),event=g.state.interactionEvents.find(e=>e.id===id),step=priority.currentInteractionPromptStep(event);
      const order=priority.ensureInteractionPromptPriority(event,step,g.state);
      if(order.complete)break;
      await post('/referee/pass',{activityId:id,promptId:step.id,playerId:order.currentPriorityPlayerId,requestId:'pass'+i},users[order.currentPriorityPlayerId]);
    }
    await post('/referee/resolve',{activityId:id,promptId:'event:'+id,playerId:'c',requestId:'resolve'},other);
    assert.equal(draws(read()).length,2);
    assert.equal(read().state.liveTable.currentPendingEventId,Object.values(source)[0]);
    await post('/undo',{command:'undo-referee-use',decisionId:read().undoFoundation.decisions.at(-1).id,requestId:'undo'},host);
    assert.deepEqual(read().state.players[2].inventory,[token]);
    assert.equal(draws(read()).length,1);
  }finally{await stopTemporaryServer(server);}
});
