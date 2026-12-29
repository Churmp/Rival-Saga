'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {graveFixture:fixture,gymKey}=require('./class-final-party-rewards-fixture');
const awards=require('../class-final-party-rewards'),grave=require('../class-double-grave-wheel');
const api=require('../class-screech-route'),source=require('../class-screech'),priority=require('../referee-priority');
const now='2026-12-21T20:00:00.000Z';
const reload=g=>JSON.parse(JSON.stringify(g));
const ok=r=>{assert.ok(r.ok,r.error||r.reason);return reload(r.game);};
const root=g=>g.state.interactionEvents.findLast(source.isRoot);
const latest=g=>g.undoFoundation.decisions.findLast(d=>d.status==='available');
const undo=(g,d=latest(g),user='host')=>require('../undo-commands').execute(g,user,{command:'undo',decisionId:d.id,
  expectedVersion:g.version,requestId:'undo-'+g.version},now);
const tokens=g=>g.state.players[1].inventory.filter(t=>t.sourceType==='class-double-grave');
function start(g=fixture()){
  const next=reload(g),phase=next.state.phaseState[gymKey];
  phase.flowState=phase.battlePhase.substep='rivalBattles';
  assert.ok(awards.settle(g,next,now,{host:true}));
  next.version++;
  return reload(next);
}
function cmd(g,patch={}){
  const row=grave.pending(g)[0];
  return {command:'route-improved-screech',playerId:'ninja',graveSpinId:row?.id,revision:row?.revision,
    expectedVersion:g.version,requestId:'use-'+g.version,...patch};
}
const use=(g,c=cmd(g),id='guitarist')=>require('../player-team-commands').execute(g,id,c,now);
const collect=g=>cmd(g,{command:'collect-double-grave',playerId:'aroma'});
const claim=g=>use(g,collect(g),'owner');
function settle(g,response=false){
  const id=root(g).id;
  const ready=require('./referee-response-fixture').passAll(g,id);
  const e=root(ready),step=priority.currentInteractionPromptStep(e);
  const c={activityId:id,promptId:step.id,playerId:response?step.actorPlayerId:e.actorPlayerId,requestId:'finish'+g.version,expectedVersion:ready.version};
  return ok(require(response?'../referee-response-resolution':'../referee-resolution-command').apply(ready,c,now));
}
const choose=(g,indices)=>cmd(g,{command:'route-screech-select',indices,eventId:root(g).id});
for(const improved of [false,true])test('Double Grave '+(improved?'Improved Screech':'Screech')+' protects owner choices, grants exact Tokens and corrects back to Preview',()=>{
  const g=start(),input=cmd(g,{command:improved?'route-improved-screech':'route-screech'}),initial=latest(g);
  assert.equal(tokens(g).length,0);
  assert.equal(grave.pending(g).length,1);
  const original=grave.pending(g)[0].result;
  assert.equal(grave.view(g,['aroma']).claims[0].names.length,1);
  assert.deepEqual(grave.view(g,['ninja']).claims,[]);
  assert.equal(api.view(g,'ninja')[0].graveSpinId,input.graveSpinId);
  assert.equal(use(g,input,'owner').status,403);
  for(const patch of [{revision:2},{rollId:'bad'},{actionId:'bad'},{graveSpinId:'bad'},{expectedVersion:0}])
    assert.equal(use(g,{...input,...patch}).ok,false);
  const active=ok(use(g,input));
  assert.ok(use(active,input).duplicate);
  assert.equal(claim(active).ok,false);
  assert.equal(undo(active,initial).ok,false);
  const ready=settle(active),options=api.view(ready,'ninja')[0].options;
  assert.equal(options.length,improved?4:3);
  assert.deepEqual(api.view(ready,'aroma'),[]);
  assert.equal(claim(ready).ok,false);
  assert.equal(use(ready,choose(ready,improved?[1,1]:[3])).ok,false);
  const pick=choose(ready,improved?[0,2]:[2]);
  assert.equal(use(ready,pick,'owner').status,403);
  const done=ok(use(ready,pick)),choice=latest(done);
  assert.ok(use(done,pick).duplicate);
  assert.equal(use(done,collect(done),'guitarist').status,403);
  assert.equal(use(done,{...collect(done),revision:1},'owner').ok,false);
  const paid=ok(claim(done));
  assert.ok(use(paid,collect(done),'owner').duplicate);
  assert.equal(grave.pending(paid).length,0);
  assert.equal(claim(paid).ok,false);
  assert.equal(undo(paid,choice).ok,false);
  assert.equal(undo(paid,initial).ok,false);
  assert.equal(undo(paid,latest(paid),'guitarist').status,403);
  assert.deepEqual(tokens(paid).map(t=>t.name),pick.indices.map(i=>options[i].name));
  assert.ok(tokens(paid).every(t=>require('../token-effect-contract').definitionFor(t.tokenDefinitionId).family==='Curse'));
  const spent=reload(paid);spent.state.players[1].inventory.pop();
  assert.equal(undo(spent).ok,false);
  const unclaimed=ok(undo(paid)),back=ok(undo(unclaimed));
  assert.deepEqual(grave.pending(back),grave.pending(g));
  assert.deepEqual(api.view(back,'ninja')[0].options,options);
  let prev=back;
  for(let i=0;i<8&&root(prev);i++)prev=ok(undo(prev));
  assert.equal(root(prev),undefined);
  assert.deepEqual(source.allowance(prev.state,'ninja'),{ordinary:2,improved:2});
  prev=ok(undo(prev));
  assert.equal(prev.state.phaseState[gymKey].battlePhase.substep,'teamPreview');
  const again=start(prev);
  assert.equal(grave.pending(again)[0].result,original);
  const retry=settle(ok(use(again,cmd(again,{command:input.command}))));
  assert.deepEqual(api.view(retry,'ninja')[0].options,options);
});
for(const defense of ['immunity','teleport','dirty-trick'])test('Double Grave keeps its original roll after '+defense+' and uses normal refund rules',t=>{
  t.mock.method(require('node:crypto'),'randomInt',()=>0);
  const g=start(),original=grave.pending(g)[0].result;
  require('../token-control-effects').resolvePayday(g.state,{actorPlayerId:'aroma',targetPlayerId:'aroma',sourceEffectId:'payday'});
  const active=ok(use(g)),e=root(active),step=priority.currentInteractionPromptStep(e);
  assert.equal(active.state.players[0].balance,9000);
  const id=priority.ensureInteractionPromptPriority(e,step,active.state).currentPriorityPlayerId;
  const action=defense==='dirty-trick'?{classAbility:defense,call:'heads'}:{inventoryRecordId:'shield'};
  if(defense==='dirty-trick')require('./double-major-test-fixture')(active.state,id,'Plasma Grunt');
  else active.state.players.find(p=>p.id===id).inventory.push({id:'shield',type:'TOKEN',tokenDefinitionId:defense,name:defense==='teleport'?'Teleport':'Immunity'});
  const blocked=ok(require('../referee-response-command').apply(active,{...action,activityId:e.id,promptId:step.id,playerId:id,requestId:'block',expectedVersion:active.version},now));
  const done=settle(blocked,true);
  assert.deepEqual(grave.pending(done),grave.pending(g));
  assert.equal(done.state.players[0].balance,9000);
  assert.equal(source.allowance(done.state,'ninja').ordinary,1);
  assert.ok(!done.state.interactionEvents.some(e=>e.sourceType==='route-screech-choice'));
  assert.equal(tokens(ok(claim(done)))[0].catalogId,original);
});
test('Hidden Information start pauses before revealing either lineup and can resume once after collection',()=>{
  const g=fixture(),s=g.state,meta=s.phaseState[gymKey].battlePhase;
  meta.blindPreviewOpenedAt=meta.teamPreviewRevealedAt;delete meta.teamPreviewRevealedAt;
  (s.modifierInstances||=[]).push({id:'hidden-format',modifierId:'hidden-information',gymKey,status:'active'});
  const battleId=s.battleSchedules[gymKey].generatedBattles[0].id;
  const begin=(game,requestId='blind',userId='host')=>require('../battle-preparation-commands').reveal(game,{userId},
    {command:'start-hidden-battle',gymId:gymKey,battleId,requestId,expectedVersion:game.version},now);
  assert.equal(begin(g,'forged','owner').status,403);
  const staged=ok(begin(g));
  assert.ok(begin(staged).duplicate);
  assert.equal(begin(staged,'again').ok,false);
  assert.equal(staged.state.battleSchedules[gymKey].generatedBattles[0].status,'Not Started');
  assert.equal(staged.state.phaseState[gymKey].battlePhase.blindBattleStarts,undefined);
  assert.equal(staged.battlePreparationReceipts.at(-1).lineups,undefined);
  assert.equal(grave.pending(staged).length,1);
  const paid=ok(claim(staged)),live=ok(begin(paid,'start'));
  assert.equal(live.state.battleSchedules[gymKey].generatedBattles[0].status,'In Progress');
  const {lineups}=live.battlePreparationReceipts.at(-1);
  const report=reload(live.state);
  const {player1Id,player2Id}=report.battleSchedules[gymKey].generatedBattles[0];
  report.battleRecords.push({id:'report',scheduledBattleId:battleId,series:s.series,gym:s.gym,player1Id,player2Id,
    player1Pokemon:lineups[player1Id].map(pokemonId=>({pokemonId})),player2Pokemon:lineups[player2Id].map(pokemonId=>({pokemonId}))});
  const visibility=require('../gameplay-visibility');
  assert.equal(visibility.snapshotRevealConflict(live,report),'');
  report.battleRecords[0].player1Pokemon[0].pokemonId='unrevealed';
  assert.match(visibility.snapshotRevealConflict(live,report),/Report only/);
  assert.equal(tokens(live).length,1);
  assert.equal(undo(live,latest(paid)).ok,false);
});
test('Pending rolls block forged snapshots, early battle reports and later phases',()=>{
  const g=start();
  for(const change of [s=>s.doubleGraveSpins=[],s=>s.players[1].inventory.push({sourceType:'class-double-grave'}),
    s=>s.battleSchedules[gymKey].generatedBattles[0].status='In Progress',
    s=>s.phaseState[gymKey].flowState='gymPayout',s=>s.phaseState[gymKey].battlePhase.substep='battleDataReporting',s=>s.phaseState[gymKey].currentPhase='battle-results']){
    const forged=reload(g.state);change(forged);assert.ok(awards.snapshotConflict(g,forged));
  }
  assert.equal(awards.snapshotConflict(g,reload(g.state)),'');
});
test('Suppressed Guitarist and unaffordable opposing Payday preserve the automatic final Party award',()=>{
  for(const kind of ['suppressed','payday']){
    const g=fixture(),s=g.state;
    if(kind==='suppressed')s.lingeringStatuses.push({id:'cold',type:'cold-wave-suppression',status:'active',series:s.series,gym:s.gym,targetPlayerId:'ninja',
      payload:{suppressedSystem:'class',suppressedClassInstanceId:s.players[0].trainerClassInstanceId}});
    else{
      require('../token-control-effects').resolvePayday(s,{actorPlayerId:'aroma',targetPlayerId:'aroma',sourceEffectId:'payday'});
      s.players[0].balance=999;
    }
    const done=start(g);
    assert.equal(grave.pending(done).length,0);
    assert.equal(tokens(done).length,1);
    assert.equal(tokens(ok(undo(done))).length,0);
  }
});
test('A Guitarist with Double Major may replace their own roll without paying themselves',()=>{
  const g=fixture();
  g.state.players[0].trainerClass=g.state.classStateByPlayerId.ninja.className='Mystic';
  require('./double-major-test-fixture')(g.state,'aroma','Guitarist');
  require('../token-control-effects').resolvePayday(g.state,{actorPlayerId:'aroma',targetPlayerId:'aroma',sourceEffectId:'self'});
  g.state.players[1].balance=-500;
  const a=start(g);
  assert.equal(api.view(a,'aroma').length,1);
  assert.equal(api.view(a,'ninja').length,0);
  const active=ok(use(a,cmd(a,{playerId:'aroma'}),'owner')),ready=settle(active);
  const picked=ok(use(ready,{...choose(ready,[1,3]),playerId:'aroma'},'owner'));
  const paid=ok(claim(picked));
  assert.equal(tokens(paid).length,2);
  assert.equal(paid.state.players[1].balance,-500);
  assert.equal(paid.state.players[0].balance,11000);
  assert.equal(paid.state.moneyLedger.length,1);
});
test('Separate Double Grave rolls keep their own identities, revisions, grants and corrections',()=>{
  const g=fixture(),s=g.state,team=s.battleTeams[gymKey].aroma;
  team.lockedSlots.push({...reload(team.lockedSlots[1]),pokemonRecordId:'a-4',slotIndex:3});
  s.pokemonRecords.push({...reload(s.pokemonRecords.find(p=>p.id==='a-2')),id:'a-4'});
  g.battlePreparationReceipts[0].broughtPokemonByPlayer=require('../completed-battle-targets').capturePreview(s,gymKey);
  const a=start(g),[first,second]=grave.pending(a);
  assert.equal(grave.pending(a).length,2);
  assert.deepEqual(api.view(a,'ninja').map(r=>r.number),[1,2]);
  const ready=settle(ok(use(a,cmd(a,{graveSpinId:second.id}))));
  const picked=ok(use(ready,{...choose(ready,[0,1]),graveSpinId:second.id}));
  assert.deepEqual(grave.pending(picked)[0],first);
  const partial=ok(use(picked,{...collect(picked),graveSpinId:second.id,revision:2},'owner'));
  assert.equal(tokens(partial).length,2);
  assert.equal(grave.pending(partial).length,1);
  assert.deepEqual(grave.pending(partial)[0],first);
  const done=ok(claim(partial));
  assert.equal(tokens(done).length,3);
  assert.equal(new Set(tokens(done).map(t=>t.id)).size,3);
  assert.equal(grave.pending(done).length,0);
  assert.deepEqual(tokens(ok(undo(done))),tokens(partial));
});
test('A pending roll can be accepted unchanged and its exact receipt blocks replacement until undo',()=>{
  const ready=start(),input=cmd(ready),original=grave.pending(ready)[0];
  const paid=ok(claim(ready));
  assert.deepEqual(tokens(paid).map(t=>t.catalogId),[original.result]);
  assert.equal(use(paid,{...input,expectedVersion:paid.version,requestId:'late'}).ok,false);
  assert.deepEqual(api.view(paid,'ninja'),[]);
  const back=ok(undo(paid));
  assert.equal(api.view(back,'ninja')[0].graveSpinId,original.id);
  assert.equal(root(ok(use(back))).actorPlayerId,'ninja');
});

