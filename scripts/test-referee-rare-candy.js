"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const { undeclaredFixture, passAll } = require("./referee-response-fixture.js");
const root = require("../referee-resolution-command.js"), guard = require("../referee-save-guard.js"), undo = require("../referee-resolution-undo.js");
function fixture(tokenId = "rare-candy") {
  const game = undeclaredFixture(), activity = game.state.interactionEvents[0], consumption = game.state.tokenConsumptions[0];
  const tokenName = tokenId === "rare-candy" ? "Rare Candy" : tokenId === "common-candy" ? "Common Candy" : "Rage Candy Bar";
  Object.assign(activity.payload, { tokenId, tokenName, targetPokemonId: "abra", targetPlayerId: "a" });
  Object.assign(consumption, { tokenDefinitionId: tokenId, tokenName });
  Object.assign(consumption.inventoryItem, { tokenDefinitionId: tokenId, name: tokenName });
  game.state.pokemonRecords[0].trainerId = "a";
  return passAll(game);
}
const input = game => ({ requestId: "candy-root", activityId: "root", promptId: "event:root", playerId: "a", expectedVersion: game.version });

test("ambiguous legacy Rage statuses reject atomically without adopting or deleting either record", () => {
  const game = fixture("rage-candy-bar"), effects = require("../token-control-effects.js");
  effects.resolveRageCandyBar(game.state, { targetPokemonId: "abra" }, { series: "Kanto", gym: 1, makeId: prefix => `old-${prefix}` });
  game.state.lingeringStatuses.push({ ...game.state.lingeringStatuses[0], id: "other-legacy-rage" });
  const before = structuredClone(game), result = root.apply(game, input(game));
  assert.equal(result.status, 409); assert.match(result.error, /ambiguous Rage/);
  assert.deepEqual(game, before);
});

for (const protectedTarget of [false, true]) test(`Common Candy server ${protectedTarget ? "consumes Substitute without a penalty" : "applies one permanent penalty"} and supports undo`, () => {
  const game = fixture("common-candy"), pokemon = game.state.pokemonRecords[0];
  pokemon.trainerId = "b";game.state.interactionEvents[0].payload.targetPlayerId = "b";
  if (protectedTarget) require("../token-control-effects.js").resolveSubstitutePlacement(game.state, { targetPokemonId: pokemon.id }, {
    series: game.state.series, gym: game.state.gym, makeId: () => "legacy-substitute"
  });
  const before = structuredClone(game), body = input(game), result = root.apply(game, body);
  assert.equal(result.ok, true, result.error);assert.deepEqual(game, before);
  const saved = JSON.parse(JSON.stringify(result.game));
  assert.equal(root.apply(saved, body).duplicate, true);
  if (protectedTarget) {
    assert.equal(result.resolution.result, "negated");
    assert.equal(saved.state.lingeringStatuses[0].status, "consumed");
    assert.equal((saved.state.pokemonRecords[0].effectBuffs || []).length, 0);
    const forged = structuredClone(saved.state);forged.lingeringStatuses[0].status = "active";
    assert.ok(guard.snapshotConflict(saved, forged));
  } else {
    assert.equal(saved.state.pokemonRecords[0].effectBuffs[0].amount, -1);
    const forged = structuredClone(saved.state);forged.pokemonRecords[0].effectBuffs = [];
    assert.ok(guard.snapshotConflict(saved, forged));
  }
  const decision = saved.undoFoundation.decisions.at(-1);
  assert.equal(undo.reason(saved, decision), "");undo.reverse(saved, decision);
  assert.deepEqual(saved.state.pokemonRecords, before.state.pokemonRecords);
  assert.deepEqual(saved.state.lingeringStatuses, before.state.lingeringStatuses);
});

