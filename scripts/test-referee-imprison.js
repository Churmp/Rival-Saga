"use strict";
const nodeTest = require("node:test"), assert = require("node:assert/strict");
const { undeclaredFixture, passAll } = require("./referee-response-fixture.js");
const root = require("../referee-resolution-command.js"), effects = require("../token-control-effects.js");
for (const [tokenId, tokenName, statusType, catalogId] of [["imprison-curse","Imprison","curse-imprison","imprison"]]) {
const test = (name, fn) => nodeTest(`${tokenName}: ${name.replace(/B4.1 /g, "").replace(/Imprison/g, "Curse")}`, fn);
function fixture(t) {
  const game = undeclaredFixture(), event = game.state.interactionEvents[0], spent = game.state.tokenConsumptions[0];
  Object.assign(event.payload, { tokenId: tokenId, tokenName: tokenName, targetPokemonId: "abra", targetPlayerId: "b", speciesName: "Gible" });
  Object.assign(spent, { tokenDefinitionId: tokenId, tokenName: tokenName });
  Object.assign(spent.inventoryItem, { tokenDefinitionId: tokenId, name: tokenName });
  game.state.pokemonRecords = [
    { id: "abra", name: "Gible", trainerId: "b", status: "Active", rosterType: "Active" },
    { id: "copy", name: "Gible", trainerId: "a", status: "Active", rosterType: "Active" },
    { id: "other", name: "Pikachu", trainerId: "c", status: "Active", rosterType: "Active" }
  ];
  return game;
}
function resolve(game) {
  game = passAll(game);
  return root.apply(game, { requestId: "toxic", activityId: game.state.interactionEvents[0].id, promptId: `event:${game.state.interactionEvents[0].id}`, playerId: "a", expectedVersion: game.version });
}
function nature(state, pokemonId) {
  const pokemon = state.pokemonRecords.find(record => record.id === pokemonId);
  return require("../server-team-rules.js").createValidationContext(state, Date.now()).teambuilderEffectiveSlot({ pokemonRecordId: pokemonId, nature: "Adamant" }, pokemon).nature;
}
test("B4.1 Imprison enforces species-wide neutral Nature without inventory mutation and supports serialized undo", t => {
  const game = fixture(t), inventories = structuredClone(game.state.players.map(player => player.inventory));
  const result = resolve(game); assert.equal(result.ok, true, result.error);
  const saved = JSON.parse(JSON.stringify(result.game));
  assert.equal(nature(saved.state, "abra"), ""); assert.equal(nature(saved.state, "copy"), "");
  assert.equal(nature(saved.state, "other"), "Adamant");
  assert.deepEqual(saved.state.players.map(player => player.inventory), inventories);
  const decision = saved.undoFoundation.decisions.at(-1), undo = require("../referee-resolution-undo.js");
  assert.equal(undo.reason(saved, decision), ""); undo.reverse(saved, decision);
  assert.equal(nature(saved.state, "abra"), "Adamant");
});
test("B4.1 Imprison consumes only the protected copy's Substitute", t => {
  const game = fixture(t);
  effects.resolveSubstitutePlacement(game.state, { targetPokemonId: "abra" }, { series: "Kanto", gym: 1, makeId: () => "shield" });
  const result = resolve(game); assert.equal(result.ok, true, result.error);
  assert.equal(nature(result.game.state, "abra"), "Adamant"); assert.equal(nature(result.game.state, "copy"), "");
  assert.equal(result.game.state.lingeringStatuses.find(status => status.id === "shield").status, "consumed");
});
test("B4.1 server lifecycle expires Imprison at its matching phase once and restores configured Nature", t => {
  const result = resolve(fixture(t)); assert.equal(result.ok, true, result.error);
  const state = JSON.parse(JSON.stringify(result.game.state)), lifecycle = require("../referee-lifecycle.js");
  state.gym = 3; state.phaseState["Kanto:G3"] = { currentPhase: "gymStart" };
  assert.equal(lifecycle.settle(state, "before").statuses.length, 0);
  state.phaseState["Kanto:G3"].currentPhase = "action";
  const expired = lifecycle.settle(state, "boundary");
  assert.equal(expired.statuses.length, 1); assert.equal(expired.statuses[0].after.status, "expired");
  assert.equal(nature(state, "abra"), "Adamant");
  assert.equal(lifecycle.settle(state, "retry").statuses.length, 0);
});

function response(game, tokenId, targetPokemonId = "") {
  game.state.players[1].inventory.push({ id: "response", name: tokenId[0].toUpperCase() + tokenId.slice(1), type: "TOKEN", tokenDefinitionId: tokenId });
  const declared = require("../referee-response-command.js").apply(game, { requestId: "respond", activityId: "root", promptId: "event:root", playerId: "b", inventoryRecordId: "response", expectedVersion: game.version });
  assert.equal(declared.ok, true, declared.error);
  const ready = passAll(JSON.parse(JSON.stringify(declared.game)));
  const result = require("../referee-response-resolution.js").apply(ready, { requestId: "response-resolve", activityId: "root", promptId: declared.response.promptStepId, playerId: "b", targetPokemonId, expectedVersion: ready.version });
  assert.equal(result.ok, true, result.error);
  return result.game;
}
test("Immunity negates the whole species Curse", t => {
  const game = response(fixture(t), "immunity");
  assert.equal(game.state.interactionEvents[0].resolution, "negated");
  assert.equal(nature(game.state, "abra"), "Adamant");
  assert.equal(nature(game.state, "copy"), "Adamant");
});
test("Imprison Smokescreen redirects the species as well as its exact anchor", t => {
  t.mock.method(require("node:crypto"), "randomInt", () => 0);
  let game = fixture(t); game.state.pokemonRecords.push({ id: "redirect", name: "Pikachu", trainerId: "a", status: "Active", rosterType: "Active" });
  game = response(game, "smokescreen", "redirect");
  assert.equal(game.state.interactionEvents[0].payload.speciesName, "Pikachu");
  const result = resolve(game); assert.equal(result.ok, true, result.error);
  assert.equal(nature(result.game.state, "abra"), "Adamant");
  assert.equal(nature(result.game.state, "other"), "");
  assert.equal(nature(result.game.state, "redirect"), "");
});
test("Imprison Teleport retains the anchor and resolves once after return", t => {
  let game = response(fixture(t), "teleport");
  assert.equal(game.state.interactionEvents[0].resolution, "delayed");
  game.state.gym = 2; game.state.phaseState["Kanto:G2"] = { currentPhase: "action" };
  const patch = require("../referee-lifecycle.js").settle(game.state, "boundary");
  require("../referee-teleport.js").settle(game, patch, "return");
  const result = resolve(game); assert.equal(result.ok, true, result.error);
  assert.equal(nature(result.game.state, "abra"), "");
  assert.equal(result.game.state.tokenConsumptions.length, 2);
  const saved = JSON.parse(JSON.stringify(result.game));
  assert.equal(root.apply(saved, { requestId: "toxic", activityId: game.state.interactionEvents[0].id, promptId: `event:${game.state.interactionEvents[0].id}`, playerId: "a", expectedVersion: game.version }).duplicate, true);
});
test("Imprison legacy expiry and declaration identity reject ambiguous or unavailable anchors", t => {
  const game = fixture(t), legality = require("../token-declaration-legality.js"), definition = require("../token-effect-contract.js").definitionFor(tokenId);
  const activity = game.state.interactionEvents[0];activity.payload.declaringPlayerId = "a";
  for (const mutate of [s => s.pokemonRecords.push({...s.pokemonRecords[0]}), s => s.pokemonRecords[0].status = "Released", s => s.pokemonRecords[0].rosterType = "Legacy"]) {
    const state = structuredClone(game.state); mutate(state);
    assert.equal(legality.validate(state, activity, definition, { targetPokemonId: "abra" }).ok, false);
  }
  const result = resolve(game);assert.equal(result.ok,true,result.error);
  const state = result.game.state;state.lingeringStatuses[0].id = "legacy-toxic";
  state.gym = 3;state.phaseState["Kanto:G3"] = {currentPhase:"action"};
  assert.equal(require("../referee-lifecycle.js").settle(state,"legacy-expiry").statuses.length,1);
});


test("Imprison Counterspell restores only the exact spent Token on cooldown while Immunity remains", t => {
  let game = fixture(t);
  game.state.players[0].inventory.push({id:"counter-a",name:"Counterspell",type:"TOKEN",tokenDefinitionId:"counterspell"});
  const declare = require("../referee-response-command.js"), responses = require("../referee-response-resolution.js"), priority = require("../referee-priority.js");
  let result = declare.apply(game,{requestId:"immune",activityId:"root",promptId:"event:root",playerId:"b",inventoryRecordId:"item-immunity",expectedVersion:game.version});
  assert.equal(result.ok,true,result.error);game=result.game;
  result=declare.apply(game,{requestId:"counter",activityId:"root",promptId:result.response.promptStepId,playerId:"a",inventoryRecordId:"counter-a",expectedVersion:game.version});
  assert.equal(result.ok,true,result.error);game=passAll(result.game);
  for(let i=0;i<2;i++) {
    const step=priority.currentInteractionPromptStep(game.state.interactionEvents[0]);
    result=responses.apply(game,{requestId:`counter-resolve-${i}`,activityId:"root",promptId:step.id,playerId:step.actorPlayerId,expectedVersion:game.version});
    assert.equal(result.ok,true,result.error);game=result.game;if(game.state.interactionEvents[0].status === "open") game=passAll(game);
  }
  assert.equal(nature(game.state,"abra"),"Adamant");
  const restored=game.state.players[0].inventory.find(i=>i.id==="item-root");assert.ok(restored);assert.equal(restored.tokenRuntimeState.kind,"cooldown");
});
test("Imprison Curse Immunity precedes Substitute; wrong-seat resolution and status forgery reject", t => {
  let game=fixture(t);effects.resolveSubstitutePlacement(game.state,{targetPokemonId:"abra"},{series:"Kanto",gym:1,makeId:()=>"shield"});
  game.state.lingeringStatuses.push({id:"immune",type:"curse-immunity",status:"active",series:"Kanto",gym:1,targetPokemonId:"abra",applicationScope:"rosterInstance",payload:{curseImmune:true}});
  game=passAll(game);const before=structuredClone(game);
  assert.equal(root.apply(game,{requestId:"wrong",activityId:"root",promptId:"event:root",playerId:"b",expectedVersion:game.version}).status,403);assert.deepEqual(game,before);
  const result=resolve(game);assert.equal(result.ok,true,result.error);
  assert.equal(nature(result.game.state,"abra"),"Adamant");assert.equal(nature(result.game.state,"copy"),"");
  assert.equal(result.game.state.lingeringStatuses.find(s=>s.id==="shield").status,"active");
  const forged=structuredClone(result.game.state);forged.lingeringStatuses.find(s=>s.type===statusType).status="expired";
  assert.ok(require("../referee-save-guard.js").snapshotConflict(result.game,forged));
});
test("Imprison is available to Taunt in Control timing and unavailable after Team Lock", t => {
  const game=fixture(t);game.state.interactionEvents=[];
  game.state.players[0].inventory.push({id:"toxic-owned",name:tokenName,type:"TOKEN",tokenDefinitionId:catalogId});
  const available=()=>require("../taunt-runtime.js").available(game.state,"a","toxic-owned",{game});
  assert.equal(available().ok,true,available().reason);
  game.state.phaseState["Kanto:G1"]={currentPhase:"battle",battlePhase:{substep:"teamLock"}};
  assert.equal(available().ok,false);
});

}


