"use strict";
const assert = require("node:assert/strict");
const { test } = require("node:test");
const { project } = require("../player-event-delivery.js");
const { startTemporaryServer, stopTemporaryServer, controlStateFixture } = require("./token-controller-test-fixture.js");

test("activity, timing, ruleset and future events carry only revision metadata", () => {
  for (const type of ["activity-created", "activity-response", "activity-status", "provisional-declaration-open", "ruleset-patch-applied", "future-private-event"]) {
    const event = project("room", { type, version: 4, clientId: "tab", activity: { setSnapshot: "SECRET" }, response: "SECRET", state: { privateData: "SECRET" }, unknown: "SECRET" });
    assert.deepEqual(event, { type: "state-updated", gameId: "room", version: 4, clientId: "tab" });
  }
  assert.deepEqual(project("room", { type: "game-deleted", state: "SECRET" }), { type: "game-deleted", gameId: "room" });
});

test("Route announcements explicitly allow public fields without pre-capture species or sets", () => {
  const activity = { kind: "v2-route-encounter", stage: "encountered", actorName: "Alice", pokemonName: "HIDDEN", pokemonRecordId: "SECRET", setSnapshot: "SECRET", undoData: "SECRET" };
  assert.doesNotMatch(JSON.stringify(project("room", { type: "v2-route-public-activity", activity })), /SECRET|HIDDEN/);
  activity.stage = "obtained";
  activity.pokemonName = "Pikachu"; activity.pokemonRecordId = "caught";
  const event = project("room", { type: "v2-route-public-activity", activity });
  assert.equal(event.activity.pokemonName, "Pikachu");
  assert.doesNotMatch(JSON.stringify(event), /SECRET/);
});

test("real SSE sends no activity secrets to owner, player or anonymous spectator; reconnect gets latest revision", async () => {
  const server = await startTemporaryServer("private-events");
  const streams = [];
  async function request(path, body, cookie = "", method = body ? "POST" : "GET") {
    const response = await fetch(server.baseUrl + path, { method, headers: { "content-type": "application/json", cookie }, body: body ? JSON.stringify(body) : undefined });
    return { status: response.status, body: await response.json(), cookie: response.headers.get("set-cookie")?.split(";")[0] || "" };
  }
  async function open(cookie = "") {
    const controller = new AbortController();
    const response = await fetch(server.baseUrl + "/api/games/private-events/events", { headers: { cookie }, signal: controller.signal });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("cache-control"), "private, no-store");
    const reader = response.body.getReader();
    let buffer = "";
    const decoder = new TextDecoder();
    const stream = { controller, reader, async next() {
      const timer = setTimeout(() => controller.abort(), 5000);
      try {
        while (!buffer.includes("\n\n")) {
          const chunk = await reader.read();
          if (chunk.done) throw new Error("SSE closed before next event");
          buffer += decoder.decode(chunk.value, { stream: true });
        }
        const index = buffer.indexOf("\n\n"), frame = buffer.slice(0, index);
        buffer = buffer.slice(index + 2);
        return JSON.parse(frame.replace(/^data: /, ""));
      } finally { clearTimeout(timer); }
    } };
    streams.push(stream);
    return stream;
  }
  try {
    const owner = await request("/api/users", { loginId: "event-owner", displayName: "Owner", password: "event-test-password", createOnly: true });
    const player = await request("/api/users", { loginId: "event-player", displayName: "Player", password: "event-test-password", createOnly: true });
    const created = await request("/api/games", { id: "private-events", members: [{userId:"event-player"}] }, owner.cookie);
    const state = controlStateFixture("private-events");
    state.perkSystem = {};
    state.players[0].siteUserId = "event-player";
    assert.equal((await request("/api/games/private-events/state", {state, expectedVersion:created.body.game.version}, owner.cookie, "PUT")).status, 200);
    for (const cookie of [owner.cookie, player.cookie, ""]) {
      const stream = await open(cookie);
      assert.equal((await stream.next()).type, "connected");
    }
    const posted = await request("/api/games/private-events/activity", { id: "private-test", title: "SECRET_TITLE", status: "open", setSnapshot: { moves: ["SECRET_MOVE"] }, undoData: { previousTeam: "SECRET_TEAM" } }, player.cookie);
    assert.equal(posted.status, 201);
    for (const stream of streams) assert.deepEqual(await stream.next(), { type: "state-updated", gameId: "private-events", version: posted.body.version, clientId: "" });
    const changed = await request("/api/games/private-events/activity/private-test/status", {status:"resolved", note:"SECRET_NOTE"}, player.cookie, "PUT");
    assert.equal(changed.status, 200);
    for (const stream of streams) assert.equal((await stream.next()).version, changed.body.version);
    const reconnected = await open();
    assert.deepEqual(await reconnected.next(), {type:"connected", gameId:"private-events", version:changed.body.version});
  } finally {
    for (const stream of streams) { stream.controller.abort(); await stream.reader.cancel().catch(() => {}); }
    await stopTemporaryServer(server);
  }
});
