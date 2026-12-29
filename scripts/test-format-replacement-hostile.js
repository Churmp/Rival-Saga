'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{accepted,cmd}=require('./format-collection-test-fixture'),now='2026-11-30T19:00:00Z';
function pending(slice='bluntmons'){const g=accepted(slice,state=>{if(slice==='bluntmons')return;const names=slice==='monotype'?['Charizard','Gyarados','Salamence','Pikachu','Abra','Machop']:['Charizard','Pikachu','Gastly','Squirtle','Abra','Machop'];state.players.forEach(p=>p.badgePoints=100);state.pokemonRecords=state.players.flatMap(p=>names.map((name,i)=>({id:p.id+'-'+i,name,trainerId:p.id,status:'Active',rosterType:'Active'})));}),r=require('../format-replacement-collection').execute(g,'a',cmd(g),now);assert.equal(r.ok,true,r.reason);r.game.state.interactionEvents.sort((a,b)=>Number(b.sourceType==='victory-road-hostile')-Number(a.sourceType==='victory-road-hostile'));return r.game;}
function resolve(g){g=require('./referee-response-fixture').passAll(g);const e=g.state.interactionEvents[0],r=require('../referee-resolution-command').apply(g,{activityId:e.id,promptId:'event:'+e.id,playerId:'a',requestId:'resolve-'+e.id,expectedVersion:g.version},now);assert.equal(r.ok,true,r.error);return r.game;}

for(const slice of ['bluntmons','monotype','type-clause'])test('Youngster skips the sole leader before Guardian Angel on '+slice,()=>{
 const g=pending(slice),s=g.state;
 Object.assign(s.players.find(p=>p.id==='a'),{trainerClass:'Youngster',trainerClassInstanceId:'young'});
 (s.classStateByPlayerId||={}).a={className:'Youngster',instanceId:'young'};
 for(const player of s.players)player.seriesPerformance=[{label:s.series,sagaPoints:player.id==='b'?8:1}];
 s.lingeringStatuses.push({id:'guardian',type:'victory-road-guardian-angel',targetPlayerId:'b',status:'active',
   series:s.series,gym:s.gym,durationGyms:3,payload:{uses:{}}});
 const done=resolve(JSON.parse(JSON.stringify(g)));
 assert.deepEqual(done.state.lingeringStatuses.filter(row=>row.format===slice&&row.sourceEffectId===g.state.interactionEvents[0].id).map(row=>row.targetPlayerId),['c']);
 assert.deepEqual(done.state.lingeringStatuses.find(row=>row.id==='guardian').payload.uses,{});
 const undo=require('../referee-resolution-undo'),d=done.undoFoundation.decisions.at(-1);
 assert.equal(undo.reason(done,d),'');undo.reverse(done,d);
 assert.deepEqual(done.state.lingeringStatuses,s.lingeringStatuses);
});

test('Witness protection precedes Guardian Angel and resolution undo restores consumed protection',()=>{
 const g=pending();
 for(const [id,type,targetPlayerId] of [['w','victory-road-witness-protection','b'],['gb','victory-road-guardian-angel','b'],['gc','victory-road-guardian-angel','c']])g.state.lingeringStatuses.push({id,type,targetPlayerId,status:'active',series:'Kanto',gym:1,durationGyms:3,payload:{}});
 const done=require('./choose-defensive-resource')(resolve(g)),statuses=done.state.lingeringStatuses;
 assert.equal(statuses.some(s=>s.sourceType==='format-replacement'),false);
 assert.equal(statuses.find(s=>s.id==='gb').payload.uses,undefined);
 assert.ok(statuses.find(s=>s.id==='gc').payload.uses);
 const undo=require('../referee-resolution-undo'),decision=done.undoFoundation.decisions.at(-1);
 assert.equal(undo.reason(done,decision),'');undo.reverse(done,decision);
 assert.deepEqual(done.state.lingeringStatuses,g.state.lingeringStatuses);
});

test('Smokescreen rejects group constraints and recognizes a single Trainer constraint',()=>{
 const smokescreen=require('../referee-smokescreen');
 for(const slice of ['monotype','type-clause']){
  const g=pending(slice),event=g.state.interactionEvents[0],response={playerId:'b',respondingToPromptId:'event:'+event.id};
  assert.throws(()=>smokescreen.validate(g.state,event,response),/exactly one target/);
  event.payload.rewardCommitment.choices=[{playerId:'b'}];event.payload.targetPlayerId='b';
  assert.equal(smokescreen.validate(g.state,event,response).length,g.state.players.length);
 }
});
test('hostile replacement resolves through Referee without changing the original reward ledger; correction restores response stage',()=>{
 const g=pending(),original=structuredClone(g.victoryRoad),done=resolve(g);assert.deepEqual(done.victoryRoad,original);assert.equal(done.formatReplacementLedger.records[0].status,'completed');
 const statuses=done.state.lingeringStatuses.filter(s=>s.sourceType==='format-replacement');assert.deepEqual(statuses.map(s=>s.targetPlayerId),['b','c']);assert.ok(statuses.every(s=>s.payload.coveredGym===2&&s.durationGyms===1));
 const saved=JSON.parse(JSON.stringify(done)),undo=require('../referee-resolution-undo'),decision=saved.undoFoundation.decisions.at(-1);assert.equal(undo.reason(saved,decision),'');undo.reverse(saved,decision);assert.equal(saved.formatReplacementLedger.records[0].status,'responding');assert.deepEqual(saved.victoryRoad,original);
});

