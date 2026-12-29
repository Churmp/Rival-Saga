"use strict";

const assert = require("node:assert/strict");
const { before, after, test } = require("node:test");
const { startTemporaryServer, stopTemporaryServer } = require("./token-controller-test-fixture.js");

let server;
before(async () => { server = await startTemporaryServer("community"); });
after(async () => { await stopTemporaryServer(server); });

async function request(path, cookie, body) {
  const response = await fetch(server.baseUrl + path, {
    method: body ? "POST" : "GET",
    headers: { ...(cookie ? { cookie } : {}), ...(body ? { "content-type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined
  });
  return { status: response.status, data: await response.json(), cookie: response.headers.get("set-cookie")?.split(";")[0] };
}

async function signUp(id, displayName) {
  const result = await request("/api/users", "", { loginId: id, displayName, password: "community-test-password", createOnly: true });
  assert.equal(result.status, 201);
  return result.cookie;
}

test("public lobby chat is readable by guests and attributes posts to the signed-in account", async () => {
  const url = "/api/community/lobby";
  const cookie = await signUp("lobby-harper", "Harper");
  const message = { text: "Ready for Gym 1", authorId: "impersonated", requestId: "lobby-hello" };
  assert.equal((await request(url, "", message)).status, 401);
  const posted = await request(url, cookie, message);
  assert.equal(posted.status, 201);
  assert.equal(posted.data.message.authorId, "lobby-harper");
  assert.equal((await request(url, cookie, message)).status, 200);
  assert.equal((await request(url, cookie, { ...message, text: "A different message" })).status, 409);
  await request(url, cookie);
  const guest = await request(url);
  assert.equal(guest.status, 200);
  assert.equal(guest.data.messages.filter((entry) => entry.id === posted.data.message.id).length, 1);
  assert.deepEqual(guest.data.online.find((person) => person.id === "lobby-harper"), { id: "lobby-harper", displayName: "Harper" });
  assert.doesNotMatch(JSON.stringify(guest.data), /passwordHash|requestId/);
});

test("friend requests require the recipient to accept and remain private to the account pair", async () => {
  const url = "/api/community/friends";
  const iris = await signUp("lobby-iris", "Iris");
  const kai = await signUp("lobby-kai", "Kai");
  const outsider = await signUp("lobby-other", "Other");
  const invite = { accountId: "lobby-kai", action: "request" };
  assert.equal((await request(url)).status, 401);
  const outgoing = await request(url, iris, invite);
  assert.deepEqual(outgoing.data.people, [{ id: "lobby-kai", displayName: "Kai", status: "outgoing" }]);
  assert.deepEqual((await request(url, iris, invite)).data.people, outgoing.data.people);
  assert.deepEqual((await request(url, outsider)).data.people, []);
  assert.equal((await request(url, iris, { ...invite, action: "accept" })).status, 409);
  assert.equal((await request(url, kai)).data.people[0].status, "incoming");
  await request(url, kai, { accountId: "lobby-iris", action: "decline" });
  assert.deepEqual((await request(url, iris)).data.people, []);
  await request(url, iris, invite);
  await request(url, kai, { accountId: "lobby-iris", action: "accept" });
  assert.equal((await request(url, iris)).data.people[0].status, "friend");
  assert.equal((await request(url, kai)).data.people[0].status, "friend");
  await request(url, iris, { ...invite, action: "remove" });
  assert.deepEqual((await request(url, kai)).data.people, []);
});
