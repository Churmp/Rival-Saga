'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const runtime = require('../provisional-declaration-runtime');

function fixture(bonuses) {
  const ids = Array.from('ABCDE');
  const state = {series:'Kanto', gym:3, currentPhase:'action',
    players:ids.map(id=>({id,perks:bonuses[id]?['Extra Action']:[]})),
    actionServiceSessions:ids.filter(id=>bonuses[id]===2).map(playerId=>({
      playerId, series:'Kanto', gym:3, locationId:'gamecorner', hunt:{status:'completed',bonusActions:1}
    }))};
  const gym = runtime.actionGymState(state,{create:true});
  gym.turnOrderPlayerIds = ids;
  gym.playerVisits = {};
  return state;
}

for (const [name,bonuses,transit,expected] of [
  ['base',{},false,'ABCDEABCDEABCDE'],
  ['two bonus rounds',{B:2,C:1,D:1},false,'ABCDEABCDEABCDEBCDB'],
  ['skip exhausted A',{B:1},true,'ABCDEABCDEBCDEB'],
  ['skip and two bonus rounds',{B:2,C:1,D:1},true,'ABCDEABCDEBCDEBCDB']
]) test('Action rotation with reload and correction · '+name,()=>{
  let state=fixture(bonuses);
  for(const [i,id] of Array.from(expected).entries()){
    const decision=runtime.actionDecisionContext(state);
    assert.equal(decision.currentPlayerId,id,'turn '+(i+1));
    const visits=decision.gymState.playerVisits[id]||=[];
    const visit=transit && i===0?{actionModifierId:'strike',actionCost:2}:{actionCost:1};
    visits.push(visit);
    visit.undone=true;
    assert.equal(runtime.actionDecisionContext(state).currentPlayerId,id);
    delete visit.undone;
    state=JSON.parse(JSON.stringify(state));
  }
  assert.ok(runtime.actionDecisionContext(state).allComplete);
});

test('Free visits retain priority and unsettled Routes hold the next turn',()=>{
  const state=fixture({});
  runtime.actionGymState(state).playerVisits.A=[{actionCost:0}];
  assert.equal(runtime.actionDecisionContext(state).currentPlayerId,'A');
  const route={playerId:'A',gym:3,actionId:'route',actionCost:1};
  state.v2={actionPhaseBySeriesId:{Kanto:{actions:[route]}}};
  assert.equal(runtime.actionDecisionContext(state).currentPlayerId,'A');
  route.settlementStatus='settled';
  assert.equal(runtime.actionDecisionContext(state).currentPlayerId,'B');
});
