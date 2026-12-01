'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),reward=require('../victory-road-no-escape');
function fixture(){return {series:'Kanto',gym:2,players:[{id:'a'},{id:'b'},{id:'c'}],pokemonRecords:[
 {id:'own',trainerId:'a',name:'Abra',status:'Active',rosterType:'Active'},
 {id:'b1',trainerId:'b',name:'Abra',status:'Active',rosterType:'Active'},
 {id:'b2',trainerId:'b',name:'Eevee',status:'Active',rosterType:'Active'},
 {id:'c1',trainerId:'c',name:'Pikachu',status:'Active',rosterType:'Active'}]};}
test('No Escape binds one exact Pokémon and original owner per rival',()=>{
 const state=fixture(),before=structuredClone(state);
 assert.deepEqual(reward.choices(state,'a',[{pokemonId:'b1'},{pokemonId:'c1'}]),[
  {pokemonId:'b1',targetPlayerId:'b'},{pokemonId:'c1',targetPlayerId:'c'}]);assert.deepEqual(state,before);
 for(const selected of [[{pokemonId:'b1'}],[{pokemonId:'b1'},{pokemonId:'b2'}],
  [{pokemonId:'own'},{pokemonId:'c1'}],[{pokemonId:'b1',targetPlayerId:'a'},{pokemonId:'c1'}]])assert.throws(()=>reward.choices(state,'a',selected));
});
test('inactive, temporary, facility and ambiguous identities are not selection targets',()=>{
 for(const change of [{status:'Released'},{rosterType:'Legacy'},{rental:true},{temporaryGrantId:'x'},{breederStatus:{status:'active'}}]){
  const state=fixture();Object.assign(state.pokemonRecords[1],change);assert.ok(!reward.candidates(state,'a').some(p=>p.pokemonId==='b1'));
 }
 const state=fixture();state.pokemonRecords.push({...state.pokemonRecords[1]});assert.ok(!reward.candidates(state,'a').some(p=>p.pokemonId==='b1'));
});
test('transfers, release and inactive rosters fail the bound original-owner check without replacement',()=>{
 const target={pokemonId:'b1',targetPlayerId:'b'};
 for(const change of [{trainerId:'c'},{status:'Released'},{rosterType:'Legacy'}]){
  const state=fixture();Object.assign(state.pokemonRecords[1],change);assert.equal(reward.targetStillOwned(state,target),false);
 }
 const state=fixture();state.pokemonRecords[1].name='Kadabra';assert.equal(reward.targetStillOwned(state,target),true);
});
test('Ceasefire removes opposing No Escape targets',()=>{
 const state=fixture();state.modifierInstances=[{modifierId:'ceasefire',gymKey:'Kanto:G2',status:'active'}];
 assert.deepEqual(reward.candidates(state,'a'),[]);
});
test('No Escape cannot add a lock to a Trainer already locked by another source',()=>{
 const state=fixture();state.lingeringStatuses=[{id:'arena',type:'arena-trap',status:'active',series:'Kanto',gym:2,
  actorPlayerId:'a',targetPlayerId:'b',targetPokemonId:'b1',payload:{forcedTeamMember:true}}];
 assert.deepEqual(reward.candidates(state,'a').map(p=>p.pokemonId),['c1']);
 assert.throws(()=>reward.choices(state,'a',[{pokemonId:'b2'},{pokemonId:'c1'}]));
});
