'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const passAll=require('./referee-response-fixture').passAll;
function production(slice='bluntmons'){const g=require('./pandaemonium-test-fixture').fixture('format',3,slice);const r=require('../victory-road-rewards').execute(g,'a',{command:'claim',playerId:'a',rollId:g.victoryRoad.rolls[0].id,choices:[],requestId:'claim',expectedVersion:g.version},'now');assert.equal(r.ok,true,r.reason);return r.game;}
const {resolve,respond}=require('./bluntmons-response-fixture');



for(const slice of ['bluntmons','monotype','type-clause'])test('Youngster skips the sole leader before Guardian Angel on '+slice,()=>{
 const g=production(slice),s=g.state;
 Object.assign(s.players.find(p=>p.id==='a'),{trainerClass:'Youngster',trainerClassInstanceId:'young'});
 (s.classStateByPlayerId||={}).a={className:'Youngster',instanceId:'young'};
 for(const player of s.players)player.seriesPerformance=[{label:s.series,sagaPoints:player.id==='b'?8:1}];
 s.lingeringStatuses.push({id:'guardian',type:'victory-road-guardian-angel',targetPlayerId:'b',status:'active',
   series:s.series,gym:s.gym,durationGyms:3,payload:{uses:{}}});
 const done=resolve(JSON.parse(JSON.stringify(g)));
 assert.deepEqual(done.state.lingeringStatuses.filter(row=>row.format===slice&&row.type==='victory-road-format').map(row=>row.targetPlayerId),['c']);
 assert.deepEqual(done.state.lingeringStatuses.find(row=>row.id==='guardian').payload.uses,{});
 const undo=require('../referee-resolution-undo'),d=done.undoFoundation.decisions.at(-1);
 assert.equal(undo.reason(done,d),'');undo.reverse(done,d);
 assert.deepEqual(done.state.lingeringStatuses,s.lingeringStatuses);
});

const statuses=g=>g.state.lingeringStatuses.filter(s=>s.format==='bluntmons');
test('production commits all rivals, resolves, persists, retries and undoes',()=>{const pending=production(),g=resolve(pending);assert.deepEqual(statuses(g).map(s=>s.targetPlayerId),['b','c']);const saved=JSON.parse(JSON.stringify(g)),undo=require('../referee-resolution-undo'),decision=saved.undoFoundation.decisions.at(-1);assert.equal(undo.reason(saved,decision),'');undo.reverse(saved,decision);assert.deepEqual(saved.state.lingeringStatuses,pending.state.lingeringStatuses);const e=pending.state.interactionEvents[0];assert.equal(require('../referee-resolution-command').apply(g,{activityId:e.id,promptId:'event:'+e.id,playerId:'a',expectedVersion:pending.version,requestId:'resolve-'+e.id}).duplicate,true);});
test('personal Immunity protects both slots only for its Trainer',()=>{assert.deepEqual(statuses(resolve(respond(production(),'Immunity'))).map(s=>s.targetPlayerId),['c']);});
test('Teleport delays only its Trainer with no new responses on return',()=>{let g=resolve(respond(production(),'Teleport'));assert.deepEqual(statuses(g).map(s=>s.targetPlayerId),['c']);g.state.gym=2;g.state.phaseState['Kanto:G2']={currentPhase:'battle-results',flowState:'victoryRoad'};require('../victory-road-hostile-response').settleDelayed(g,g.state.delayedEffects[0],{log:[]},'return');assert.equal(g.state.interactionEvents.find(e=>e.status==='open').payload.responsesAllowed,false);g=resolve(g,'return');assert.equal(statuses(g).find(s=>s.targetPlayerId==='b').gym,2);assert.equal(statuses(g).length,2);});
test('Witness protects Trainer before Guardian is consumed; other rivals still affected',()=>{let g=production();g.state.seriesOrder=['Johto','Kanto'];g.state.lingeringStatuses.push({id:'w',type:'victory-road-witness-protection',status:'active',targetPlayerId:'b',series:'Johto',gym:9,payload:{startsAfterGyms:1}},{id:'g',type:'victory-road-guardian-angel',status:'active',targetPlayerId:'b',series:'Johto',gym:9,payload:{uses:{}}});g=resolve(g);assert.deepEqual(statuses(g).map(s=>s.targetPlayerId),['c']);assert.deepEqual(g.state.lingeringStatuses.find(s=>s.id==='g').payload.uses,{});});
test('forged claim cannot change opponents or bypass response window',()=>{const g=require('./pandaemonium-test-fixture').fixture('format',3,'bluntmons'),before=structuredClone(g);for(const [user,choices] of [['b',[]],['a',[{playerId:'b'}]]]){const r=require('../victory-road-rewards').execute(g,user,{command:'claim',playerId:'a',rollId:g.victoryRoad.rolls[0].id,choices,requestId:'forged',expectedVersion:g.version},'now');assert.equal(r.ok,false);}assert.deepEqual(g,before);});

