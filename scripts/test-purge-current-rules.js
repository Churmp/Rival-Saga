"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const effects = require("../token-control-effects.js");
function fixture() {
  return { series: "Kanto", gym: 1, players: [{id:"a"},{id:"b"}],
    pokemonRecords: ["own","rival","shielded","unbrought"].map((id,index)=>({id,name:"Abra",trainerId:index ? "b":"a",status:"Active",rosterType:"Active"})),
    lingeringStatuses: [], effectOperations: [] };
}
const options = {series:"Kanto",gym:1,phase:"sabotage"};
test("Purge rolls back partial release when a brought identity is missing",()=>{
  const state=fixture();
  const marker=effects.resolvePurgeMarker(state,{sourceEffectId:"purge"},options);
  const brought=effects.createImmutableBroughtSnapshot(state,{id:"brought",broughtByPlayer:{a:["own"],b:["missing"]}},options);
  const before=structuredClone(state);
  assert.equal(effects.resolvePostPayoutPurge(state,{markerStatusId:marker.status.id,broughtSnapshotId:brought.id},options).result,"systemFailure");
  assert.deepEqual(state.pokemonRecords,before.pokemonRecords);
  assert.deepEqual(state.lingeringStatuses,before.lingeringStatuses);
  assert.deepEqual(state.effectOperations,before.effectOperations);
});
test("Purge is Sabotage-only, has no responses and ignores Substitute",()=>{
  const definition = require("../token-effect-contract.js").definitionFor("purge-curse");
  assert.equal(definition.opensResponseWindow, false);
  assert.equal(definition.canBeRespondedTo, false);
  assert.equal(definition.mechanicContract.canBeNegated, false);
  const state=fixture();
  assert.equal(effects.resolvePurgeMarker(state,{sourceEffectId:"early"},{...options,phase:"action"}).result,"systemFailure");
  assert.equal(state.lingeringStatuses.length,0);
  const shield=effects.resolveSubstitutePlacement(state,{sourceEffectId:"shield",targetPokemonId:"shielded",requiredOwnerPlayerId:"b"},options);
  const marker=effects.resolvePurgeMarker(state,{sourceEffectId:"purge",actorPlayerId:"a"},options);
  assert.equal(marker.result,"resolved");
  const brought=effects.createImmutableBroughtSnapshot(state,{id:"brought",broughtByPlayer:{a:["own"],b:["rival","shielded"]}},options);
  const loaded=JSON.parse(JSON.stringify(state));
  const result=effects.resolvePostPayoutPurge(loaded,{markerStatusId:marker.status.id,broughtSnapshotId:brought.id},options);
  assert.equal(result.result,"resolved");
  assert.deepEqual(result.releasedPokemon.map(p=>p.id),["own","rival","shielded"]);
  assert.equal(result.releasedPokemon.every(p=>p.unrecoverable===true),true);
  assert.equal(loaded.pokemonRecords.find(p=>p.id==="shielded").status,"Released");
  assert.equal(loaded.pokemonRecords.find(p=>p.id==="unbrought").status,"Active");
  assert.equal(loaded.lingeringStatuses.find(s=>s.id===shield.status.id).status,"active");
  assert.equal(effects.resolvePostPayoutPurge(loaded,{markerStatusId:marker.status.id,broughtSnapshotId:brought.id},options).duplicateResolution,true);
});
