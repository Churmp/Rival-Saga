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