nodeTest('Imprison Sabotage updates only affected private locked stats',()=>{
 const state={series:'Kanto',gym:1,phaseState:{'Kanto:G1':{currentPhase:'battle',battlePhase:{substep:'sabotage'}}},pokemonRecords:[{id:'one',name:'Abra',trainerId:'a'},{id:'copy',name:'Abra',trainerId:'b'}],lingeringStatuses:[{id:'curse',type:'curse-imprison',status:'active',targetPokemonName:'Abra',applicationScope:'globalSpecies',excludedRosterInstanceIds:['copy'],payload:{noEvs:true,noIvs:true,neutralNature:true}}],battleTeams:{'Kanto:G1':{a:{locked:true,lockedSlots:[{pokemonRecordId:'one',setSnapshot:{nature:'Adamant',evs:{atk:252},ivs:{atk:31},moves:['Psychic'],item:'Leftovers'}}]},b:{locked:true,lockedSlots:[{pokemonRecordId:'copy',setSnapshot:{nature:'Timid',evs:{spe:252},ivs:{spe:31}}}]}}}};
 const before=structuredClone(state);require('../referee-curse-sets.js').apply(state,['curse']);
 assert.equal(state.battleTeams['Kanto:G1'].a.lockedSlots[0].setSnapshot.nature,'');assert.deepEqual(Object.values(state.battleTeams['Kanto:G1'].a.lockedSlots[0].setSnapshot.ivs),[0,0,0,0,0,0]);
 assert.deepEqual(state.battleTeams['Kanto:G1'].b,before.battleTeams['Kanto:G1'].b);assert.deepEqual(state.battleTeams['Kanto:G1'].a.lockedSlots[0].setSnapshot.moves,['Psychic']);
});

