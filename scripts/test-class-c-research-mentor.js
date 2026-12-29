'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {schedule}=require('../class-research-mentor');
const {createEngine}=require('../perk-acquisition');
const secondary=require('./double-major-test-fixture');
const definitions=['C','B','A'].flatMap(tier=>Array.from({length:12},(_,i)=>({id:`${tier}-${i}`,name:`${tier} Perk ${i}`,tier,isConsumable:false})));
function fixture(points=14,anchor=8){
  return {series:'Kanto',gym:3,players:[{id:'p',trainerClass:'Professor',sagaPoints:points,perks:[]}],
    perkSystem:{highestThresholdAwardedByPlayerId:{p:anchor}}};
}
function engine(defs=definitions){let id=0;return createEngine(defs,()=>0,()=>`c-test-${++id}`);}
const award=(e,state)=>e.transact(state,{command:'award-earned',playerId:'p'},'now').state;
test('Research Mentor anchors to the last award across entry and loss',()=>{
  const state=fixture();
  assert.equal(schedule(state,'p').next,14);
  state.players[0].trainerClass='';
  assert.equal(schedule(state,'p').next,16);
  state.perkSystem.highestThresholdAwardedByPlayerId.p=14;
  assert.equal(schedule(state,'p').next,22);
  state.players[0].trainerClass='Professor';
  assert.equal(schedule(state,'p').next,20);
});
test('copied Professor uses shared expiry and suppression access',()=>{
  const state=fixture();state.players[0].trainerClass='Youngster';
  secondary(state,'p','Professor');
  assert.equal(schedule(state,'p').interval,6);
  state.modifierInstances[0].suppressed=true;
  assert.equal(schedule(state,'p').interval,8);
  state.modifierInstances[0].suppressed=false;
  state.gym=4;
  assert.equal(schedule(state,'p').interval,8);
});
test('Classless Gym suppresses Research Mentor without discarding the anchor',()=>{
  const state=fixture();
  state.modifierInstances=[{id:'classless',modifierId:'classless-gym',gymKey:'Kanto:G3',status:'active'}];
  assert.equal(schedule(state,'p').next,16);
  state.openingClassPresenceExemptions={classless:['p']};
  assert.equal(schedule(state,'p').next,14);
});
test('earned offers retain non-aligned thresholds and saved results through reload and retry',()=>{
  const e=engine(),original=fixture(27),state=award(e,original);
  assert.equal(original.perkSystem.highestThresholdAwardedByPlayerId.p,8);
  assert.equal(state.perkSystem.highestThresholdAwardedByPlayerId.p,26);
  assert.deepEqual(state.perkSystem.pendingRolls.map(r=>r.sagaPointThreshold),[14,20,26]);
  assert.deepEqual(award(e,JSON.parse(JSON.stringify(state))),state);
  state.players[0].trainerClass='';
  const lost=award(e,state);
  assert.deepEqual(lost.perkSystem.pendingRolls,state.perkSystem.pendingRolls);
  assert.equal(schedule(lost,'p').next,34);
});
test('loss after an earned 14 awards at 22, not the absolute multiple 24',()=>{
  const e=engine(),state=award(e,fixture());state.players[0].trainerClass='';
  state.players[0].sagaPoints=21;
  assert.equal(award(e,state).perkSystem.pendingRolls.length,1);
  state.players[0].sagaPoints=22;
  const next=award(e,state);
  assert.deepEqual(next.perkSystem.pendingRolls.map(r=>r.sagaPointThreshold),[14,22]);
});
test('undeliverable offers and insufficient points do not consume a threshold',()=>{
  const empty=award(engine([]),fixture());
  assert.equal(empty.perkSystem.highestThresholdAwardedByPlayerId.p,8);
  assert.equal(empty.perkSystem.pendingRolls.length,0);
  const below=award(engine(),fixture(13));
  assert.equal(below.perkSystem.highestThresholdAwardedByPlayerId.p,8);
  assert.equal(below.perkSystem.pendingRolls.length,0);
});
test('initial Professor threshold is six and invalid history fails closed',()=>{
  assert.equal(schedule(fixture(6,0),'p').next,6);
  assert.equal(schedule(fixture(-1,0),'p').due,false);
  assert.throws(()=>schedule(fixture(14,-1),'p'),/threshold history/);
  assert.throws(()=>schedule(fixture(Infinity),'p'),/threshold history/);
  assert.throws(()=>schedule(fixture(),'missing'),/Trainer not found/);
});
