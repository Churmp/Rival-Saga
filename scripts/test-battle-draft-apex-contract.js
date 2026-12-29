'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const draft=require('../modifier-battle-drafts'),training=require('../frontier-training-commands');
const data=require('../pokemon-build-data'),{key}=require('../encounter-customization-rules');
const now='2026-12-05T01:00:00Z',gymKey='Kanto:G2';
function fixture(modifierId,apex=true){
 return {id:'draft-apex-contract',version:1,members:[{userId:'owner',role:'owner'}],state:{series:'Kanto',gym:2,
  currentPhase:'battle',phaseState:{[gymKey]:{currentPhase:'battle',battlePhase:{substep:'teamPreparation'}}},
  players:[{id:'p',siteUserId:'owner',badgePoints:30,inventory:[]},{id:'rival',siteUserId:'rival',inventory:[]}],
  pokemonRecords:[{id:'ordinary',name:'Pikachu',naturalTier:'LC',trainerId:'p',status:'Active',rosterType:'Active'},
   ...(apex?[{id:'apex',name:'Pikachu',naturalTier:'Safari',trainerId:'p',status:'Active',rosterType:'Active'}]:[])],
  modifierInstances:[{id:'source',modifierId,gymKey,status:'active'}],lingeringStatuses:[],interactionEvents:[]}};
}
for(const modifierId of ['ability-draft','move-draft'])test(modifierId+' Reroll consumes once, waits for responses and replaces the whole saved batch',()=>{
 let game=fixture(modifierId);game.state.players[0].inventory=[{id:'reroll',type:'TOKEN',name:'Reroll',tokenDefinitionId:'reroll-token'}];
 const copy=require('../class-copy-customization');
 Object.assign(game.state.players[0],{trainerClass:'Painter',trainerClassInstanceId:'paint'});
 const donor={id:'donor',trainerId:'rival',name:'Abra',effectBuffs:[]};game.state.pokemonRecords.push(donor);
 const grant=name=>{
  const buff={id:'buff-'+name,type:'abilityGrant',abilityName:name,status:'active',duration:'permanent'};
  game.state.pokemonRecords.find(p=>p.id===donor.id).effectBuffs.push(buff);copy.capture(game,[{pokemonId:donor.id,buff}],now);
 };
 const offers=()=>copy.offers(game,'p').map(row=>row.name);
 grant('Levitate');
 let result=draft.execute(game,'owner',command(game,modifierId,'draw'),now,()=>0);assert.equal(result.ok,true,result.reason);game=result.game;
 assert.deepEqual(offers(),[]);
 grant('Blaze');
 const before=structuredClone(game.battleDraftLedger.source.offers.p);
 const c=command(game,modifierId,'reroll',{tokenId:'reroll'});
 result=draft.execute(game,'owner',c,now);assert.equal(result.ok,true,result.reason);game=JSON.parse(JSON.stringify(result.game));
 assert.deepEqual(offers(),[]);
 assert.equal(game.state.players[0].inventory.length,0);assert.equal(draft.execute(game,'owner',c,now).duplicate,true);
 assert.equal(draft.execute(game,'owner',command(game,modifierId,'choose',{optionId:before[0],pokemonId:'ordinary'}),now).ok,false);
 game=require('./referee-response-fixture').passAll(game);
 result=require('../referee-auto-resolution').advance(game,game.state.interactionEvents[0].id);assert.equal(result.error,undefined);game=result.game;
 assert.equal(game.battleDraftLedger.source.revisions.p,2);assert.equal(new Set(game.battleDraftLedger.source.offers.p).size,5);
 const offer=draft.project(game,'owner').offers[0],target=offer.targets.find(t=>t.options.length);
 result=draft.execute(game,'owner',command(game,modifierId,'choose',{optionId:target.options[0],pokemonId:target.pokemonId}),now);assert.equal(result.ok,true,result.reason);
 game=result.game;game.state.players[0].inventory.push({id:'late',type:'TOKEN',name:'Reroll',tokenDefinitionId:'reroll-token'});
 assert.equal(draft.execute(game,'owner',command(game,modifierId,'reroll',{requestId:'late',tokenId:'late'}),now).ok,false);
 assert.equal(game.state.players[0].inventory.length,1);
});
function command(game,modifierId,command,extra={}){
 return {modifierId,command,playerId:'p',gymKey,expectedVersion:game.version,requestId:command,...extra};
}
for(const [modifierId,kind,trait] of [['ability-draft','ability','Huge Power'],['move-draft','move','Shell Smash']]){
 test(modifierId+' enforces Apex eligibility on the receiving exact Pokémon and preserves private saved offers',()=>{
  let game=fixture(modifierId);const before=structuredClone(game);
  const pool=[...new Map(game.state.pokemonRecords.flatMap(p=>{
   const options=training.options(game.state,p,{id:'silph-rd',reward:'silph'});
   return (kind==='ability'?options.abilities:options.moves).map(o=>o.name).filter(n=>Object.hasOwn(data[kind==='ability'?'abilities':'moves'],require('../pokemon-identity').teambuilderDataKey(n)));
  }).map(n=>[key(n),n])).values()];
  const index=pool.indexOf(trait);assert.ok(index>=0,'Apex trait must be in the legal Apex pool');let draws=0;
  const c=command(game,modifierId,'draw'),result=draft.execute(game,'owner',c,now,max=>draws++===0?index:0);
  assert.equal(result.ok,true,result.reason);assert.deepEqual(game,before);game=JSON.parse(JSON.stringify(result.game));
  const offers=draft.project(game,'owner').offers[0];assert.equal(new Set(offers.choices).size,5);assert.ok(offers.choices.includes(trait));
  assert.equal(offers.targets.find(t=>t.pokemonId==='ordinary').options.includes(trait),false);
  assert.ok(offers.targets.find(t=>t.pokemonId==='apex').options.includes(trait));
  assert.equal(draft.project(game,'rival').offers.some(o=>o.playerId==='p'),false);
  assert.equal(draft.execute(game,'owner',c,now,()=>{throw Error('Retry drew again');}).duplicate,true);
  assert.equal(draft.execute(game,'rival',command(game,modifierId,'choose',{optionId:trait,pokemonId:'apex'}),now).status,403);
  assert.equal(draft.execute(game,'owner',command(game,modifierId,'choose',{optionId:trait,pokemonId:'ordinary'}),now).ok,false);
  const chosen=draft.execute(game,'owner',command(game,modifierId,'choose',{optionId:trait,pokemonId:'apex'}),now);
  assert.equal(chosen.ok,true,chosen.reason);assert.deepEqual(chosen.game.state.pokemonRecords,before.state.pokemonRecords,'Temporary access must not mutate permanent Pokémon development');
 });
 test(modifierId+' excludes Apex-only traits when no eligible receiver exists',()=>{
  const game=fixture(modifierId,false),c=command(game,modifierId,'draw');
  const result=draft.execute(game,'owner',c,now,()=>0);assert.equal(result.ok,true,result.reason);
  const options=training.options(game.state,game.state.pokemonRecords[0],{id:'silph-rd',reward:'silph'});
  assert.equal((kind==='ability'?options.abilities:options.moves).some(o=>o.name===trait),false);
  assert.equal(draft.project(result.game,'owner').offers[0].choices.includes(trait),false);
 });
}
test('Gym draft Reroll undo restores the saved offers, refunds exactly once and replays the same result',()=>{
 let game=fixture('ability-draft');game.state.players[0].inventory=[{id:'rr',name:'Reroll',type:'TOKEN',tokenDefinitionId:'reroll-token'}];
 game=draft.execute(game,'owner',command(game,'ability-draft','draw'),now,()=>0).game;
 const original=[...game.battleDraftLedger.source.offers.p];
 game=draft.execute(game,'owner',command(game,'ability-draft','reroll',{tokenId:'rr'}),now).game;
 game=require('./referee-response-fixture').passAll(game);
 game=require('../referee-auto-resolution').advance(game,game.state.interactionEvents[0].id).game;
 const replacement=[...game.battleDraftLedger.source.offers.p],decision=game.undoFoundation.decisions.at(-1);
 assert.ok(decision.postRollPrivate.battleDraft);
 const c={command:'undo-referee-use',decisionId:decision.id,requestId:'undo',expectedVersion:game.version};
 const undone=require('../undo-commands').execute(game,'owner',c,now);assert.equal(undone.ok,true,undone.error);
 assert.deepEqual(undone.game.battleDraftLedger.source.offers.p,original);
 assert.equal(undone.game.state.players[0].inventory.filter(t=>t.id==='rr').length,1);
 assert.equal(require('../undo-commands').execute(undone.game,'owner',c,now).duplicate,true);
 game=draft.execute(undone.game,'owner',command(undone.game,'ability-draft','reroll',{tokenId:'rr',requestId:'reroll-again'}),now).game;
 assert.ok(game);game=require('./referee-response-fixture').passAll(game);
 game=require('../referee-auto-resolution').advance(game,game.state.interactionEvents[0].id).game;
 assert.deepEqual(game.battleDraftLedger.source.offers.p,replacement);
});
test('Immunity negates a Gym draft Reroll without replacing offers or returning the spent Token',()=>{
 let game=fixture('move-draft');game.state.players[0].inventory=[{id:'rr',name:'Reroll',type:'TOKEN',tokenDefinitionId:'reroll-token'}];
 game.state.players[1].inventory=[{id:'imm',name:'Immunity',type:'TOKEN',tokenDefinitionId:'immunity'}];
 game=draft.execute(game,'owner',command(game,'move-draft','draw'),now,()=>0).game;
 const original=[...game.battleDraftLedger.source.offers.p];
 game=draft.execute(game,'owner',command(game,'move-draft','reroll',{tokenId:'rr'}),now).game;
 const priority=require('../referee-priority'),eventId=game.state.interactionEvents[0].id;
 let event=game.state.interactionEvents[0],step=priority.currentInteractionPromptStep(event),p=priority.ensureInteractionPromptPriority(event,step,game.state);
 if(p.currentPriorityPlayerId==='p')game=require('../referee-pass-command').apply(game,{activityId:eventId,promptId:step.id,playerId:'p',requestId:'pass',expectedVersion:game.version}).game;
 const response=require('../referee-response-command').apply(game,{activityId:eventId,promptId:step.id,playerId:'rival',inventoryRecordId:'imm',requestId:'immune',expectedVersion:game.version});
 assert.equal(response.ok,true,response.error);game=require('./referee-response-fixture').passAll(response.game);
 game=require('../referee-auto-resolution').advance(game,eventId).game;
 assert.deepEqual(game.battleDraftLedger.source.offers.p,original);
 assert.equal(game.postRollWindows[0].status,'decision');assert.equal(game.state.players[0].inventory.length,0);
});


