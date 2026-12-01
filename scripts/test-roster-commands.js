'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),commands=require('../roster-commands.js'),undo=require('../undo-commands.js');
function fixture(){return {version:1,members:[{userId:'host',role:'owner'},{userId:'actor',role:'player'}],state:{series:'Kanto',gym:3,currentPhase:'action',phaseState:{},players:[{id:'a',siteUserId:'actor',name:'A'}],pokemonRecords:[{id:'one',name:'Rotom-Wash',trainerId:'a',status:'Active',rosterType:'Active',effectBuffs:[{id:'grant',type:'move',move:'Steam Eruption'}]}],log:[]}};}
const c={command:'release',playerId:'a',pokemonId:'one',requestId:'release',expectedVersion:1};
test('Release persists exact development, release eligibility metadata, roster sync and host undo',()=>{
 let g=fixture(),r=commands.execute(g,'actor',c,'now');assert.equal(r.ok,true,r.error);g=JSON.parse(JSON.stringify(r.game));assert.equal(g.state.pokemonRecords[0].status,'Released');assert.equal(g.state.pokemonRecords[0].releasedGym,3);assert.equal(g.state.pokemonRecords[0].effectBuffs[0].move,'Steam Eruption');assert.deepEqual(g.state.players[0].pokemonIds,[]);assert.equal(commands.execute(g,'actor',c,'later').duplicate,true);
 const d=g.undoFoundation.decisions.at(-1),u={command:'undo',decisionId:d.id,requestId:'undo',expectedVersion:g.version};assert.equal(undo.execute(g,'actor',u,'later').status,403);r=undo.execute(g,'host',u,'later');assert.equal(r.ok,true,r.error);assert.equal(r.game.state.pokemonRecords[0].status,'Active');assert.deepEqual(r.game.state.players[0].pokemonIds,['one']);assert.equal(r.game.state.pokemonLog.length,0);
});
test('Release refuses impersonation, stale data, facilities, rentals and team references atomically',()=>{
 const g=fixture();assert.equal(commands.execute(g,'host',c,'now').status,403);assert.equal(commands.execute(g,'actor',{...c,expectedVersion:0},'now').status,409);
 for(const change of [s=>s.pokemonRecords[0].rental=true,s=>s.pokemonRecords[0].breederStatus={status:'active'},s=>s.teambuilder={slots:[{pokemonRecordId:'one'}]},s=>s.battleTeams={'Kanto:G3':{a:{lockedSlots:[{pokemonRecordId:'one'}]}}}]){const x=structuredClone(g);change(x.state);assert.equal(commands.execute(x,'actor',c,'now').status,409);assert.equal(x.state.pokemonRecords[0].status,'Active');}
});

test('Historical teams do not prevent roster release',()=>{const g=fixture();g.state.battleTeams={'Kanto:G2':{a:{lockedSlots:[{pokemonRecordId:'one'}]}}};g.state.teambuilder={buildsByPlayerId:{a:[{series:'Kanto',gym:2,slots:[{pokemonRecordId:'one'}]}]}};assert.equal(commands.execute(g,'actor',c,'now').ok,true);});

test('Shared snapshots cannot fabricate, erase, duplicate, transfer or reverse a roster release',()=>{
 const original=fixture(),g=commands.execute(original,'actor',c,'now').game;
 assert.equal(commands.snapshotConflict(g,structuredClone(g.state)),'');
 assert.ok(commands.snapshotConflict(original,g.state));
 for(const change of [s=>s.pokemonRecords=[],s=>s.pokemonRecords.push(structuredClone(s.pokemonRecords[0])),s=>s.pokemonRecords[0].trainerId='rival',s=>s.pokemonRecords[0].status='Active',s=>s.pokemonRecords[0].rosterType='Active',s=>s.pokemonRecords[0].releaseReason='',s=>s.pokemonRecords[0].releasedGym=4]){
  const incoming=structuredClone(g.state);change(incoming);assert.ok(commands.snapshotConflict(g,incoming));
 }
 const d=g.undoFoundation.decisions.at(-1),restored=undo.execute(g,'host',{command:'undo',decisionId:d.id,requestId:'restore',expectedVersion:g.version},'later');
 assert.equal(restored.ok,true,restored.error);assert.equal(commands.snapshotConflict(restored.game,structuredClone(restored.game.state)),'');
 const other=fixture();other.state.pokemonRecords[0].name='Pikachu';assert.match(commands.snapshotConflict(original,other.state),/species changes/);
});

