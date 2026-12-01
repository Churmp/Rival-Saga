"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const effects = require("../token-control-effects.js");
const source = fs.readFileSync(require("node:path").join(__dirname, "..", "app.js"), "utf8");
function fixture() {
  const state = { series: "Kanto", gym: 1, players: [{ id: "a" }, { id: "b" }], lingeringStatuses: [],
    pokemonRecords: [{ id: "a1", name: "Abra", trainerId: "a", status: "Active" }, { id: "b1", name: "Abra", trainerId: "b", status: "Active" }] };
  const context = vm.createContext({ state, controlTokenEffects: effects, controlTokenEffectOptions: () => ({}),
    interactionPromptStepTokenMetadata: activity => ({ id: activity.payload.tokenId }),
    normalizeEffectTargetScope: value => value, EFFECT_TARGET_SCOPES: { ROSTER_INSTANCE: "rosterInstance" },
    findPokemonRecord: id => state.pokemonRecords.find(record => record.id === id) });
  const start = source.indexOf("function followMeResponseResolutionPlan(");
  const end = source.indexOf("function afterYouResponseResolutionPlan(", start);
  assert.ok(start >= 0 && end > start);
  vm.runInContext(source.slice(start, end), context);
  const activity = { id: "root", status: "open", actorPlayerId: "a", payload: { tokenId: "rare-candy", targetScope: "rosterInstance", targetPokemonId: "a1" } };
  const plan = (draft = {}, event = activity) => context.followMeResponseResolutionPlan(event, { kind: "event", actorPlayerId: "a" }, "b", draft);
  return { state, activity, plan };
}
test("live Snatch planner validates self-benefits and previews real legal recipients without mutation", () => {
  const { state, activity, plan } = fixture(), before = structuredClone(state);
  assert.equal(plan({ previewOnly: true }).ok, true);
  const selected = plan({ targetPokemonId: "b1" });
  assert.equal(selected.kind, "snatchRedirect");
  assert.equal(selected.pokemon.id, "b1");
  assert.equal(selected.parent.actorPlayerId, "a");
  assert.deepEqual(state, before);
  activity.payload.targetPokemonId = "b1";
  assert.equal(plan({ previewOnly: true }).ok, false);
});
test("live Snatch planner rejects harmful effects, unavailable recipients and resolved parents", () => {
  const { state, activity, plan } = fixture();
  activity.payload.tokenId = "common-candy";
  assert.equal(plan({ previewOnly: true }).ok, false);
  activity.payload.tokenId = "rare-candy";
  state.pokemonRecords[1].status = "Released";
  assert.equal(plan({ previewOnly: true }).ok, false);
  state.pokemonRecords[1].status = "Active";
  activity.status = "resolved";
  assert.equal(plan({ targetPokemonId: "b1" }).ok, false);
});
test("live Snatch planner applies Safeguard to the donor, not the recipient", () => {
  const { state, plan } = fixture();
  effects.resolveSafeguard(state, { sourceEffectId: "bguard", targetPlayerId: "b" });
  assert.equal(plan({ targetPokemonId: "b1" }).ok, true);
  effects.resolveSafeguard(state, { sourceEffectId: "aguard", targetPlayerId: "a" });
  assert.match(plan({ targetPokemonId: "b1" }).reason, /Safeguard/);
});
