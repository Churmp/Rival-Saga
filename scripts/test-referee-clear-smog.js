"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const { undeclaredFixture, passAll } = require("./referee-response-fixture.js");
const root = require("../referee-resolution-command.js"), guard = require("../referee-save-guard.js");
const undo = require("../referee-resolution-undo.js");
function fixture(protectedTarget = false, completePriority = true) {
  const game = undeclaredFixture(), activity = game.state.interactionEvents[0], consumption = game.state.tokenConsumptions[0];
  Object.assign(activity.payload, { tokenId: "clear-smog", tokenName: "Clear Smog", targetPokemonId: "abra", targetPlayerId: "b" });
  Object.assign(consumption, { tokenDefinitionId: "clear-smog", tokenName: "Clear Smog" });
  Object.assign(consumption.inventoryItem, { tokenDefinitionId: "clear-smog", name: "Clear Smog" });
  const pokemon = game.state.pokemonRecords[0];
  pokemon.buffs = ["Battle Certification"];
  pokemon.effectBuffs = [{ id: "cert", type: "badgeReduction", amount: 1, label: "Battle Certification", clearable: true, status: "active" },
    { id: "protected", type: "levelBonus", amount: 2, clearable: false, status: "active" }];
  game.state.players[1].moveAccessGrants = [{ id: "grant", pokemonRecordId: "abra", moveNames: ["Recover"], active: true }];
  if (protectedTarget) require("../token-control-effects.js").resolveSubstitutePlacement(game.state, { targetPokemonId: "abra" }, {
    series: "Kanto", gym: 1, makeId: () => "substitute" });
  return completePriority ? passAll(game) : game;
}
const input = game => ({ requestId: "smog", activityId: "root", promptId: "event:root", playerId: "a", expectedVersion: game.version });
test("[C40] Clear Smog can restore only the recorded pre-resolution Victory Road development on undo", () => {
  const game = fixture(), training = require("../victory-road-training");
  const pokemon = game.state.pokemonRecords[0];
  Object.assign(pokemon.effectBuffs[0], { sourceType: "victory-road", duration: "permanent" });
  game.victoryRoad = { grants: [{ trainingPatch: { after: [structuredClone(pokemon)], afterStatuses: [] } }] };
  const saved = JSON.parse(JSON.stringify(root.apply(game, input(game)).game));
  const decision = saved.undoFoundation.decisions.at(-1);
  assert.equal(undo.reason(saved, decision), "");
  assert.equal(saved.state.pokemonRecords[0].effectBuffs[0].status, "removed");
  const reversed = structuredClone(saved);
  undo.reverse(reversed, decision);
  assert.deepEqual(reversed.state.pokemonRecords[0].effectBuffs, pokemon.effectBuffs);
  assert.match(training.snapshotConflict(saved, reversed.state), /development/);
  assert.equal(training.snapshotConflict(saved, reversed.state, { refereeUndo: decision }), "");
  reversed.state.pokemonRecords[0].effectBuffs[0].amount++;
  assert.match(training.snapshotConflict(saved, reversed.state, { refereeUndo: decision }), /development/);
});
test("[B3.1-SERVER] temporary-only target keeps development and Substitute", () => {
  const game = fixture(true), pokemon = game.state.pokemonRecords[0];
  pokemon.effectBuffs[0].duration = "gym";
  game.state.players[1].moveAccessGrants[0].duration = "Current Battle Phase";
  const before = structuredClone({ pokemon, grants: game.state.players[1].moveAccessGrants, statuses: game.state.lingeringStatuses });
  const result = root.apply(game, input(game));
  assert.equal(result.ok, true, result.error);
  assert.equal(result.resolution.result, "noEffect");
  assert.deepEqual(result.game.state.pokemonRecords[0], before.pokemon);
  assert.deepEqual(result.game.state.players[1].moveAccessGrants, before.grants);
  assert.deepEqual(result.game.state.lingeringStatuses, before.statuses);
});
test("[B3.1-SERVER] Immunity negates Clear Smog without removing development", () => {
  let game = fixture(false, false);
  const before = structuredClone(game.state.pokemonRecords);
  const declared = require("../referee-response-command.js").apply(game, { requestId: "smog-immunity", activityId: "root",
    promptId: "event:root", playerId: "b", inventoryRecordId: "item-immunity", expectedVersion: game.version });
  assert.equal(declared.ok, true, declared.error);
  game = passAll(declared.game);
  const step = require("../referee-priority.js").currentInteractionPromptStep(game.state.interactionEvents[0]);
  const resolved = require("../referee-response-resolution.js").apply(game, { requestId: "resolve-immunity", activityId: "root",
    promptId: step.id, playerId: "b", expectedVersion: game.version });
  assert.equal(resolved.ok, true, resolved.error);
  assert.deepEqual(resolved.game.state.pokemonRecords, before);
  assert.equal(resolved.game.state.interactionEvents[0].resolution, "negated");
});
for (const protectedTarget of [false, true]) test(`[B3.1-SERVER] Clear Smog ${protectedTarget ? "Substitute interception" : "removal"}, reload, retry, snapshot protection and undo`, () => {
  const game = fixture(protectedTarget), before = structuredClone(game), body = input(game);
  const result = root.apply(game, body);
  assert.equal(result.ok, true, result.error);
  assert.deepEqual(game, before);
  const saved = JSON.parse(JSON.stringify(result.game));
  assert.equal(root.apply(saved, body).duplicate, true);
  assert.equal(saved.state.pokemonRecords[0].effectBuffs[0].status, protectedTarget ? "active" : "removed");
  assert.equal(saved.state.pokemonRecords[0].effectBuffs[1].status, "active");
  if (!protectedTarget) {
    for (const mutate of [
      state => { state.pokemonRecords[0].effectBuffs[0].status = "active"; delete state.pokemonRecords[0].effectBuffs[0].removedByEffectId; },
      state => { state.players[1].moveAccessGrants = structuredClone(before.state.players[1].moveAccessGrants); },
      state => { state.pokemonRecords[0].buffs = ["Battle Certification"]; }
    ]) { const forged = structuredClone(saved.state); mutate(forged); assert.ok(guard.snapshotConflict(saved, forged)); }
  } else assert.equal(saved.state.lingeringStatuses[0].status, "consumed");
  const decision = saved.undoFoundation.decisions.at(-1);
  assert.equal(undo.reason(saved, decision), "");
  undo.reverse(saved, decision);
  assert.deepEqual(saved.state.pokemonRecords, before.state.pokemonRecords);
  assert.deepEqual(saved.state.players, before.state.players);
});

