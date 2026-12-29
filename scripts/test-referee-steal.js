"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const { undeclaredFixture, passAll } = require("./referee-response-fixture.js");
const root = require("../referee-resolution-command.js"), undo = require("../referee-resolution-undo.js");
function fixture(protection = "") {
  const game = undeclaredFixture(), activity = game.state.interactionEvents[0], spent = game.state.tokenConsumptions[0];
  Object.assign(activity.payload, { tokenId: "steal-token", tokenName: "Steal", targetPokemonId: "abra", targetPlayerId: "b" });
  Object.assign(spent, { tokenDefinitionId: "steal-token", tokenName: "Steal" });
  Object.assign(spent.inventoryItem, { tokenDefinitionId: "steal-token", name: "Steal" });
  game.state.pokemonRecords[0].effectBuffs = [{ id: "levels", type: "levelBonus", amount: 3, status: "active", duration: "permanent" }];
  game.state.players[1].moveAccessGrants = [{ id: "access", pokemonRecordId: "abra", moveNames: ["Spore"], status: "active" }];
  game.state.teambuilder = { activeBuildByPlayerId: { b: "build" }, buildsByPlayerId: { b: [{ id: "build", slots: [{ pokemonRecordId: "abra", moves: ["private-set"] }] }] } };
  game.state.battleTeams = { "Kanto:G1": { b: { selected: ["abra"], badgeBoosts: [2] } } };
  if (protection === "substitute") require("../token-control-effects.js").resolveSubstitutePlacement(game.state, { targetPokemonId: "abra" }, { series: "Kanto", gym: 1, makeId: () => "sub" });
  if (protection === "sticky") game.state.players[1].perks = ["Sticky Hold"];
  return game;
}
test('Dirty Tricks Steal protects the second Partner and reverses the theft and Promise together',()=>{
  const g=fixture(),s=g.state;
  Object.assign(s.players[1],{trainerClass:'Youngster',trainerClassInstanceId:'young'});
  s.classStateByPlayerId={b:{className:'Youngster',instanceId:'young',partnerPokemonId:'partner'}};
  s.pokemonRecords.push({...s.pokemonRecords[0],id:'partner',name:'Eevee'});
  Object.assign(s.interactionEvents[0].payload,{dirtyTricks:true,targetPokemonIds:['abra','partner'],targetPlayerIds:['b','b']});
  const ready=passAll(g),result=root.apply(ready,body(ready));
  assert.ok(result.ok,result.error);
  assert.deepEqual(result.resolution.transferredPokemonIds,['abra']);
  const saved=JSON.parse(JSON.stringify(result.game)),decision=saved.undoFoundation.decisions.at(-1);
  assert.equal(require('../class-partner-promise').uses(saved.state).length,1);
  assert.equal(undo.reason(saved,decision),'');
  undo.reverse(saved,decision);
  assert.deepEqual(saved.state.pokemonRecords,s.pokemonRecords);
  assert.deepEqual(saved.state.teambuilder,s.teambuilder);
  assert.equal(require('../class-partner-promise').uses(saved.state).length,0);
});
const body = game => ({ requestId: "steal", activityId: "root", promptId: "event:root", playerId: "a", expectedVersion: game.version });
for (const token of ["immunity", "smokescreen"]) test(`[B3.2] Steal ${token} response uses server routing`, t => {
  let game = fixture();
  if (token === "smokescreen") {
    t.mock.method(require("node:crypto"), "randomInt", () => 2);
    game.state.players[1].inventory.push({ id: "smoke", name: "Smokescreen", type: "TOKEN", tokenDefinitionId: token });
    game.state.pokemonRecords.push({ id: "third", name: "Abra", trainerId: "c", rosterType: "Active", status: "Active" });
  }
  const declared = require("../referee-response-command.js").apply(game, { requestId: token, activityId: "root", promptId: "event:root",
    playerId: "b", inventoryRecordId: token === "immunity" ? "item-immunity" : "smoke", expectedVersion: game.version });
  assert.equal(declared.ok, true, declared.error);
  game = passAll(declared.game);
  const step = require("../referee-priority.js").currentInteractionPromptStep(game.state.interactionEvents[0]);
  const response = require("../referee-response-resolution.js").apply(game, { requestId: "resolve-response", activityId: "root",
    promptId: step.id, playerId: "b", targetPokemonId: token === "smokescreen" ? "third" : "", expectedVersion: game.version });
  assert.equal(response.ok, true, response.error);
  assert.equal(response.game.state.pokemonRecords[0].trainerId, "b");
  if (token === "immunity") assert.equal(response.game.state.interactionEvents[0].resolution, "negated");
  else {
    game = passAll(response.game);
    const result = root.apply(game, body(game));
    assert.equal(result.ok, true, result.error);
    assert.equal(result.game.state.pokemonRecords.find(p => p.id === "third").trainerId, "a");
    assert.equal(result.game.state.pokemonRecords[0].trainerId, "b");
  }
});
for (const protection of ["", "substitute", "sticky"]) test(`[B3.2] Steal ${protection || "transfer"} server persistence, retry and undo`, () => {
  const game = passAll(fixture(protection)), before = structuredClone(game), input = body(game), result = root.apply(game, input);
  assert.equal(result.ok, true, result.error);
  assert.deepEqual(game, before);
  const saved = JSON.parse(JSON.stringify(result.game));
  assert.equal(root.apply(saved, input).duplicate, true);
  assert.equal(saved.state.pokemonRecords[0].trainerId, protection ? "b" : "a");
  assert.equal(saved.state.pokemonRecords[0].effectBuffs[0].amount, 3);
  if (!protection) {
    assert.equal(saved.state.pokemonRecords[0].effectBuffs[1].type, "moveGrant");
    assert.deepEqual(saved.state.battleTeams["Kanto:G1"].b.selected, []);
    assert.equal(saved.state.teambuilder.buildsByPlayerId.b[0].slots[0].pokemonRecordId, undefined);
    assert.ok(!JSON.stringify(result.resolution).includes("private-set"));
    assert.ok(!JSON.stringify(saved.state.effectOperations).includes("private-set"));
    for (const mutate of [state => { state.pokemonRecords[0].trainerId = "b"; },
      state => { state.battleTeams["Kanto:G1"].b.selected = ["abra"]; },
      state => { state.teambuilder.buildsByPlayerId.b[0].slots[0].pokemonRecordId = "abra"; },
      state => { state.players[1].moveAccessGrants = before.state.players[1].moveAccessGrants; }]) {
      const forged = structuredClone(saved.state); mutate(forged);
      assert.ok(require("../referee-save-guard.js").snapshotConflict(saved, forged));
    }
  }
  const decision = saved.undoFoundation.decisions.at(-1);
  assert.equal(undo.reason(saved, decision), ""); undo.reverse(saved, decision);
  assert.deepEqual(saved.state.pokemonRecords, before.state.pokemonRecords);
  assert.deepEqual(saved.state.teambuilder, before.state.teambuilder);
  assert.deepEqual(saved.state.players, before.state.players);
});

