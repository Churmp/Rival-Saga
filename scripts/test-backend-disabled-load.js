"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const test = require("node:test");
const source = fs.readFileSync(path.join(__dirname, "..", "app.js"), "utf8");
test("an in-flight backend load cannot apply after sync is disabled", async () => {
  let respond;
  const pending = new Promise(resolve => { respond = resolve; });
  const sync = { enabled: true, gameId: "game", saveIdentityEpoch: 1, saveRequestedRevision: 0, version: 3 };
  const state = { pokemonRecords: [{ id: "one", status: "Released" }] };
  const context = vm.createContext({ backendSync: sync, state,
    siteShellState: { authenticatedUserId: "owner" },
    tokenScenarioSandboxActive: () => false,
    backendFetch: () => pending
  });
  const start = source.indexOf("async function loadBackendState(");
  const end = source.indexOf("function pauseBackendEventsForSandbox(", start);
  assert.ok(start >= 0 && end > start);
  vm.runInContext(source.slice(start, end), context);
  const loading = context.loadBackendState();
  sync.enabled = false;
  respond({ ok: true, json: async () => ({ version: 4, state: { pokemonRecords: [{ id: "one", status: "Active" }] } }) });
  assert.equal(await loading, false);
  assert.equal(context.state, state);
  assert.equal(state.pokemonRecords[0].status, "Released");
  assert.equal(sync.version, 3);
});
