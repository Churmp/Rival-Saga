'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {settle}=require('../insurance-fraud');

test('Insurance Fraud pays only affected owners of a partially prevented effect and keeps its allowance per Gym',()=>{
 const state={series:'Kanto',gym:1,players:['actor','hit','protected'].map(id=>({id,perks:['Insurance Fraud'],balance:0}))};
 function strike(id,outcomes){
   settle(structuredClone(state),state,{id,actorPlayerId:'actor',payload:{tokenId:'surging-strikes'}},
     {result:'resolved',outcomes},'now');
 }
 strike('first',[{playerId:'hit',result:'resolved'},{playerId:'protected',result:'negated'}]);
 strike('second',[{playerId:'hit',result:'resolved'},{playerId:'actor',result:'resolved'}]);
 assert.deepEqual(state.players.map(p=>p.balance),[0,3000,0]);
 strike('third',[{playerId:'protected',result:'resolved'}]);
 assert.equal(state.moneyLedger[0].sourceEffectId,'third');
 state.gym=2;strike('fourth',[{playerId:'hit',result:'resolved'}]);
 assert.deepEqual(state.players.map(p=>p.balance),[0,6000,3000]);
});
test('An Event procedure cannot stand in for an opposing Trainer',()=>{
  const state={series:'Kanto',gym:1,players:[{id:'owner',balance:500,perks:['Insurance Fraud']},{id:'rival'}]};
  const {award}=require('../insurance-fraud');
  for(const actorPlayerId of ['opening-event','owner']){
    assert.deepEqual(award(state,state,{id:'event',actorPlayerId},['owner'],'now'),[]);
  }
  award(state,state,{id:'choice',actorPlayerId:'rival'},['owner'],'later');
  assert.equal(state.players[0].balance,3500);
  assert.equal(state.moneyLedger.length,1);
});
test('Curse entry receipts survive reload and do not renew on a later Gym or extend exact-target scope',()=>{
 const engine=require('../insurance-fraud');
 const state={series:'Kanto',gym:2,players:[{id:'a',perks:['Insurance Fraud'],balance:0},{id:'b'}],pokemonRecords:[],lingeringStatuses:[]};
 const pokemon={id:'new',name:'Abra',trainerId:'a',status:'Active',rosterType:'Active'};
 state.pokemonRecords.push(pokemon);
 const curse={id:'toxic',sourceEffectId:'original',actorPlayerId:'b',type:'curse-toxic-orb',isCurse:true,status:'active',targetPokemonName:'Abra',
   series:'Kanto',gym:2,durationGyms:2,applicationScope:'globalSpecies',affectedRosterInstanceIds:['earlier']};
 state.lingeringStatuses=[{...curse,id:'party',applicationScope:'submittedTeamInstances'}, {...curse,id:'protected',excludedRosterInstanceIds:['new']}];
 assert.deepEqual(engine.applyRosterEntry(state,pokemon,'now'),[]);
 state.lingeringStatuses.push(curse);
 assert.equal(engine.applyRosterEntry(state,pokemon,'first').length,1);
 const saved=JSON.parse(JSON.stringify(state));saved.gym++;
 assert.deepEqual(engine.applyRosterEntry(saved,saved.pokemonRecords[0],'later'),[]);
 assert.equal(saved.players[0].balance,3000);
});
