"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const runtime = require("../surging-strikes-runtime.js");
function fixture() {
  const game = { state: { series: "Kanto", gym: 5, players: [{ id: "a" }, { id: "b" }],
    pokemonRecords: ["Charizard", "Gyarados"].map((name, i) => ({ id: `target-${i}`, trainerId: i ? "b" : "a",
      name, status: "Active", rosterType: "Active", buffs: ["Native Ribbon"] })) },
    latestCompletedBattleTargets: { series: "Kanto", gym: 4, previewRequestId: "preview", pokemonIds: ["target-0", "target-1"] } };
  const event = { id: "effect", actorPlayerId: "a", payload: { tokenId: "surging-strikes", targetPokemonIds: ["target-0", "target-1"] } };
  runtime.bind(game, event);
  return { game, event };
}
test("Surging Strikes binds exact targets and historical source without drawing or altering rosters", () => {
  const { game, event } = fixture(), records = structuredClone(game.state.pokemonRecords);
  game.latestCompletedBattleTargets = { series: "Kanto", gym: 5, previewRequestId: "new", pokemonIds: [] };
  assert.equal(runtime.context(game, event).game.latestCompletedBattleTargets.gym, 4);
  assert.equal(game.surgingStrikesRolls, undefined);
  assert.deepEqual(game.state.pokemonRecords, records);
  assert.throws(() => runtime.bind(game, event), /already/);
  event.payload.targetPokemonIds.reverse();
  assert.throws(() => runtime.context(game, event), /bound targets/);
});
test("separate retained results survive serialization and repeat preparation without further RNG", () => {
  let { game, event } = fixture(); let draws = 0;
  const before = structuredClone(game.state), outcomes = [];
  for (const id of event.payload.targetPokemonIds) {
    outcomes.push(runtime.prepareTarget(game, event, id, { randomInt: () => { draws++; return 0; } }));
  }
  assert.ok(outcomes.every(result => result.ok)); assert.equal(draws, 4);
  assert.equal(Object.keys(game.surgingStrikesRolls).length, 2);
  game = JSON.parse(JSON.stringify(game));
  for (let i = 0; i < 2; i++) {
    const repeated = runtime.prepareTarget(game, event, `target-${i}`, { randomInt: () => { throw Error("Retry rerolled"); } });
    assert.deepEqual(repeated.pokemonPatch, outcomes[i].pokemonPatch);
    assert.deepEqual(repeated.playerNotifications, outcomes[i].playerNotifications);
    assert.equal(repeated.teambuilderSlotPatch({}, i).pokemonRecordId, `target-${i}`);
  }
  assert.deepEqual(game.state, before);
});
test("a released target cannot roll while the other target follows its current owner", () => {
  const { game, event } = fixture(); let draws = 0;
  game.state.pokemonRecords[0].status = "Released";
  game.state.pokemonRecords[1].trainerId = "a";
  const options = { randomInt: () => { draws++; return 0; } };
  assert.equal(runtime.prepareTarget(game, event, "target-0", options).ok, false);
  assert.equal(draws, 0);
  const result = runtime.prepareTarget(game, event, "target-1", options);
  assert.equal(result.ok, true); assert.equal(result.pokemonPatch.trainerId, "a");
  assert.equal(draws, 2); assert.equal(Object.keys(game.surgingStrikesRolls).length, 1);
  assert.throws(() => runtime.prepareTarget(game, event, "unbound", options), /not a bound/);
});
test("changed development or ownership after a draw fails without overwriting or rerolling", () => {
  for (const change of [pokemon => { pokemon.buffs.push("New development"); }, pokemon => { pokemon.trainerId = "b"; }]) {
    const { game, event } = fixture();
    assert.equal(runtime.prepareTarget(game, event, "target-0", { randomInt: () => 0 }).ok, true);
    change(game.state.pokemonRecords[0]); const before = structuredClone(game);
    assert.equal(runtime.prepareTarget(game, event, "target-0", { randomInt: () => { throw Error("Rerolled"); } }).ok, false);
    assert.deepEqual(game, before);
  }
});
test("LC targets reroll at the tier floor without borrowing an owner-supplied evolution", () => {
  const {game,event}=fixture();
  game.state.pokemonRecords[0].name="Eevee";
  const result=runtime.prepareTarget(game,event,"target-0",{
    ownerEvolutionChoice:{playerId:"a",pokemonId:"target-0",speciesId:"197"},
    randomInt:()=>0
  });
  assert.ok(result.ok,result.reason);
  assert.equal(result.tierCalculation.replacementTierIndex,0);
  assert.notEqual(result.replacementSpecies,"Umbreon");
  assert.equal(Object.keys(game.surgingStrikesRolls).length,1);
});

test("paired resolver applies separate mixed-owner results in one returned transaction", () => {
  const { game, event } = fixture(), before = structuredClone(game); let draws = 0;
  const result = require("../surging-strikes-resolution.js").resolve(game, event, { randomInt: () => { draws++; return 0; } });
  assert.equal(result.resolution.result, "resolved");
  assert.deepEqual(result.resolution.outcomes.map(outcome => outcome.playerId), ["a", "b"]);
  assert.equal(draws, 4); assert.deepEqual(game, before);
  assert.equal(result.game.state.effectOperations.length, 2);
  for (const operation of result.game.state.effectOperations) {
    assert.equal(operation.sourceTokenName, "Surging Strikes");
    assert.equal(operation.undoData, undefined); assert.equal(operation.targetSnapshot, undefined);
  }
});
test("Substitute prevents only its own target without drawing that replacement", () => {
  const { game, event } = fixture();
  require("../token-control-effects.js").resolveSubstitutePlacement(game.state, { targetPokemonId: "target-0" },
    { series: "Kanto", gym: 5, makeId: () => "shield" });
  const before = structuredClone(game); let draws = 0;
  const result = require("../surging-strikes-resolution.js").resolve(game, event, { randomInt: () => { draws++; return 0; } });
  assert.deepEqual(result.resolution.outcomes.map(outcome => outcome.result), ["negated", "resolved"]);
  assert.equal(draws, 2); assert.deepEqual(game, before);
  assert.deepEqual(result.game.state.pokemonRecords[0], before.state.pokemonRecords[0]);
  assert.equal(result.game.state.lingeringStatuses.find(status => status.id === "shield").status, "consumed");
});
test("second-target runtime failure cannot leak a partially resolved first target", () => {
  const { game, event } = fixture(), before = structuredClone(game); let draws = 0;
  assert.throws(() => require("../surging-strikes-resolution.js").resolve(game, event, {
    randomInt: () => { if (++draws === 3) throw Error("Injected RNG failure"); return 0; }
  }), /Injected RNG failure/);
  assert.equal(draws, 3); assert.deepEqual(game, before);
});
test("a released target records a separate failure while the valid target resolves", () => {
  const { game, event } = fixture(); game.state.pokemonRecords[0].status = "Released";
  const result = require("../surging-strikes-resolution.js").resolve(game, event, { randomInt: () => 0 });
  assert.deepEqual(result.resolution.outcomes.map(outcome => outcome.result), ["noEffect", "resolved"]);
  assert.equal(result.game.state.pokemonRecords[0].status, "Released");
});
