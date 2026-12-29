'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const passAll=require('./referee-response-fixture').passAll;
const production=require('./victory-road-rebrand-fixture');
function resolve(g,suffix=""){g=passAll(g);const e=g.state.interactionEvents.find(e=>e.status==='open');const r=require('../referee-resolution-command').apply(g,{activityId:e.id,promptId:'event:'+e.id,playerId:'a',expectedVersion:g.version,requestId:'resolve-'+e.id+suffix},'now');assert.equal(r.ok,true,r.error);return r.game;}
function respond(g,name){
 g.state.players.find(p=>p.id==='b').inventory.push({id:'reply',name,type:'TOKEN',tokenDefinitionId:name.toLowerCase()});
 const priority=require('../referee-priority');
 for(let i=0;i<8;i++){
  const e=g.state.interactionEvents[0],step=priority.currentInteractionPromptStep(e),p=priority.ensureInteractionPromptPriority(e,step,g.state);
  if(p.currentPriorityPlayerId==='b'){
   const r=require('../referee-response-command').apply(g,{activityId:e.id,promptId:step.id,playerId:'b',inventoryRecordId:'reply',requestId:'reply',expectedVersion:g.version});assert.equal(r.ok,true,r.error);g=passAll(r.game);
   const responseStep=priority.currentInteractionPromptStep(g.state.interactionEvents[0]);
   const result=require('../referee-response-resolution').apply(g,{activityId:e.id,promptId:responseStep.id,playerId:'b',requestId:'response-result',expectedVersion:g.version},'now');assert.equal(result.ok,true,result.error);return result.game;
  }
  const r=require('../referee-pass-command').apply(g,{activityId:e.id,promptId:step.id,playerId:p.currentPriorityPlayerId,requestId:'pass-'+g.version,expectedVersion:g.version});assert.equal(r.ok,true,r.error);g=r.game;
 }
 throw Error('No response turn');
}



function command(g,verb,id){return require('../rebrand-acquisition').execute(g,'alice',{command:verb,sessionId:id,playerId:'a',expectedVersion:g.version,requestId:verb+':'+id},'now');}
test('production queues two exact rivals and completes serial Class replacement',()=>{
 let g=resolve(production());assert.deepEqual(g.state.classAcquisitions.map(s=>s.status),['awaiting-roll','queued']);
 const [first,second]=g.state.classAcquisitions.map(s=>s.id);assert.equal(command(g,'roll',second).ok,false);
 for(const id of [first,second]){
  let r=command(g,'roll',id);assert.equal(r.ok,true,r.error);g=JSON.parse(JSON.stringify(r.game));
  g.state.classAcquisitions.find(s=>s.id===id).rolls.at(-1).result=id===first?'Mystic':'Blackbelt';
  r=command(g,'lock',id);assert.equal(r.ok,true,r.error);g=r.game;
  const session=g.state.classAcquisitions.find(s=>s.id===id),task=session.requiredEffects.find(t=>t.status==='pending');
  if(id===first)assert.equal(command(g,'roll',second).ok,false);
  r=require('../rebrand-acquisition').execute(g,'bob',{command:'choose-tm',sessionId:id,playerId:session.targetPlayerId,productId:task.options[0].id,expectedVersion:g.version,requestId:'choose:'+id},'now');
  assert.equal(r.ok,true,r.error);g=r.game;
 }
 assert.ok(g.state.classAcquisitions.every(s=>s.status==='completed'));assert.equal(g.state.classChangeRecords.length,2);
 assert.notEqual(g.state.players[1].trainerClass,g.state.players[2].trainerClass);assert.ok(g.state.classChangeRecords.every(r=>r.acquisition==='completed'));
});
test('personal Immunity removes one wheel while the other proceeds',()=>{
 const g=resolve(respond(production(),'Immunity'));assert.deepEqual(g.state.classAcquisitions.map(s=>s.targetPlayerId),['c']);
});
test('root undo requires reversing dependent wheel decisions first',()=>{
 let g=resolve(production());const root=g.undoFoundation.decisions.at(-1),id=g.state.classAcquisitions[0].id;
 g=command(g,'roll',id).game;assert.ok(require('../referee-resolution-undo').reason(g,root));
 const runtime=require('../rebrand-acquisition');g=runtime.reverse(g,g.rebrandUndo.at(-1).id);assert.equal(require('../referee-resolution-undo').reason(g,root),'');require('../referee-resolution-undo').reverse(g,root);assert.equal(g.state.classAcquisitions?.length||0,0);
});

