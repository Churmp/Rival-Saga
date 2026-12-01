const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const {
  FIXTURE_GAME_ID,
  FIXTURE_PASSWORD,
  FIXTURE_USERS,
  createFixture,
  fixturePayloads
} = require("./alpha-fixture.js");

test("creates a deterministic isolated five-account alpha fixture", () => {
  const parent = fs.mkdtempSync(path.join(os.tmpdir(), "rival-saga-alpha-test-"));
  const target = path.join(parent, "data");
  try {
    assert.equal(createFixture(target), path.resolve(target));
    const users = JSON.parse(fs.readFileSync(path.join(target, "users.json"), "utf8"));
    const game = JSON.parse(fs.readFileSync(path.join(target, "games", `${FIXTURE_GAME_ID}.json`), "utf8"));
    assert.equal(users.users.length, 5);
    assert.deepEqual(users.users.map((user) => user.id), FIXTURE_USERS.map((user) => user.id));
    assert.ok(users.users.every((user) => user.passwordHash && user.passwordSalt && user.passwordAlgorithm === "scrypt"));
    assert.ok(users.users.every((user) => user.passwordHash !== FIXTURE_PASSWORD));
    assert.equal(game.members.length, 5);
    assert.equal(game.members[0].role, "owner");
    assert.ok(game.members.slice(1).every((member) => member.role === "player"));
    assert.equal(game.state, null);
    assert.equal(game.testFixture, true);
    assert.equal(fs.existsSync(path.join(target, "token-art")), false);
  } finally {
    fs.rmSync(parent, { recursive: true, force: true });
  }
});

test("fixture payload generation is repeatable", () => {
  assert.equal(JSON.stringify(fixturePayloads()), JSON.stringify(fixturePayloads()));
});

test("refuses to overwrite a nonempty fixture target", () => {
  const parent = fs.mkdtempSync(path.join(os.tmpdir(), "rival-saga-alpha-existing-"));
  try {
    fs.writeFileSync(path.join(parent, "keep.txt"), "preserve");
    assert.throws(() => createFixture(parent), /must be empty/);
    assert.equal(fs.readFileSync(path.join(parent, "keep.txt"), "utf8"), "preserve");
  } finally {
    fs.rmSync(parent, { recursive: true, force: true });
  }
});