const lucky=require('../perk-lucky-break');
function luckyRoom(guitarist=false){
  const g=fixture(),s=g.state;
  s.players[1].perks=['Lucky Break'];
  if(!guitarist)s.players[0].trainerClass=s.classStateByPlayerId.ninja.className='Sage';
  return g;
}
test('Immunity keeps the original Curse and spends the Reroll Token while Lucky Break remains optional',()=>{
  const room=luckyRoom();
  room.state.players[1].inventory=[{id:'mine',name:'Reroll',type:'TOKEN',tokenDefinitionId:'reroll-token'}];
  const g=start(room),initial=grave.pending(g);
  const pending=submit(g,{...collect(g),command:'grave-reroll',tokenId:'mine',index:0});
  assert.equal(owner(pending,compare(pending)).ok,false);
  const e=pending.state.interactionEvents.find(row=>row.id===pending.state.liveTable.currentPendingEventId);
  const step=priority.currentInteractionPromptStep(e),id=priority.ensureInteractionPromptPriority(e,step,pending.state).currentPriorityPlayerId;
  pending.state.players.find(p=>p.id===id).inventory.push({id:'block',name:'Immunity',type:'TOKEN',tokenDefinitionId:'immunity'});
  const blocked=ok(require('../referee-response-command').apply(pending,{activityId:e.id,promptId:step.id,playerId:id,
    inventoryRecordId:'block',requestId:'shield',expectedVersion:pending.version},now));
  const ready=require('./referee-response-fixture').passAll(blocked,e.id);
  const reply=priority.currentInteractionPromptStep(ready.state.interactionEvents.find(row=>row.id===e.id));
  const done=ok(require('../referee-response-resolution').apply(ready,{activityId:e.id,promptId:reply.id,playerId:reply.actorPlayerId,
    requestId:'negate',expectedVersion:ready.version},now));
  assert.equal(done.state.interactionEvents.find(row=>row.id===e.id).resolution,'negated');
  assert.deepEqual(grave.pending(done),initial);
  assert.ok(!done.state.players[1].inventory.some(t=>t.id==='mine'));
  assert.ok(grave.view(done,['aroma']).claims[0].canUseLuckyBreak);
  const kept=ok(claim(done));
  assert.ok(lucky.availableForPlayer(kept.state,'aroma'));
  assert.equal(tokens(kept)[0].catalogId,initial[0].result);
});
for(const improved of [false,true])test('Double Grave owner Reroll Token · exact result, retry, collection and undo · Improved Screech '+improved,()=>{
  const room=luckyRoom(improved),token={id:'mine',name:'Reroll',type:'TOKEN',tokenDefinitionId:'reroll-token'};
  room.state.players[1].perks=[];
  room.state.players[1].inventory=[token];
  let g=start(room);
  if(improved){
    const ready=settle(ok(use(g)));
    g=ok(use(ready,choose(ready,[0,2])));
  }
  const original=grave.pending(g)[0],parent=latest(g),index=improved?1:0;
  const body={...collect(g),command:'grave-reroll',index,tokenId:grave.view(g,['aroma']).claims[0].rerollTokenId};
  assert.equal(body.tokenId,'mine');
  assert.equal(use(g,body).status,403);
  for(const bad of [{revision:23},{index:index+1},{tokenId:'fake'},{result:original.result}])
    assert.equal(owner(g,{...body,...bad}).ok,false);
  const pending=submit(g,body);
  assert.equal(claim(pending).ok,false);
  assert.equal(undo(pending,parent).ok,false);
  assert.deepEqual(pending.state.players[1].inventory,[]);
  const activityId=pending.state.liveTable.currentPendingEventId;
  const ready=require('./referee-response-fixture').passAll(pending,activityId);
  const done=ok(require('../referee-resolution-command').apply(ready,{activityId,promptId:'event:'+activityId,
    playerId:'aroma',expectedVersion:ready.version,requestId:'resolve'},now));
  const current=grave.pending(done)[0];
  assert.equal(current.revision,original.revision+1);
  if(improved)assert.equal(current.result,original.result);
  const collected=ok(claim(done));
  assert.deepEqual(tokens(collected).map(t=>t.catalogId),[current.result,...current.additional]);
  assert.equal(undo(collected,latest(done)).ok,false);
  const restored=ok(undo(collected));
  const back=ok(require('../undo-commands').execute(restored,'host',{command:'undo-referee-use',decisionId:latest(done).id,
    requestId:'correct',expectedVersion:restored.version},now));
  assert.deepEqual(grave.pending(back)[0],original);
  assert.deepEqual(back.state.players[1].inventory,[token]);
});
const compare=(g,index=0)=>({...collect(g),command:'grave-lucky',index});
const owner=(g,body)=>use(g,body,'owner');
function submit(g,body){
  const next=ok(owner(g,body));
  assert.ok(owner(next,body).duplicate);
  return next;
}
for(const reroll of [true,false])test('Double Grave · Lucky Break without a Guitarist, private comparison and full correction · reroll '+reroll,()=>{
  const g=start(luckyRoom()),first=grave.pending(g)[0],reward=latest(g),original=first.result;
  assert.equal(tokens(g).length,0);
  assert.equal(grave.view(g,['aroma']).claims[0].canUseLuckyBreak,true);
  const request=compare(g);
  assert.equal(use(g,request).status,403);
  for(const patch of [{index:-1},{index:1},{index:0.5},{revision:9},{result:'forged'},{expectedVersion:0}])
    assert.equal(owner(g,{...request,...patch}).ok,false);
  const rolled=submit(g,request),spin=grave.pending(rolled)[0],choice=spin.luckyBreak.result;
  assert.equal(owner(rolled,{...request,index:1}).status,409);
  assert.deepEqual(grave.view(rolled,['ninja']).claims,[]);
  assert.deepEqual(grave.view(rolled,['aroma']).claims[0].comparison,{index:0,name:grave.describe(choice).name});
  assert.equal(tokens(rolled).length,0);
  assert.equal(lucky.availableForPlayer(rolled.state,'aroma'),false);
  assert.equal(owner(rolled,compare(rolled)).ok,false);
  assert.equal(undo(rolled,reward).ok,false);
  assert.equal(claim(rolled).ok,false);
  const selected=submit(rolled,{...collect(rolled),command:reroll?'grave-keep-reroll':'grave-keep-original'});
  assert.equal(owner(selected,compare(selected)).ok,false);
  assert.equal(tokens(selected).length,0);
  assert.equal(undo(selected,reward).ok,false);
  const collected=submit(selected,collect(selected));
  assert.deepEqual(tokens(collected).map(t=>t.catalogId),[reroll?choice:original]);
  assert.equal(undo(collected,latest(selected)).ok,false);
  const restored=ok(undo(ok(undo(collected))));
  assert.deepEqual(grave.pending(restored),grave.pending(rolled));
  const unspent=ok(undo(restored));
  assert.ok(lucky.availableForPlayer(unspent.state,'aroma'));
  assert.deepEqual(grave.pending(unspent),grave.pending(g));
  const again=start(ok(undo(unspent)));
  assert.equal(grave.pending(again)[0].result,original);
  assert.equal(grave.pending(submit(again,compare(again)))[0].luckyBreak.result,choice);
});
test('Double Grave · prior use leaves normal instant delivery intact and passing preserves a later use',()=>{
  const g=luckyRoom();
  g.state=lucky.spendWheel(g.state,{playerId:'aroma',id:'earlier'});
  const used=start(g);
  assert.equal(tokens(used).length,1);
  assert.equal(grave.pending(used).length,0);
  const passed=ok(claim(start(luckyRoom())));
  assert.equal(tokens(passed).length,1);
  assert.ok(lucky.availableForPlayer(passed.state,'aroma'));
});
for(const improved of [true,false])test('Double Grave · only owner compares the assigned Screech result · improved '+improved,()=>{
  const g=start(luckyRoom(true));
  const active=ok(use(g,cmd(g,{command:improved?'route-improved-screech':'route-screech'})));
  assert.equal(owner(active,compare(active)).ok,false);
  const ready=settle(active);
  assert.equal(owner(ready,compare(ready)).ok,false);
  const picked=ok(use(ready,choose(ready,improved?[1,2]:[1]))),assigned=grave.pending(picked)[0];
  const index=improved?1:0,rolled=submit(picked,compare(picked,index));
  assert.equal(undo(rolled,latest(picked)).ok,false);
  assert.equal(api.view(rolled,'ninja').length,0);
  assert.equal(use(rolled).ok,false);
  assert.equal(claim(rolled).ok,false);
  const winner=grave.pending(rolled)[0].luckyBreak.result;
  const kept=submit(rolled,{...collect(rolled),command:'grave-keep-reroll'});
  const expected=[assigned.result,...assigned.additional];
  expected[index]=winner;
  assert.equal(kept.postRollWindows[0].revision,assigned.revision+1);
  const paid=ok(claim(kept));
  assert.deepEqual(tokens(paid).map(t=>t.catalogId),expected);
  const again=ok(undo(ok(undo(ok(undo(paid))))));
  assert.deepEqual(grave.pending(again),grave.pending(picked));
  assert.deepEqual(again.postRollWindows,picked.postRollWindows);
  assert.equal(grave.pending(submit(again,compare(again)))[0].luckyBreak.result,winner);
  assert.ok(undo(again).ok);
});
