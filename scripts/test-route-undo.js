"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const undo = require("../undo-commands.js");
function fixture() {
  const action = { actionId: "a1", playerId: "p", gym: 1, resultId: "r1", pokemonRecordId: "", status: "encounter-rolled", settlementStatus: "pending-acquisition" };
  const result = { resultId: "r1", status: "unresolved", revisions: [{ displayName: "Gible" }], currentRevision: 1 };
  const before = { version: 1, members: [{ userId: "host", role: "owner" }], state: { series: "Kanto", gym: 1,
    phaseState: { phase: "action" }, players: [{ id: "p", siteUserId: "player", pokemonIds: [] }], pokemonRecords: [], log: [],
    v2: { actionPhaseBySeriesId: { Kanto: { actions: [action], spends: [{ spendId: "s1", status: "spent" }] } },
      routeEncounterBySeriesId: { Kanto: { revision: 2, counters: { acquisition: 0 }, routes: [{ routeId: "route-1", residents: [{ residentId: "hidden" }],
        publicDiscoveryResidentIds: ["known"], encounterResults: [result], finalizedAcquisitions: [] }] } } } } };
  const after = structuredClone(before); after.version = 2;
  const route = after.state.v2.routeEncounterBySeriesId.Kanto.routes[0];
  route.encounterResults[0].status = "acquired"; route.encounterResults[0].finalizedAcquisitionId = "acq";
  route.finalizedAcquisitions.push({ acquisitionId: "acq", rosterPokemonId: "pokemon" });
  Object.assign(after.state.v2.actionPhaseBySeriesId.Kanto.actions[0], { pokemonRecordId: "pokemon", acquisitionId: "acq", status: "settled", settlementStatus: "settled" });
  after.state.pokemonRecords.push({ id: "pokemon", trainerId: "p", name: "Gible" }); after.state.players[0].pokemonIds.push("pokemon");
  after.state.v2.routeEncounterBySeriesId.Kanto.counters.acquisition = 1;
  after.state.log.push({ id: "decision", undoable: true, undoData: { actionType: "undoRouteAcquisition", playerId: "p", actionId: "a1", routeId: "route-1", resultId: "r1", pokemonId: "pokemon", acquisitionId: "acq" } });
  undo.capture(before, after);
  return after;
}
const command = { command: "undo", requestId: "undo", decisionId: "decision", expectedVersion: 2 };
function repelFixture() {
  const before = fixture(); delete before.undoFoundation; before.state.log = [];
  const token = { id: "repel", canonicalId: "repel-token" };
  before.state.players[0].inventory = [token];
  before.state.v2.routeEncounterBySeriesId.Kanto.routes[0].suppressions = [];
  const after = structuredClone(before);
  after.state.players[0].inventory = [];
  after.state.v2.routeEncounterBySeriesId.Kanto.routes[0].suppressions.push({ suppressionId: "suppression", residentIds: ["a", "b"] });
  after.state.v2.routeEffectOperationsBySeriesId = { Kanto: [{ operationId: "repel-op", type: "repel-token", playerId: "p", tokenInventoryId: "repel", consumedToken: token,
    suppressionId: "suppression", residentIds: ["a", "b"], battleTierId: "common" }] };
  after.state.v2.routeOperationRequests = { retry: { operationId: "repel-op" } };
  after.state.log.push({ id: "decision", undoable: true, undoData: { actionType: "undoRouteRepel", playerId: "p", routeId: "route-1", operationId: "repel-op" } });
  undo.capture(before, after); return after;
}
test("Repel undo refunds once, retains replay, supports player request and host approval after reload", () => {
  const game = repelFixture();
  assert.equal(undo.execute(game, "player", command, "now").status, 403);
  const request = undo.execute(game, "player", { ...command, command: "request" }, "now");
  assert.equal(request.ok, true);
  const reversed = undo.execute(JSON.parse(JSON.stringify(request.game)), "host", { ...command, expectedVersion: 3 }, "later");
  assert.equal(reversed.ok, true, reversed.error);
  const route = reversed.game.state.v2.routeEncounterBySeriesId.Kanto.routes[0];
  assert.deepEqual(route.suppressions, []);
  assert.deepEqual(route.undoRepelReplay[JSON.stringify(["repel", "common"])], ["a", "b"]);
  assert.equal(reversed.game.state.players[0].inventory.length, 1);
  assert.deepEqual(reversed.game.state.v2.routeOperationRequests, {});
  assert.equal(undo.execute(reversed.game, "host", { ...command, expectedVersion: 3 }, "again").duplicate, true);
});
test("Repel undo blocks later pool-dependent activity, inventory and phase changes atomically", () => {
  for (const mutate of [g => g.state.v2.routeEncounterBySeriesId.Kanto.routes[0].encounterResults.push({ resultId: "later" }),
    g => g.state.players[0].inventory.push({ id: "new" }), g => { g.state.gym = 2; }]) {
    const game = repelFixture(); mutate(game); const before = structuredClone(game);
    assert.equal(undo.execute(game, "host", command, "now").status, 409); assert.deepEqual(game, before);
  }
});
function rerollFixture(paid = true) {
  const before = fixture();
  delete before.undoFoundation;
  before.state.log = [];
  const result = before.state.v2.routeEncounterBySeriesId.Kanto.routes[0].encounterResults[0];
  Object.assign(result, { playerId: "p", status: "unresolved", revisions: [{ revisionNumber: 1, residentId: "original" }], currentRevision: 1 });
  delete result.finalizedAcquisitionId;
  const token = { id: "token", canonicalId: "reroll-token" };
  before.state.players[0].inventory = [token];
  const after = structuredClone(before);
  const next = after.state.v2.routeEncounterBySeriesId.Kanto.routes[0].encounterResults[0];
  next.revisions.push({ revisionNumber: 2, residentId: "replacement" }); next.currentRevision = 2;
  after.state.v2.routeEffectOperationsBySeriesId = { Kanto: [] };
  if (paid) {
    after.state.players[0].inventory = [];
    after.state.v2.routeEffectOperationsBySeriesId.Kanto.push({ operationId: "op", type: "reroll-token", playerId: "p", resultId: "r1", tokenInventoryId: "token", consumedToken: token });
    after.state.v2.routeOperationRequests = { retry: { operationId: "op" } };
  }
  after.state.log.push({ id: "decision", undoable: true, undoData: { actionType: "undoRouteReroll", playerId: "p", routeId: "route-1", resultId: "r1" } });
  undo.capture(before, after);
  return after;
}
test("Paid and free reroll undo restore revision and preserve replacement through reload and retry", () => {
  for (const paid of [true, false]) {
    const game = JSON.parse(JSON.stringify(rerollFixture(paid)));
    assert.equal(undo.execute(game, "player", command, "now").status, 403);
    const reversed = undo.execute(game, "host", command, "now"); assert.equal(reversed.ok, true, reversed.error);
    const state = reversed.game.state;
    const result = state.v2.routeEncounterBySeriesId.Kanto.routes[0].encounterResults[0];
    assert.equal(result.currentRevision, 1); assert.equal(result.revisions.length, 1);
    assert.equal(result.undoRerollReplay[0].replacement.residentId, "replacement");
    assert.equal(state.players[0].inventory.length, 1);
    assert.deepEqual(state.v2.routeEffectOperationsBySeriesId.Kanto, []);
    assert.equal(state.v2.routeOperationRequests?.retry, undefined);
    assert.equal(undo.execute(reversed.game, "host", command, "later").duplicate, true);
  }
});
test("Reroll undo rejects inventory, result and phase dependencies without mutation", () => {
  for (const mutate of [g => g.state.players[0].inventory.push({ id: "new" }),
    g => { g.state.v2.routeEncounterBySeriesId.Kanto.routes[0].encounterResults[0].status = "acquired"; },
    g => { g.state.gym = 2; }]) {
    const game = rerollFixture(); mutate(game); const before = structuredClone(game);
    assert.equal(undo.execute(game, "host", command, "now").status, 409); assert.deepEqual(game, before);
  }
});
test("Route acquisition undo reopens same result and retains spend, discoveries, counters and unrelated changes", () => {
  const game = fixture(); game.state.pokemonRecords.push({ id: "other", trainerId: "other" });
  const result = undo.execute(game, "host", command, "now"); assert.equal(result.ok, true, result.error);
  const state = result.game.state, routes = state.v2.routeEncounterBySeriesId.Kanto;
  assert.deepEqual(state.pokemonRecords, [{ id: "other", trainerId: "other" }]);
  assert.equal(routes.routes[0].encounterResults[0].revisions[0].displayName, "Gible");
  assert.equal(routes.routes[0].encounterResults[0].status, "unresolved");
  assert.deepEqual(routes.routes[0].publicDiscoveryResidentIds, ["known"]);
  assert.equal(routes.counters.acquisition, 1);
  assert.equal(state.v2.actionPhaseBySeriesId.Kanto.spends[0].status, "spent");
  assert.equal(undo.execute(result.game, "host", command, "later").duplicate, true);
});
test("Route acquisition undo blocks moved/modified Pokémon, team references and later Route actions", () => {
  for (const mutate of [g => { g.state.pokemonRecords[0].trainerId = "other"; }, g => { g.state.pokemonRecords[0].levels = 2; },
    g => { g.state.teambuilder = { buildsByPlayerId: { p: [{ slots: [{ pokemonRecordId: "pokemon" }] }] } }; },
    g => { g.state.v2.actionPhaseBySeriesId.Kanto.actions.push({ actionId: "later", gym: 1 }); }]) {
    const game = fixture(); mutate(game); const before = structuredClone(game);
    assert.equal(undo.execute(game, "host", command, "now").status, 409); assert.deepEqual(game, before);
  }
});
test("Route request and review survive JSON reload without delivering hidden resident identities", () => {
  const game = fixture();
  const requested = undo.execute(game, "player", { ...command, command: "request" }, "now");
  assert.equal(requested.ok, true);
  assert.equal(JSON.stringify(undo.view(requested.game, "host")).includes("hidden"), false);
  const restored = JSON.parse(JSON.stringify(requested.game));
  assert.equal(undo.execute(restored, "host", { ...command, requestId: "approve", expectedVersion: 3 }, "later").ok, true);
});