for(const slice of ['monotype','type-clause'])test(slice+' uses Trainer responses and the covered Gym',()=>{
 const done=resolve(pending(slice));assert.equal(done.formatReplacementLedger.records[0].status,'completed');assert.deepEqual(done.state.lingeringStatuses.filter(s=>s.sourceType==='format-replacement').map(s=>s.format),[slice,slice]);
});
function respond(g,name){
 g.state.players.find(p=>p.id==='b').inventory.push({id:'reply',name,type:'TOKEN',tokenDefinitionId:name.toLowerCase()});
 const P=require('../referee-priority');
 for(let i=0;i<8;i++){const e=g.state.interactionEvents[0],step=P.currentInteractionPromptStep(e),priority=P.ensureInteractionPromptPriority(e,step,g.state);
  if(priority.currentPriorityPlayerId==='b'){const r=require('../referee-response-command').apply(g,{activityId:e.id,promptId:step.id,playerId:'b',inventoryRecordId:'reply',requestId:'reply',expectedVersion:g.version});assert.equal(r.ok,true,r.error);g=require('./referee-response-fixture').passAll(r.game);const current=P.currentInteractionPromptStep(g.state.interactionEvents[0]);const done=require('../referee-response-resolution').apply(g,{activityId:e.id,promptId:current.id,playerId:'b',requestId:'respond',expectedVersion:g.version},now);assert.equal(done.ok,true,done.error);return done.game;}
  const r=require('../referee-pass-command').apply(g,{activityId:e.id,promptId:step.id,playerId:priority.currentPriorityPlayerId,requestId:'pass-'+g.version,expectedVersion:g.version});assert.equal(r.ok,true,r.error);g=r.game;
 }throw Error('No response turn');
}
for(const slice of ['bluntmons','monotype','type-clause'])test(slice+' personal Immunity spares only its Trainer',()=>{
 const g=resolve(respond(pending(slice),'Immunity'));assert.deepEqual(g.state.lingeringStatuses.filter(s=>s.sourceType==='format-replacement').map(s=>s.targetPlayerId),['c']);
});
for(const slice of ['bluntmons','monotype','type-clause'])test(slice+' Teleport returns only the delayed Trainer portion with a fresh current-Gym duration and no response window',()=>{
 let g=resolve(respond(pending(slice),'Teleport'));assert.deepEqual(g.state.lingeringStatuses.filter(s=>s.sourceType==='format-replacement').map(s=>s.targetPlayerId),['c']);
 g.state.gym=3;g.state.phaseState['Kanto:G3']={currentPhase:'battle',battlePhase:{substep:'teamPreparation'}};
 const delayed=g.state.delayedEffects.find(d=>d.rewardPortion);require('../victory-road-hostile-response').settleDelayed(g,delayed,{log:[]},now);
 g.state.interactionEvents.sort((a,b)=>Number(b.status==='open')-Number(a.status==='open'));assert.equal(g.state.interactionEvents[0].payload.responsesAllowed,false);g=resolve(g);
 assert.equal(g.state.lingeringStatuses.find(s=>s.sourceType==='format-replacement'&&s.targetPlayerId==='b').payload.coveredGym,3);
});
for(const slice of ['bluntmons','monotype','type-clause'])test(slice+' replacement pays Insurance Fraud in each affected Trainer’s covered Gym',()=>{
  const initial=pending(slice);
  for(const p of initial.state.players)Object.assign(p,{balance:2000,perks:['Insurance Fraud']});
  let game=resolve(respond(initial,'Teleport'));
  assert.deepEqual(game.state.players.map(p=>p.balance),[2000,2000,5000]);
  game.state.gym=3;
  game.state.phaseState['Kanto:G3']={currentPhase:'battle',battlePhase:{substep:'teamPreparation'}};
  const delayed=game.state.delayedEffects.find(d=>d.rewardPortion);
  require('../victory-road-hostile-response').settleDelayed(game,delayed,{log:[]},now);
  game.state.interactionEvents.sort((a,b)=>Number(b.status==='open')-Number(a.status==='open'));
  game=JSON.parse(JSON.stringify(resolve(game)));
  assert.deepEqual(game.state.players.map(p=>p.balance),[2000,5000,5000]);
  const undo=require('../referee-resolution-undo'),decision=game.undoFoundation.decisions.at(-1);
  assert.equal(undo.reason(game,decision),'');
  undo.reverse(game,decision);
  assert.deepEqual(game.state.players.map(p=>p.balance),[2000,2000,5000]);
});
