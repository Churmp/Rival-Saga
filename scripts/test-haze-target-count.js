"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const effects = require("../token-control-effects.js");
const contract = require("../token-effect-contract.js");

function fixture() {
  return {
    series: "Kanto", gym: 1, players: [{ id: "a" }, { id: "b" }],
    pokemonRecords: ["Abra", "Garchomp", "Abra"].map((name, index) => ({
      id: `pokemon-${index}`, name, currentSpecies: name, trainerId: index ? "b" : "a",
      rosterType: "Active", status: "Active"
    })), lingeringStatuses: [], effectOperations: []
  };
}

test("Haze accepts one or two different-species selections", () => {
  for (const ids of [["pokemon-0"], ["pokemon-0", "pokemon-1"]]) {
    const state = fixture();
    const result = effects.resolveHazeCurse(state, { sourceEffectId: "haze", targetPokemonIds: ids }, { phase: "action" });
    assert.equal(result.result, "resolved");
    assert.equal(result.statuses.length, ids.length);
    assert.deepEqual(result.resultData.affectedRosterInstanceIds, ids.length === 1 ? ["pokemon-0","pokemon-2"] : ["pokemon-0","pokemon-2","pokemon-1"]);
    assert.equal(result.statuses.every(status => status.applicationScope === "globalSpecies"), true);
    assert.equal(contract.definitionFor("haze-curse").minTargets, 1);
    assert.equal(contract.definitionFor("haze-curse").maxTargets, 2);
  }
});

test("Haze keeps Badge reductions while suppressing other positive development", () => {
  const validation = require("../team-build-validation.js");
  const buffs = [{ id: "badge", type: "badgeReduction", amount: 1 }, { id: "ev", type: "evCapBonus", amount: 252 }];
  const before = structuredClone(buffs);
  const context = validation.ruleContext({ statuses: [{ payload: { negateBuffs: true } }], activeEffectBuffs: buffs });
  assert.deepEqual(context.effectBuffs, [buffs[0]]);
  assert.deepEqual(context.evCapBonuses, []);
  assert.deepEqual(buffs, before);
  assert.deepEqual(validation.ruleContext({ activeEffectBuffs: buffs }).effectBuffs, buffs);
});

test("Haze rejects empty, oversized and same-species selections without mutation", () => {
  for (const ids of [[], ["pokemon-0", "pokemon-1", "pokemon-2"], ["pokemon-0", "pokemon-2"]]) {
    const state = fixture();
    const before = structuredClone(state);
    assert.equal(effects.resolveHazeCurse(state, { sourceEffectId: "haze", targetPokemonIds: ids }).result, "systemFailure");
    assert.deepEqual(state, before);
  }
});

test("Haze consumes only selected Substitute and exact statuses survive serialization and expire", () => {
  const state = fixture();
  const options = { series: "Kanto", gym: 1, phase: "action" };
  const shield = effects.resolveSubstitutePlacement(state, { sourceEffectId: "shield", targetPokemonId: "pokemon-0", requiredOwnerPlayerId: "a" }, options);
  const result = effects.resolveHazeCurse(state, { sourceEffectId: "haze", targetPokemonIds: ["pokemon-0", "pokemon-1"] }, options);
  assert.equal(result.result, "resolved");
  assert.deepEqual(result.resultData.affectedRosterInstanceIds, ["pokemon-2","pokemon-1"]);
  assert.deepEqual(result.resultData.consumedStatusIds, [shield.status.id]);
  const loaded = JSON.parse(JSON.stringify(state));
  const status = loaded.lingeringStatuses.find(entry => entry.type === "curse-haze" && entry.targetPokemonId === "pokemon-1");
  assert.equal(effects.statusAffectsPokemon(status, loaded.pokemonRecords[1]), true);
  assert.equal(effects.statusAffectsPokemon(status, loaded.pokemonRecords[2]), false);
  assert.equal(effects.statusIsActive(status, options), true);
  assert.equal(effects.statusIsActive(status, { ...options, gym: 3 }), false);
});

test('Haze preserves negative level penalties while suppressing positive levels',()=>{const rules=require('../team-build-validation.js').ruleContext({statuses:[{payload:{negateBuffs:true}}],activeEffectBuffs:[{type:'levelBonus',amount:-3,label:'-3 Levels'},{type:'levelBonus',amount:3,label:'+3 Levels'}],rawBuffs:['-3 Levels','+3 Levels']});assert.deepEqual(rules.levelBonuses.map(b=>b.amount),[-3]);});
