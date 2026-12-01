"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const { resolve, isBattleOnly } = require("../pokemon-form-identity.js");
const balance = require("../pokemon-balance-tiers.js");

test("every Battle Tier row resolves without filtering out legal forms", () => {
  for (const row of balance.rows) {
    const result = resolve(row.displayName);
    assert.ok(result, row.displayName);
    assert.ok(result.speciesId, row.displayName);
    assert.ok(result.formKey, row.displayName);
  }
  assert.equal(resolve("not a pokemon"), null);
  assert.equal(resolve(""), null);
});

test("battle-only forms are excluded from acquisition without excluding regional forms", () => {
  for (const name of ["Charizard-Mega-X", "Groudon-Primal", "Zygarde-Mega", "Zacian-C",
    "Zamazenta-C", "Darmanitan-Galar-Zen", "Meloetta-Pirouette"]) assert.equal(isBattleOnly(name), true, name);
  for (const name of ["Charizard", "Darmanitan-Galar", "Farfetch’d-Galar", "Raichu-Alola",
    "Grimer-Alola", "Meloetta"]) assert.equal(isBattleOnly(name), false, name);
});

test("regional identity stays distinct despite shared base species IDs", () => {
  for (const [base, regional] of [["Raichu", "Raichu-Alola"], ["Farfetch'd", "Farfetch’d-Galar"],
    ["Grimer", "Grimer-Alola"], ["Slowpoke", "Slowpoke-Galar"]]) {
    const ordinary = resolve(base), form = resolve(regional);
    assert.equal(form.speciesId, ordinary.speciesId, regional);
    assert.notEqual(form.formKey, ordinary.formKey, regional);
    assert.ok(form.form, regional);
  }
});

test("tier aliases resolve to exact form data, not sprite-collapsed base forms", () => {
  for (const [name, formKey] of [["Landorus-T", "landorus-therian"], ["Urshifu-Rapid", "urshifu-rapid-strike"],
    ["Calyrex-ShadowRider", "calyrex-shadow"], ["Tauros-Paldea-Aqua", "tauros-paldea-aqua-breed"],
    ["Ogerpon-Fire", "ogerpon-hearthflame-mask"], ["Basculegion-Blue", "basculegion-female"],
    ["Lycanroc-Day", "lycanroc-midday"]]) {
    const result = resolve(name);
    assert.equal(result.formKey, formKey);
    assert.ok(result.form, name);
    assert.equal(result.missingFormData, false);
  }
});

test("missing special-form data is explicit and never replaced by base battle data", () => {
  for (const name of ["Groudon-Primal", "Kyogre-Primal", "Zamazenta-C", "Zacian-C", "Darmanitan-Galar-Zen"]) {
    const result = resolve(name);
    assert.equal(result.missingFormData, true, name);
    assert.equal(result.form, null, name);
    assert.notEqual(result.formKey, result.species.pokeapiKey, name);
  }
});
