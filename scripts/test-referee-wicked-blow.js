"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const root = require("../referee-resolution-command.js");
const { undeclaredFixture, passAll } = require("./referee-response-fixture.js");
function fixture(t, protect = false, complete = true) {
  assert.equal(root.supportedRoots["wicked-blow"], "Wicked Blow");
  const game = undeclaredFixture(), activity = game.state.interactionEvents[0], spent = game.state.tokenConsumptions[0];
  Object.assign(activity.payload,{tokenId:"wicked-blow",tokenName:"Wicked Blow",targetPokemonId:"abra",targetPlayerId:"b"});
  Object.assign(spent,{tokenDefinitionId:"wicked-blow",tokenName:"Wicked Blow"});
  Object.assign(spent.inventoryItem,{tokenDefinitionId:"wicked-blow",name:"Wicked Blow"});
  Object.assign(game.state.pokemonRecords[0],{name:"Charizard",currentSpecies:"Charizard",effectBuffs:[{id:"dev",type:"levelBonus",amount:3,duration:"permanent"}]});
  game.latestCompletedBattleTargets={series:"Kanto",gym:1,previewRequestId:"prior",pokemonIds:["abra"]};
  require("../wicked-blow-runtime.js").bind(game,activity);
  if(protect)require("../token-control-effects.js").resolveSubstitutePlacement(game.state,{targetPokemonId:"abra"},{series:"Kanto",gym:1,makeId:()=>"sub"});
  return complete ? passAll(game) : game;
}
const input = game => ({requestId:"wicked",activityId:"root",promptId:"event:root",playerId:"a",expectedVersion:game.version});
test("current-tier read model never asks either player for an evolution choice", t => {
  const game=fixture(t);Object.assign(game.state.pokemonRecords[0],{name:"Eevee",currentSpecies:"Eevee"});
  game.members=[{userId:"actor"},{userId:"owner"}];game.state.players[0].siteUserId="actor";game.state.players[1].siteUserId="owner";
  const { view }=require("../wicked-blow-choice.js"), before=structuredClone(game);
  const owner=view(game,"owner"), actor=view(game,"actor");
  assert.deepEqual(owner.pending,[]);
  assert.deepEqual(actor.pending,[]);assert.deepEqual(game,before);
  assert.equal(owner.targets[0].preview.requiresOwnerChoice,false);
  assert.equal(owner.targets[0].preview.ok,true);
  assert.equal(owner.targets[0].preview.tierCalculation.replacementTier,'LC');
});
test("staged Wicked Blow resolves from historical identity, persists its roll and undoes development safely", t => {
  const game=fixture(t), before=structuredClone(game);
  const result=root.apply(game,input(game));assert.equal(result.ok,true,result.error);
  assert.equal(result.resolution.result,"resolved");assert.deepEqual(game,before);
  assert.deepEqual(result.game.state.pokemonRecords[0].effectBuffs,before.state.pokemonRecords[0].effectBuffs);
  assert.equal(Object.keys(result.game.wickedBlowRolls).length,1);
  const ceilings=result.game.state.lingeringStatuses.filter(s=>s.type==='evolutionary-ceiling');
  assert.equal(ceilings.length,1);assert.equal(ceilings[0].targetPokemonId,'abra');
  assert.equal(ceilings[0].maximumEvolutionTier,result.resolution.tierCalculation.currentTier);
  const saved=JSON.parse(JSON.stringify(result.game));
  assert.equal(root.apply(saved,input(game)).duplicate,true);
  for (const mutate of [s=>{s.pokemonRecords[0].name="Charizard";s.pokemonRecords[0].baseSpecies="FORGED";},
    s=>{s.pokemonRecords[0].effectBuffs=[];},s=>{s.pokemonRecords=[];}]) {
    const incoming=structuredClone(saved.state);mutate(incoming);
    assert.ok(require("../referee-save-guard.js").snapshotConflict(saved,incoming));
  }
  const decision=saved.undoFoundation.decisions.at(-1), undo=require("../referee-resolution-undo.js");
  assert.equal(undo.reason(saved,decision),"");undo.reverse(saved,decision);
  assert.deepEqual(saved.state.pokemonRecords,before.state.pokemonRecords);
  assert.equal(saved.state.lingeringStatuses.filter(s=>s.type==='evolutionary-ceiling').length,0);
  assert.equal(Object.keys(saved.wickedBlowRolls).length,1,"undo retains the revealed outcome");
  for(const row of Object.values(saved.wickedBlowRolls))delete row.plan.originalEvolution;
  const replay=root.apply(saved,{...input(saved),requestId:"wicked-replay"});
  assert.equal(replay.ok,true,replay.error);
  assert.equal(replay.resolution.replacementPokemon.name,result.resolution.replacementPokemon.name);
  assert.equal(replay.game.state.lingeringStatuses.filter(s=>s.type==='evolutionary-ceiling').length,1);
});
test("Substitute stops Wicked Blow without generating a replacement roll", t => {
  const game=fixture(t,true), before=structuredClone(game.state.pokemonRecords);
  const result=root.apply(game,input(game));assert.equal(result.ok,true,result.error);
  assert.equal(result.resolution.result,"negated");assert.deepEqual(result.game.state.pokemonRecords,before);
  assert.equal(result.game.wickedBlowRolls,undefined);
  assert.equal(result.game.state.lingeringStatuses.some(s=>s.type==='evolutionary-ceiling'),false);
});

