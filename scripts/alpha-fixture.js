const crypto = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const FIXTURE_PASSWORD = "alpha";
const FIXTURE_GAME_ID = "alpha-baseline";
const FIXTURE_TIMESTAMP = "2026-12-01T12:00:00.000Z";
const FIXTURE_USERS = [
  { id: "alpha-host", displayName: "Alpha Host", role: "admin" },
  { id: "alpha-red", displayName: "Alpha Red", role: "player" },
  { id: "alpha-blue", displayName: "Alpha Blue", role: "player" },
  { id: "alpha-green", displayName: "Alpha Green", role: "player" },
  { id: "alpha-gold", displayName: "Alpha Gold", role: "player" }
];

function passwordRecord(password, salt) {
  return {
    passwordSalt: salt,
    passwordHash: crypto.scryptSync(password, salt, 32).toString("hex"),
    passwordAlgorithm: "scrypt"
  };
}

function fixturePayloads() {
  const users = FIXTURE_USERS.map((entry, index) => ({
    ...entry,
    loginId: entry.id,
    ...passwordRecord(FIXTURE_PASSWORD, `alpha-baseline-${index + 1}`),
    createdAt: FIXTURE_TIMESTAMP,
    updatedAt: FIXTURE_TIMESTAMP,
    gameIds: [FIXTURE_GAME_ID]
  }));
  const game = {
    id: FIXTURE_GAME_ID,
    name: "Alpha Baseline",
    description: "Disposable five-account alpha acceptance fixture.",
    status: "lobby",
    maxPlayers: 5,
    createdAt: FIXTURE_TIMESTAMP,
    updatedAt: FIXTURE_TIMESTAMP,
    version: 0,
    rulesetVersion: "S3-dev",
    actionPhaseVersion: "action-phase-v2-real-series",
    rulesetPatchHistory: [],
    sandboxCommits: [],
    state: null,
    members: users.map((user, index) => ({ userId: user.id, role: index === 0 ? "owner" : "player" })),
    activity: [],
    testFixture: true
  };
  return {
    "users.json": { users },
    "login-sessions.json": { sessions: [] },
    "ruleset-patches.json": { patches: [] },
    [`games/${FIXTURE_GAME_ID}.json`]: game
  };
}

function createFixture(targetDirectory) {
  const target = path.resolve(targetDirectory || fs.mkdtempSync(path.join(os.tmpdir(), "rival-saga-alpha-")));
  if (fs.existsSync(target) && fs.readdirSync(target).length) {
    throw new Error(`Alpha fixture target must be empty: ${target}`);
  }
  fs.mkdirSync(target, { recursive: true });
  for (const [relativePath, payload] of Object.entries(fixturePayloads())) {
    const file = path.join(target, relativePath);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, `${JSON.stringify(payload, null, 2)}\n`);
  }
  return target;
}

module.exports = {
  FIXTURE_GAME_ID,
  FIXTURE_PASSWORD,
  FIXTURE_USERS,
  createFixture,
  fixturePayloads
};

