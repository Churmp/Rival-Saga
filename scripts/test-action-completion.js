"use strict";
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { startTemporaryServer, stopTemporaryServer } = require("./token-controller-test-fixture.js");
let server;
before(async () => { server = await startTemporaryServer("action-completion"); });
after(async () => { await stopTemporaryServer(server); });

function seed(id, patch = {}) {
  const operation = { id: "op", visitId: "visit", playerId: "p", status: "resolving", linkedFeatureType: "action-service", linkedFeatureSessionId: "session", ...patch.operation };
  const state = { series: "Kanto", gym: 1, currentPhase: "action", players: [{ id: "p" }],
    interactionEvents: [], playerNotifications: [], wheelSessions: [],
    actionServiceSessions: [{ id: "session", playerId: "p", actionVisitId: "visit", locationId: "gamecorner", status: "active", houseCredit: 2000 }],
    ...patch.state,
    actionPhaseState: { selections: { "Kanto-G1": { playerVisits: { p: [{ id: "visit", actionCost: 1 }] },
      actionOperations: [operation], activeActionOperationId: "op",
      destinationCommit: { id: "commit", playerId: "p", operationId: "op", status: "resolving" } } } } };
  const game = { id, version: 7, members: [], state };
  const file = path.join(server.dataDir, "games", id + ".json");
  fs.writeFileSync(file, JSON.stringify(game));
  return { file, game };
}
async function finish(id, version = 7) {
  const response = await fetch(`${server.baseUrl}/api/games/${id}/action-destination-commits/commit/complete`, {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ expectedVersion: version, operationId: "op" })
  });
  return { status: response.status, body: await response.json() };
}

for (const [name, patch] of [
  ["pending-effect", { state: { interactionEvents: [{ id: "effect", status: "open" }] } }],
  ["required-followup", { state: { playerNotifications: [{ id: "choice", payload: { actionVisitId: "visit" }, status: "pending" }] } }],
  ["later-open-wheel", { state: { wheelSessions: [{ id: "done", actionVisitId: "visit", status: "completed" }, { id: "open", actionVisitId: "visit", status: "active" }] } }],
  ["quest-confirmation", { operation: { linkedFeatureType: "bulletin-board" }, state: { bulletinBoardSessions: [{ id: "session", playerId: "p", confirmed: false }] } }],
  ["missing-session", { state: { actionServiceSessions: [] } }],
  ["wrong-owner", { state: { actionServiceSessions: [{ id: "session", playerId: "rival", locationId: "gamecorner" }] } }],
  ["research-choice", { state: { actionServiceSessions: [{ id: "session", playerId: "p", locationId: "battle-tent", battleReadyPokemonId: "mon", pending: { choices: ["a", "b"] } }] } }]
]) test(`server refuses completion with ${name} without changing persisted state`, async () => {
  const { file, game } = seed(name, patch);
  const result = await finish(name);
  assert.equal(result.status, 409, JSON.stringify(result.body));
  assert.deepEqual(JSON.parse(fs.readFileSync(file)), game);
});

test("completion expires visit credit once and survives a lost-response retry", async () => {
  const { file } = seed("retry", { state: { playerNotifications: [{ id: "notice", status: "pending", requiresAction: false, payload: { actionVisitId: "visit" } }] } });
  const result = await finish("retry");
  assert.equal(result.status, 200, JSON.stringify(result.body));
  const saved = JSON.parse(fs.readFileSync(file));
  assert.equal(saved.version, 8);
  assert.equal(saved.state.actionServiceSessions[0].houseCredit, 0);
  assert.equal(saved.state.actionServiceSessions[0].expiredHouseCredit, 2000);
  assert.equal(saved.state.actionPhaseState.selections["Kanto-G1"].activeActionOperationId, "");
  const retry = await finish("retry", 7);
  assert.equal(retry.status, 200);
  assert.equal(retry.body.duplicate, true);
  assert.deepEqual(JSON.parse(fs.readFileSync(file)), saved);
  delete saved.state.actionPhaseState.selections["Kanto-G1"].destinationCommit;
  saved.version++;
  fs.writeFileSync(file, JSON.stringify(saved));
  const retryAfterRelease = await finish("retry", 7);
  assert.equal(retryAfterRelease.status, 200, JSON.stringify(retryAfterRelease.body));
  assert.equal(retryAfterRelease.body.duplicate, true);
  assert.deepEqual(JSON.parse(fs.readFileSync(file)), saved);
});

test("stale first completion cannot mutate the visit", async () => {
  const { file, game } = seed("stale");
  assert.equal((await finish("stale", 6)).status, 409);
  assert.deepEqual(JSON.parse(fs.readFileSync(file)), game);
});

test("snapshot cannot both erase an unfinished Action and advance to Battle", async () => {
  const { file, game } = seed("phase-skip");
  const next = structuredClone(game.state);
  next.currentPhase = "battle";
  next.actionPhaseState.selections["Kanto-G1"].actionOperations = [];
  next.actionPhaseState.selections["Kanto-G1"].destinationCommit = null;
  const response = await fetch(`${server.baseUrl}/api/games/phase-skip/state`, {
    method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ state: next, expectedVersion: 7 })
  });
  assert.equal(response.status, 409);
  assert.deepEqual(JSON.parse(fs.readFileSync(file)), game);
});
