"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const adapter = require("../class-acquisition-prototype.js");
test("Native acquisition inventory covers all current Classes and rejects unknown names", () => {
  const obligations = require("../class-acquisition-obligations.js");
  assert.deepEqual(Object.keys(obligations.definitions).sort(), [...require("../rebrand-acquisition.js").classes].sort());
  for (const definition of Object.values(obligations.definitions)) assert.match(definition.source, /^https:\/\//);
  assert.throws(() => obligations.tasks("Made Up Class", "a"), /Unknown/);
});
for (const [name, kind] of [["Youngster", "partner-pokemon"]]) {
  test(`${name} cannot silently finish its missing acquisition reward`, () => {
    const f = fixture(name);
    adapter.obtain(f.game, f.game.state.players[0], f.session, name, "now");
    assert.equal(f.session.status, "awaiting-on-obtain");
    assert.equal(f.session.requiredEffects.find(e => e.kind === kind).status, "pending");
  });
}
test("House Odds grants five canonical distinct Tokens once and retains them after Class loss", () => {
  const f = fixture("Gambler"), p = f.game.state.players[0];
  adapter.obtain(f.game, p, f.session, "Gambler", "now");
  assert.equal(f.session.status, "completed");
  assert.equal(new Set(p.inventory.map(i => i.id)).size, 5);
  assert.ok(p.inventory.every(i => i.tokenDefinitionId === "reroll-token" && i.sourceType === "class-acquisition" && i.sourceClassInstanceId === "instance"));
  const saved = JSON.parse(JSON.stringify(f)), before = structuredClone(saved);
  adapter.obtain(saved.game, saved.game.state.players[0], saved.session, "Gambler", "later");
  assert.deepEqual(saved, before);
  require("../class-change.js").replace(saved.game.state, "a", "Sage", { sourceEventId: "replace", phase: "shop", now: "later" });
  assert.deepEqual(saved.game.state.players[0].inventory, before.game.state.players[0].inventory);
});
function fixture(name) {
  const game = { state: { series: "Kanto", gym: 3,
    players: [{ id: "a", trainerClass: name, trainerClassInstanceId: "instance", balance: 5000, inventory: [] }],
    classStateByPlayerId: { a: { instanceId: "instance", className: name } } } };
  return { game, session: { id: "acquire", classInstanceId: "instance" } };
}
test("Repeated acquisition initialization preserves completed owner choices and grants Badges once", () => {
  const f = fixture("Ace Trainer"), p = f.game.state.players[0];
  adapter.obtain(f.game, p, f.session, "Ace Trainer", "now");
  f.session.requiredEffects.find(e => e.kind === "unban").status = "completed";
  const saved = JSON.parse(JSON.stringify(f)), before = structuredClone(saved);
  adapter.obtain(saved.game, saved.game.state.players[0], saved.session, "Ace Trainer", "later");
  assert.deepEqual(saved, before); assert.equal(saved.game.state.players[0].badgePoints, 2);
  assert.throws(() => adapter.obtain(saved.game, saved.game.state.players[0], { id: "different" }, "Ace Trainer", "later"), /different/);
  assert.deepEqual(saved, before);
});
test("Forecast Partner creates an exact separate Castform, survives serialized retry and retains canonical roster identity", () => {
  const f = fixture("Parasol Lady"), p = f.game.state.players[0];
  f.game.state.pokemonRecords = [{ id: "existing", name: "Castform", trainerId: "a", status: "Active" }];
  p.pokemonIds = ["existing"]; p.pokemon = ["Castform"];
  adapter.obtain(f.game, p, f.session, "Parasol Lady", "now");
  const award = f.game.state.pokemonRecords[1];
  assert.notEqual(award.id, "existing"); assert.equal(award.currentSpecies, "Castform");
  assert.equal(award.ownerId, "a"); assert.equal(award.rosterType, "Active");
  assert.equal(award.firstCaughtGym, 3); assert.equal(award.source, "Forecast Partner");
  assert.ok(award.acquisitionTier); assert.equal(award.routeEncounterMetadata, null);
  assert.equal(award.gameCornerMetadata.displayName,award.name);
  assert.equal(award.log[0].action, "Forecast Partner");
  assert.deepEqual(p.pokemonIds, ["existing", award.id]);
  const saved = JSON.parse(JSON.stringify(f)), before = structuredClone(saved);
  adapter.obtain(saved.game, saved.game.state.players[0], saved.session, "Parasol Lady", "later");
  assert.deepEqual(saved, before);
});
test("Late Pokémon-award failure rolls back all prepared TMs, compensation and session obligations", () => {
  const f = fixture("Parasol Lady"), p = f.game.state.players[0];
  p.inventory.push({ id: "rain", type: "TM", name: "Rain Dance" });
  f.game.state.pokemonRecords = [{ id: "route-pokemon-a-class-forecast-partner-instance", name: "Castform" }];
  const before = structuredClone(f);
  assert.throws(() => adapter.obtain(f.game, p, f.session, "Parasol Lady", "now"), /unreceipted/);
  assert.deepEqual(f, before);
});
