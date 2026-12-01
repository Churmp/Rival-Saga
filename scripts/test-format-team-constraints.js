'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const teams=require('../server-team-rules');
function fixture(format,names){
  const state={series:'Kanto',gym:2,players:[{id:'a',inventory:[]},{id:'b',inventory:[]}],pokemonRecords:names.map((name,i)=>({id:'p'+i,name,trainerId:'a',status:'Active',rosterType:'Active'})),lingeringStatuses:[{id:'format',type:'victory-road-format',format,status:'active',targetPlayerId:'a',series:'Kanto',gym:1}]};
  return {state,build:{slots:state.pokemonRecords.map(p=>({pokemonRecordId:p.id}))}};
}
const errors=({state,build},owner='a')=>teams.createAccess(state).formatTeamErrors(build,owner);
test('Monotype requires one Type shared by all first three slots, not pairwise overlaps',()=>{
  const f=fixture('monotype',['Charizard','Salamence','Gyarados','Pikachu']);assert.deepEqual(errors(f),[]);
  f.state.pokemonRecords[1].name='Kingdra';assert.equal(errors(f).length,1);
  f.state.pokemonRecords[1].name='Salamence';f.build.slots=[f.build.slots[3],...f.build.slots.slice(0,3)];f.build.slots.forEach(s=>s.slotIndex=4);assert.equal(errors(f).length,1);
});
test('Monotype does not allow missing first slots or count a later matching Pokémon',()=>{
  const f=fixture('monotype',['Charizard','Salamence','Gyarados']);f.build.slots=[{},...f.build.slots];assert.equal(errors(f).length,1);
});
test('Type Clause counts both Types and checks the entire submitted Party',()=>{
  const f=fixture('type-clause',['Charizard','Pikachu','Gastly','Squirtle','Abra','Machop']);assert.deepEqual(errors(f),[]);
  f.state.pokemonRecords[5].name='Skarmory';assert.ok(errors(f).some(e=>e.slot===5&&/Flying/.test(e.message)));
  f.state.pokemonRecords.push({id:'extra',name:'Magnemite',trainerId:'a',status:'Active',rosterType:'Active'});f.build.slots.push({pokemonRecordId:'extra'});assert.ok(errors(f).some(e=>e.slot===6&&/Electric/.test(e.message)));
});
test('constraints use selected battle species Types and leave other Trainers/Gyms alone',()=>{
  const f=fixture('type-clause',['Charizard','Pikachu']);f.build.slots[1].selectedBattleSpecies='Zapdos';assert.ok(errors(f).some(e=>/Flying/.test(e.message)));
  assert.deepEqual(errors(f,'b'),[]);f.state.gym=1;assert.deepEqual(errors(f),[]);f.state.gym=3;assert.deepEqual(errors(f),[]);
});
test('Gym 9 constraints carry to the next Series and expire after that Gym',()=>{
  const f=fixture('monotype',['Pikachu','Gastly','Charmander']);f.state.lingeringStatuses[0].gym=9;f.state.series='Johto';f.state.gym=1;assert.equal(errors(f).length,1);f.state.gym=2;assert.deepEqual(errors(f),[]);
});