test("[B3.1-SERVER] duplicate exact identity and wrong resolving Trainer reject without mutation", () => {
  const game = fixture(), before = structuredClone(game);
  assert.equal(root.apply(game, { ...input(game), playerId: "b" }).status, 403);
  assert.deepEqual(game, before);
  game.state.pokemonRecords.push({ ...game.state.pokemonRecords[0], status: "Released" });
  const duplicated = structuredClone(game);
  assert.equal(root.apply(game, input(game)).status, 409);
  assert.deepEqual(game, duplicated);
});

test("[B3.1-SERVER] declaration and delayed resolution reject unavailable exact targets", () => {
  const legality = require("../token-declaration-legality.js"), controller = require("../token-control-controller.js");
  const definition = require("../token-effect-contract.js").definitionFor("clear-smog");
  for (const mutate of [
    state => state.pokemonRecords.push({ ...state.pokemonRecords[0], status: "Released" }),
    state => { state.pokemonRecords[0].status = "Released"; },
    state => { state.pokemonRecords[0].rosterType = "Legacy"; },
    state => { state.pokemonRecords[0].breederStatus = { status: "active" }; }
  ]) {
    const game = fixture(); mutate(game.state);
    const activity = game.state.interactionEvents[0]; activity.payload.declaringPlayerId = "a";
    assert.equal(legality.validate(game.state, activity, definition, { targetPokemonId: "abra" }).ok, false);
    assert.equal(controller.validateResolutionState(game.state, activity).ok, false);
  }
  const game = fixture(); game.state.pokemonRecords[0].trainerId = "c";
  assert.equal(controller.validateResolutionState(game.state, game.state.interactionEvents[0]).ok, false);
});
