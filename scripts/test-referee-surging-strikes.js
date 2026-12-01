"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const { undeclaredFixture, passAll } = require("./referee-response-fixture.js");
const root = require("../referee-resolution-command.js");
function fixture(complete = true) {
  const game = undeclaredFixture(), event = game.state.interactionEvents[0], spent = game.state.tokenConsumptions[0];
  Object.assign(event.payload, { tokenId: "surging-strikes", tokenName: "Surging Strikes", targetPokemonIds: ["abra", "second"], targetPokemonId: "abra" });
  Object.assign(spent, { tokenDefinitionId: "surging-strikes", tokenName: "Surging Strikes" });
  Object.assign(spent.inventoryItem, { tokenDefinitionId: "surging-strikes", name: "Surging Strikes" });
  Object.assign(game.state.pokemonRecords[0], { name: "Charizard", currentSpecies: "Charizard", buffs: ["Native Ribbon"] });
  game.state.pokemonRecords.push({ id: "second", name: "Sylveon", trainerId: "a", status: "Active", rosterType: "Active", buffs: ["Native Ribbon"] });
  game.latestCompletedBattleTargets = { series: "Kanto", gym: 1, previewRequestId: "prior", pokemonIds: ["abra", "second"] };
  require("../surging-strikes-runtime.js").bind(game, event);
  return complete ? passAll(game) : game;
}
const input = game => ({ requestId: "strikes", activityId: "root", promptId: "event:root", playerId: "a", expectedVersion: game.version });
test("Surging Strikes command resolves both targets, reloads, retries, guards snapshots and undoes as one decision", () => {
  const game = fixture(), before = structuredClone(game);
  const result = root.apply(game, input(game)); assert.equal(result.ok, true, result.error);
  assert.deepEqual(game, before); assert.equal(result.resolution.outcomes.length, 2);
  assert.ok(result.resolution.outcomes.every(row => row.result === "resolved"));
  const saved = JSON.parse(JSON.stringify(result.game));
  assert.equal(root.apply(saved, input(game)).duplicate, true);
  assert.equal(saved.state.interactionEvents[0].status, "resolved");
  const forged = structuredClone(saved.state); forged.pokemonRecords[1].buffs = [];
  assert.ok(require("../referee-save-guard.js").snapshotConflict(saved, forged));
  const undo = require("../referee-resolution-undo.js"), decision = saved.undoFoundation.decisions.at(-1);
  assert.equal(undo.reason(saved, decision), ""); undo.reverse(saved, decision);
  assert.deepEqual(saved.state.pokemonRecords, before.state.pokemonRecords);
  assert.equal(Object.keys(saved.surgingStrikesRolls).length, 2);
  for(const row of Object.values(saved.surgingStrikesRolls))delete row.plan.originalEvolution;
  const repeated = root.apply(saved, { ...input(saved), requestId: "replay" });
  assert.equal(repeated.ok, true, repeated.error);
  assert.deepEqual(repeated.resolution.outcomes, result.resolution.outcomes);
});
test("Surging Strikes revalidates its exact pair and blocks pending responses", () => {
  const game = fixture(false); assert.equal(root.apply(game, input(game)).ok, false);
  const ready = passAll(game); ready.state.interactionEvents[0].payload.targetPokemonIds = ["second", "abra"];
  const before = structuredClone(ready);
  assert.equal(root.apply(ready, input(ready)).ok, false); assert.deepEqual(ready, before);
});
for (const token of ["immunity", "teleport"]) test(`Surging Strikes ${token} response does not roll or partially apply`, () => {
  let game = fixture(false);
  game.state.players[1].inventory.push({ id: "response", type: "TOKEN", tokenDefinitionId: token, name: token });
  const declared = require("../referee-response-command.js").apply(game, { requestId: "respond", activityId: "root", promptId: "event:root", playerId: "b", inventoryRecordId: "response", expectedVersion: game.version });
  assert.equal(declared.ok, true, declared.error); game = passAll(declared.game);
  const step = require("../referee-priority.js").currentInteractionPromptStep(game.state.interactionEvents[0]);
  const resolved = require("../referee-response-resolution.js").apply(game, { requestId: "response-result", activityId: "root", promptId: step.id, playerId: "b", expectedVersion: game.version });
  assert.equal(resolved.ok, true, resolved.error);
  assert.equal(resolved.game.surgingStrikesRolls, undefined);
  assert.deepEqual(resolved.game.state.pokemonRecords, game.state.pokemonRecords);
  if (token === "teleport") {
    game = resolved.game;
    game.state.gym = 2; game.state.currentPhase = "action"; game.state.phaseState["Kanto:G2"] = { currentPhase: "action" };
    game.latestCompletedBattleTargets = { series: "Kanto", gym: 2, previewRequestId: "newer", pokemonIds: [] };
    const patch = require("../referee-lifecycle.js").settle(game.state, "boundary");
    require("../referee-teleport.js").settle(game, patch, "return");
    assert.equal(game.state.interactionEvents[0].payload.teleportReturn, true);
    game = passAll(game); const event = game.state.interactionEvents[0];
    const returned = root.apply(game, { ...input(game), activityId: event.id, promptId: `event:${event.id}` });
    assert.equal(returned.ok, true, returned.error);
    assert.equal(returned.resolution.outcomes.filter(row => row.result === "resolved").length, 2);
  }
});
