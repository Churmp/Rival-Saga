"use strict";
const {test}=require('node:test'),assert=require('node:assert/strict');
const transition=require('../series-transition-roster.js');
function fixture(){return {series:'Kalos',gym:9,seriesOrder:['Kalos'],players:[{id:'a'},{id:'b'}],pokemonRecords:[
 {id:'keep',trainerId:'a',name:'Rotom-Wash',currentSpecies:'Rotom-Wash',rosterType:'Active',status:'Banned',effectBuffs:[{duration:'permanent',move:'Steam Eruption'}]},
 {id:'retrieved',trainerId:'a',name:'Eevee',rosterType:'Active',status:'Active',acquisitionMetadata:{source:'Legacy'}},
 {id:'history',trainerId:'a',name:'Mew',rosterType:'Legacy',status:'Active',legacyPool:'battle-box'},
 {id:'rental',trainerId:'b',rosterType:'Active',rental:true,status:'Active'}]};}
const options={nextSeries:'Johto',choices:{a:['keep','retrieved'],b:[]},now:'2026-10-11T12:00:00.000Z'};
test('carryover preserves exact permanent identity and existing Legacy; short rosters carry every eligible Pokémon',()=>{
 const state=fixture(),before=structuredClone(state),next=transition.apply(state,options,()=>0);
 assert.deepEqual(state,before);assert.equal(next.pokemonRecords[0].id,'keep');assert.equal(next.pokemonRecords[0].currentSpecies,'Rotom-Wash');assert.deepEqual(next.pokemonRecords[0].effectBuffs,state.pokemonRecords[0].effectBuffs);
 assert.equal(next.pokemonRecords[0].rosterType,'Active');assert.equal(next.pokemonRecords[1].rosterType,'Active');assert.equal(next.pokemonRecords[2].legacyPool,'battle-box');assert.deepEqual(next.pokemonRecords[3],state.pokemonRecords[3]);
 assert.equal(next.series,'Kalos');assert.equal(next.seriesRosterTransitions.Kalos.capacity,11);
 assert.deepEqual(JSON.parse(JSON.stringify(next)).seriesRosterTransitions.Kalos.boxes.a,['history']);
 assert.throws(()=>transition.apply(next,options),/already committed/);
});
test('every Trainer confirms the required count, rejecting forged, duplicate, rental and Legacy selections',()=>{
 for(const choices of [{a:[]},{a:['keep','keep'],b:[]},{a:['history'],b:[]},{a:[],b:['rental']},{a:['rental'],b:[]},{a:['keep','retrieved','history','rental'],b:[]},{a:[],b:[],outsider:[]}])assert.throws(()=>transition.apply(fixture(),{...options,choices}));
 assert.equal(transition.apply(fixture(),{...options,choices:{a:[],b:[]}},()=>0).pokemonRecords[0].rosterType,'Legacy');
});
test('shuffle grows to fourteen slots in Series three, samples without replacement, keeps overflow inactive',()=>{
 const state=fixture();state.seriesOrder=['Unova','Kalos'];
 for(let i=0;i<20;i++)state.pokemonRecords.push({id:'old'+i,trainerId:'a',rosterType:'Legacy',status:'Active'});
 const next=transition.apply(state,options,()=>0),record=next.seriesRosterTransitions.Kalos;
 assert.equal(record.capacity,14);assert.equal(record.boxes.a.length,14);assert.equal(new Set(record.boxes.a).size,14);
 assert.equal(next.pokemonRecords.filter(p=>p.legacyPool==='inactive').length,7);
 assert.equal(next.legacyBoxInitializations[JSON.stringify(['Johto','a'])].source,'series-transition');
});
test('invalid history, duplicate identities, commitments and invalid random providers leave source unchanged',()=>{
 for(const mutate of [s=>s.gym=8,s=>s.seriesOrder=['Kalos','Kalos'],s=>s.pokemonRecords[1].id='keep',s=>s.pokemonRecords[0].reserved=true,s=>s.pokemonRecords[2].teamLocked=true]){
 const s=fixture();mutate(s);const before=structuredClone(s);assert.throws(()=>transition.apply(s,options));assert.deepEqual(s,before);}
 assert.throws(()=>transition.apply(fixture(),{...options,nextSeries:'Kalos'}),/unplayed/);
 assert.throws(()=>transition.apply(fixture(),options,()=>-1),/Invalid shuffle/);
});