for (const protection of ['', 'substitute', 'sticky']) test('M7.6 Type Bounty with '+(protection || 'successful Steal'), () => {
  const game = passAll(fixture(protection));
  game.state.modifierInstances=[{id:'bounty',modifierId:'type-bounty',gymKey:'Kanto:G1',status:'active',parameters:{types:['Psychic','Ghost','Steel']}}];
  game.state.players[0].balance=500;
  const input=body(game),result=root.apply(game,input);
  assert.equal(result.ok,true,result.error);
  const saved=JSON.parse(JSON.stringify(result.game));
  assert.equal(root.apply(saved,input).duplicate,true);
  assert.equal(saved.state.players[0].balance,protection?500:1500);
  const payments=(saved.state.moneyLedger||[]).filter(row=>row.sourceType==='type-bounty');
  assert.equal(payments.length,protection?0:1);
  if(!protection)assert.deepEqual([payments[0].playerId,payments[0].pokemonId,payments[0].acquisitionId],['a','abra','root']);
  const decision=saved.undoFoundation.decisions.at(-1);
  assert.equal(undo.reason(saved,decision),'');undo.reverse(saved,decision);
  assert.deepEqual(saved.state.players,game.state.players);
  assert.deepEqual(saved.state.moneyLedger,game.state.moneyLedger);
});

test("[B3.2] wrong resolver, duplicate identity and moved target reject atomically", () => {
  for (const kind of ["seat", "duplicate", "moved"]) {
    const game = passAll(fixture());
    if (kind === "duplicate") game.state.pokemonRecords.push({ ...game.state.pokemonRecords[0], status: "Released" });
    if (kind === "moved") game.state.pokemonRecords[0].trainerId = "c";
    const before = structuredClone(game), result = root.apply(game, { ...body(game), ...(kind === "seat" ? { playerId: "b" } : {}) });
    assert.equal(result.ok, false);
    assert.deepEqual(game, before);
  }
});
