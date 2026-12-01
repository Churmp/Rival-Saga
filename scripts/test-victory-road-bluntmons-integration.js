'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const passAll=require('./referee-response-fixture').passAll;
function production(){const g=require('./pandaemonium-test-fixture').fixture('format',3,'bluntmons');const r=require('../victory-road-rewards').execute(g,'a',{command:'claim',playerId:'a',rollId:g.victoryRoad.rolls[0].id,choices:[],requestId:'claim',expectedVersion:g.version},'now');assert.equal(r.ok,true,r.reason);return r.game;}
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



const statuses=g=>g.state.lingeringStatuses.filter(s=>s.format==='bluntmons');
test('production commits all rivals, resolves, persists, retries and undoes',()=>{const pending=production(),g=resolve(pending);assert.deepEqual(statuses(g).map(s=>s.targetPlayerId),['b','c']);const saved=JSON.parse(JSON.stringify(g)),undo=require('../referee-resolution-undo'),decision=saved.undoFoundation.decisions.at(-1);assert.equal(undo.reason(saved,decision),'');undo.reverse(saved,decision);assert.deepEqual(saved.state.lingeringStatuses,pending.state.lingeringStatuses);const e=pending.state.interactionEvents[0];assert.equal(require('../referee-resolution-command').apply(g,{activityId:e.id,promptId:'event:'+e.id,playerId:'a',expectedVersion:pending.version,requestId:'resolve-'+e.id}).duplicate,true);});
test('personal Immunity protects both slots only for its Trainer',()=>{assert.deepEqual(statuses(resolve(respond(production(),'Immunity'))).map(s=>s.targetPlayerId),['c']);});
test('Teleport delays only its Trainer with no new responses on return',()=>{let g=resolve(respond(production(),'Teleport'));assert.deepEqual(statuses(g).map(s=>s.targetPlayerId),['c']);g.state.gym=2;g.state.phaseState['Kanto:G2']={currentPhase:'battle-results',flowState:'victoryRoad'};require('../victory-road-hostile-response').settleDelayed(g,g.state.delayedEffects[0],{log:[]},'return');assert.equal(g.state.interactionEvents.find(e=>e.status==='open').payload.responsesAllowed,false);g=resolve(g,'return');assert.equal(statuses(g).find(s=>s.targetPlayerId==='b').gym,2);assert.equal(statuses(g).length,2);});
test('Witness protects Trainer before Guardian is consumed; other rivals still affected',()=>{let g=production();g.state.seriesOrder=['Johto','Kanto'];g.state.lingeringStatuses.push({id:'w',type:'victory-road-witness-protection',status:'active',targetPlayerId:'b',series:'Johto',gym:9,payload:{startsAfterGyms:1}},{id:'g',type:'victory-road-guardian-angel',status:'active',targetPlayerId:'b',series:'Johto',gym:9,payload:{uses:{}}});g=resolve(g);assert.deepEqual(statuses(g).map(s=>s.targetPlayerId),['c']);assert.deepEqual(g.state.lingeringStatuses.find(s=>s.id==='g').payload.uses,{});});
test('forged claim cannot change opponents or bypass response window',()=>{const g=require('./pandaemonium-test-fixture').fixture('format',3,'bluntmons'),before=structuredClone(g);for(const [user,choices] of [['b',[]],['a',[{playerId:'b'}]]]){const r=require('../victory-road-rewards').execute(g,user,{command:'claim',playerId:'a',rollId:g.victoryRoad.rolls[0].id,choices,requestId:'forged',expectedVersion:g.version},'now');assert.equal(r.ok,false);}assert.deepEqual(g,before);});

test('Guardian prevents one whole Trainer portion without affecting other rivals',()=>{let g=production();g.state.seriesOrder=['Johto','Kanto'];g.state.lingeringStatuses.push({id:'g',type:'victory-road-guardian-angel',status:'active',targetPlayerId:'b',series:'Johto',gym:9,payload:{uses:{}}});g=resolve(g);assert.deepEqual(statuses(g).map(s=>s.targetPlayerId),['c']);assert.equal(Object.keys(g.state.lingeringStatuses.find(s=>s.id==='g').payload.uses).length,1);});
test('multi-Trainer Bluntmons cannot be redirected by Smokescreen',()=>{const g=production(),e=g.state.interactionEvents[0];assert.throws(()=>require('../referee-smokescreen').validate(g.state,e,{playerId:'b',respondingToPromptId:'event:'+e.id}),/exactly one target/);});
test('snapshot protection permits only the saved decision status IDs during undo',()=>{const g=resolve(production()),training=require('../victory-road-training'),next={...g.state,lingeringStatuses:[]};assert.match(training.snapshotConflict(g,next),/authoritative/);const ids=statuses(g).map(s=>s.id);assert.equal(training.snapshotConflict(g,next,{restrictionOrderUndoIds:ids}),'');assert.match(training.snapshotConflict(g,next,{restrictionOrderUndoIds:ids.slice(0,1)}),/authoritative/);});
