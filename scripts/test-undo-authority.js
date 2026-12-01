"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const policy = require("../undo-authority.js");
const rooms = require("../room-authority.js");
const ritual = require("../graveyard-ritual-commands.js");
const delivery = require("../private-gameplay-delivery.js");
function fixture() {
  return { version: 2, members: [{ userId: "host", role: "owner" }, { userId: "alice", role: "player" }],
    state: { series: "Kanto", gym: 1, players: [{ id: "a", siteUserId: "alice" }], log: [{ id: "decision", undoable: true, undone: false }] },
    graveyardRitualUndo: { userId: "alice", playerId: "a", riteId: "rite", version: 2,
      state: { series: "Kanto", gym: 1, players: [{ id: "a", siteUserId: "alice" }], log: [] }, records: [] } };
}
test("only current owner can undo; admin status alone is not permission", () => {
  const game = fixture();
  assert.equal(policy.canUndo(game, "host"), true);
  for (const id of ["alice", "admin", "", "spectator"]) assert.equal(policy.canUndo(game, id), false);
  const transferred = rooms.transfer(game, "alice");
  assert.equal(policy.canUndo(transferred, "host"), false);
  assert.equal(policy.canUndo(transferred, "alice"), true);
});
test("ordinary player saves cannot mark decisions undone or erase undoable history", () => {
  const game = fixture();
  assert.match(policy.snapshotConflict(game, { ...game.state, log: [{ id: "decision", undone: true }] }, "alice"), /host/);
  assert.match(policy.snapshotConflict(game, { ...game.state, log: [] }, "alice"), /server undo/);
  assert.equal(policy.snapshotConflict(game, game.state, "alice"), "");
  assert.match(policy.snapshotConflict(game, { ...game.state, log: [{ id: "decision", undone: true }] }, "host"), /server undo/);
});
test("Ritual undo is host-only, versioned, retry-safe and independent of Trainer assignment", () => {
  const game = fixture(), before = structuredClone(game);
  const command = { playerId: "a", requestId: "undo", expectedVersion: 2 };
  assert.equal(ritual.undo(game, "alice", command, "now").status, 403);
  assert.equal(ritual.undo(game, "host", { ...command, expectedVersion: 1 }, "now").status, 409);
  const result = ritual.undo(game, "host", command, "now");
  assert.equal(result.ok, true);
  assert.deepEqual(game, before);
  assert.equal(ritual.undo(result.game, "host", command, "now").duplicate, true);
  const transferred = rooms.transfer(result.game, "alice");
  assert.equal(ritual.undo(transferred, "host", command, "now").status, 403);
});
test("host receives only undo availability, never checkpoint or private records", () => {
  const game = fixture();
  assert.deepEqual(delivery.project(game, "host").ritualUndoAvailable, { playerId: "a" });
  assert.equal(delivery.project(game, "alice").ritualUndoAvailable, null);
  assert.equal(JSON.stringify(delivery.project(game, "host")).includes('"records"'), false);
});
