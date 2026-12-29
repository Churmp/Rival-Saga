"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const { plan } = require("../wicked-blow-plan.js");
test("a Sylveon roll awards Eevee without a forced branch, including after an old source lock", () => {
  for (const [planner, sourceTier] of [[plan, "ultra"], [require("../surging-strikes-plan.js").planTarget, "great-elite"]]) {
    const game = fixture(), pokemon = game.state.pokemonRecords[0];
    game.state.pokemonTierOverrides = { charizard: { balanceTier: sourceTier, displayName: "Charizard" } };
    Object.assign(pokemon, { seriesEvolutionLockSpeciesId: "6", seriesEvolutionLockSpeciesName: "Charizard",
      seriesEvolutionLockSeriesId: "Kanto", seriesEvolutionLockCreatedAt: "old" });
    const preview = planner(game, pokemon, { preview: true });
    assert.equal(preview.ok, true, preview.reason);
    let result;
    for (let index = 0; index < preview.poolSize; index++) {
      let draws = 0;
      const candidate = planner(game, pokemon, { randomInt: () => draws++ ? 0 : index });
      if (candidate.rolledSpecies === "Sylveon") { result = candidate; break; }
    }
    assert.ok(result, "Sylveon must be a legal draw in its exact tier");
    assert.equal(result.replacementSpecies, "Eevee");
    assert.equal(result.pokemonPatch.acquiredSpeciesName, "Eevee");
    for (const field of ["seriesEvolutionLockSpeciesId", "seriesEvolutionLockSpeciesName", "seriesEvolutionLockSeriesId", "seriesEvolutionLockCreatedAt"]) {
      assert.equal(result.pokemonPatch[field], "");
    }
    assert.deepEqual(result.playerNotifications, []);
    assert.deepEqual(result.pokemonPatch.effectBuffs, pokemon.effectBuffs);
  }
});
function fixture(name = "Charizard") {
  const pokemon = { id: "target", trainerId: "a", name, status: "Active", rosterType: "Active",
    effectBuffs: [{ id: "development", type: "levelBonus", amount: 3, duration: "permanent" }], buffs: ["Native Ribbon"] };
  return { state: { series: "Kanto", gym: 5, players: [{ id: "a" }, { id: "b" }], pokemonRecords: [pokemon] },
    latestCompletedBattleTargets: { series: "Kanto", gym: 4, previewRequestId: "preview", pokemonIds: [pokemon.id] } };
}
test("Wicked Blow preview calculates two ordered tiers without RNG or state mutation", () => {
  const game = fixture(), before = structuredClone(game);
  const result = plan(game, game.state.pokemonRecords[0], { preview: true, randomInt: () => { throw Error("Preview rolled"); } });
  assert.equal(result.ok, true, result.reason);
  assert.equal(result.tierCalculation.currentTier, "Safari Elite");
  assert.equal(result.tierCalculation.replacementTier, "LC Elite");
  assert.equal(result.historicalBattleSourceId, "Kanto:G4:preview");
  assert.deepEqual(game, before);
});
test("server reroll plan preserves identity and development and rebuilds species-specific draft fields", () => {
  const game = fixture(), pokemon = game.state.pokemonRecords[0], before = structuredClone(game); let rolls = 0;
  const result = plan(game, pokemon, { randomInt: limit => { assert.ok(limit > 0); rolls++; return 0; }, now: "2026-11-15T12:00:00Z" });
  assert.equal(result.ok, true, result.reason); assert.equal(rolls, 2);
  assert.equal(result.pokemonPatch.id, pokemon.id); assert.equal(result.pokemonPatch.trainerId, pokemon.trainerId);
  assert.deepEqual(result.pokemonPatch.effectBuffs, pokemon.effectBuffs);
  assert.deepEqual(result.pokemonPatch.buffs, pokemon.buffs);
  assert.equal(result.pokemonPatch.acquisitionTier, "lc");
  assert.equal(result.pokemonPatch.gameCornerMetadata.battleTierLabel, "LC Elite");
  const slot = result.teambuilderSlotPatch({ moves: ["old move"], ability: "old ability" }, 2);
  assert.equal(slot.pokemonRecordId, pokemon.id); assert.deepEqual(slot.moves, ["", "", "", ""]);
  assert.equal(slot.ability, ""); assert.equal(slot.slotIndex, 2);
  assert.deepEqual(game, before);
});
test("missing history, released/temporary targets and duplicate identity cannot roll", () => {
  for (const mutate of [game => { delete game.latestCompletedBattleTargets; },
    game => { game.state.pokemonRecords[0].status = "Released"; },
    game => { game.state.pokemonRecords[0].temporary = true; },
    game => { game.state.pokemonRecords.push(structuredClone(game.state.pokemonRecords[0])); }]) {
    const game = fixture(); mutate(game);
    assert.equal(plan(game, game.state.pokemonRecords[0], { randomInt: () => { throw Error("Invalid target rolled"); } }).ok, false);
  }
  const game = fixture(); game.state.pokemonRecords[0].trainerId = "b";
  assert.equal(plan(game, game.state.pokemonRecords[0], { preview: true }).ok, true);
});
test("current species tier ignores hypothetical evolutions, old locks and owner choices", () => {
  const game = fixture("Sylveon"), pokemon = game.state.pokemonRecords[0];
  const baseline = plan(game, pokemon, { preview: true });
  assert.equal(baseline.ok, true, baseline.reason);
  assert.equal(baseline.tierCalculation.currentSpecies, "Sylveon");
  Object.assign(pokemon, { seriesEvolutionLockSpeciesId: "136", seriesEvolutionLockSpeciesName: "Flareon", seriesEvolutionLockSeriesId: "Kanto" });
  assert.deepEqual(plan(game, pokemon, { preview: true, ownerEvolutionChoice: { playerId: "a", pokemonId: "target", speciesId: "136" } }).tierCalculation, baseline.tierCalculation);
  const eevee = fixture("Eevee");
  const result = plan(eevee, eevee.state.pokemonRecords[0], { preview: true });
  assert.equal(result.requiresOwnerChoice, undefined);
  assert.equal(result.ok, true);
  assert.equal(result.tierCalculation.currentTier,'LC');
  assert.equal(result.tierCalculation.replacementTier,'LC');
});

