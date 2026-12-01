"use strict";
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { startTemporaryServer, stopTemporaryServer, controlStateFixture } = require("./token-controller-test-fixture.js");
const timing = require("../provisional-declaration-runtime.js");
let server;
before(async () => { server = await startTemporaryServer("route-action-server"); });
after(async () => { await stopTemporaryServer(server); });
async function request(path, cookie = "", body, method = body ? "POST" : "GET") {
  const response = await fetch(server.baseUrl + path, { method, headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: response.status, body: await response.json(), cookie: response.headers.get("set-cookie")?.split(";")[0] || "" };
}
test("HTTP concurrent exploration spends once and rejects host impersonation, forged pools and client Action creation", async () => {
  const owner = (await request("/api/users", "", { loginId: "route-owner", password: "route-password", createOnly: true })).cookie;
  const player = (await request("/api/users", "", { loginId: "route-player", password: "route-password", createOnly: true })).cookie;
  const created = await request("/api/games", owner, { id: "route-room", members: [{ userId: "route-player" }] });
  const base = "/api/games/route-room", state = {...controlStateFixture("route-room"),perkSystem:{}};
  state.players.forEach(row => { row.siteUserId = ""; row.inventory = []; });
  state.currentPhase = "action"; state.phaseState = {}; state.v2 = {}; state.interactionEvents = [];
  const seat = state.players[0].id;
  timing.actionGymState(state, { create: true }).turnOrderPlayerIds = state.players.map(row => row.id);
  const initialized = await request(base + "/state", owner, { state, expectedVersion: created.body.game.version }, "PUT");
  assert.equal(initialized.status, 200, JSON.stringify(initialized.body));
  assert.equal(initialized.body.initializedRoutes.routes.length, 9);
  assert.ok(initialized.body.initializedRoutes.routes.every(route => route.residents.length === 24));
  const assigned = await request(base + "/room-authority", owner, { command: "assign-seat", playerId: seat, userId: "route-player", requestId: "seat", expectedVersion: initialized.body.version });
  assert.equal(assigned.status, 200, JSON.stringify(assigned.body));
  const command = { command: "explore", playerId: seat, routeNumber: 1, requestId: "explore", expectedVersion: assigned.body.version };
  assert.equal((await request(base + "/route-action", owner, command)).status, 403);
  assert.equal((await request(base + "/route-action", "", command)).status, 401);
  assert.equal((await request(base + "/route-action", player, { ...command, seed: "chosen" })).status, 400);
  const concurrent = await Promise.all([request(base + "/route-action", player, command), request(base + "/route-action", player, command)]);
  assert.ok(concurrent.every(row => row.status === 200), JSON.stringify(concurrent));
  assert.equal(concurrent.filter(row => row.body.duplicate).length, 1);
  assert.deepEqual(concurrent[0].body.outcome, concurrent[1].body.outcome);
  const loaded = (await request(base + "/state", player)).body;
  assert.equal(loaded.state.v2.actionPhaseBySeriesId[state.series].spends.length, 1);
  assert.equal(loaded.state.v2.routeEncounterBySeriesId[state.series].routes[0].encounterResults.length, 1);
  assert.equal((await request(base + "/state", player, { state: loaded.state, expectedVersion: loaded.version }, "PUT")).status, 200);
  const saved = (await request(base + "/state", player)).body;
  const acquired = await request(base + "/route-action", player, { command: "acquire", playerId: seat, actionId: concurrent[0].body.outcome.actionId,
    requestId: "acquire-privacy", expectedVersion: saved.version });
  assert.equal(acquired.status, 200, JSON.stringify(acquired.body));
  for (const cookie of [owner, player, ""]) {
    const delivered = await request(base, cookie);
    assert.equal(delivered.status, 200);
    for (const key of ["undoFoundation", "routeActionReceipts", "routeRollReceipts", "encounterTokenReceipts", "routeDrawReplay"]) {
      assert.equal(JSON.stringify(delivered.body).includes(`"${key}"`), false, key);
    }
  }
  const undoView = await request(base + "/undo", owner);
  assert.ok(undoView.body.decisions.length > 0, JSON.stringify(undoView.body));
  const current = (await request(base + "/state", player)).body;
  for (const mutate of [s => { s.v2.routeEncounterBySeriesId[state.series].routes[0].residents[0].encounterWeight = 999; },
    s => { s.pokemonRecords = s.pokemonRecords.filter(row => !row.routeEncounterMetadata); },
    s => { delete s.pokemonRecords.find(row => row.routeEncounterMetadata).routeEncounterMetadata; },
    s => { const phase = s.v2.actionPhaseBySeriesId[state.series]; phase.actions.push({ ...phase.actions[0], actionId: "forged" }); }]) {
    const forged = structuredClone(current.state); mutate(forged);
    const rejected = await request(base + "/state", player, { state: forged, expectedVersion: current.version }, "PUT");
    assert.equal(rejected.status, 409, JSON.stringify(rejected.body));
  }
});
