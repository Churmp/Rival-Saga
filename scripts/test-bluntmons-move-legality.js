'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),teams=require('../server-team-rules');
function fixture(){return {series:'Kanto',gym:2,players:[{id:'a',inventory:[]},{id:'b',inventory:[]}],pokemonRecords:[{id:'p',trainerId:'a',name:'Pikachu',status:'Active',rosterType:'Active'}],lingeringStatuses:[{id:'blunt',type:'victory-road-format',format:'bluntmons',status:'active',targetPlayerId:'a',series:'Kanto',gym:1}]};}
const options=(s,index=0,owner='a')=>teams.createAccess(s).moveOptionsForPokemon(s.pokemonRecords[0],s.players.find(p=>p.id===owner),{pokemonRecord:s.pokemonRecords[0],partySlotIndex:index});
test('Bluntmons denies natural STAB only in the affected Trainer’s first two slots',()=>{
 const s=fixture();for(const index of [0,1]){const rows=options(s,index);assert.equal(rows.find(m=>m.name==='Thunderbolt').assignable,false);assert.match(rows.find(m=>m.name==='Thunderbolt').unavailableReason,/Bluntmons/);assert.equal(rows.find(m=>m.name==='Quick Attack').assignable,true);}
 for(const index of [2,5])assert.equal(options(s,index).find(m=>m.name==='Thunderbolt').assignable,true);
 assert.equal(options(s,0,'b').find(m=>m.name==='Thunderbolt').assignable,true);
});
test('added Format and inherited STAB moves remain prohibited; dual types both count',()=>{
 const s=fixture();s.lingeringStatuses.push({...s.lingeringStatuses[0],id:'stab',format:'stabmons'});assert.equal(options(s).find(m=>m.name==='Thunder Cage').assignable,false);
 s.pokemonRecords[0].effectBuffs=[{type:'inheritance',status:'active',donorSpecies:'Regieleki',moveNames:['Thunder Cage','Tackle'],abilityNames:['Transistor']}];assert.equal(options(s).find(m=>m.name==='Thunder Cage').assignable,false);assert.equal(options(s).find(m=>m.name==='Tackle').assignable,true);
 delete s.pokemonRecords[0].effectBuffs;s.pokemonRecords[0].name='Charizard';const rows=options(s);assert.equal(rows.find(m=>m.name==='Flamethrower').assignable,false);assert.equal(rows.find(m=>m.name==='Air Slash').assignable,false);
});
test('server validation rejects matching-Type moves and honors expiry and current slot index',()=>{
 const s=fixture(),build={slots:[{pokemonRecordId:'p',moves:['Thunderbolt'],slotIndex:5}]};assert.ok(teams.accessIssues(s,'a',build).some(i=>/unavailable move/.test(i.message)));
 build.slots=[{},{},{pokemonRecordId:'p',moves:['Thunderbolt'],slotIndex:0}];assert.ok(!teams.accessIssues(s,'a',build).some(i=>/unavailable move/.test(i.message)));
 for(const gym of [1,3]){s.gym=gym;assert.equal(options(s).find(m=>m.name==='Thunderbolt').assignable,true);}
 s.series='Johto';s.gym=1;s.lingeringStatuses[0].gym=9;assert.equal(options(s).find(m=>m.name==='Thunderbolt').assignable,false);
});
