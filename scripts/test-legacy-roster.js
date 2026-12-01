'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),legacy=require('../legacy-roster.js');
function fixture(){return {players:[{id:'a'},{id:'b'}],pokemonRecords:[
 {id:'inactive',trainerId:'a',name:'Rotom-Wash',rosterType:'Legacy',status:'Active',effectBuffs:[{move:'Steam Eruption'}]},
 ...[1,2,3].map(n=>({id:'box'+n,trainerId:'a',name:'Pikachu',rosterType:'Legacy',legacyPool:'battle-box',status:'Active',level:100+n})),
 {id:'current',trainerId:'a',name:'Eevee',rosterType:'Active',status:'Active'},
 {id:'rival',trainerId:'b',name:'Mew',rosterType:'Legacy',legacyPool:'battle-box',status:'Active'}]};}
test('Legacy pools distinguish inactive, Battle Box and current roster without auto-shuffling old saves',()=>{
 const s=fixture();assert.equal(legacy.pool(s.pokemonRecords[0]),'inactive');assert.equal(legacy.records(s,'a','battle-box').length,3);assert.deepEqual(legacy.records(s,'a','current').map(p=>p.id),['current']);
 assert.equal(legacy.pool({...s.pokemonRecords[1],status:'Released'}),'unavailable');assert.equal(legacy.pool({...s.pokemonRecords[1],rental:true}),'unavailable');
});
test('Transfer swaps exact identities and development, preserves box size, and never grants current roster access',()=>{
 const s=fixture(),before=structuredClone(s),next=legacy.transfer(s,'a','inactive','box1');assert.deepEqual(s,before);
 assert.equal(legacy.records(next,'a','battle-box').length,3);assert.equal(legacy.pool(next.pokemonRecords[0]),'battle-box');assert.equal(legacy.pool(next.pokemonRecords[1]),'inactive');assert.deepEqual(next.pokemonRecords[0].effectBuffs,[{move:'Steam Eruption'}]);assert.equal(next.pokemonRecords[1].level,101);assert.deepEqual(legacy.records(next,'a','current').map(p=>p.id),['current']);
});
test('Retrieval moves an existing Battle Box instance into current roster and survives serialization',()=>{
 const s=fixture(),next=JSON.parse(JSON.stringify(legacy.retrieve(s,'a','box1')));assert.equal(next.pokemonRecords.length,s.pokemonRecords.length);const p=next.pokemonRecords.find(p=>p.id==='box1');assert.equal(legacy.pool(p),'current');assert.equal(p.level,101);assert.equal(legacy.records(next,'a','battle-box').length,2);assert.equal(legacy.pool(s.pokemonRecords[1]),'battle-box');
});
test('Invalid pool, ownership, duplicate identity and committed records fail without mutation',()=>{
 const s=fixture();for(const id of ['inactive','current','rival','missing'])assert.throws(()=>legacy.retrieve(s,'a',id));assert.throws(()=>legacy.transfer(s,'a','inactive','rival'));
 for(const change of [s=>s.pokemonRecords.push({...s.pokemonRecords[1]}),s=>s.pokemonRecords[1].reserved=true,s=>s.pokemonRecords[1].teamLocked=true,s=>s.pokemonRecords[1].status='Released']){const x=structuredClone(s);change(x);const before=structuredClone(x);assert.throws(()=>legacy.retrieve(x,'a','box1'));assert.deepEqual(x,before);}
});
test('Random offers use only eligible Battle Box identities and never repeat a slot',()=>{
 const s=fixture();assert.deepEqual(legacy.randomOffer(s,'a',()=>0),['box1','box2','box3']);assert.equal(s.pokemonRecords.length,6);s.pokemonRecords[1].reserved=true;assert.deepEqual(legacy.randomOffer(s,'a',()=>0),['box2','box3']);s.pokemonRecords[2].reserved=true;assert.deepEqual(legacy.randomOffer(s,'a',()=>0),['box3']);s.pokemonRecords[3].reserved=true;assert.throws(()=>legacy.randomOffer(s,'a',()=>0));
});
