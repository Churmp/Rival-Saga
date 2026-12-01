'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {assess}=require('../format-team-feasibility');
function state(names){return {series:'Kanto',gym:2,players:[{id:'a',badgePoints:100,inventory:[]}],pokemonRecords:names.map((name,i)=>({id:'p'+i,name,trainerId:'a',status:'Active',rosterType:'Active'})),lingeringStatuses:[]};}
test('Monotype returns a legal six-Pokémon witness with three shared Types without mutation',()=>{
 const s=state(['Charizard','Salamence','Gyarados','Pikachu','Abra','Machop']),before=structuredClone(s),r=assess(s,'a','monotype');assert.equal(r.status,'feasible',r.reason);assert.equal(r.slots.length,6);assert.deepEqual(s,before);
});
test('Type Clause permits six disjoint species and rejects an unavoidable shared Type',()=>{
 const s=state(['Charizard','Pikachu','Gastly','Squirtle','Abra','Machop']);assert.equal(assess(s,'a','type-clause').status,'feasible');s.pokemonRecords[5].name='Moltres';assert.equal(assess(s,'a','type-clause').status,'impossible');
});
test('feasibility respects Badge affordability and currently released records',()=>{
 const s=state(['Charizard','Salamence','Gyarados','Pikachu','Abra','Machop']);s.players[0].badgePoints=0;assert.equal(assess(s,'a','monotype').status,'impossible');s.players[0].badgePoints=100;s.pokemonRecords[0].status='Released';assert.equal(assess(s,'a','monotype').status,'impossible');
});
test('search-budget exhaustion never becomes an impossible or ineligible ruling',()=>{
 const s=state(['Charizard','Salamence','Gyarados','Pikachu','Abra','Machop']);assert.equal(assess(s,'a','monotype',{maxNodes:0}).status,'blocked');
});

test('impossible recipient plans replacement of the entire source, including delayed portions, without changing history',()=>{const s=state(['Pikachu','Gastly','Charmander','Abra','Machop']);s.players.push({id:'b',badgePoints:100,inventory:[]});s.lingeringStatuses=['a','b'].map(id=>({id:'format-'+id,type:'victory-road-format',format:'monotype',status:'active',targetPlayerId:id,series:'Kanto',gym:1}));s.delayedEffects=[{id:'delay',rewardRollId:'r',status:'pending'},{id:'other',rewardRollId:'other',status:'pending'}];const g={state:s,victoryRoad:{rolls:[{id:'r',gateId:'format',sliceId:'monotype',rewardStatus:'completed',playerId:'roller',placement:3}],grants:[{rollId:'r',trainingPatch:{restrictionOrder:{ids:['format-a','format-b']}}}],events:[{id:'history'}]}},before=structuredClone(g);const result=require('../format-replacement-plan').prepare(g,'r');assert.equal(result.status,'replacement-required');assert.deepEqual(result.cancelStatusIds,['format-a','format-b']);assert.deepEqual(result.cancelDelayedIds,['delay']);assert.equal(result.weightedCandidates.length,10);assert.equal(result.playerId,'roller');assert.deepEqual(g,before);});