test('Guardian prevents one whole Trainer portion without affecting other rivals',()=>{let g=production();g.state.seriesOrder=['Johto','Kanto'];g.state.lingeringStatuses.push({id:'g',type:'victory-road-guardian-angel',status:'active',targetPlayerId:'b',series:'Johto',gym:9,payload:{uses:{}}});g=require('./choose-defensive-resource')(resolve(g));assert.deepEqual(statuses(g).map(s=>s.targetPlayerId),['c']);assert.equal(Object.keys(g.state.lingeringStatuses.find(s=>s.id==='g').payload.uses).length,1);});
test('multi-Trainer Bluntmons cannot be redirected by Smokescreen',()=>{const g=production(),e=g.state.interactionEvents[0];assert.throws(()=>require('../referee-smokescreen').validate(g.state,e,{playerId:'b',respondingToPromptId:'event:'+e.id}),/exactly one target/);});
test('snapshot protection permits only the saved decision status IDs during undo',()=>{const g=resolve(production()),training=require('../victory-road-training'),next={...g.state,lingeringStatuses:[]};assert.match(training.snapshotConflict(g,next),/authoritative/);const ids=statuses(g).map(s=>s.id);assert.equal(training.snapshotConflict(g,next,{restrictionOrderUndoIds:ids}),'');assert.match(training.snapshotConflict(g,next,{restrictionOrderUndoIds:ids.slice(0,1)}),/authoritative/);});

for(const slice of ['bluntmons','monotype','type-clause'])for(const delayed of [false,true])for(const protect of [false,true])test('Shared Format Presence owner flow '+slice+' '+delayed+' '+protect,()=>{
 let g=production(slice);if(delayed){g=resolve(respond(g,'Teleport'));g.state.gym=2;g.state.phaseState['Kanto:G2']={currentPhase:'battle-results',flowState:'victoryRoad'};require('../victory-road-hostile-response').settleDelayed(g,g.state.delayedEffects[0],{log:[]},'return');}
 Object.assign(g.state.players[1],{trainerClass:'Ace Trainer',trainerClassInstanceId:'ace'});g.state.classStateByPlayerId={b:{className:'Ace Trainer',instanceId:'ace',presence:2,presenceGymKey:'Kanto:G'+g.state.gym}};
 const staged=resolve(g,'presence'),e=staged.state.interactionEvents.find(e=>e.payload.presencePending);assert.ok(e);assert.deepEqual(staged.state.lingeringStatuses,g.state.lingeringStatuses);const api=require('../class-presence-choice'),body={playerId:'b',activityId:e.id,protect,requestId:'presence',expectedVersion:staged.version};assert.equal(api.execute(staged,'host',body).status,403);const r=api.execute(JSON.parse(JSON.stringify(staged)),'b',body);assert.equal(r.ok,true,r.error);assert.equal(api.execute(r.game,'b',body).duplicate,true);assert.equal(r.game.state.classStateByPlayerId.b.presence,protect?1:2);assert.equal(r.game.state.lingeringStatuses.some(s=>s.format===slice&&s.targetPlayerId==='b'),!protect);assert.ok(r.game.state.lingeringStatuses.some(s=>s.format===slice&&s.targetPlayerId==='c'));
 const u=require('../referee-resolution-undo'),d=r.game.undoFoundation.decisions.at(-1);assert.equal(u.reason(r.game,d),'');u.reverse(r.game,d);assert.deepEqual(r.game.state.lingeringStatuses,staged.state.lingeringStatuses);assert.equal(r.game.state.classStateByPlayerId.b.presence,2);
});
for(const slice of ['bluntmons','monotype','type-clause'])test(slice+' pays Insurance Fraud at Gym entry only for unprotected rivals',()=>{
  const pending=production(slice);
  for(const p of pending.state.players)Object.assign(p,{balance:2000,perks:['Insurance Fraud']});
  const before=resolve(respond(pending,'Immunity'));
  assert.deepEqual(before.state.players.map(p=>p.balance),[2000,2000,2000]);
  before.state.phaseState['Kanto:G1'].currentPhase='shop';
  const next=structuredClone(before),patch={};
  next.state.gym++;
  next.state.phaseState['Kanto:G2']={currentPhase:'start',flowState:'preGym'};
  const insurance=require('../insurance-fraud');
  insurance.activateScheduledEffects(before.state,next.state,patch,'entry');
  insurance.activateScheduledEffects(before.state,next.state,patch,'retry');
  assert.deepEqual(next.state.players.map(p=>p.balance),[2000,2000,5000]);
  assert.equal(patch.cash.length,1);
  const saved=JSON.parse(JSON.stringify(next)),undo=require('../referee-boundary-undo');
  const decision=undo.capture(before,saved,{id:'advance',type:'phase-advance'},patch);
  assert.equal(undo.reason(saved,decision),'');
  undo.reverse(saved,decision,'undo');
  assert.deepEqual(saved.state.players.map(p=>p.balance),[2000,2000,2000]);
});
