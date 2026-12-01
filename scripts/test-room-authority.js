"use strict";
const assert = require("node:assert/strict");
const { test, before, after } = require("node:test");
const authority = require("../room-authority.js");
const { startTemporaryServer, stopTemporaryServer, controlStateFixture } = require("./token-controller-test-fixture.js");
let server;
before(async () => { server = await startTemporaryServer("room-authority"); });
after(async () => { await stopTemporaryServer(server); });
async function request(path, { cookie = "", body, method = body ? "POST" : "GET" } = {}) {
  const response = await fetch(server.baseUrl + path, { method, headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: response.status, body: await response.json(), cookie: response.headers.get("set-cookie")?.split(";")[0] || "" };
}
async function account(id) {
  const result = await request("/api/users", { body: { loginId: id, displayName: "Same Name", password: "room-test-password", createOnly: true } });
  assert.equal(result.status, 201);
  return result.cookie;
}
test("ownership never derives from display names or membership order, and conflicts fail closed", () => {
  const game = { members: [{ userId: "b", role: "owner" }, { userId: "a", role: "player" }], state: { players: [{ id: "one", name: "Same Name", siteUserId: "a" }, { id: "two", name: "Same Name" }] } };
  assert.equal(authority.trainerOwnerId(game, "one"), "a");
  assert.equal(authority.trainerOwnerId(game, "two"), "");
  assert.deepEqual(authority.controlledTrainerIds(game, "b"), []);
  game.members.reverse();
  assert.equal(authority.trainerOwnerId(game, "one"), "a");
  game.members.find(member => member.userId === "b").playerId = "one";
  assert.equal(authority.trainerOwnerId(game, "one"), "");
});
test("room commands assign exact seats, preserve assets, reject stale writes and transfer one owner", async () => {
  const owner = await account("room-owner");
  const player = await account("room-player");
  const outsider = await account("room-outsider");
  const created = await request("/api/games", { cookie: owner, body: { id: "room-foundation", members: [{ userId: "room-player" }] } });
  assert.equal(created.status, 201);
  const fixture = controlStateFixture("room-foundation");
  fixture.perkSystem = {};
  fixture.players.forEach(entry => { entry.siteUserId = ""; });
  const initialized = await request("/api/games/room-foundation/state", { cookie: owner, method: "PUT", body: { state: fixture, expectedVersion: created.body.game.version } });
  assert.equal(initialized.status, 200);
  const url = "/api/games/room-foundation/room-authority";
  const view = await request(url, { cookie: owner });
  assert.equal(view.body.canManageSeats, true);
  assert.equal(view.body.seats.filter(seat => seat.userId).length, 0);
  assert.deepEqual((await request(url, { cookie: player })).body.controlledTrainerIds, []);
  let command = { command: "assign-seat", playerId: fixture.players[0].id, userId: "room-player", expectedVersion: view.body.version, requestId: "assign-player" };
  assert.equal((await request(url, { body: command })).status, 401);
  assert.equal((await request(url, { cookie: outsider, body: command })).status, 403);
  assert.equal((await request(url, { cookie: player, body: command })).status, 403);
  assert.equal((await request(url, { cookie: owner, body: { ...command, expectedVersion: 0 } })).status, 409);
  const assigned = await request(url, { cookie: owner, body: command });
  assert.equal(assigned.status, 200);
  assert.equal(assigned.body.seats[0].userId, "room-player");
  const retry = await request(url, { cookie: owner, body: command });
  assert.equal(retry.body.duplicate, true);
  assert.equal(retry.body.version, assigned.body.version);
  assert.equal((await request(url, { cookie: owner, body: { ...command, userId: "room-owner" } })).status, 409);
  assert.deepEqual((await request(url, { cookie: player })).body.controlledTrainerIds, [fixture.players[0].id]);
  assert.equal((await request(url, { cookie: owner, body: { ...command, playerId: fixture.players[1].id, requestId: "double-seat", expectedVersion: assigned.body.version } })).status, 400);
  assert.equal((await request(url, { cookie: owner, body: { ...command, userId: "room-outsider", requestId: "nonmember", expectedVersion: assigned.body.version } })).status, 400);
  const before = (await request("/api/games/room-foundation/state", { cookie: owner })).body;
  const playerBefore = (await request("/api/games/room-foundation/state", { cookie: player })).body;
  const forged = structuredClone(before.state);
  forged.players[0].siteUserId = "room-owner";
  assert.equal((await request("/api/games/room-foundation/state", { cookie: owner, method: "PUT", body: { state: forged, expectedVersion: before.version } })).status, 403);
  command = { command: "transfer-owner", userId: "room-player", expectedVersion: before.version, requestId: "transfer" };
  const transferred = await request(url, { cookie: owner, body: command });
  assert.equal(transferred.status, 200);
  assert.equal(transferred.body.ownerId, "room-player");
  assert.equal(transferred.body.canManageSeats, false);
  assert.equal(transferred.body.members.filter(member => member.role === "owner").length, 1);
  assert.equal((await request(url, { cookie: owner, body: command })).body.duplicate, true);
  const after = (await request("/api/games/room-foundation/state", { cookie: player })).body;
  assert.deepEqual(after.state, playerBefore.state, "ownership transfer never changes game assets or Trainer assignments");
  assert.equal((await request("/api/games/room-foundation/claim", { cookie: owner, body: {} })).status, 409);
  assert.equal((await request(url, { cookie: owner, body: { command: "assign-seat", playerId: fixture.players[0].id, userId: "", requestId: "old-owner", expectedVersion: after.version } })).status, 403);
  const released = await request(url, { cookie: player, body: { command: "assign-seat", playerId: fixture.players[0].id, userId: "", requestId: "release", expectedVersion: after.version } });
  assert.equal(released.status, 200);
  assert.deepEqual(released.body.controlledTrainerIds, []);
  const final = (await request("/api/games/room-foundation/state", { cookie: player })).body.state;
  assert.deepEqual(final.pokemonRecords, fixture.pokemonRecords);
  assert.equal(final.players[0].balance, fixture.players[0].balance);
});
test("additional room members can join without taking or replacing Trainer seats", async () => {
  const owner = await account("large-room-owner");
  const created = await request("/api/games", { cookie: owner, body: { id: "large-room", maxPlayers: 2 } });
  assert.equal(created.status, 201);
  for (let index = 0; index < 3; index += 1) {
    const cookie = await account(`observer-${index}`);
    const joined = await request("/api/games/large-room/members", { cookie, body: { role: "owner" } });
    assert.equal(joined.status, 200);
    assert.equal(joined.body.game.members.find(member => member.userId === `observer-${index}`).role, "player");
    assert.deepEqual((await request("/api/games/large-room/room-authority", { cookie })).body.controlledTrainerIds, []);
  }
});

test("password admission protects joining while public viewing and existing membership persist", async () => {
  const owner = await account("password-owner");
  const entrant = await account("password-entrant");
  const observer = await account("password-observer");
  await request("/api/games", { cookie: owner, body: { id: "password-room" } });
  const url = "/api/games/password-room/room-authority";
  const view = await request(url, { cookie: owner });
  const command = { command: "set-admission", userId: "", requestId: "password-setting", expectedVersion: view.body.version, admission: "password", password: "private-room-password" };
  assert.equal((await request(url, { cookie: entrant, body: command })).status, 403);
  assert.equal((await request(url, { cookie: owner, body: { ...command, password: "short" } })).status, 400);
  const set = await request(url, { cookie: owner, body: command });
  assert.equal(set.status, 200);
  assert.equal(set.body.admission, "password");
  const join = "/api/games/password-room/members";
  assert.equal((await request(join, { cookie: entrant, body: {} })).status, 403);
  assert.equal((await request(join, { cookie: entrant, body: { password: "incorrect" } })).status, 403);
  assert.equal((await request(join, { cookie: entrant, body: { password: command.password } })).status, 200);
  assert.equal((await request(join, { cookie: entrant, body: {} })).status, 200);
  for (const route of ["/api/games/password-room", "/api/games/password-room/state", url, "/api/games"]) {
    const response = await request(route);
    assert.equal(response.status, 200);
    const text = JSON.stringify(response.body);
    assert.ok(!text.includes(command.password));
    assert.ok(!text.includes("roomAccessSecret"));
    assert.ok(!text.includes("roomCommandReceipts"));
  }
  const latest = await request(url, { cookie: owner });
  assert.equal((await request(url, { cookie: owner, body: { ...command, expectedVersion: latest.body.version, requestId: "make-open", admission: "open", password: "" } })).status, 200);
  assert.equal((await request(join, { cookie: observer, body: {} })).status, 200);
});

 test("Demo grants the room owner unassigned seats only and revokes them when disabled", () => {
  const game = {members:[{userId:'host',role:'owner'},{userId:'rival',role:'player'}],state:{testingTools:{freeMode:true},players:[{id:'own',siteUserId:'host'},{id:'empty'},{id:'other',siteUserId:'rival'},{id:'conflict',siteUserId:'rival'}]}};
  game.members.push({userId:'host',role:'player',playerId:'conflict'});
  assert.deepEqual(authority.controlledTrainerIds(game,'host'),['own','empty']);
  assert.deepEqual(authority.controlledTrainerIds(game,'rival'),['other']);
  assert.deepEqual(authority.controlledTrainerIds(game,''),[]);
  assert.deepEqual(authority.controlledTrainerIds(game,'outsider'),[]);
  game.state.testingTools={freeMode:false,ignoreTurnOrder:false};
  assert.deepEqual(authority.controlledTrainerIds(game,'host'),['own']);
 });
