'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),commands=require('../series-transition-commands.js'),fixture=require('./series-transition-fixture.js'),preview=require('../series-transition-preview.js').preview;
const c={command:'finalize-series',nextSeries:'Johto',requestId:'cleanup',expectedVersion:1};
test('unused Substitute survives Legacy transition without reviving consumed attachments',()=>{
 const g=fixture();
 g.state.lingeringStatuses=[{id:'substitute',type:'substitute-attached',status:'active',targetPokemonId:'keep',series:'Kanto',gym:9,durationGyms:1},
  {id:'spent-substitute',type:'substitute-attached',status:'consumed',targetPokemonId:'keep',series:'Kanto',gym:8,durationGyms:1}];
 const r=commands.execute(g,'host',c,'now');assert.equal(r.ok,true,r.error);
 assert.equal(r.game.state.lingeringStatuses[0].status,'active');assert.equal(r.game.state.lingeringStatuses[1].status,'consumed');
});
function timed(){const g=fixture(),p=g.state.pokemonRecords[0];g.state.lingeringStatuses=[{id:'rage',type:'rage-candy-enhancement',status:'active',series:'Kanto',gym:9,durationGyms:1},{id:'devolve',type:'curse-devolve',status:'active',series:'Kanto',gym:9,durationGyms:1,payload:{restorationSnapshots:[{rosterInstanceId:'keep',originalTemporarySpeciesOverlay:null}]}}];p.temporarySpeciesOverlay={sourceStatusId:'devolve',speciesName:'Rotom'};p.buffs=['Rage +5'];p.effectBuffs.push({id:'rage-buff',sourceStatusId:'rage',duration:'permanent',status:'active',label:'Rage +5'});g.state.globalPokemonRules={rotom:{status:'Restricted',lastSeries:'Kanto',lastGym:9,durationGyms:1}};g.state.players[0].inventory.push({id:'loan-item',temporary:true,expiresAtSeries:'Kanto',expiresAtGym:9});return g;}
test('due Series cleanup restores overlays and linked enhancements through existing resolvers',()=>{const g=timed(),before=structuredClone(g),plan=preview(g,'Johto');assert.deepEqual(g,before);assert.deepEqual(plan.blockers,[]);assert.deepEqual(plan.cleanup.expiredStatusIds,['rage','devolve']);const r=commands.execute(g,'host',c,'now');assert.equal(r.ok,true,r.error);const s=JSON.parse(JSON.stringify(r.game.state)),p=s.pokemonRecords[0];assert.equal(p.temporarySpeciesOverlay,null);assert.equal(p.currentSpecies,'Rotom-Wash');assert.equal(p.effectBuffs.find(e=>e.id==='rage-buff').status,'expired');assert.deepEqual(p.buffs,[]);assert.equal(p.effectBuffs[0].move,'Steam Eruption');assert.equal(s.globalPokemonRules.rotom.status,'Normal');assert.ok(!s.players[0].inventory.some(i=>i.id==='loan-item'));assert.deepEqual(s.seriesRosterTransitions.Kanto.cleanup.expiredStatusIds,['rage','devolve']);assert.deepEqual(g,before);});
test('unresolved durations and facility choices still block without applying partial cleanup',()=>{for(const mutate of [g=>g.state.lingeringStatuses.push({id:'unknown',status:'active'}),g=>g.state.pokemonRecords[0].breederStatus={status:'active'},g=>g.state.globalPokemonRules.other={status:'Banned'}]){const g=timed();mutate(g);const before=structuredClone(g);assert.equal(commands.execute(g,'host',c,'now').ok,false);assert.deepEqual(g,before);}});

test('late Gym timed effects expire at Series end with linked cleanup and audit history',()=>{
 const g=timed();for(const e of g.state.lingeringStatuses){e.durationGyms=6;e.expiresAtPhase='action';}
 g.state.globalPokemonRules.rotom.durationGyms=6;
 g.state.teambuilder.setRepairByStatusId={devolve:{status:'required'}};
 const before=structuredClone(g),plan=preview(g,'Johto');assert.deepEqual(plan.blockers,[]);assert.deepEqual(g,before);
 const r=commands.execute(g,'host',c,'now');assert.equal(r.ok,true,r.error);
 const p=r.game.state.pokemonRecords[0];assert.equal(p.temporarySpeciesOverlay,null);
 assert.equal(p.effectBuffs.find(e=>e.id==='rage-buff').status,'expired');assert.equal(p.effectBuffs[0].move,'Steam Eruption');
 assert.equal(r.game.state.globalPokemonRules.rotom.status,'Normal');
 assert.ok(r.game.state.lingeringStatuses.every(e=>e.expirationReason==='Outgoing Series temporary effect cleanup'));
 assert.deepEqual(r.game.state.seriesRosterTransitions.Kanto.cleanup.expiredStatusIds,['rage','devolve']);
 assert.deepEqual(g,before);
});
test('reward-bearing, unknown and explicitly surviving effects are not silently discarded',()=>{
 for(const extra of [{type:'instance-restrict'},{type:'curse-purge'},{type:'unknown'},{type:'rage-candy-enhancement',persistsAcrossSeries:true}]){
  const g=timed();g.state.lingeringStatuses.push({id:'pending',status:'active',series:'Kanto',gym:9,durationGyms:6,...extra});
  const before=structuredClone(g),r=commands.execute(g,'host',c,'now');assert.equal(r.ok,false);assert.deepEqual(g,before);
 }
});

test('due unsupported effects still block before either timer path can discard their reward',()=>{
 for(const type of ['instance-restrict','curse-purge','unknown-reward'])for(const expiresAtPhase of [undefined,'start']){
  const g=timed();g.state.lingeringStatuses.push({id:'pending-reward',type,status:'active',series:'Kanto',gym:9,durationGyms:1,expiresAtPhase});
  const before=structuredClone(g);assert.ok(preview(g,'Johto').unresolvedEffectIds.includes('pending-reward'));
  const r=commands.execute(g,'host',c,'now');assert.equal(r.ok,false);assert.deepEqual(g,before);
 }
});
