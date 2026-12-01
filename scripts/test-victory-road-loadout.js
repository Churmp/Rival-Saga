'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),acquisition=require('../perk-acquisition');
const defs=['A','B','C'].flatMap(tier=>Array.from({length:4},(_,i)=>({id:tier+i,name:tier+i,tier,isConsumable:i===0,uses:3})));
function fixture(){return {series:'Kanto',gym:2,players:[{id:'a',perks:['A0','B0','C0']},{id:'b',perks:['A1']}],perkSystem:{assignments:[]}};}
test('same-tier replacements preserve counts, global uniqueness, outgoing eligibility and fresh uses',()=>{
 const e=acquisition.createEngine(defs,()=>0),g=fixture(),before=structuredClone(g),r=e.replaceLoadout(g,'a','source','now');assert.deepEqual(g,before);
 assert.deepEqual(r.replay.results.map(r=>r.tier),['A','B','C']);assert.deepEqual(r.replay.results.map(r=>r.perkId),['A0','B0','C0']);
 assert.ok(r.state.perkSystem.assignments.filter(a=>a.status==='active').every(a=>a.usesRemaining===3));
 assert.deepEqual(e.replaceLoadout(g,'a','source','now',JSON.parse(JSON.stringify(r.replay))).state.players,r.state.players);
});
test('temporary Perks retain expiry and beyond-slot metadata without reviving expired copies',()=>{
 const e=acquisition.createEngine(defs,()=>.9),g=fixture();g.players[0].perks=['B0'];g.perkSystem.assignments=[{id:'temp',playerId:'a',perkId:'B0',perkName:'B0',tier:'B',status:'active',vendingTemporary:true,series:'Kanto',gym:1,beyondSlots:true,mirroredPerkAdded:true}];
 const r=e.replaceLoadout(g,'a','source','now'),a=r.state.perkSystem.assignments.find(a=>a.status==='active');assert.equal(a.gym,1);assert.equal(a.vendingTemporary,true);assert.equal(a.beyondSlots,true);
 r.state.gym=3;assert.equal(e.loadout(r.state,'a').length,0);
});
test('insufficient same-tier pools fail atomically and unknown legacy Perks fail closed',()=>{
 const g=fixture(),before=structuredClone(g),e=acquisition.createEngine(defs.filter(d=>d.id!=='A0'),()=>0);
 assert.throws(()=>e.replaceLoadout(g,'a','source','now'));assert.deepEqual(g,before);
});

test('one exact Perk replacement preserves other assignments and temporary metadata',()=>{
 const e=acquisition.createEngine(defs,()=>.9),g=fixture();g.perkSystem.assignments=[{id:'temp',playerId:'a',perkId:'B0',perkName:'B0',tier:'B',status:'active',vendingTemporary:true,series:'Kanto',gym:1,beyondSlots:true,mirroredPerkAdded:true},{id:'other',playerId:'a',perkId:'C0',perkName:'C0',tier:'C',status:'active',usesRemaining:1}];
 const r=e.replaceLoadout(g,'a','source','now',undefined,'temp');assert.equal(r.replay.results.length,1);assert.equal(r.replay.results[0].tier,'B');assert.deepEqual(r.state.perkSystem.assignments.find(a=>a.id==='other'),g.perkSystem.assignments[1]);assert.ok(r.state.players[0].perks.includes('A0'));assert.ok(r.state.players[0].perks.includes('C0'));const a=r.state.perkSystem.assignments.find(a=>a.sourceRollId==='source');assert.equal(a.gym,1);assert.equal(a.beyondSlots,true);assert.throws(()=>e.replaceLoadout(g,'a','source','now',undefined,'missing'));
});
