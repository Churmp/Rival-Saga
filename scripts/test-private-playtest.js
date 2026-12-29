const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const { once } = require("node:events");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { test } = require("node:test");
const { createInterface } = require("node:readline");

test("private playtest admission, host creation, player join and restart from backup", { timeout: 30000 }, async t => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "saga-playtest-"));
  const origin = "https://game.example.ts.net:8443";
  const host = "host@example.com";
  const player = "player@example.com";
  let child;
  let base;
  async function stop() {
    if (!child || child.exitCode !== null || child.signalCode !== null) return;
    const closed = once(child, "exit");
    child.kill();
    await closed;
  }
  t.after(async () => {
    await stop();
    fs.rmSync(directory, { recursive: true, force: true });
  });
  async function start(localAppData) {
    child = spawn(process.execPath, [path.join(__dirname, "run-private-playtest.js"), origin, host, player], {
      env: { ...process.env, LOCALAPPDATA: localAppData, RIVAL_SAGA_PLAYTEST_PORT: "0" },
      stdio: ["ignore", "pipe", "inherit"]
    });
    for await (const line of createInterface({ input: child.stdout })) {
      const match = line.match(/loopback port (\d+)/);
      if (match) {
        base = "http://127.0.0.1:" + match[1];
        return;
      }
    }
    throw new Error("Playtest exited before listening.");
  }
  function request(route, identity, body, cookie = "", browserOrigin = origin) {
    const headers = { cookie, origin: browserOrigin, "content-type": "application/json" };
    if (identity) headers["tailscale-user-login"] = identity;
    return fetch(base + route, { headers, method: body ? "POST" : "GET", body: JSON.stringify(body) });
  }
  async function account(identity, loginId) {
    const response = await request("/api/users", identity, { loginId, password: "private-test-password", createOnly: true });
    assert.equal(response.status, 201);
    const cookie = response.headers.get("set-cookie");
    assert.match(cookie, /; Secure/);
    return cookie.split(";")[0];
  }
  await start(directory);
  assert.equal((await request("/", "")).status, 403);
  assert.equal((await request("/api/site", "unknown@example.com")).status, 403);
  assert.equal((await request("/", player)).status, 200);
  assert.equal((await request("/api/games", host, { id: "practice" })).status, 401);
  assert.equal((await request("/api/users", player, {}, "", "https://unrelated.example")).status, 403);
  const ownerCookie = await account(host, "owner");
  const playerCookie = await account(player, "trainer");
  assert.equal((await request("/api/games/missing/state", player, undefined, playerCookie)).status, 404);
  assert.equal((await request("/api/games", player, { id: "practice" }, playerCookie)).status, 403);
  assert.equal((await request("/api/games", host, { id: "practice" }, ownerCookie)).status, 201);
  const empty = await request("/api/games/practice/state", host, undefined, ownerCookie);
  assert.equal(empty.status, 200);
  assert.equal((await empty.json()).state, null);
  assert.equal((await request("/api/games/practice/members", player, {}, playerCookie)).status, 200);
  await stop();
  const restored = path.join(directory, "restored-profile");
  fs.cpSync(path.join(directory, "RivalSaga"), path.join(restored, "RivalSaga"), { recursive: true });
  await start(restored);
  const login = await request("/api/users/login", player, { loginId: "trainer", password: "private-test-password" });
  assert.equal(login.status, 200);
  const room = await request("/api/games/practice", player, undefined, login.headers.get("set-cookie").split(";")[0]);
  assert.equal(room.status, 200);
  const { game } = await room.json();
  assert.deepEqual(game.members.map(({ userId, role }) => [userId, role]), [["owner", "owner"], ["trainer", "player"]]);
});