for(const modifierId of ['move-draft','ability-draft'])test('Drag Under on a rival '+modifierId+' preserves private offers, lock timing, undo and replay',async()=>{
 const {startTemporaryServer,stopTemporaryServer}=require('./token-controller-test-fixture');
 const server=await startTemporaryServer('drag-'+modifierId);
 try {
  const {base,request,host,owner,other,read,write}=await require('./class-d-payout-fixture').seed(server,'drag-'+modifierId);
  const source=fixture(modifierId),game=read();game.state=source.state;
  Object.assign(game.state.players[0],{siteUserId:owner.body.user.id,name:'Draft owner'});
  Object.assign(game.state.players[1],{siteUserId:other.body.user.id,trainerClass:'Fisherman',trainerClassInstanceId:'fish',balance:5000});
  game.state.classStateByPlayerId={rival:{className:'Fisherman',instanceId:'fish'}};
  game.state.pokemonRecords.push({id:'donor',name:'Seel',trainerId:'rival',status:'Active'});
  const drawn=draft.execute(game,owner.body.user.id,command(game,modifierId,'draw'),now,()=>0);
  assert.ok(drawn.ok,drawn.reason);write(drawn.game);
  const picker=async(account)=>(await request(base+'/state',undefined,account.cookie)).body.privateGameplay.dragUnderOptions;
  const post=async(path,input,account,status=200)=>{
    const r=await request(base+path,{expectedVersion:read().version,...input},account.cookie);
    assert.equal(r.status,status,JSON.stringify(r.body).slice(0,240));return r.body;
  };
  const initial=structuredClone(read().battleDraftLedger.source.offers.p);
  assert.deepEqual(await picker(host),[]);
  const [{rolls}]=await picker(other);
  assert.deepEqual(rolls,[{draftSourceId:'source',draftModifierId:modifierId,draftPlayerId:'p',trainer:'Draft owner',revision:1}]);
  const cmd={command:'drag-under',playerId:'rival',pokemonId:'donor',...rolls[0]};
  await post('/player-teams',{...cmd,requestId:'wrong-account'},owner,403);
  const locked=read();locked.state.battleTeams={[gymKey]:{p:{locked:true}}};write(locked);
  assert.deepEqual(await picker(other),[]);
  await post('/player-teams',{...cmd,requestId:'too-late'},other,409);
  const suppressed=structuredClone(drawn.game);
  suppressed.state.modifierInstances.push({id:'embargo',modifierId:modifierId.replace('-draft','-embargo'),gymKey,status:'active'});
  write(suppressed);assert.deepEqual(await picker(other),[]);
  await post('/player-teams',{...cmd,requestId:'embargoed'},other,409);
  write(drawn.game);
  let replacement;
  for(const attempt of [1,2]){
    const input={...cmd,requestId:'declare'+attempt};
    await post('/player-teams',input,other);assert.ok((await post('/player-teams',input,other)).duplicate);
    const event=read().state.interactionEvents.find(e=>e.payload?.classAbility==='drag-under'),priority=require('../referee-priority');
    for(let turn=0;turn<4;turn++){
      const current=read(),root=current.state.interactionEvents.find(e=>e.id===event.id),step=priority.currentInteractionPromptStep(root);
      const order=priority.ensureInteractionPromptPriority(root,step,current.state);if(order.complete)break;
      await post('/referee/pass',{activityId:event.id,promptId:step.id,playerId:order.currentPriorityPlayerId,requestId:'pass'+attempt+turn},order.currentPriorityPlayerId==='p'?owner:other);
    }
    const settled=await post('/referee/resolve',{activityId:event.id,promptId:'event:'+event.id,playerId:'rival',requestId:'resolve'+attempt},other);
    assert.equal(settled.resolution.result,'resolved');
    const record=read().battleDraftLedger.source;assert.equal(record.revisions.p,2);assert.equal(record.offers.p.length,5);
    if(attempt===2){
      assert.deepEqual(record.offers.p,replacement);
      const current=read(),accepted=draft.execute(current,owner.body.user.id,command(current,modifierId,'choose',{optionId:replacement[0]}),now);
      assert.ok(accepted.ok,accepted.reason);write(accepted.game);assert.deepEqual(await picker(other),[]);break;
    }
    replacement=record.offers.p;
    for(const d of read().undoFoundation.decisions.filter(d=>d.status==='available').reverse())
      await post('/undo',{command:'undo',decisionId:d.id,requestId:'undo-'+d.id},host);
    assert.deepEqual(read().battleDraftLedger.source.offers.p,initial);
    assert.equal(read().state.pokemonRecords.find(p=>p.id==='donor').status,'Active');
  }
 } finally {await stopTemporaryServer(server);}
});
for(const modifierId of ['move-draft','ability-draft'])test('House Odds private '+modifierId+' undo and replay',()=>{
  const game=fixture(modifierId);
  const drawn=draft.execute(game,'owner',command(game,modifierId,'draw'),now,()=>0);
  assert.ok(drawn.ok,drawn.reason);
  require('./house-odds-fixture')(drawn.game);
});