nodeTest('Imprison coexists with an item Curse and does not erase held items or configured development',()=>{
 const state={series:'Kanto',gym:1,players:[{id:'a'}],pokemonRecords:[{id:'one',name:'Abra',trainerId:'a',status:'Active',rosterType:'Active'}],lingeringStatuses:[],log:[]};
 let n=0;const options={series:'Kanto',gym:1,phase:'action',makeId:()=> 'status-'+(++n)};
 for(const tokenId of ['toxic-curse','imprison-curse']) assert.equal(effects.resolveStandardCurse(state,{tokenId,targetPokemonId:'one',sourceEffectId:tokenId},options).result,'resolved');
 const configured={nature:'Adamant',evs:{atk:252},ivs:{atk:31},item:'Leftovers'},before=structuredClone(configured);
 const effective=require('../server-team-rules.js').createValidationContext(state,Date.now()).teambuilderEffectiveSlot(configured,state.pokemonRecords[0]);
 assert.equal(effective.item,'Toxic Orb');assert.equal(effective.nature,'');assert.equal(effective.evs.atk,0);assert.equal(effective.ivs.atk,0);assert.deepEqual(configured,before);
});

nodeTest('Shared Sabotage set update preserves stats while applying each forced item',()=>{
 for(const item of ['Toxic Orb','Iron Ball','Flame Orb']) {
  const state={series:'Kanto',gym:1,phaseState:{'Kanto:G1':{currentPhase:'battle'}},pokemonRecords:[{id:'p',name:'Abra'}],lingeringStatuses:[{id:'s',status:'active',applicationScope:'globalSpecies',targetPokemonName:'Abra',payload:{forcedItem:item}}],battleTeams:{'Kanto:G1':{a:{locked:true,lockedSlots:[{pokemonRecordId:'p',setSnapshot:{item:'Leftovers',nature:'Adamant',evs:{atk:252},ivs:{atk:31},moves:['Psychic']}}]}}}};
  require('../referee-curse-sets.js').apply(state,['s']);const set=state.battleTeams['Kanto:G1'].a.lockedSlots[0].setSnapshot;
  assert.deepEqual(set,{item,nature:'Adamant',evs:{atk:252},ivs:{atk:31},moves:['Psychic']});
 }
});
