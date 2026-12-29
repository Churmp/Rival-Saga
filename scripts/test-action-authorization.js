"use strict";

const assert = require("node:assert/strict");
const { test, before, after } = require("node:test");
const { startTemporaryServer, stopTemporaryServer, controlStateFixture, loadGame } = require("./token-controller-test-fixture.js");
let server;
before(async () => { server = await startTemporaryServer("action-authorization"); });
after(async () => { await stopTemporaryServer(server); });

async function request(path, { cookie = "", body, method = body ? "POST" : "GET" } = {}) {
  const response = await fetch(server.baseUrl + path, {
    method, headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {})
  });
  return { status: response.status, body: await response.json(), cookie: response.headers.get("set-cookie")?.split(";")[0] || "" };
}

test("existing accounts and memberships authorize Action endpoints using a verified session", async () => {
  const owner = await request("/api/users", { body: { loginId: "auth-owner", displayName: "Owner", password: "test-password-owner", createOnly: true } });
  const rival = await request("/api/users", { body: { loginId: "auth-rival", displayName: "Rival", password: "test-password-rival", createOnly: true, role: "admin" } });
  assert.equal(owner.status, 201);
  assert.equal(rival.body.user.role, "player");
  const spoofAlias = await request("/api/users", { body: { loginId: "auth-alias", displayName: "SagaAdmin", password: "test-password-alias", createOnly: true, role: "admin" } });
  assert.equal(spoofAlias.body.user.isSiteAdmin, false);
  const created = await request("/api/games", { cookie: owner.cookie, body: { id: "auth-game", members: [{ userId: "auth-owner", role: "owner" }, { userId: "auth-rival", role: "player" }] } });
  const escalatedJoin = await request("/api/games/auth-game/members", { cookie: rival.cookie, body: { userId: "auth-owner", role: "owner" } });
  assert.equal(escalatedJoin.body.game.members.find((member) => member.userId === "auth-rival").role, "player");
  const fixture = controlStateFixture("auth-fixture");
  fixture.players[0].siteUserId = "auth-owner";
  fixture.players[1].siteUserId = "auth-rival";
  fixture.currentPhase = "action";
  fixture.phaseState = { "Kanto-G1": { currentPhase: "action" } };
  fixture.actionPhaseState = { selections: { "Kanto-G1": { series: "Kanto", gym: 1, playerVisits: {}, actionOperations: [], turnOrderPlayerIds: ["gold", "red", "steevee"] } }, seriesTrackers: {} };
  assert.equal((await request("/api/games/auth-game/state", { method: "PUT", cookie: owner.cookie, body: { state: fixture, expectedVersion: created.body.game.version } })).status, 200);
  const game = await loadGame(server.baseUrl, "auth-game");
  const declaration = { playerId: "gold", actionNumber: 1, locationId: "department-store", serviceId: "department-store-primary", requestId: "auth-request", expectedVersion: game.version, userId: "auth-owner" };
  const url = "/api/games/auth-game/action-destination-commits";
  assert.equal((await request(url, { body: declaration })).status, 401);
  assert.equal((await request(url, { cookie: rival.cookie, body: declaration })).status, 403);
  assert.equal((await loadGame(server.baseUrl, "auth-game")).version, game.version);
  const allowed = await request(url, { cookie: owner.cookie, body: declaration });
  assert.equal(allowed.status, 201, JSON.stringify(allowed.body));
  const release = url + "/" + allowed.body.commit.id + "/release";
  assert.equal((await request(release, { cookie: rival.cookie, body: { expectedVersion: allowed.body.version, userId: "auth-owner" } })).status, 403);
  assert.equal((await request(release, { cookie: owner.cookie, body: { expectedVersion: allowed.body.version } })).status, 200);
  // A write must use that account's Route projection, never a spectator snapshot.
  const saved = (await request("/api/games/auth-game/state",{cookie:rival.cookie})).body;
  const ownChange = structuredClone(saved.state);
  ownChange.players[1].balance += 500;
  assert.equal((await request("/api/games/auth-game/state", { method: "PUT", cookie: rival.cookie, body: { state: ownChange, expectedVersion: saved.version } })).status, 409);
  const unchanged = (await request("/api/games/auth-game/state", { cookie: rival.cookie })).body;
  assert.equal(unchanged.version, saved.version);
  assert.equal(unchanged.state.players[1].balance, saved.state.players[1].balance);
  assert.equal((await request("/api/games/auth-game/state", { method: "PUT", cookie: rival.cookie, body: { state: saved.state, expectedVersion: saved.version } })).status, 200);
  // Older clients select the first rival automatically, even with the drawer closed.
  const priorDrawer = (await loadGame(server.baseUrl, "auth-game")).state.opponentDrawer;
  const browsing = (await request("/api/games/auth-game/state", { cookie: rival.cookie })).body;
  browsing.state.opponentDrawer = { open: false, playerId: "gold", search: "private filter" };
  const viewed = await request("/api/games/auth-game/state", { method: "PUT", cookie: rival.cookie,
    body: { state: browsing.state, expectedVersion: browsing.version } });
  assert.equal(viewed.status, 200, viewed.body.error);
  assert.deepEqual((await loadGame(server.baseUrl, "auth-game")).state.opponentDrawer, priorDrawer);
  const forged = structuredClone(browsing.state);
  const currentVersion = (await loadGame(server.baseUrl, "auth-game")).version;
  forged.players[0].balance = 0;
  assert.equal((await request("/api/games/auth-game/state", { method: "PUT", cookie: rival.cookie, body: { state: forged } })).status, 400);
  assert.equal((await request("/api/games/auth-game/state", { method: "PUT", cookie: rival.cookie, body: { state: forged, expectedVersion: currentVersion } })).status, 403);
  forged.players[1].siteUserId = "auth-owner";
  assert.equal((await request("/api/games/auth-game/state", { method: "PUT", cookie: rival.cookie, body: { state: forged, expectedVersion: currentVersion } })).status, 403);
  assert.equal((await request("/api/games/auth-game/state", { method: "PUT", body: { state: ownChange } })).status, 401);
  assert.equal((await request("/api/users", { cookie: rival.cookie, body: { id: "auth-owner", displayName: "Hijacked", password: "replacement" } })).status, 403);
  assert.equal((await request("/api/users/login", { body: { loginId: "auth-owner", password: "replacement" } })).status, 401);
  assert.equal((await request("/api/users/session", { cookie: owner.cookie })).body.user.id, "auth-owner");
  assert.equal((await request("/api/users/logout", { cookie: owner.cookie, body: {} })).status, 200);
  assert.equal((await request("/api/users/session", { cookie: owner.cookie })).body.user, null);
  assert.equal((await request(url, { cookie: owner.cookie, body: { ...declaration, requestId: "after-logout" } })).status, 401);
  const loggedIn = await request("/api/users/login", { body: { loginId: "auth-owner", password: "test-password-owner" } });
  assert.equal(loggedIn.status, 200);
  assert.ok(loggedIn.cookie);
});

