"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),effects=require("../token-control-effects.js");
function fixture(){return {series:"Kanto",gym:1,players:[{id:"a"},{id:"b"}],pokemonRecords:[{id:"own",trainerId:"a",name:"Abra",status:"Active",rosterType:"Active"},{id:"new",trainerId:"b",name:"Abra",status:"Active",rosterType:"Active"}],lingeringStatuses:[]};}
const parent={id:"root",status:"pending",actorPlayerId:"a",definitionId:"rare-candy",targetScope:"rosterInstance",targetPokemonId:"own",consumptionRecordId:"spent",cost:100};
const options={effectSemantics:()=>({beneficial:true}),validateRecipient:()=>({ok:true})};
for (const definitionId of ["rare-candy", "rage-candy-bar", "substitute", "safeguard"]) {
 test(definitionId==='safeguard' ? 'Snatch rejects Safeguard because it is not a Pokemon buff' : `Snatch resolves ${definitionId} once for its recipient without moving original costs`,()=>{
  const state=fixture();state.players[0].money=900;state.players[1].money=1000;
  const originalPokemon=structuredClone(state.pokemonRecords[0]),players=structuredClone(state.players);
  const effect={...parent,definitionId,...(definitionId==="safeguard"?{targetScope:"singlePlayer",targetPlayerId:"a",targetPokemonId:""}:{})};
  const input={parent:effect,responderPlayerId:"b",targetPokemonId:definitionId==="safeguard"?"":"new"};
  const result=effects.resolveSnatchedBenefit(state,input);
  if(definitionId==='safeguard') {
    assert.equal(result.result,'blocked');assert.deepEqual(state.players,players);
    assert.deepEqual(state.pokemonRecords[0],originalPokemon);assert.equal(state.lingeringStatuses.length,0);return;
  }
  assert.equal(result.result,"resolved",result.reason);
  assert.deepEqual(state.players,players);assert.deepEqual(state.pokemonRecords[0],originalPokemon);
  assert.equal(result.operation.originalActorPlayerId,"a");assert.equal(result.operation.beneficiaryPlayerId,"b");
  if(definitionId==="rare-candy")assert.equal(state.pokemonRecords[1].effectBuffs[0].sourcePlayerId,"a");
  else assert.equal(state.lingeringStatuses[0].targetPlayerId,"b");
  assert.equal((state.copiedTokenRelationships||[]).length,0);
  const saved=structuredClone(state);
  assert.equal(effects.resolveSnatchedBenefit(state,input).duplicateResolution,true);
  assert.deepEqual(state,saved);
  assert.equal(effects.resolveSnatchedBenefit(state,{...input,responderPlayerId:"a"}).result,"blocked");
  assert.deepEqual(state,saved);
  const reloaded=JSON.parse(JSON.stringify(state));
  assert.equal(effects.resolveSnatchedBenefit(reloaded,input).duplicateResolution,true);
  assert.deepEqual(reloaded,saved);
  effects.restore(reloaded,result.operation.undoData);
  assert.deepEqual(reloaded.pokemonRecords[0],originalPokemon);
  assert.deepEqual(reloaded.players,players);
  assert.equal((reloaded.pokemonRecords[1].effectBuffs||[]).length,0);
  assert.equal(reloaded.lingeringStatuses.length,0);
  assert.equal(reloaded.effectOperations.length,0);
 });
}
test("Snatch plans only recipient changes and preserves source/cost data without mutation",()=>{
 const state=fixture(),before=structuredClone(state),original=structuredClone(parent);
 const plan=effects.planSnatchResponse(state,{parent,responderPlayerId:"b",targetPokemonId:"new"},options);
 assert.equal(plan.ok,true);assert.deepEqual(plan.targetPatch,{targetPlayerId:"b",targetPokemonId:"new",targetScope:"rosterInstance"});
 assert.equal(plan.originalActorPlayerId,"a");assert.equal(plan.createsOngoingTokenCopies,false);
 assert.deepEqual(parent,original);assert.deepEqual(state,before);
});
test("Snatch rejects unsupported benefits before mutation and rolls back a failed benefit",()=>{
 const state=fixture(),before=structuredClone(state);
 assert.equal(effects.resolveSnatchedBenefit(state,{parent:{...parent,definitionId:"unknown"},responderPlayerId:"b",targetPokemonId:"new"}).result,"blocked");
 assert.deepEqual(state,before);
 const result=effects.resolveSnatchedBenefit(state,{parent:{...parent,definitionId:"substitute"},responderPlayerId:"b",targetPokemonId:"new"},{makeId:()=>{throw new Error("Injected failure");}});
 assert.equal(result.result,"systemFailure");
 assert.deepEqual(state.pokemonRecords,before.pokemonRecords);assert.deepEqual(state.players,before.players);
 assert.deepEqual(state.lingeringStatuses,[]);assert.deepEqual(state.effectOperations,[]);
});
test("Snatch rejects harmful, rival-targeted, global, resolved and unsupported benefits",()=>{
 for(const change of [{status:"resolved"},{targetScope:"tableWide"},{targetPokemonId:"new"}])assert.equal(effects.planSnatchResponse(fixture(),{parent:{...parent,...change},responderPlayerId:"b",targetPokemonId:"new"},options).ok,false);
 for(const overrides of [{effectSemantics:()=>({beneficial:false})},{validateRecipient:null},{validateRecipient:()=>({ok:false,reason:"Species conflict"})}])assert.equal(effects.planSnatchResponse(fixture(),{parent,responderPlayerId:"b",targetPokemonId:"new"},{...options,...overrides}).ok,false);
});
test("Safeguard protects the original beneficiary and Embargo prevents the responder",()=>{
 const state=fixture();effects.resolveSafeguard(state,{sourceEffectId:"guard",targetPlayerId:"a"});
 assert.match(effects.planSnatchResponse(state,{parent,responderPlayerId:"b",targetPokemonId:"new"},options).reason,/Safeguard/);
 state.lingeringStatuses=[];effects.resolveEmbargo(state,{sourceEffectId:"embargo",targetPlayerId:"b"});
 assert.match(effects.planSnatchResponse(state,{parent,responderPlayerId:"b",targetPokemonId:"new"},options).reason,/Embargo/);
});