test("server extension adopts legacy Rage identity, preserves bonuses and expires at extended boundary", () => {
  const game = fixture("rage-candy-bar"), effects = require("../token-control-effects.js");
  let sequence = 0;
  effects.resolveRageCandyBar(game.state, { targetPokemonId: "abra", requiredOwnerPlayerId: "a", sourcePlayerId: "a" }, {
    series: game.state.series, gym: 1, seriesOrder: [game.state.series], makeId: prefix => `legacy-${prefix}-${++sequence}`
  });
  const before = structuredClone(game), oldStatus = game.state.lingeringStatuses[0];
  const result = root.apply(game, input(game));
  assert.equal(result.ok, true, result.error);
  assert.deepEqual(game, before);
  const saved = JSON.parse(JSON.stringify(result.game)), status = saved.state.lingeringStatuses[0];
  assert.equal(status.id, oldStatus.id);
  assert.equal(status.serverManaged, true);
  assert.equal(status.durationGyms, 4);
  assert.equal(status.expiresAtGym, 5);
  assert.deepEqual(saved.state.pokemonRecords[0].effectBuffs.map(buff => buff.amount), [3, 252]);
  assert.equal(saved.state.pokemonRecords[0].effectBuffs.every(buff => buff.sourceStatusId === oldStatus.id), true);
  const forged = structuredClone(saved.state);delete forged.lingeringStatuses[0].serverManaged;
  assert.ok(guard.snapshotConflict(saved, forged));
  const lifecycle = require("../referee-lifecycle.js"), expiry = structuredClone(saved.state);
  expiry.gym = 4;expiry.currentPhase = "start";
  assert.equal(lifecycle.settle(expiry).statuses.length, 0);
  expiry.gym = 5;
  const patch = lifecycle.settle(expiry);
  assert.equal(patch.statuses.length, 1);
  assert.equal(patch.pokemon.length, 1);
  assert.equal(expiry.pokemonRecords[0].effectBuffs.every(buff => buff.status === "expired"), true);
  const decision = saved.undoFoundation.decisions.at(-1);
  assert.equal(undo.reason(saved, decision), "");undo.reverse(saved, decision);
  assert.deepEqual(saved.state.lingeringStatuses, before.state.lingeringStatuses);
  assert.deepEqual(saved.state.pokemonRecords, before.state.pokemonRecords);
});
test("Rare Candy server root creates one permanent level, protects the buff and undoes atomically", () => {
  const game = fixture(), before = structuredClone(game), body = input(game), result = root.apply(game, body);
  assert.equal(result.ok, true, result.error);assert.deepEqual(game, before);
  const saved = JSON.parse(JSON.stringify(result.game)), buff = saved.state.pokemonRecords[0].effectBuffs[0];
  assert.equal(buff.amount, 1);assert.equal(buff.duration, "permanent");assert.equal(buff.sourcePlayerId, "a");
  assert.equal(root.apply(saved, body).duplicate, true);
  for (const change of [pokemon => { pokemon.effectBuffs = []; }, pokemon => { pokemon.effectBuffs[0].amount = 99; }, pokemon => { pokemon.trainerId = "b"; }]) {
    const forged = structuredClone(saved.state);change(forged.pokemonRecords[0]);assert.ok(guard.snapshotConflict(saved, forged));
  }
  const unrelated = structuredClone(saved.state);unrelated.pokemonRecords[0].notes = "Unrelated note";
  assert.equal(guard.snapshotConflict(saved, unrelated), "");
  const decision = saved.undoFoundation.decisions.at(-1);assert.equal(undo.reason(saved, decision), "");undo.reverse(saved, decision);
  assert.deepEqual(saved.state.pokemonRecords, before.state.pokemonRecords);
});
for (const tokenId of ["rare-candy", "common-candy"]) test(`${tokenId} rejects moved or duplicated exact Pokemon without mutation`, () => {
  for (const duplicate of [true, false]) {
    const game = fixture(tokenId);
    if (duplicate) game.state.pokemonRecords.push(structuredClone(game.state.pokemonRecords[0]));else game.state.pokemonRecords[0].trainerId = "b";
    const before = structuredClone(game);assert.equal(root.apply(game, input(game)).ok, false);assert.deepEqual(game, before);
  }
});

test("Rare Candy server rejects a preexisting conflicting application atomically", () => {
  const game = fixture();
  game.state.pokemonRecords[0].effectBuffs = [{ id: "level-candy:root", type: "levelBonus", amount: 99,
    sourceDefinitionId: "rare-candy", sourceEventId: "root", sourceTokenId: "wrong-token", sourcePlayerId: "a" }];
  const before = structuredClone(game), result = root.apply(game, input(game));
  assert.equal(result.ok, false);
  assert.deepEqual(game, before);
  assert.equal(game.refereeResolutionReceipts?.["candy-root"], undefined);
});
test("Rage Candy server root protects linked buffs, expires them together and supports undo", () => {
  const game = fixture("rage-candy-bar"), result = root.apply(game, input(game));
  assert.equal(result.ok, true, result.error);
  const saved = JSON.parse(JSON.stringify(result.game)), pokemon = saved.state.pokemonRecords[0];
  assert.deepEqual(pokemon.effectBuffs.map(buff => buff.amount), [3, 252]);
  assert.equal(saved.state.lingeringStatuses[0].durationGyms, 2);
  const forged = structuredClone(saved.state);forged.pokemonRecords[0].effectBuffs[0].amount = 20;
  assert.ok(guard.snapshotConflict(saved, forged));
  const expiry = structuredClone(saved.state);expiry.gym = 3;expiry.currentPhase = "start";
  const patch = require("../referee-lifecycle.js").settle(expiry);
  assert.equal(patch.statuses.length, 1);assert.equal(patch.pokemon.length, 1);
  assert.equal(expiry.pokemonRecords[0].effectBuffs.every(buff => buff.status === "expired"), true);
  const decision = saved.undoFoundation.decisions.at(-1);assert.equal(undo.reason(saved, decision), "");undo.reverse(saved, decision);
  assert.deepEqual(saved.state.pokemonRecords, game.state.pokemonRecords);assert.deepEqual(saved.state.lingeringStatuses, game.state.lingeringStatuses);
});
