"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const rules = require("../game-corner-rules.js");
const session = () => ({ status: "active", houseCredit: 2000, playedGames: [] });

test("Modifier Roulette preserves exact operation probabilities", () => {
  const counts = {};
  for (let i = 0; i < 100; i++) {
    const result = rules.drawModifierOperation(2, () => (i + 0.5) / 100);
    counts[result.operation] = (counts[result.operation] || 0) + 1;
  }
  assert.deepEqual(counts, { change: 40, add: 30, remove: 25, rigged: 5 });
});
test("empty Gym converts Change and Remove to Add while preserving rolled result", () => {
  assert.deepEqual(rules.drawModifierOperation(0, () => 0.1), { roll: 0.1, selected: "change", operation: "add" });
  assert.equal(rules.drawModifierOperation(0, () => 0.8).operation, "add");
  assert.equal(rules.drawModifierOperation(0, () => 0.99).operation, "rigged");
});
test("each Alter Ego shuffle retains the complete twelve-card deck", () => {
  const expected = { "class-overlay": 4, "perk-overlay": 3, "identity-draft": 1, "double-life": 1, bust: 3 };
  for (const random of [() => 0, () => 0.999, Math.random]) {
    const cards = rules.shuffleAlterEgo(random);
    assert.deepEqual(cards.reduce((counts, id) => ({ ...counts, [id]: (counts[id] || 0) + 1 }), {}), expected);
    cards.pop();
    assert.equal(rules.alterEgoCards.length, 12);
  }
});
test("Perk tier roll has exact 67/28/5 distribution", () => {
  const counts = {};
  for (let i = 0; i < 100; i++) {
    const tier = rules.drawPerkTier(() => (i + 0.5) / 100);
    counts[tier] = (counts[tier] || 0) + 1;
  }
  assert.deepEqual(counts, { Silver: 67, Gold: 28, Crystal: 5 });
});
test("House Credit covers cost first; quoting never spends or reserves it", () => {
  const visit = session();
  assert.deepEqual(rules.quote(visit, "token-roulette", 1000), { credit: 2000, paid: 1000 });
  assert.deepEqual(rules.quote(visit, "modifier-roulette", 0), { credit: 1000, paid: 0 });
  assert.equal(visit.houseCredit, 2000);
  assert.ok(rules.quote(visit, "alter-ego", 999).error);
  visit.playedGames.push("token-roulette");
  assert.ok(rules.quote(visit, "token-roulette", 10000).error);
});
test("pending rewards and every active game block a second purchase", () => {
  for (const field of ["roulette", "hunt", "alterEgo", "modifierRoulette"]) {
    const visit = session();
    visit[field] = { status: "playing" };
    assert.ok(rules.quote(visit, "token-roulette", 10000).error);
  }
  assert.ok(rules.quote({ ...session(), pending: {} }, "token-roulette", 10000).error);
});
test("loss credit requires an eligible different unplayed game and grants once", () => {
  const visit = session();
  visit.playedGames.push("token-roulette");
  assert.equal(rules.lossCredit(visit, "token-roulette", ["token-roulette"]), 0);
  assert.equal(rules.lossCredit(visit, "token-roulette", []), 0);
  assert.equal(rules.lossCredit(visit, "token-roulette", ["legendary-hunt"]), 1000);
  assert.equal(rules.lossCredit(visit, "token-roulette", ["legendary-hunt"]), 0);
  assert.equal(visit.houseCredit, 3000);
  const restored = JSON.parse(JSON.stringify(visit));
  assert.equal(rules.lossCredit(restored, "token-roulette", ["legendary-hunt"]), 0);
});
test("invalid random draws and invalid balances fail without mutation", () => {
  for (const value of [-1, 1, NaN, Infinity]) assert.throws(() => rules.drawModifierOperation(1, () => value));
  for (const value of [-1, NaN, Infinity]) assert.ok(rules.quote({ ...session(), houseCredit: value }, "alter-ego", 5000).error);
});