test('shortfall supports one rival and single-Trainer Smokescreen',t=>{
 t.mock.method(require('node:crypto'),'randomInt',()=>0);
 const g=resolve(respond(production(true),'Smokescreen'));assert.equal(g.state.classAcquisitions.length,1);
 assert.throws(()=>respond(production(),'Smokescreen'),/exactly one target/);
});
test('Teleport delays only one rival, then opens its Class wheel without another response window',()=>{
 let g=resolve(respond(production(),'Teleport'));assert.deepEqual(g.state.classAcquisitions.map(s=>s.targetPlayerId),['c']);
 const id=g.state.classAcquisitions[0].id;g=command(g,'roll',id).game;g.state.classAcquisitions[0].rolls.at(-1).result='Engineer';g=command(g,'lock',id).game;
 g.state.gym=3;g.state.phaseState['Kanto:G3']={currentPhase:'battle-results',flowState:'victoryRoad'};
 require('../victory-road-hostile-response').settleDelayed(g,g.state.delayedEffects[0],{log:[]},'return');
 assert.equal(g.state.interactionEvents.find(e=>e.status==='open').payload.responsesAllowed,false);
 g=resolve(g,'return');assert.deepEqual(g.state.classAcquisitions.filter(s=>s.status!=='completed').map(s=>s.targetPlayerId),['b']);
});

test('each wheel uses the shared Reroll response flow and consumes its Token exactly once',()=>{
 const runtime=require('../rebrand-acquisition');let g=resolve(production()),id=g.state.classAcquisitions[0].id;
 g=command(g,'roll',id).game;g.state.players[0].inventory.push({id:'reroll',name:'Reroll',type:'TOKEN',tokenDefinitionId:'reroll-token'});
 const c={command:'reroll',sessionId:id,playerId:'a',tokenId:'reroll',expectedVersion:g.version,requestId:'vr-reroll'};
 let r=runtime.execute(g,'alice',c,'now');assert.equal(r.ok,true,r.error);g=r.game;assert.equal(runtime.execute(g,'alice',c).duplicate,true);assert.equal(command(g,'lock',id).ok,false);
 g=passAll(g);const e=g.state.interactionEvents.find(e=>e.status==='open'&&e.payload?.tokenId==='reroll-token');
 r=require('../referee-resolution-command').apply(g,{activityId:e.id,promptId:'event:'+e.id,playerId:'a',expectedVersion:g.version,requestId:'reroll-finish'},'now');assert.equal(r.ok,true,r.error);g=r.game;
 assert.equal(g.state.classAcquisitions[0].rolls.length,2);assert.equal(g.state.classAcquisitions[1].rolls.length,0);assert.equal(g.state.players[0].inventory.filter(i=>i.id==='reroll').length,0);
 const confirm={command:'lock',sessionId:id,playerId:'a',expectedVersion:g.version,requestId:'host-lock'};
 r=runtime.execute(JSON.parse(JSON.stringify(g)),'host',confirm,'now');assert.equal(r.ok,true,r.error);assert.equal(runtime.execute(r.game,'host',confirm).duplicate,true);
});
test('authorized Class undo cannot bypass a phase advance or post-payout obligation',()=>{
 const boundary=require('../post-payout-boundary'),g=resolve(production());
 assert.ok(boundary.snapshotConflict(g,g.state));assert.equal(boundary.snapshotConflict(g,g.state,{allowClassDecisionUndo:true}),'');
 const next=structuredClone(g.state);next.phaseState['Kanto:G2']={currentPhase:'shop'};assert.ok(boundary.snapshotConflict(g,next,{allowClassDecisionUndo:true}));
 g.state.postPayoutProcedures=[{series:'Kanto',gym:2,status:'pending'}];assert.ok(boundary.snapshotConflict(g,g.state,{allowClassDecisionUndo:true}));
});