for (const token of ["immunity","smokescreen","teleport"]) test(`Wicked Blow ${token} uses authoritative responses and retained historical source`, t => {
  let game=fixture(t,false,false);
  game.state.players[1].inventory.push({id:"response-token",name:token,type:"TOKEN",tokenDefinitionId:token});
  if(token==="smokescreen"){
    t.mock.method(require("node:crypto"),"randomInt",()=>0);
    game.state.pokemonRecords.push({id:"redirect",trainerId:"a",name:"Charizard",rosterType:"Active",status:"Active"});
    game.wickedBlowSources.root.pokemonIds.push("redirect");
  }
  const declared=require("../referee-response-command.js").apply(game,{requestId:"response",activityId:"root",promptId:"event:root",playerId:"b",inventoryRecordId:"response-token",expectedVersion:game.version});
  assert.equal(declared.ok,true,declared.error);game=passAll(declared.game);
  const step=require("../referee-priority.js").currentInteractionPromptStep(game.state.interactionEvents[0]);
  const response=require("../referee-response-resolution.js").apply(game,{requestId:"response-resolution",activityId:"root",promptId:step.id,playerId:"b",targetPokemonId:token==="smokescreen"?"redirect":"",expectedVersion:game.version});
  assert.equal(response.ok,true,response.error);game=response.game;
  assert.equal(game.wickedBlowRolls,undefined);
  if(token==="immunity"){assert.equal(game.state.interactionEvents[0].resolution,"negated");return;}
  if(token==="teleport"){
    game.state.gym=2;game.state.currentPhase="action";game.state.phaseState["Kanto:G2"]={currentPhase:"action"};
    game.latestCompletedBattleTargets={series:"Kanto",gym:2,previewRequestId:"newer",pokemonIds:[]};
    const patch=require("../referee-lifecycle.js").settle(game.state,"boundary");require("../referee-teleport.js").settle(game,patch,"return");
    assert.equal(game.state.interactionEvents[0].payload.teleportReturn,true);
  }
  game=passAll(game);const event=game.state.interactionEvents[0];
  const result=root.apply(game,{...input(game),activityId:event.id,promptId:`event:${event.id}`});
  assert.equal(result.ok,true,result.error);assert.equal(result.resolution.result,"resolved");
  assert.equal(result.resolution.pokemon.id,token==="smokescreen"?"redirect":"abra");
});
