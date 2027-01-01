"use strict";
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { startTemporaryServer, stopTemporaryServer, controlStateFixture } = require("./token-controller-test-fixture.js");
let server;
before(async () => { server = await startTemporaryServer("undo-server"); });
after(async () => { await stopTemporaryServer(server); });
async function request(path, cookie = "", body, method = body ? "POST" : "GET") {
  const response = await fetch(server.baseUrl + path, { method, headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: response.status, body: await response.json(), cookie: response.headers.get("set-cookie")?.split(";")[0] || "" };
}
test("HTTP request/approval persists, restricts actors and never returns inverse data", async () => {
  const owner = (await request("/api/users", "", { loginId: "undo-owner", password: "undo-password", createOnly: true })).cookie;
  const player = (await request("/api/users", "", { loginId: "undo-player", password: "undo-password", createOnly: true })).cookie;
  const created = await request("/api/games", owner, { id: "undo-room", members: [{ userId: "undo-player" }] });
  const base = "/api/games/undo-room";
  const state = controlStateFixture("undo-room"); state.players.forEach(entry => { entry.siteUserId = ""; });
  state.perkSystem = {}; // This test does not import Perk ownership through a generic save.
  const initialized = await request(base + "/state", owner, { state, expectedVersion: created.body.game.version }, "PUT");
  assert.equal(initialized.status, 200, JSON.stringify(initialized.body));
  const seat = state.players[0].id;
  const assigned = await request(base + "/room-authority", owner, { command: "assign-seat", playerId: seat, userId: "undo-player", requestId: "seat", expectedVersion: initialized.body.version });
  assert.equal(assigned.status, 200);
  const prior = (await request(base + "/state", player)).body;
  const fs = require("node:fs");
  const file = require("node:path").join(server.dataDir, "games", "undo-room.json");
  const before = JSON.parse(fs.readFileSync(file, "utf8"));
  const next = structuredClone(before.state), actor = next.players.find(entry => entry.id === seat), balance = actor.balance;
  actor.balance -= 1000; actor.inventory.push({ id: "undo-item", name: "Test purchase", type: "ITEM" });
  next.moneyLedger ||= []; next.moneyLedger.push({ id: "undo-money", playerId: seat, amount: -1000 });
  next.log.unshift({ id: "undo-purchase", playerId: seat, action: "purchase", undoable: true, undone: false,
    undoData: { actionType: "undoPurchase", playerId: seat, balanceBefore: 999999 } });
  const proposed = structuredClone(prior.state);
  proposed.players.find(entry => entry.id === seat).balance = actor.balance;
  const forgedPurchase = await request(base + "/state", player, { state: proposed, expectedVersion: prior.version }, "PUT");
  assert.equal(forgedPurchase.status, 409);
  assert.match(forgedPurchase.body.error, /cannot change balance/i);
  assert.deepEqual(JSON.parse(fs.readFileSync(file, "utf8")), before);

  // Seed an existing purchase with the server's captured inverse in the temporary room.
  const saved = { ...before, state: next, version: before.version + 1 };
  require("../undo-commands").capture(before, saved);
  fs.writeFileSync(file, JSON.stringify(saved));
  const view = await request(base + "/undo", player);
  assert.equal(view.body.decisions.length, 1);
  assert.equal(JSON.stringify(view.body).includes("balanceBefore"), false);
  const command = { command: "request", decisionId: "undo-purchase", requestId: "ask", expectedVersion: saved.version };
  assert.equal((await request(base + "/undo", "", command)).status, 401);
  assert.equal((await request(base + "/undo", player, { ...command, command: "undo" })).status, 403);
  const asked = await request(base + "/undo", player, command);
  assert.equal(asked.status, 200);
  const approval = { ...command, command: "undo", requestId: "approve", expectedVersion: asked.body.version };
  const done = await request(base + "/undo", owner, approval);
  assert.equal(done.status, 200, JSON.stringify(done.body));
  assert.equal((await request(base + "/undo", owner, approval)).body.duplicate, true);
  const reloaded = (await request(base + "/state", owner)).body;
  assert.equal(reloaded.state.players.find(entry => entry.id === seat).balance, balance);
  assert.equal(reloaded.state.log.find(entry => entry.id === "undo-purchase").undone, true);
  assert.equal(JSON.stringify(reloaded).includes('"undoFoundation"'), false);
  const forged = structuredClone(reloaded.state); forged.log.find(entry => entry.id === "undo-purchase").undone = false;
  assert.equal((await request(base + "/state", owner, { state: forged, expectedVersion: reloaded.version }, "PUT")).status, 403);
});

test("Host rewind previews without writes and persists all decisions or none", async () => {
  const owner = (await request("/api/users", "", { loginId: "range-owner", password: "range-password", createOnly: true })).cookie;
  const player = (await request("/api/users", "", { loginId: "range-player", password: "range-password", createOnly: true })).cookie;
  const created = await request("/api/games", owner, { id: "range-room", members: [{ userId: "range-player" }] });
  const base = "/api/games/range-room";
  const state = controlStateFixture("range-room");
  state.players.forEach(p => { p.siteUserId = ""; });
  state.perkSystem = {};
  const init = await request(base + "/state", owner, { state, expectedVersion: created.body.game.version }, "PUT");
  assert.equal(init.status, 200);
  const seat = state.players[0].id;
  const assigned = await request(base + "/room-authority", owner, { command: "assign-seat", playerId: seat,
    userId: "range-player", requestId: "range-seat", expectedVersion: init.body.version });
  assert.equal(assigned.status, 200);
  const file = require("node:path").join(server.dataDir, "games", "range-room.json");
  const store = require("../game-record-store").createStore();
  const original = store.read(file);
  let saved = original;
  for (const [index, trainer] of [0, 1, 0].entries()) {
    const next = structuredClone(saved);
    const actor = next.state.players[trainer];
    actor.balance -= 1000;
    actor.inventory.push({ id: "item-" + index, name: "Sample purchase", type: "ITEM" });
    (next.state.moneyLedger ||= []).push({ id: "money-" + index, playerId: actor.id, amount: -1000 });
    next.state.log.unshift({ id: "buy-" + index, playerId: actor.id, action: "purchase", undoable: true,
      undoData: { actionType: "undoPurchase", playerId: actor.id } });
    next.version++;
    require("../undo-commands").capture(saved, next);
    saved = next;
  }
  store.write(file, saved);
  const endpoint = base + "/undo";
  const preview = { command: "preview-rewind", requestId: "rewind-id", decisionId: "buy-0", expectedVersion: saved.version };
  const post = (body, cookie = owner) => request(endpoint, cookie, body);
  assert.equal((await post(preview, player)).status, 403);
  const view = (await request(endpoint, owner)).body;
  assert.equal(view.decisions[0].rewindCount, 3);
  assert.ok(view.decisions[0].blockedReason);
  assert.equal((await request(endpoint, player)).body.decisions[0].rewindCount, undefined);
  const before = store.read(file);
  const plan = await post(preview);
  assert.equal(plan.status, 200, JSON.stringify(plan.body));
  assert.deepEqual(plan.body, { ok: true, preview: true, version: saved.version, decisionIds: ["buy-2", "buy-1", "buy-0"] });
  const apply = { ...preview, command: "rewind", decisionIds: plan.body.decisionIds };
  assert.equal((await post(apply, player)).status, 403);
  assert.equal((await post({ ...apply, decisionIds: ["buy-2", "buy-0"] })).status, 409);
  assert.equal((await post({ ...apply, expectedVersion: saved.version - 1 })).status, 409);
  assert.deepEqual(store.read(file), before);

  const damaged = structuredClone(saved);
  damaged.state.moneyLedger.find(row => row.id === "money-0").amount = -2000;
  store.write(file, damaged);
  const snapshot = store.read(file);
  for (const command of [preview, apply]) {
    const blocked = await post(command);
    assert.equal(blocked.status, 409);
    assert.equal(blocked.body.blockedId, "buy-0");
    assert.deepEqual(store.read(file), snapshot);
  }
  store.write(file, saved);
  const done = await post(apply);
  assert.equal(done.status, 200, JSON.stringify(done.body));
  assert.equal(done.body.version, saved.version + 1);
  assert.equal((await post(apply)).body.duplicate, true);
  assert.equal((await post({ ...apply, decisionId: "buy-1" })).status, 409);
  const after = store.read(file);
  assert.deepEqual(after.state.players.map(p => p.balance), original.state.players.map(p => p.balance));
  assert.deepEqual(after.state.players.map(p => p.inventory), original.state.players.map(p => p.inventory));
  assert.deepEqual(after.state.moneyLedger, original.state.moneyLedger || []);
  assert.equal(after.state.log.filter(row => row.type === "undo-review").length, 1);
  assert.equal(after.state.log.filter(row => row.undone).length, 3);
  const reloaded = (await request(base + "/state", player)).body;
  assert.equal(reloaded.version, done.body.version);
  assert.equal(JSON.stringify(reloaded).includes("undoFoundation"), false);
});