test("Rewind through acquisition retains the same revealed result and discovery history", () => {
  const before = fixture();
  const game = structuredClone(before);
  game.version++;
  game.state.players[0].inventory = [{ id: "bonus", name: "Bonus Token" }];
  game.state.log.unshift({ id: "later", undoable: true, playerId: "p", undoData: { actionType: "undoManualTokenAdd", playerId: "p" } });
  undo.capture(before, game);
  const range = require("../undo-range");
  const applyStep = (source, user, step, now) => undo.execute(source, user.id, step, now);
  const host = { id: "host" };
  const preview = { command: "preview-rewind", decisionId: "decision", expectedVersion: game.version, requestId: "range" };
  const plan = range.execute(game, host, preview, "now", applyStep);
  assert.deepEqual(plan.decisionIds, ["later", "decision"], plan.error);
  assert.equal(game.state.pokemonRecords.length, 1);
  const result = range.execute(game, host, { ...preview, command: "rewind", decisionIds: plan.decisionIds }, "now", applyStep);
  assert.ok(result.ok, result.error);
  const state = result.game.state, route = state.v2.routeEncounterBySeriesId.Kanto.routes[0];
  assert.equal(route.encounterResults[0].status, "unresolved");
  assert.deepEqual(route.encounterResults[0].revisions, [{ displayName: "Gible" }]);
  assert.deepEqual(route.publicDiscoveryResidentIds, ["known"]);
  assert.equal(state.v2.routeEncounterBySeriesId.Kanto.counters.acquisition, 1);
  assert.equal(state.v2.actionPhaseBySeriesId.Kanto.spends[0].status, "spent");
  assert.equal(state.pokemonRecords.length, 0);
  assert.equal(state.players[0].inventory, undefined);
  const gap = structuredClone(game);
  gap.state.log.unshift({ id: "unknown", undoable: true });
  assert.equal(range.execute(gap, host, preview, "now", applyStep).blockedId, "unknown");
  game.state.gym++;
  assert.equal(range.execute(game, host, preview, "now", applyStep).status, 409);
});
