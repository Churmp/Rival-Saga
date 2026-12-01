"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const { planTarget, preview } = require("../surging-strikes-plan.js");
const forms = require("../team-form-rules.js");
function fixture() {
  return { state: { series: "Kanto", gym: 5, players: [{ id: "a" }, { id: "b" }],
    pokemonRecords: ["Charizard", "Gyarados"].map((name, index) => ({ id: `target-${index}`, trainerId: index ? "b" : "a",
      name, status: "Active", rosterType: "Active", buffs: ["Native Ribbon"],
      effectBuffs: [{ id: `development-${index}`, type: "levelBonus", amount: 3, duration: "permanent" }] })) },
    latestCompletedBattleTargets: { series: "Kanto", gym: 4, previewRequestId: "preview", pokemonIds: ["target-0", "target-1"] } };
}
const ids = ["target-0", "target-1"];
test("Surging Strikes previews two distinct historical targets using their current owners and separate tiers", () => {
  const game = fixture(), before = structuredClone(game), result = preview(game, ids);
  assert.equal(result.ok, true);
  assert.equal(result.historicalBattleSourceId, "Kanto:G4:preview");
  assert.deepEqual(result.results.map(result => result.playerId), ["a", "b"]);
  assert.equal(new Set(result.results.map(result => result.tierCalculation.currentTier)).size, 2);
  for (const target of result.results) {
    assert.equal(target.tierCalculation.orderedStepsBelow, 1);
    assert.equal(target.tierCalculation.replacementTierIndex, target.tierCalculation.currentTierIndex - 1);
  }
  assert.deepEqual(game, before);
  game.state.pokemonRecords[0].trainerId = "b";
  assert.deepEqual(preview(game, ids).results.map(result => result.playerId), ["b", "b"]);
});
test("Surging Strikes rejects duplicates, malformed selections and nonhistorical or non-Active identities", () => {
  for (const selection of [null, [], [ids[0]], [ids[0], ids[0]], [...ids, "third"], [ids[0], {}], [ids[0], "missing"]]) {
    assert.equal(preview(fixture(), selection).ok, false);
  }
  for (const mutate of [game => { delete game.latestCompletedBattleTargets; },
    game => { game.state.pokemonRecords[1].status = "Released"; },
    game => { game.state.pokemonRecords[1].temporary = true; },
    game => { game.state.pokemonRecords.push(structuredClone(game.state.pokemonRecords[1])); },
    game => { game.latestCompletedBattleTargets.pokemonIds = [ids[0]]; }]) {
    const game = fixture(); mutate(game); const before = structuredClone(game);
    assert.equal(preview(game, ids).ok, false);
    assert.deepEqual(game, before);
  }
});
test("Surging Strikes target plans retain each exact identity and development without applying partial state", () => {
  const game = fixture(), before = structuredClone(game); let draws = 0;
  for (const pokemon of game.state.pokemonRecords) {
    const result = planTarget(game, pokemon, { randomInt: () => { draws++; return 0; } });
    assert.equal(result.ok, true, result.reason);
    assert.equal(result.pokemonPatch.id, pokemon.id);
    assert.equal(result.pokemonPatch.trainerId, pokemon.trainerId);
    assert.deepEqual(result.pokemonPatch.effectBuffs, pokemon.effectBuffs);
    assert.deepEqual(result.pokemonPatch.buffs, pokemon.buffs);
    assert.equal(result.pokemonPatch.source, "Surging Strikes");
    assert.equal(result.tierCalculation.replacementTier, forms.tiers[result.tierCalculation.currentTierIndex - 1]);
    for (const notification of result.playerNotifications) assert.equal(notification.sourceType, "surging-strikes");
    assert.deepEqual(result.teambuilderSlotPatch({}, 1).moves, ["", "", "", ""]);
  }
  assert.equal(draws, 4);
  assert.deepEqual(game, before);
});
test("unevolved targets use their own tier without a pending evolution decision", () => {
  const game = fixture(); game.state.pokemonRecords[0].name = "Eevee";
  const result = preview(game, ids);
  assert.equal(result.ok, true);
  assert.equal(result.requiresOwnerChoice, false);
  assert.equal(result.results[1].ok, true);
  const rolled=planTarget(game, game.state.pokemonRecords[0], { randomInt: () => 0 });
  assert.equal(rolled.tierCalculation.replacementTier,'LC');
  assert.equal(rolled.requiresOwnerChoice, undefined);
});