test("regional evolution paths preserve exact form lineage and ordinary Farfetch'd stays separate", () => {
  const catalog = require("../reroll-evolution-catalog.js").createCatalog();
  for (const [name, root] of [["Graveler-Alola", "Geodude-Alola"], ["Raticate-Alola", "Rattata-Alola"],
    ["Sirfetch’d", "Farfetch’d-Galar"], ["Cursola", "Corsola-Galar"]]) {
    assert.equal(catalog.teambuilderEvolutionRoot(catalog.teambuilderSpeciesByName(name)).name, root);
  }
  assert.equal(catalog.teambuilderReachableEvolutionOptions("Farfetch’d").length, 1);
  const game = fixture("Grimer-Alola");
  assert.equal(plan(game, game.state.pokemonRecords[0], {preview:true}).tierCalculation.replacementTier, 'LC', "unevolved Grimer uses its own low tier with the LC floor");
});

test("every obtainable tier entry has an acquisition root and a stable evolution path", () => {
  const catalog = require("../reroll-evolution-catalog.js").createCatalog();
  const { isBattleOnly } = require("../pokemon-acquisition-rules.js");
  for (const row of require("../pokemon-balance-tiers.js").rows) {
    if (isBattleOnly(row.displayName)) continue;
    const entry = catalog.teambuilderSpeciesByName(row.displayName);
    assert.ok(entry, row.displayName);
    const root = catalog.teambuilderEvolutionRoot(entry);
    assert.ok(root, row.displayName);
    assert.ok(catalog.teambuilderEvolutionPathEntries(root.name, entry.name).length, row.displayName);
  }
});

test("female Pokédex forms keep their own identity in the evolution catalog", () => {
  const catalog = require("../reroll-evolution-catalog.js").createCatalog();
  for (const [female, base, root] of [["Oinkologne-Female", "Oinkologne", "Lechonk"],
    ["Indeedee-Female", "Indeedee", "Indeedee-Female"]]) {
    const entry = catalog.teambuilderSpeciesByName(female);
    assert.notEqual(entry.speciesId, catalog.teambuilderSpeciesByName(base).speciesId);
    assert.equal(catalog.teambuilderEvolutionRoot(entry).name, root);
  }
});

test("every LC Elite replacement group resolves, including regional forms, without mutating the source", () => {
  const game = fixture(), pokemon = game.state.pokemonRecords[0], before = structuredClone(game);
  const preview = plan(game, pokemon, {preview:true});
  const rolled = new Map();
  for (let index = 0; index < preview.poolSize; index++) {
    let draws = 0;
    const result = plan(game, pokemon, {randomInt: limit => { const value = draws++ === 0 ? index : 0; assert.ok(value < limit); return value; }});
    assert.equal(result.ok, true, result.reason);
    rolled.set(result.rolledSpecies, result.replacementSpecies);
  }
  assert.equal(rolled.get("Raticate-Alola"), "Rattata-Alola");
  assert.equal(rolled.get("Graveler-Alola"), "Geodude-Alola");
  assert.equal(rolled.get("Farfetch’d-Galar"), "Farfetch’d-Galar");
  assert.deepEqual(game, before);
});
