"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const { undeclaredFixture, passAll } = require("./referee-response-fixture.js");
const responses = require("../referee-response-command.js"), undo = require("../referee-resolution-undo.js");
function fixture() {
  const game = undeclaredFixture();
  for (const p of game.state.players) p.balance = 5000;
  game.state.lingeringStatuses = [0, 1].map(id => ({ id: `payday-${id}`, type: "payday", status: "active",
    targetPlayerId: "a", series: "Kanto", gym: 1 }));
  return game;
}
const input = { requestId: "paid-immunity", activityId: "root", promptId: "event:root", playerId: "b",
  inventoryRecordId: "item-immunity", expectedVersion: 1 };
test("response payment, consumption, reload, retry and host reversal are one transaction", () => {
  const game = fixture(), before = structuredClone(game), result = responses.apply(game, input);
  assert.equal(result.ok, true, result.error); assert.deepEqual(game, before);
  const paid = JSON.parse(JSON.stringify(result.game));
  assert.deepEqual(paid.state.players.map(p => p.balance), [7000, 3000, 5000]);
  assert.equal(paid.state.players[1].inventory.some(item => item.id === "item-immunity"), false);
  assert.equal(responses.apply(paid, input).duplicate, true);
  const decision = paid.undoFoundation.decisions.at(-1);
  assert.equal(undo.reason(paid, decision), ""); undo.reverse(paid, decision);
  assert.deepEqual(paid.state.players, before.state.players);
  assert.equal(paid.paydayPaymentReceipts[0].status, "reversed");
  assert.equal(responses.apply(paid, input).duplicate, true);
  assert.deepEqual(paid.state.players, before.state.players);
});
test("unaffordable or illegal response changes neither balances nor inventory", () => {
  for (const mutate of [g => { g.state.players[1].balance = 1999; }, g => { g.version++; }]) {
    const game = fixture(); mutate(game); const before = structuredClone(game);
    assert.equal(responses.apply(game, input).ok, false); assert.deepEqual(game, before);
  }
});
test("passing and resolving a paid response do not charge or refund its fee", () => {
  let game = responses.apply(fixture(), input).game;
  game = passAll(game);
  const result = require("../referee-response-resolution.js").apply(game, {
    requestId: "resolve-immunity", activityId: "root", promptId: "response:referee-response:paid-immunity",
    playerId: "b", expectedVersion: game.version
  });
  assert.equal(result.ok, true, result.error);
  assert.deepEqual(result.game.state.players.map(p => p.balance), [7000, 3000, 5000]);
  assert.equal(result.game.paydayPaymentReceipts.length, 1);
  assert.equal(result.game.paydayPaymentReceipts[0].status, "paid");
});
test("generic snapshot saves cannot rewrite a paid balance or ledger", () => {
  const game = responses.apply(fixture(), input).game, guard = require("../transaction-commands.js");
  assert.equal(guard.snapshotConflict(game, structuredClone(game.state)), "");
  for (const mutate of [s => { s.players[0].balance++; }, s => { s.moneyLedger = []; }]) {
    const state = structuredClone(game.state); mutate(state); assert.match(guard.snapshotConflict(game, state), /Payday/);
  }
});
test("whole-chain undo refunds root and response payments exactly once", () => {
  let game = fixture();
  game.state.lingeringStatuses.push({ id: "third-payday", type: "payday", status: "active", targetPlayerId: "c", series: "Kanto", gym: 1 });
  const costs = require("../payday-costs.js");
  costs.commit(game, { paymentId: "root-payment", sourceEffectId: "root", payerId: "a", affectedPlayerId:"c" });
  game.state.interactionEvents[0].payload.paydayPaymentId = "root-payment";
  game = responses.apply(game, input).game;
  game = passAll(game);
  const result = require("../referee-response-resolution.js").apply(game, {
    requestId: "resolve-paid-chain", activityId: "root", promptId: "response:referee-response:paid-immunity",
    playerId: "b", expectedVersion: game.version
  });
  assert.equal(result.ok, true, result.error);
  game = result.game;
  const decision = game.undoFoundation.decisions.at(-1);
  assert.equal(undo.wholeUseReason(game, decision), "");
  undo.reverse(game, decision, { wholeUse: true });
  assert.deepEqual(game.state.players.map(p => p.balance), [5000, 5000, 5000]);
  assert.ok(game.paydayPaymentReceipts.every(receipt => receipt.status === "reversed"));
  assert.deepEqual(game.state.moneyLedger, []);
});
