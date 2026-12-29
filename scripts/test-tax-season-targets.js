'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),T=require('../victory-road-tax-season');
function fixture(){return {series:'Kanto',gym:2,players:['a','b','c','d','e'].map(id=>({id,name:id})),pokemonRecords:['a','b','c','d','e'].flatMap(trainerId=>Array.from({length:3},(_,i)=>({id:trainerId+i,name:'Abra',trainerId,status:'Active',rosterType:'Active'}))),lingeringStatuses:[]};}
test('Tax Season requires each rival and two distinct extra targets without mutation',()=>{
 const s=fixture(),before=structuredClone(s),picks=['b0','c0','d0','e0','b1','b2'].map(pokemonId=>({pokemonId}));
 assert.equal(T.requirement(s,'a').count,6);assert.equal(T.choices(s,'a',picks).length,6);assert.deepEqual(s,before);
 for(const bad of [picks.slice(1),picks.map((p,i)=>i===3?{pokemonId:'c1'}:p),picks.map((p,i)=>i===5?picks[0]:p),picks.map((p,i)=>i===5?{pokemonId:'a0'}:p)])assert.throws(()=>T.choices(s,'a',bad));
});
test('Tax Season uses all available legal targets on shortfall; rentals and ambiguous identities are excluded',()=>{
 const s=fixture();s.pokemonRecords=s.pokemonRecords.filter(p=>['a0','b0','c0'].includes(p.id));
 assert.equal(T.choices(s,'a',[{pokemonId:'b0'},{pokemonId:'c0'}]).length,2);
 s.pokemonRecords.find(p=>p.id==='b0').rental=true;assert.equal(T.requirement(s,'a').count,1);
 s.pokemonRecords.push({...s.pokemonRecords.find(p=>p.id==='c0')});assert.deepEqual(T.choices(s,'a',[]),[]);
});
test('Retaliation tracks original exact identities, excludes acquisitions and previous selections after reload',()=>{
 const s=fixture(),commitment=JSON.parse(JSON.stringify({playerId:'a',rivalIds:['b','c','d','e'],originalRosterIds:T.originalRosterIds(s,'a'),retaliationTargetIds:['a0']}));
 s.pokemonRecords.find(p=>p.id==='b0').trainerId='a';s.pokemonRecords.find(p=>p.id==='a1').name='Garchomp';
 assert.deepEqual(T.retaliationCandidates(s,commitment,'b').map(p=>p.pokemonId),['a1','a2']);
 s.pokemonRecords.find(p=>p.id==='a1').trainerId='c';s.pokemonRecords.find(p=>p.id==='a2').status='Released';
 assert.deepEqual(T.retaliationCandidates(s,commitment,'b'),[]);assert.deepEqual(T.retaliationCandidates(s,commitment,'a'),[]);
});
