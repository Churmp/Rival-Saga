'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const bully=require('../class-bully'),fixture=require('./class-d-payout-fixture');
const api=require('../gym-payment-commands'),gymKey=fixture.gymKey;
test('the secondary Rival opening wait clears for other viewers without sharing the private decision',()=>{
  const g=fixture.fixture(),s=g.state;
  const record=require('./double-major-test-fixture')(s,'third','Rival');
  s.currentPhase='start';s.phaseState[gymKey].currentPhase='start';
  s.openingFlow={gymKey,stage:'gym-start'};
  const view=()=>require('../modifier-double-major').view(g,['ninja']).byPlayerId.third;
  assert.equal(view().bullyPending,true);
  record.bully={gymKey,targetId:'ninja',id:'private-decision'};
  assert.equal(view().bullyPending,false);
  assert.equal(view().bully,undefined);
});
test('a shared Restrict excludes the Rival only, credits the other recipient, and reverses',()=>{
  const g=require('./class-compensation-fixture').fixture();
  mark(g,'b','a');require('./rival-infamy-fixture')(g);
  g.state.pokemonRecords[1].trainerId='c';
  const ready=require('./referee-response-fixture').passAll(g);
  const r=require('../referee-resolution-command').apply(ready,{requestId:'resolve',activityId:'root',promptId:'event:root',playerId:'a',expectedVersion:ready.version},'2026-12-20T12:00:00Z');
  assert.ok(r.ok,r.error);
  const saved=JSON.parse(JSON.stringify(r.game)),s=saved.state;
  const restriction=s.lingeringStatuses.find(status=>status.type==='restrict');
  assert.ok(restriction.excludedRosterInstanceIds.includes('one'));
  assert.deepEqual(s.classStateByPlayerId.a.infamy.credited,['c']);
  const d=saved.undoFoundation.decisions.at(-1),undo=require('../referee-resolution-undo');
  assert.equal(undo.reason(saved,d),'');undo.reverse(saved,d);
  assert.deepEqual(saved.state.classStateByPlayerId,ready.state.classStateByPlayerId);
});
test('Bully cannot be reassigned by a legacy save or applied while frozen',()=>{
  const g=require('./rookie-interference-fixture')(),record=mark(g,'b','a');
  const forged=structuredClone(g.state);forged.classStateByPlayerId.b.bully.targetId='c';
  assert.match(require('../rebrand-save-guard').snapshotConflict(g,forged),/Bully/);
  record.frozenAbilities=[{instanceId:record.instanceId,abilityId:'rival.bully'}];
  assert.equal(bully.blocks(g.state,'a','b'),false);
});
function mark(g,id,targetId,secondary=false){
  const record=secondary?require('./double-major-test-fixture')(g.state,id,'Rival'):
    require('./rival-infamy-fixture')(g,id).state.classStateByPlayerId[id];
  record.bully={id:'pick',gymKey:g.state.series+':G'+g.state.gym,targetId};
  return record;
}
for(const secondary of [false,true])test('Bully protects against the chosen source only, including benefits, until Gym end '+secondary,()=>{
  const g=require('./rookie-interference-fixture')(),s=g.state;
  mark(g,'b','a',secondary);
  const c=require('../token-control-controller');
  for(const tokenId of ['common-candy','rare-candy','substitute','silencing-curse']){
    const input={actorPlayerId:'a',targetPokemonId:'abra',tokenId,isVirtualActivation:true};
    assert.match(c.validateDeclaration(s,input).reason,/Bully/);
    assert.equal(require('../class-rookie-interference').declarationReason(s,{...input,actorPlayerId:'c'}),'');
  }
  const threats=[{trainerId:'b',pokemonId:'abra'},{trainerId:'c'}];
  const defense=effectType=>require('../universal-defense').resolve(s,{threats,effect:{effectType,sourcePlayerId:'a',sourceEffectId:'hostile'}});
  assert.deepEqual(defense('restrict').remaining,[threats[1]]);
  assert.deepEqual(defense('purge-curse').remaining,threats);
  assert.equal(bully.blocks(s,'a','b'),true);
  s.phaseState['Kanto:G1']={flowState:'endGym'};
  assert.equal(bully.blocks(s,'a','b'),false);
  s.gym++;assert.equal(bully.blocks(s,'a','b'),false);
});
for(const [id,targetId,start,current,max] of [['aroma','third',5,5,5],['aroma','third',0,1,5],['aroma','ninja',2,1,5],['ninja','third',5,6,6]])
test('Bully pays after losses and corrects exactly '+[id,targetId,start].join(' '),()=>{
  const g=fixture.fixture(),s=g.state;
  g.members=[{userId:'host',role:'owner'}];
  s.players[0].trainerClass=s.classStateByPlayerId.ninja.className='Juggler';
  s.players[1].trainerClass=s.classStateByPlayerId.aroma.className='Ranger';
  const record=mark(g,id,targetId);
  if(start)record.infamy={current:start,max:5,credited:[targetId],gymKey,notorious:false};
  const before=structuredClone(s.classStateByPlayerId);
  const c={command:'pay',requestId:'pay',expectedVersion:g.version,gymKey};
  const r=api.execute(g,'host',c,'now');assert.ok(r.ok,r.reason);
  const saved=JSON.parse(JSON.stringify(r.game)),count=saved.state.classStateByPlayerId[id].infamy;
  assert.equal(count.current,current);assert.equal(count.max,max);
  assert.equal(api.execute(saved,'host',c,'later').duplicate,true);
  const back=api.execute(saved,'host',{command:'undo',paymentId:saved.gymPayments.payments[0].id,gymKey,expectedVersion:saved.version,requestId:'undo'},'later');
  assert.ok(back.ok,back.reason);assert.deepEqual(back.game.state.classStateByPlayerId,before);
});
