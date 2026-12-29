'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const redirect=require('./rookie-reward-fixture');
const {passAll}=require('./referee-response-fixture');
test('Teleported Catch Juggle uses the original Action acquisition window for replacements',()=>{
  const g=redirect.juggleDeclaration('catch-juggle'),event=g.state.interactionEvents[0];
  g.state.players[1].inventory.push({id:'delay',name:'Teleport',tokenDefinitionId:'teleport',type:'TOKEN'});
  const input={activityId:event.id,promptId:'event:'+event.id,playerId:'b',requestId:'delay',expectedVersion:g.version,inventoryRecordId:'delay'};
  const response=require('../referee-response-command').apply(g,input,'now');
  assert.ok(response.ok,response.error);
  const pending=passAll(response.game);
  const result=require('../referee-response-resolution').apply(pending,{activityId:event.id,promptId:response.response.promptStepId,
    playerId:'b',requestId:'delay-result',expectedVersion:pending.version},'later');
  assert.ok(result.ok,result.error);
  const next=JSON.parse(JSON.stringify(result.game)),s=next.state;
  s.gym=4;
  s.phaseState['Kanto:G4']={currentPhase:'action',flowState:'action'};
  s.rosterAcquisitions.push({playerId:'c',pokemonId:'p3',series:s.series,gym:4,phase:'action'});
  require('../referee-teleport').settle(next,require('../referee-lifecycle').settle(s,'boundary'),'return');
  const returned=s.interactionEvents.find(e=>e.payload.teleportReturn);
  assert.deepEqual(require('../class-juggle').redirectTargets(next,returned).map(p=>p.id),['p2']);
});
for(const ability of ['catch-juggle','roster-juggle'])test(ability+' redirects one eligible rival, keeps original pair and restores on undo',()=>{
  const g=redirect.juggleDeclaration(ability),event=g.state.interactionEvents[0];
  const offer=require('../class-rookie-response').offer(g,event,'b');
  assert.deepEqual(offer.options.map(t=>[t.originalId,t.id]),ability==='catch-juggle'?[['p0','p2']]:[['p0','p2'],['p1','p3']]);
  const changed=redirect(g,'p0','p2',['p1','p3','p4']);
  assert.deepEqual(changed.state.interactionEvents[0].payload.targetPokemonIds,['p0','p1']);
  const ready=passAll(changed);
  const result=require('../referee-resolution-command').apply(ready,{activityId:event.id,promptId:'event:'+event.id,playerId:'a',
    requestId:'resolve',expectedVersion:ready.version},'later');
  assert.ok(result.ok,result.error);
  const done=result.game;
  assert.deepEqual(done.state.pokemonRecords.slice(0,3).map(p=>p.trainerId),['b','b','c']);
  const undo=require('../referee-resolution-undo'),decision=done.undoFoundation.decisions.at(-1);
  assert.equal(undo.reason(done,decision),'');
  undo.reverse(done,decision);
  assert.deepEqual(done.state.pokemonRecords,ready.state.pokemonRecords);
  assert.deepEqual(done.state.players.map(p=>p.balance),ready.state.players.map(p=>p.balance));
});
