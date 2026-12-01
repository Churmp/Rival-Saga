"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const { undeclaredFixture, passAll } = require("./referee-response-fixture.js");
const roots = require("../referee-resolution-command.js"), undo = require("../referee-resolution-undo.js");
function fixture() {
  const game = undeclaredFixture(), activity = game.state.interactionEvents[0], consumption = game.state.tokenConsumptions[0];
  Object.assign(activity.payload, { tokenId: "substitute", tokenName: "Substitute", targetPokemonId: "abra" });
  Object.assign(consumption, { tokenDefinitionId: "substitute", tokenName: "Substitute" });
  Object.assign(consumption.inventoryItem, { tokenDefinitionId: "substitute", name: "Substitute" });
  game.state.pokemonRecords[0].trainerId = "a";
  return game;
}
function resolve(game) {
  const ready = passAll(game);
  const result = roots.apply(ready, { requestId: "attach", activityId: "root", promptId: "event:root", playerId: "a", expectedVersion: ready.version });
  assert.equal(result.ok, true, result.error); return result;
}
test("Substitute attaches once to the exact instance and resolution/whole-use undo retain exact inventory", () => {
  const original = fixture(); original.state.pokemonRecords.push({ ...original.state.pokemonRecords[0], id: "second-abra" });
  const result = resolve(original), game = JSON.parse(JSON.stringify(result.game));
  assert.equal(game.state.lingeringStatuses.length, 1);
  assert.equal(game.state.lingeringStatuses[0].targetPokemonId, "abra");
  assert.equal(game.state.lingeringStatuses[0].durationGyms, null);
  const decision = game.undoFoundation.decisions.at(-1);
  assert.equal(undo.reason(game, decision), ""); assert.equal(undo.wholeUseReason(game, decision), "");
  undo.reverse(game, decision, { wholeUse: true });
  assert.equal(game.state.lingeringStatuses.length, 0);
  assert.equal(game.state.players[0].inventory.filter(i => i.id === "item-root").length, 1);
  assert.equal(game.state.tokenConsumptions[0].status, "refunded");
});
test("lost ownership, released target and duplicate attachment have no effect without refunding a confirmed Substitute", () => {
  for (const mutate of [game => game.state.pokemonRecords[0].trainerId = "b", game => game.state.pokemonRecords[0].status = "Released",
    game => game.state.pokemonRecords[0].rosterType = "Legacy", game => require("../token-control-effects.js").resolveSubstitutePlacement(game.state,
      { targetPokemonId: "abra" }, { series: "Kanto", gym: 1, makeId: () => "already-attached" })]) {
    const game = fixture(); mutate(game); const before = structuredClone(game.state.lingeringStatuses);
    const result = resolve(game);
    assert.equal(result.resolution.result, "noEffect");
    assert.deepEqual(result.game.state.lingeringStatuses, before);
    assert.equal(result.game.state.tokenConsumptions[0].status, "consumed");
  }
});

test("ambiguous Substitute identity fails atomically regardless of duplicate ordering", () => {
  for (const rivalFirst of [false, true]) {
    let game = fixture();
    const duplicate = { ...game.state.pokemonRecords[0], trainerId: "b" };
    if (rivalFirst) game.state.pokemonRecords.unshift(duplicate);
    else game.state.pokemonRecords.push(duplicate);
    game = passAll(game);
    const before = structuredClone(game);
    const result = roots.apply(game, { requestId: "ambiguous", activityId: "root", promptId: "event:root", playerId: "a", expectedVersion: game.version });
    assert.equal(result.ok, false);assert.match(result.error, /duplicated/);
    assert.deepEqual(game, before);
  }
});
