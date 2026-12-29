"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const grants = require("../class-acquisition-fixed-grants.js"), shop = require("../shop-data.js");
function fixture(className) {
  return { series: "Kanto", gym: 3, players: [{ id: "a", trainerClass: className,
    trainerClassInstanceId: "instance", inventory: [], balance: 5000 }],
    classStateByPlayerId: { a: { instanceId: "instance", className } } };
}
const options = className => ({ className, classInstanceId: "instance", sourceEventId: "acquire", now: "now" });
for (const [name, reward] of Object.entries({ Firebreather: "Will-O-Wisp", Engineer: "Thunder Wave", Ninja: "Toxic", Birdkeeper: "Heavy-Duty Boots" })) {
  test(`${name}: canonical grant, serialized retry, source identity and permanent retention`, () => {
    let state = fixture(name);
    const r = grants.apply(state, "a", options(name));
    assert.equal(r.receipt.inventoryIds.length, 1);
    const item = state.players[0].inventory[0];
    const canonical = [...shop.tmShopData, ...shop.itemShopData].find(p => p.id === item.catalogId);
    assert.equal(item.name.toLowerCase(), reward.toLowerCase());
    assert.equal(item.price, canonical.price);
    state = JSON.parse(JSON.stringify(state)); const before = structuredClone(state);
    assert.equal(grants.apply(state, "a", options(name)).duplicate, true);
    assert.deepEqual(state, before);
    assert.throws(() => grants.apply(state, "a", { ...options(name), sourceEventId: "forged" }), /different/);
    assert.deepEqual(state, before);
    require("../class-change.js").replace(state, "a", "Sage", { sourceEventId: "replace", phase: "shop", now: "later" });
    assert.deepEqual(state.players[0].inventory, before.players[0].inventory);
  });
}
test("Weather Institute: all 16 owned-TM combinations compensate each existing TM once", () => {
  const names = ["Rain Dance", "Sunny Day", "Sandstorm", "Snowscape"];
  for (let mask = 0; mask < 16; mask++) {
    const state = fixture("Parasol Lady"), player = state.players[0];
    const owned = names.filter((_, i) => mask & (1 << i));
    player.inventory = owned.map(name => ({ id: name, type: "TM", moveName: name, name: "display alias" }));
    const result = grants.apply(state, "a", options("Parasol Lady"));
    assert.equal(player.balance, 5000 + owned.length * 2000);
    assert.equal(player.inventory.length, 4);
    assert.equal(result.receipt.compensation, owned.length * 2000);
    assert.equal((state.moneyLedger || []).length, owned.length);
    const saved = JSON.parse(JSON.stringify(state));
    assert.equal(grants.apply(saved, "a", options("Parasol Lady")).duplicate, true);
    assert.deepEqual(saved, state);
  }
});
test("Wrong Class instance and overflowing compensation leave input untouched", () => {
  const state = fixture("Parasol Lady");
  state.players[0].inventory = [{ id: "rain", type: "TM", name: "Rain Dance" }];
  state.players[0].balance = Number.MAX_SAFE_INTEGER;
  const before = structuredClone(state);
  assert.throws(() => grants.apply(state, "a", options("Parasol Lady")), /balance/);
  assert.deepEqual(state, before);
  assert.throws(() => grants.apply(state, "a", { ...options("Parasol Lady"), classInstanceId: "old" }), /finalized/);
  assert.deepEqual(state, before);
});

test('Advance Payment reduces existing Class on-obtain cash compensation',()=>{
 const s=fixture('Parasol Lady');s.players[0].inventory=[{id:'rain',type:'TM',name:'Rain Dance'}];require('./advance-payment-fixture')(s,'a');const r=grants.apply(s,'a',options('Parasol Lady'));assert.equal(r.receipt.compensation,1000);assert.equal(s.players[0].balance,6000);assert.equal(s.moneyLedger[0].grossAmount,2000);
});