for(const protect of [false,true])test('delayed Rebrand collects current Gym Presence before opening the returning wheel '+protect,()=>{
 let g=resolve(respond(production(),'Teleport'));
 const id=g.state.classAcquisitions[0].id;g=command(g,'roll',id).game;g.state.classAcquisitions[0].rolls.at(-1).result='Engineer';g=command(g,'lock',id).game;
 g.state.gym=3;g.state.phaseState['Kanto:G3']={currentPhase:'battle-results',flowState:'victoryRoad'};
 Object.assign(g.state.players[1],{trainerClass:'Ace Trainer',trainerClassInstanceId:'ace'});
 g.state.classStateByPlayerId={...g.state.classStateByPlayerId,b:{className:'Ace Trainer',instanceId:'ace',presence:2,presenceGymKey:'Kanto:G3'}};
 require('../victory-road-hostile-response').settleDelayed(g,g.state.delayedEffects[0],{log:[]},'return');
 g=resolve(g,'return');const e=g.state.interactionEvents.find(e=>e.payload.presencePending);assert.ok(e);assert.equal(e.payload.responsesAllowed,false);
 const api=require('../class-presence-choice'),body={playerId:'b',activityId:e.id,protect,requestId:'delayed-presence',expectedVersion:g.version};
 assert.equal(api.execute(g,'host',body).status,403);
 const r=api.execute(JSON.parse(JSON.stringify(g)),'bob',body);assert.equal(r.ok,true,r.error);assert.equal(api.execute(r.game,'bob',body).duplicate,true);
 assert.equal(r.game.state.classStateByPlayerId.b.presence,protect?1:2);
 assert.deepEqual(r.game.state.classAcquisitions.filter(s=>s.status!=='completed').map(s=>s.targetPlayerId),protect?[]:['b']);
 const undo=require('../referee-resolution-undo'),d=r.game.undoFoundation.decisions.at(-1);assert.equal(undo.reason(r.game,d),'');undo.reverse(r.game,d);assert.equal(r.game.state.classStateByPlayerId.b.presence,2);
});

for(const protect of [false,true])test('Rebrand Presence prevents only the chosen owner Class wheel with reload retry undo '+protect,()=>{
 const g=production();Object.assign(g.state.players[1],{trainerClass:'Ace Trainer',trainerClassInstanceId:'ace'});g.state.classStateByPlayerId={b:{className:'Ace Trainer',instanceId:'ace',presence:2,presenceGymKey:'Kanto:G2'}};
 const staged=resolve(g),e=staged.state.interactionEvents.find(e=>e.payload.presencePending);assert.ok(e);assert.equal(staged.state.classAcquisitions?.length||0,0);assert.deepEqual(staged.state.players,g.state.players);const api=require('../class-presence-choice'),body={playerId:'b',activityId:e.id,protect,requestId:'presence',expectedVersion:staged.version};assert.equal(api.execute(staged,'host',body).status,403);const r=api.execute(JSON.parse(JSON.stringify(staged)),'bob',body);assert.equal(r.ok,true,r.error);assert.equal(api.execute(r.game,'bob',body).duplicate,true);assert.equal(r.game.state.classStateByPlayerId.b.presence,protect?1:2);assert.deepEqual(r.game.state.classAcquisitions.map(s=>s.targetPlayerId),protect?['c']:['b','c']);
 const u=require('../referee-resolution-undo'),d=r.game.undoFoundation.decisions.at(-1);assert.equal(u.reason(r.game,d),'');u.reverse(r.game,d);assert.equal(r.game.state.classAcquisitions?.length||0,0);assert.deepEqual(r.game.state.players,staged.state.players);assert.equal(r.game.state.classStateByPlayerId.b.presence,2);
});

