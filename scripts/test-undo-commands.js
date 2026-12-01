"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const undo = require("../undo-commands.js");
const authority = require("../room-authority.js");
function fixture() {
  const before = { version: 1, members: [{ userId: "host", role: "owner" }, { userId: "alice", role: "player" }],
    state: { series: "Kanto", gym: 1, phaseState: { action: true }, players: [
      { id: "a", siteUserId: "alice", balance: 10000, inventory: [] },
      { id: "b", siteUserId: "bob", balance: 5000, inventory: [] }], log: [], moneyLedger: [] } };
  const game = structuredClone(before);
  game.version = 2; game.state.players[0].balance = 7000;
  game.state.players[0].inventory.push({ id: "token", name: "Test Token" });
  game.state.moneyLedger.push({ id: "purchase", playerId: "a", amount: -3000 });
  game.state.log.push({ id: "decision", playerId: "a", undoable: true, undoData: { actionType: "undoPurchase", playerId: "a", balanceBefore: 999999 } });
  undo.capture(before, game);
  return game;
}
const command = (game, type = "undo", requestId = "command") => ({ command: type, decisionId: "decision", expectedVersion: game.version, requestId });
test("server captures real values and preserves unrelated player and ledger changes", () => {
  const game = fixture();
  game.state.players[1].balance = 12345;
  game.state.moneyLedger.push({ id: "other", playerId: "b", amount: 7345 });
  const result = undo.execute(game, "host", command(game), "now");
  assert.equal(result.ok, true, result.error);
  assert.equal(result.game.state.players[0].balance, 10000);
  assert.deepEqual(result.game.state.players[0].inventory, []);
  assert.equal(result.game.state.players[1].balance, 12345);
  assert.deepEqual(result.game.state.moneyLedger, [{ id: "other", playerId: "b", amount: 7345 }]);
  assert.equal(result.game.state.log.find(row => row.id === "decision").undone, true);
  assert.equal(result.game.state.log[0].actorUserId, "host");
  assert.equal(game.state.players[0].balance, 7000);
});
test("player requests; host approves atomically; retries never refund twice", () => {
  const game = fixture();
  assert.equal(undo.execute(game, "alice", command(game), "now").status, 403);
  const requested = undo.execute(game, "alice", command(game, "request"), "now");
  assert.equal(requested.ok, true);
  assert.equal(requested.game.state.players[0].balance, 7000);
  const approval = command(requested.game, "undo", "approve");
  const result = undo.execute(requested.game, "host", approval, "later");
  assert.equal(result.ok, true);
  assert.equal(result.game.undoFoundation.requests[0].status, "approved");
  assert.equal(undo.execute(result.game, "host", approval, "retry").duplicate, true);
  assert.equal(undo.execute(result.game, "host", { ...approval, command: "decline" }, "retry").status, 409);
});
test("declining retains gameplay and player cannot review own request", () => {
  const game = undo.execute(fixture(), "alice", command(fixture(), "request"), "now").game;
  assert.equal(undo.execute(game, "alice", command(game, "decline"), "now").status, 403);
  const result = undo.execute(game, "host", command(game, "decline"), "now");
  assert.equal(result.game.undoFoundation.requests[0].status, "declined");
  assert.equal(result.game.state.players[0].balance, 7000);
});
test("stale versions, dependent inventory/currency, phase advance and altered ledger reject atomically", () => {
  for (const mutate of [g => { g.state.players[0].inventory = []; }, g => { g.state.players[0].balance--; },
    g => { g.state.gym++; }, g => { g.state.phaseState.action = false; }, g => { g.state.moneyLedger[0].amount = 0; }]) {
    const game = fixture(); mutate(game); const before = structuredClone(game);
    assert.equal(undo.execute(game, "host", command(game), "now").status, 409);
    assert.deepEqual(game, before);
  }
  assert.equal(undo.execute(fixture(), "host", { ...command(fixture()), expectedVersion: 1 }, "now").status, 409);
});
test("ownership transfer revokes former host including retry authorization", () => {
  const game = fixture(), request = command(game);
  const done = undo.execute(game, "host", request, "now").game;
  const next = authority.transfer(done, "alice");
  assert.equal(undo.execute(next, "host", request, "now").status, 403);
});
test("delivery excludes checkpoints, inventory and private request reasons from other players", () => {
  const game = undo.execute(fixture(), "alice", { ...command(fixture(), "request"), reason: "private reason" }, "now").game;
  const spectator = undo.view(game, "spectator"), bob = undo.view(game, "bob");
  assert.deepEqual(spectator.decisions, []); assert.deepEqual(bob.requests, []);
  for (const id of ["host", "alice", "bob", "spectator"]) {
    const text = JSON.stringify(undo.view(game, id));
    assert.equal(text.includes("balanceBefore"), false);
    assert.equal(text.includes("Test Token"), false);
  }
});
test("random/multi-step decisions and ambiguous batches never silently get an adapter", () => {
  const before = fixture(), game = structuredClone(before);
  game.state.log.unshift({ id: "random", undoable: true, undoData: { actionType: "undoActionSystemSnapshot", playerId: "a" } });
  undo.capture(before, game);
  assert.equal(undo.execute(game, "host", { ...command(game), decisionId: "random" }, "now").status, 409);
});
test("reload serialization preserves reversal and receipts", () => {
  const game = JSON.parse(JSON.stringify(fixture()));
  const result = undo.execute(game, "host", command(game), "now");
  assert.equal(result.ok, true);
  const reload = JSON.parse(JSON.stringify(result.game));
  assert.equal(undo.execute(reload, "host", command(game), "now").duplicate, true);
});
