'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const effects=require('../token-control-effects.js');
const contract=require('../token-effect-contract.js');
function fixture(){return {series:'Kanto',gym:1,players:[{id:'a'},{id:'b'}],pokemonRecords:[
  {id:'one',trainerId:'a',name:'Garchomp',rosterType:'Active',status:'Active',level:8,buffs:[{id:'permanent',duration:'permanent'}],customMoves:['Recover'],customAbilities:['Levitate']},
  {id:'two',trainerId:'b',name:'Garchomp',rosterType:'Active',status:'Active'}],battleTeams:{'Kanto:G1':{a:{locked:true,selected:['one']}}}};}
test('Wicked Blow permits own brought copy, rejects unbrought copies and stale Gym snapshots',()=>{
  const state=fixture();
  assert.equal(effects.wickedBlowActiveRosterTarget(state,state.pokemonRecords[0]).ok,true);
  assert.equal(effects.wickedBlowActiveRosterTarget(state,state.pokemonRecords[1]).ok,false);
  state.battleTeams['Kanto:G1'].a.locked=false;
  assert.equal(effects.wickedBlowActiveRosterTarget(state,state.pokemonRecords[0]).ok,false);
  effects.createImmutableBroughtSnapshot(state,{id:'brought',broughtByPlayer:{b:['two']}},{series:'Kanto',gym:1});
  assert.equal(effects.wickedBlowActiveRosterTarget(state,state.pokemonRecords[1]).ok,true);
  assert.equal(effects.wickedBlowActiveRosterTarget(state,state.pokemonRecords[1],{series:'Kanto',gym:2}).ok,false);
});
test('Wicked Blow retains permanent development and exact identity during species replacement',()=>{
  const state=fixture(),original=structuredClone(state.pokemonRecords[0]);
  const result=effects.resolveWickedBlow(state,{actorPlayerId:'b',targetPokemonId:'one',sourceEffectId:'wicked'},{
    series:'Kanto',gym:1,wickedBlowReplacementPlan:()=>({ok:true,replacementSpecies:'Barbaracle',pokemonPatch:{name:'Barbaracle',currentSpecies:'Barbaracle'},tierCalculation:{orderedStepsBelow:2}})
  });
  assert.equal(result.result,'resolved');
  for(const key of ['id','trainerId','level','buffs','customMoves','customAbilities'])assert.deepEqual(state.pokemonRecords[0][key],original[key]);
  assert.equal(contract.definitionFor('wicked-blow').mechanicContract.orderedBattleTierStepsBelow,2);
  assert.equal(contract.definitionFor('wicked-blow').mechanicContract.latestCompletedBattlePhaseRequired,true);
});
