'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const redirect=require('./rookie-reward-fixture');
const {passAll}=require('./referee-response-fixture');
const rookie=require('../class-rookie-response');
test('Encore redirects only to another reported Sound user and credits their own move limit',()=>{
  const g=redirect.encoreDeclaration(),event=g.state.interactionEvents[0];
  assert.deepEqual(rookie.offer(g,event,'aroma')?.options.map(p=>p.id),['n-2']);
  const changed=redirect(g,'n-1','n-2',['n-3','a-1'],'aroma');
  const done=resolve(changed);
  assert.equal(done.encoreTrainingUses[0].earnedPokemonId,'n-2');
  assert.equal(done.state.pokemonRecords[1].effectBuffs.at(-1).pokemonRecordId,'n-2');
  assert.deepEqual(done.state.pokemonRecords[0],g.state.pokemonRecords[0]);
  correct(done,changed);
  assert.deepEqual(done.encoreTrainingUses,changed.encoreTrainingUses);
});
test('Encore rejects unfielded reports and excludes capped recipients',()=>{
  assert.throws(()=>redirect.encoreDeclaration(['a-1']),/fielded/);
  const g=redirect.encoreDeclaration(['n-2'],game=>{
    game.encoreTrainingUses=['Growl','Snarl'].map(reward=>({pokemonId:'n-1',earnedPokemonId:'n-2',earned:true,trigger:true,rewardKind:'move',reward}));
  });
  assert.equal(g.state.interactionEvents.length,0);
});
function resolve(game){
  const ready=passAll(game),event=ready.state.interactionEvents[0];
  const done=require('../referee-resolution-command').apply(ready,{activityId:event.id,promptId:'event:'+event.id,playerId:event.actorPlayerId,
    requestId:'resolve',expectedVersion:ready.version},'later');
  assert.ok(done.ok,done.error);
  return done.game;
}
function correct(done,redirected){
  const undo=require('../referee-resolution-undo'),decision=done.undoFoundation.decisions.at(-1);
  assert.equal(undo.reason(done,decision),'');
  undo.reverse(done,decision);
  assert.deepEqual(done.state.pokemonRecords,redirected.state.pokemonRecords);
}
test('Fusion Lab redirects the host while retaining the exact sacrifice and payment',()=>{
  const g=redirect.labDeclaration(),e=g.state.interactionEvents[0];
  assert.deepEqual(rookie.offer(g,e,'b')?.options.map(p=>p.id),['p2','p4','p5']);
  const changed=redirect(g,'p0','p2',['p0','p1','p3']);
  assert.equal(changed.state.interactionEvents[0].payload.hostId,'p0');
  const done=resolve(changed);
  assert.equal(done.state.pokemonRecords[0].fusionHistory,undefined);
  assert.equal(done.state.pokemonRecords[1].fusionHistory.partnerId,'p2');
  assert.equal(done.state.pokemonRecords[2].fusionHistory.partnerId,'p1');
  correct(done,changed);
  assert.equal(done.state.players[0].balance,27000);
  g.state.players[0].seriesPerformance=[{label:'Kanto',sagaPoints:10}];
  assert.equal(rookie.offer(g,e,'b'),undefined);
});
