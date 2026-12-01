"use strict";
const test=require('node:test'), assert=require('node:assert/strict');
const {undeclaredFixture,passAll}=require('./referee-response-fixture.js');
const roots=require('../referee-resolution-command.js');
function fixture(tokenId) {
  const game=undeclaredFixture(), a=game.state.interactionEvents[0], c=game.state.tokenConsumptions[0];
  const name='Infestation';
  Object.assign(a.payload,{tokenId,tokenName:name,speciesName:'',targetPlayerId:'b',targetType:'player',targetScope:'singlePlayer',choiceKind:'perks'});
  a.targetPlayerId='b';
  Object.assign(c,{tokenDefinitionId:tokenId,tokenName:name});Object.assign(c.inventoryItem,{tokenDefinitionId:tokenId,name});
  return game;
}
test('Infestation is enabled with its authoritative Route settlement path',()=>{
 const contract=require('../token-effect-contract');
 assert.equal(contract.activationUsabilityFor(contract.definitions.infestation).ok,true);
});
test('Infestation root undo waits for a later Route trigger to be undone',()=>{
 const game=passAll(fixture('infestation'));
 const result=roots.apply(game,{requestId:'root',activityId:'root',promptId:'event:root',playerId:'a',expectedVersion:game.version});
 assert.equal(result.ok,true,result.error);
 const next=result.game,decision=next.undoFoundation.decisions.at(-1),status=next.state.lingeringStatuses[0];
 require('../infestation-runtime').trigger(next.state,{statusId:status.id,resultId:'later-roll',playerId:'b',category:'item'},'later');
 assert.ok(require('../referee-resolution-undo').reason(next,decision));
});
for(const id of ['infestation']) {
 test(id+' server resolution, retry, save guard, undo and persistence beyond Gym end',()=>{
  const initial=fixture(id), before=structuredClone(initial.state.players);
  const game=passAll(initial), body={requestId:id,activityId:'root',promptId:'event:root',playerId:'a',expectedVersion:game.version};
  const result=roots.apply(game,body);assert.equal(result.ok,true,result.error);
  const next=JSON.parse(JSON.stringify(result.game));
  assert.deepEqual(next.state.players,before);
  assert.equal(next.state.lingeringStatuses.length,1);assert.equal(next.state.lingeringStatuses[0].targetPlayerId,'b');
  assert.equal(roots.apply(next,body).duplicate,true);
  const forged=structuredClone(next.state);forged.lingeringStatuses=[];
  assert.ok(require('../referee-legacy-authority.js').snapshotConflict(next,forged));
  const undone=structuredClone(next),undo=require('../referee-resolution-undo.js'),decision=undone.undoFoundation.decisions.at(-1);
  assert.equal(undo.reason(undone,decision),'');undo.reverse(undone,decision);assert.equal(undone.state.lingeringStatuses.length,0);
  next.state.phaseState['Kanto:G1']={currentPhase:'shop',flowState:'endGym'};
  assert.equal(require('../referee-lifecycle.js').settle(next.state).statuses.length,0);
  assert.equal(require('../infestation-runtime').active(next.state,'b').length,1);
 });
 test(id+' Smokescreen reroutes the Trainer before the root applies',t=>{
  t.mock.method(require('node:crypto'),'randomInt',()=>0);
  let game=fixture(id);game.state.players[1].inventory.push({id:'smoke',name:'Smokescreen',type:'TOKEN',tokenDefinitionId:'smokescreen'});
  let result=require('../referee-response-command.js').apply(game,{requestId:'smoke',activityId:'root',promptId:'event:root',playerId:'b',inventoryRecordId:'smoke',expectedVersion:game.version});
  assert.equal(result.ok,true,result.error);game=passAll(result.game);
  const step=require('../referee-priority.js').currentInteractionPromptStep(game.state.interactionEvents[0]);
  result=require('../referee-response-resolution.js').apply(game,{requestId:'redirect',activityId:'root',promptId:step.id,playerId:'b',expectedVersion:game.version});
  assert.equal(result.ok,true,result.error);game=passAll(result.game);
  result=roots.apply(game,{requestId:'root',activityId:'root',promptId:'event:root',playerId:'a',expectedVersion:game.version});
  assert.equal(result.ok,true,result.error);assert.equal(result.game.state.lingeringStatuses[0].targetPlayerId,'a');
 });
}

for(const id of ['infestation']) test(id+' rejects wrong resolver, stale version and ambiguous target atomically',()=>{
 const game=passAll(fixture(id)),body={requestId:'bad',activityId:'root',promptId:'event:root',playerId:'a',expectedVersion:game.version};
 for(const change of [{playerId:'b'},{expectedVersion:0}]) {const before=structuredClone(game);assert.equal(roots.apply(game,{...body,...change}).ok,false);assert.deepEqual(game,before);}
 game.state.players.push(structuredClone(game.state.players[1]));const before=structuredClone(game);
 assert.equal(roots.apply(game,body).ok,false);assert.deepEqual(game,before);
});

for(const id of ['infestation']) for(const responseId of ['immunity','teleport']) test(id+' supports '+responseId+' without applying the status',()=>{
 let game=fixture(id);
 if(responseId==='teleport') game.state.players[1].inventory.push({id:'item-teleport',name:'Teleport',type:'TOKEN',tokenDefinitionId:'teleport'});
 let result=require('../referee-response-command.js').apply(game,{requestId:'response',activityId:'root',promptId:'event:root',playerId:'b',inventoryRecordId:'item-'+responseId,expectedVersion:game.version});
 assert.equal(result.ok,true,result.error);game=passAll(result.game);
 const step=require('../referee-priority.js').currentInteractionPromptStep(game.state.interactionEvents[0]);
 result=require('../referee-response-resolution.js').apply(game,{requestId:'resolve-response',activityId:'root',promptId:step.id,playerId:'b',expectedVersion:game.version});
 assert.equal(result.ok,true,result.error);game=result.game;
 if(responseId==='immunity') assert.equal(game.state.interactionEvents[0].resolution,'negated');
 assert.equal(game.state.lingeringStatuses.length,0);
 if(responseId==='teleport') assert.equal(game.state.delayedEffects.length,1);
});

test('Infestation undo ignores only retained Route bookkeeping, not surviving gameplay',()=>{
 const game=passAll(fixture('infestation'));
 game.state.v2={routeEncounterBySeriesId:{Kanto:{revision:0,counters:{result:0},results:[]}}};
 const result=roots.apply(game,{requestId:'undo-boundary',activityId:'root',promptId:'event:root',playerId:'a',expectedVersion:game.version});
 assert.equal(result.ok,true,result.error);
 const next=result.game,decision=next.undoFoundation.decisions.at(-1),undo=require('../referee-resolution-undo');
 next.state.v2.routeEncounterBySeriesId.Kanto.revision=3;next.state.v2.routeEncounterBySeriesId.Kanto.counters.result=1;
 next.state.v2.actionPhaseBySeriesId={};next.state.v2.routeEffectOperationsBySeriesId={Kanto:[]};
 assert.equal(undo.reason(next,decision),'');
 for(const mutate of [g=>g.state.players[0].balance=99,g=>g.state.v2.routeEncounterBySeriesId.Kanto.results.push({id:'surviving'}),g=>g.state.v2.routeEffectOperationsBySeriesId.Kanto.push({id:'live-operation'})]){
  const changed=structuredClone(next);mutate(changed);assert.ok(undo.reason(changed,decision));
 }
});
