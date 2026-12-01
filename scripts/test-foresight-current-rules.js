"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),effects=require("../token-control-effects.js"),contract=require("../token-effect-contract.js");
function fixture(){return {series:"Kanto",gym:1,players:[{id:"a"},{id:"b"}],pokemonRecords:Array.from({length:6},(_,i)=>({id:`p${i}`,trainerId:i%2?"a":"b",name:"Abra",status:"Active",rosterType:"Active"}))};}
test("Foresight marks five exact copies across Trainers without requiring distinct species",()=>{
 const state=fixture(),ids=state.pokemonRecords.slice(0,5).map(p=>p.id);
 const result=effects.resolveForesightCurse(state,{sourceEffectId:"foresight",actorPlayerId:"a",targetPokemonIds:ids});
 assert.equal(result.result,"resolved");assert.deepEqual(result.record.selectedRosterInstanceIds,ids);
 assert.equal(result.record.applicationScope,"selectedRosterInstances");assert.deepEqual(result.record.privatePayload.submittedSets,[]);
 assert.equal(result.record.selectedRosterInstanceIds.includes("p5"),false);
 assert.equal(contract.definitionFor("foresight-curse").mechanicContract.revealCompleteSubmittedSet,true);
 assert.equal(contract.activationUsabilityFor("foresight-curse").ok,true);
});
test("Foresight rejects six or duplicate selections without creating private records",()=>{
 for(const ids of [["p0","p1","p2","p3","p4","p5"],["p0","p0","p1","p2","p3"]]){
  const state=fixture(),before=structuredClone(state);
  assert.equal(effects.resolveForesightCurse(state,{sourceEffectId:"bad",targetPokemonIds:ids}).result,"systemFailure");assert.deepEqual(state,before);
 }
});

test("Foresight consumes exact Substitute once and preserves other selected copies",()=>{
 const state=fixture();
 state.lingeringStatuses=[{id:'sub',type:'substitute-attached',status:'active',targetPokemonId:'p0',series:'Kanto',gym:1,payload:{blocksNextAffectingEffect:true}}];
 const input={sourceEffectId:'f',actorPlayerId:'a',targetPokemonIds:['p0','p1','p2','p3','p4']};
 const result=effects.resolveForesightCurse(state,input,{now:'2026-11-17T12:00:00Z'});
 assert.deepEqual(result.record.excludedRosterInstanceIds,['p0']);
 assert.equal(state.lingeringStatuses[0].status,'consumed');
 const after=structuredClone(state);assert.equal(effects.resolveForesightCurse(state,input).duplicateResolution,true);assert.deepEqual(state,after);
});