for(const shortfall of [false,true])test('Youngster redirects one Victory Road Rebrand wheel, shortfall '+shortfall,()=>{
 const game=production(shortfall),state=game.state,event=state.interactionEvents[0];
 Object.assign(state.players[1],{trainerClass:'Youngster',trainerClassInstanceId:'young'});
 (state.classStateByPlayerId||={}).b={className:'Youngster',instanceId:'young'};
 state.players.push({id:'d',name:'D',trainerClass:'Hiker',inventory:[]});
 for(const player of state.players)player.seriesPerformance=[{label:state.series,sagaPoints:player.id==='a'?9:1}];
 const offer=require('../class-rookie-response').offer(game,event,'b');
 assert.deepEqual(offer.originals.map(row=>row.id),shortfall?[]:['b','c']);
 assert.ok(offer.options.every(row=>row.id==='d'));
 const input={activityId:event.id,playerId:'b',classAbility:'rookie-interference',requestId:'rookie',promptId:offer.promptId,originalId:shortfall?'':'b',replacementId:'d',expectedVersion:game.version};
 const declared=require('../referee-response-command').apply(game,input);assert.ok(declared.ok,declared.error);
 const passed=passAll(declared.game);
 const changed=require('../referee-response-resolution').apply(passed,{...input,requestId:'redirect',promptId:declared.response.promptStepId,expectedVersion:passed.version});
 assert.ok(changed.ok,changed.error);
 const saved=JSON.parse(JSON.stringify(changed.game)),done=resolve(saved);
 assert.deepEqual(done.state.classAcquisitions.map(row=>row.targetPlayerId),shortfall?['d']:['d','c']);
 assert.deepEqual(saved.state.interactionEvents[0].payload.rewardCommitment.choices,event.payload.rewardCommitment.choices);
 const undo=require('../referee-resolution-undo'),decision=done.undoFoundation.decisions.at(-1);
 assert.equal(undo.reason(done,decision),'');undo.reverse(done,decision);
 assert.deepEqual(done.state.classAcquisitions||[],[]);
});

for(const protect of [true,false])test('Redirected Rebrand offers Presence to the replacement alone, protect '+protect,()=>{
  const game=production(false,true),event=game.state.interactionEvents[0];
  const offer=require('../class-rookie-response').offer(game,event,'b');
  const input={activityId:event.id,playerId:'b',classAbility:'rookie-interference',requestId:'rookie',promptId:offer.promptId,originalId:'c',replacementId:'d',expectedVersion:game.version};
  const declared=require('../referee-response-command').apply(game,input);
  assert.ok(declared.ok,declared.error);
  const undo=require('../referee-resolution-undo'),boundary=require('../post-payout-boundary');
  const decision=declared.game.undoFoundation.decisions.at(-1),corrected=structuredClone(declared.game);
  undo.reverse(corrected,decision);
  assert.match(boundary.entryReason(declared.game),/pending interaction/);
  assert.match(boundary.snapshotConflict(declared.game,corrected.state),/pending interaction/);
  assert.equal(boundary.snapshotConflict(declared.game,corrected.state,{undoDecision:decision}),'');
  corrected.state.interactionEvents[0].payload.targetPlayerIds=['b','d'];
  assert.match(boundary.snapshotConflict(declared.game,corrected.state,{undoDecision:decision}),/pending interaction/);
  const passed=passAll(declared.game);
  const change=require('../referee-response-resolution').apply(passed,{...input,requestId:'redirect',promptId:declared.response.promptStepId,expectedVersion:passed.version});
  assert.ok(change.ok,change.error);
  const pending=resolve(change.game);
  assert.equal(pending.state.interactionEvents[0].payload.presencePending.playerId,'d');
  assert.equal(pending.state.classAcquisitions?.length||0,0);
  const api=require('../class-presence-choice');
  const choice={activityId:event.id,playerId:'d',protect,requestId:'presence',expectedVersion:pending.version};
  for(const user of ['host','bob'])assert.equal(api.execute(pending,user,choice).status,403);
  const result=api.execute(JSON.parse(JSON.stringify(pending)),'dana',choice);
  assert.ok(result.ok,result.error);
  assert.equal(api.execute(result.game,'dana',choice).duplicate,true);
  assert.deepEqual(result.game.state.classAcquisitions.map(row=>row.targetPlayerId),protect?['b']:['b','d']);
  assert.equal(result.game.state.classStateByPlayerId.d.presence,protect?1:2);
  const root=result.game.undoFoundation.decisions.at(-1);
  assert.equal(undo.reason(result.game,root),'');
  undo.reverse(result.game,root);
  assert.equal(result.game.state.classAcquisitions?.length||0,0);
  assert.equal(result.game.state.classStateByPlayerId.d.presence,2);
});
