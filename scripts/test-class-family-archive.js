'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),legacy=require('../class-acquisition-legacy');
function fixture(count=4){return {state:{series:'Kanto',gym:1,players:[{id:'owner'},{id:'rival'}],pokemonRecords:Array.from({length:count},(_,i)=>({id:'p'+i,name:'Abra',trainerId:'owner',rosterType:'Legacy',status:'Active',legacyPool:'battle-box',customMoves:['Recover'],level:101}))}};}
test('a display roster does not commit an archived Pokémon to a team slot',()=>{
 const g=fixture(2);g.state.teambuilder={builds:[{roster:['p0','p1'],slots:[{pokemonRecordId:'p1'}]}]};
 legacy.archiveIntoRoster(g,'owner',['p0']);
 assert.deepEqual(g.state.pokemonRecords.map(p=>p.rosterType),['Active','Legacy']);
});
test('an earlier Gym lock does not reserve a Legacy Pokémon for the current Gym',()=>{
 const game=fixture(2);game.state.gym=2;
 game.state.battleTeams={'Kanto:G1':{owner:{lockedSlots:[{pokemonRecordId:'p0'}]}},
   'Kanto:G2':{owner:{lockedSlots:[{pokemonRecordId:'p1'}]}}};
 assert.deepEqual(legacy.archivePool(game,'owner','battle-box').map(p=>p.id),['p0']);
});
for(const count of [0,1,2,3,4])test(`Family Archive retrieval requires exact legal shortfall: ${count} available`,()=>{
 const g=fixture(count),before=structuredClone(g),ids=g.state.pokemonRecords.slice(0,3).map(p=>p.id);
 if(count){assert.throws(()=>legacy.archiveIntoRoster(g,'owner',ids.slice(1)),/Choose three/);assert.deepEqual(g,before);}
 const result=legacy.archiveIntoRoster(g,'owner',ids);assert.equal(result.unusedTransfers,3-ids.length);
 assert.equal(g.state.pokemonRecords.filter(p=>p.rosterType==='Active').length,ids.length);
 assert.ok(g.state.pokemonRecords.every(p=>p.level===101&&p.customMoves[0]==='Recover'));
 assert.equal(g.state.pokemonRecords.length,count);
});
for(const setup of [g=>{g.state.teambuilder={selected:'p0'}},g=>{g.state.teambuilder={slots:['p0']}},g=>{g.serverLockedTeams={team:{slots:[{pokemonRecordId:'p0'}]}}},g=>{g.state.pokemonRecords[0].teamLocked=true}])test('Family Archive excludes committed records from both selection and required count',()=>{
 const g=fixture(3);setup(g);const before=structuredClone(g);
 assert.throws(()=>legacy.archiveIntoRoster(g,'owner',['p0','p1','p2']));assert.deepEqual(g,before);
 legacy.archiveIntoRoster(g,'owner',['p1','p2']);assert.equal(g.state.pokemonRecords[0].rosterType,'Legacy');
});
for(const location of ['inactive','battle-box'])test(`Family Archive rejects ambiguous ${location} identities without partial transfer`,()=>{
 const g=fixture(3);g.state.pokemonRecords[0].legacyPool=location;g.state.pokemonRecords.push({...g.state.pokemonRecords[0],trainerId:'rival'});
 const before=structuredClone(g);
 assert.throws(()=>location==='inactive'?legacy.archiveIntoBox(g,'owner',['p0'],[]):legacy.archiveIntoRoster(g,'owner',['p1','p2']),/ambiguous/);
 assert.deepEqual(g,before);
});
test('Family Archive rejects duplicate, rival and unavailable retrieval targets atomically',()=>{
 const g=fixture(4);g.state.pokemonRecords.push({id:'rival',trainerId:'rival',rosterType:'Legacy',status:'Active',legacyPool:'battle-box'});
 const before=structuredClone(g);
 for(const ids of [['p0','p0','p1'],['p0','p1','rival'],['p0','p1','missing']]){assert.throws(()=>legacy.archiveIntoRoster(g,'owner',ids));assert.deepEqual(g,before);}
});
