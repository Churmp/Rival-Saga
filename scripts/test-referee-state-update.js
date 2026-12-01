'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {create,apply}=require('../referee-state-update');
const project=x=>structuredClone(x);
test('sparse updates preserve untouched history and reconstruct changed rows, ordering and removed fields',()=>{
 const before={pokemonRecords:[],interactionEvents:[{id:'old',payload:{undo:'history'.repeat(1000)}},{id:'drop'}],players:[{id:'p',balance:10}],obsolete:1};
 const after=structuredClone(before);after.interactionEvents=[{id:'new',status:'open'},after.interactionEvents[0]];after.players[0].balance=5;delete after.obsolete;
 const update=create(before,after,project),next=apply(before,update);
 assert.deepEqual(next,after);assert.equal(next.interactionEvents[1],before.interactionEvents[0]);assert.equal(JSON.stringify(update).includes('history'),false);
 next.players[0].balance=0;assert.equal(before.players[0].balance,10);assert.equal(update.values.players[0].balance,5);
});
test('rejects mismatched ordering, unknown rows and unsafe keys without mutating input',()=>{
 const state={pokemonRecords:[],players:[{id:'a'},{id:'b'}]},copy=structuredClone(state);
 const update=create(state,{...state,players:[{id:'b',balance:1},{id:'a'}]},project);
 for(const change of [u=>u.arrays.players.before.reverse(),u=>u.arrays.players.after.push('unknown'),u=>u.values=JSON.parse('{"__proto__":{}}'),u=>u.remove.push('players')]){
  const invalid=structuredClone(update);change(invalid);assert.equal(apply(state,invalid),null);assert.deepEqual(state,copy);
 }
});
test('roster changes require full viewer reconciliation and projection removes private fields',()=>{
 const before={pokemonRecords:[],undoFoundation:{secret:1}},after={pokemonRecords:[],undoFoundation:{secret:2},log:[{id:'new'}]};
 const update=create(before,after,x=>Object.fromEntries(Object.entries(x).filter(([k])=>k!=='undoFoundation')));
 assert.equal(JSON.stringify(update).includes('secret'),false);
 assert.equal(create(before,{...after,pokemonRecords:[{id:'new'}]},project),null);
});