test("password changes revoke previous sessions and browser cross-origin writes are rejected", async () => {
  const account = await request("/api/users", { body: { loginId: "session-rotation", password: "original-password", createOnly: true } });
  const secondLogin = await request("/api/users/login", { body: { loginId: "session-rotation", password: "original-password" } });
  const missingCurrent = await request("/api/users", { cookie: account.cookie, body: { loginId: "session-rotation", password: "updated-password" } });
  assert.equal(missingCurrent.status, 403);
  const wrongCurrent = await request("/api/users", { cookie: account.cookie, body: { loginId: "session-rotation", password: "updated-password", currentPassword: "wrong" } });
  assert.equal(wrongCurrent.status, 403);
  assert.equal((await request("/api/users/session", { cookie: account.cookie })).body.user.id, "session-rotation");
  const updated = await request("/api/users", { cookie: account.cookie, body: { loginId: "session-rotation", password: "updated-password", currentPassword: "original-password", displayName: "Updated Player" } });
  assert.equal(updated.status, 200);
  assert.ok(updated.cookie);
  assert.equal((await request("/api/users/session", { cookie: account.cookie })).body.user, null);
  assert.equal((await request("/api/users/session", { cookie: secondLogin.cookie })).body.user, null);
  assert.equal((await request("/api/users/session", { cookie: updated.cookie })).body.user.id, "session-rotation");
  assert.equal((await request("/api/users/login", { body: { loginId: "session-rotation", password: "original-password" } })).status, 401);
  assert.equal((await request("/api/users/session", { cookie: `rival_saga_session=${"a".repeat(64)}` })).body.user, null);
  const blocked = await fetch(server.baseUrl + "/api/users/logout", { method: "POST", headers: { origin: "https://unrelated.example", cookie: updated.cookie, "content-type": "application/json" }, body: "{}" });
  assert.equal(blocked.status, 403);
  assert.equal((await request("/api/users/session", { cookie: updated.cookie })).body.user.id, "session-rotation");
});