function evolutionFixture(){const g=fixture();Object.assign(g.state.pokemonRecords[0],{name:'Bulbasaur',currentSpecies:'Bulbasaur',acquisitionTier:'LC',nickname:'Buddy'});return g;}
const evolution={command:'evolve',playerId:'a',pokemonId:'one',targetSpecies:'Ivysaur',requestId:'evolve',expectedVersion:1};
test('Evolution preserves development and identity, survives serialization and supports host undo',()=>{
 const g=evolutionFixture(),before=structuredClone(g);let r=commands.execute(g,'actor',evolution,'now');assert.equal(r.ok,true,r.error);
 const saved=JSON.parse(JSON.stringify(r.game)),p=saved.state.pokemonRecords[0];assert.equal(p.name,'Ivysaur');assert.equal(p.id,'one');assert.equal(p.nickname,'Buddy');assert.equal(p.acquisitionTier,'LC');assert.deepEqual(p.effectBuffs,g.state.pokemonRecords[0].effectBuffs);assert.deepEqual(g,before);
 assert.equal(commands.execute(saved,'actor',evolution,'later').duplicate,true);
 const d=saved.undoFoundation.decisions.at(-1);r=undo.execute(saved,'host',{command:'undo',decisionId:d.id,requestId:'reverse',expectedVersion:saved.version},'later');assert.equal(r.ok,true,r.error);assert.deepEqual(r.game.state.pokemonRecords[0],before.state.pokemonRecords[0]);
});
test('Evolution rejects unrelated species, skipped stages, wrong accounts and current commitments',()=>{
 for(const targetSpecies of ['Mewtwo','Venusaur','Bulbasaur','custom-mon'])assert.equal(commands.execute(evolutionFixture(),'actor',{...evolution,targetSpecies},'now').ok,false);
 assert.equal(commands.execute(evolutionFixture(),'host',evolution,'now').status,403);
 for(const change of [s=>s.pokemonRecords[0].teamLocked=true,s=>s.pokemonRecords[0].rental=true,s=>s.teambuilder={slots:[{pokemonRecordId:'one'}]},s=>Object.assign(s.pokemonRecords[0],{seriesEvolutionLockSpeciesId:'6',seriesEvolutionLockSpeciesName:'Charizard',seriesEvolutionLockSeriesId:'Kanto',seriesStartSpecies:'Charmander'})]){const g=evolutionFixture();change(g.state);const before=structuredClone(g);assert.equal(commands.execute(g,'actor',evolution,'now').ok,false);assert.deepEqual(g,before);}
});

test('Evolution honors a valid branch lock and undo refuses later team dependencies',()=>{
 const g=evolutionFixture();Object.assign(g.state.pokemonRecords[0],{seriesEvolutionLockSpeciesId:'3',seriesEvolutionLockSpeciesName:'Venusaur',seriesEvolutionLockSeriesId:'Kanto',seriesStartSpecies:'Bulbasaur'});
 const r=commands.execute(g,'actor',evolution,'now');assert.equal(r.ok,true,r.error);
 const d=r.game.undoFoundation.decisions.at(-1);r.game.state.teambuilder={slots:[{pokemonRecordId:'one'}]};
 const u=undo.execute(r.game,'host',{command:'undo',decisionId:d.id,requestId:'blocked',expectedVersion:r.game.version},'later');assert.equal(u.ok,false);assert.equal(r.game.state.pokemonRecords[0].currentSpecies,'Ivysaur');
 assert.equal(commands.execute(g,'actor',{...evolution,expectedVersion:0},'now').status,409);
 const duplicated=evolutionFixture();duplicated.state.pokemonRecords.push(structuredClone(duplicated.state.pokemonRecords[0]));assert.equal(commands.execute(duplicated,'actor',evolution,'now').ok,false);
});

test('Committed species snapshot guard allows normalization, cosmetics and temporary overlays',()=>{
 const g=evolutionFixture(),incoming=structuredClone(g.state);incoming.pokemonRecords[0].nickname='New nickname';incoming.pokemonRecords[0].temporarySpeciesOverlay={status:'active',speciesName:'Bulbasaur'};
 assert.equal(commands.snapshotConflict(g,incoming),'');
 delete incoming.pokemonRecords[0].currentSpecies;assert.equal(commands.snapshotConflict(g,incoming),'');
 incoming.pokemonRecords[0].name='Mewtwo';assert.match(commands.snapshotConflict(g,incoming),/species changes/);
 const evolved=commands.execute(g,'actor',evolution,'now').game;assert.equal(commands.snapshotConflict(evolved,structuredClone(evolved.state)),'');
});

test('Linked snapshots cannot delete or replace existing identities, including all-roster replacement',()=>{
 const g=evolutionFixture();for(const change of [s=>s.pokemonRecords=[],s=>s.pokemonRecords[0].id='replacement',s=>{s.pokemonRecords[0].id='replacement';s.pokemonRecords[0].name='Mewtwo';s.pokemonRecords[0].currentSpecies='Mewtwo';}]){
  const incoming=structuredClone(g.state);change(incoming);assert.match(commands.snapshotConflict(g,incoming),/Removing Pokémon|Adding Pokémon/);
 }
 assert.equal(commands.snapshotConflict({state:null},g.state),'','initial setup remains available');
 const local=structuredClone(g);local.members=[];delete local.state.players[0].siteUserId;
 assert.equal(commands.snapshotConflict(local,{...local.state,pokemonRecords:[]}),'','unlinked demo remains separate');
});

test('Host roster correction is explicit, replay safe and reversible; ordinary additions are rejected',()=>{
 const g=fixture(),c={command:'repair-add',playerId:'a',species:'Bulbasaur',reason:'Restore missing starting Pokémon',requestId:'repair',expectedVersion:1};
 assert.equal(commands.execute(g,'actor',c,'now').status,403);
 assert.equal(commands.execute(g,'host',{...c,reason:''},'now').status,400);
 const r=commands.execute(g,'host',c,'now');assert.equal(r.ok,true,r.error);
 assert.equal(commands.execute(r.game,'host',c,'later').duplicate,true);
 assert.match(commands.snapshotConflict(g,r.game.state),/Adding Pokémon/);
 assert.equal(commands.snapshotConflict(r.game,structuredClone(r.game.state)),'');
 const d=r.game.undoFoundation.decisions.at(-1),u=undo.execute(r.game,'host',{command:'undo',decisionId:d.id,requestId:'undo-repair',expectedVersion:r.game.version},'later');
 assert.equal(u.ok,true,u.error);assert.deepEqual(u.game.state.pokemonRecords,g.state.pokemonRecords);
});
