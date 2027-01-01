"use strict";
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { startTemporaryServer, stopTemporaryServer } = require("./token-controller-test-fixture");
const { createStore } = require("../game-record-store");
const key = "Kanto:G1";
const ids = ["red", "blue", "green", "gold", "silver"];
let server;
const cookies = {};
async function request(route, body, user = ids[0], method = body ? "POST" : "GET") {
  const response = await fetch(server.baseUrl + route, { method, headers: { "content-type": "application/json",
    cookie: cookies[user] || "" }, body: body && JSON.stringify(body) });
  if (response.headers.get("set-cookie")) cookies[user] = response.headers.get("set-cookie").split(";")[0];
  return { status: response.status, body: await response.json() };
}
before(async () => {
  server = await startTemporaryServer("five-trainer-rewind");
  for (const loginId of ids) {
    const result = await request("/api/users", { loginId, password: "fixture-password", createOnly: true }, loginId);
    assert.ok(cookies[loginId], result.body.error);
  }
});
after(() => stopTemporaryServer(server));

function seed(id) {
  const members = ids.map((userId, i) => ({ userId, role: i ? "player" : "owner" }));
  const players = ids.map(id => ({ id, name: id, siteUserId: id, balance: 5000, sagaPoints: 0, momentum: 0, badgePoints: 2, inventory: [] }));
  const generatedBattles = ids.flatMap((player1Id, i) => ids.slice(i + 1).map(player2Id => ({
    id: player1Id + "-" + player2Id, player1Id, player2Id, status: "Not Started", battleRecordId: ""
  })));
  const phase = { currentPhase: "battle", flowState: "rivalBattles", battlePhase: { substep: "rivalBattles" },
    phaseHistory: [{ phase: "battle", enteredAt: "initial", completedAt: null }] };
  const state = { players, series: "Kanto", gym: 1, currentPhase: "battle", phaseState: { [key]: phase },
    battleRecords: [], battleSchedules: { [key]: { series: "Kanto", gym: 1, generatedBattles } }, gymResults: [],
    pokemonRecords: ids.map(id => ({ id: id + "-mon", name: "Abra", trainerId: id, log: [] })),
    pokemonLog: [], interactionEvents: [], lingeringStatuses: [], moneyLedger: [], log: [], transactions: [] };
  require("../route-action-commands").ensureRoutes(state);
  const file = path.join(server.dataDir, "games", id + ".json");
  const write = game => createStore().write(file, game);
  write({ id, name: id, version: 1, status: "active", activity: [], members, state });
  const read = () => createStore().read(file);
  const api = (route, body, user, method) => request("/api/games/" + id + "/" + route, body, user, method);
  const save = async change => {
    const { state, version } = (await api("state")).body;
    change(state);
    const result = await api("state", { state, expectedVersion: version }, ids[0], "PUT");
    assert.equal(result.status, 200, result.body.error);
  };
  return { read, write, save, api };
}

function report(s, index, edit = false) {
  const match = s.battleSchedules[key].generatedBattles[index];
  const { player1Id, player2Id } = match, id = "result-" + match.id;
  const stats = player => [{ pokemonId: player + "-mon", kos: player === player1Id ? 2 : 0, deaths: 0 }];
  const record = { id, scheduledBattleId: match.id, series: "Kanto", gym: 1, battleLabel: match.id,
    player1Id, player2Id, winnerId: edit ? player2Id : player1Id, player1Differential: edit ? -2 : 2,
    player2Differential: edit ? 2 : -2, player1Pokemon: stats(player1Id), player2Pokemon: stats(player2Id) };
  if (edit) s.battleRecords[s.battleRecords.findIndex(r => r.id === id)] = record;
  else s.battleRecords.unshift(record);
  match.status = "Completed";
  match.battleRecordId = id;
  for (const stat of [...record.player1Pokemon, ...record.player2Pokemon]) {
    const p = s.pokemonRecords.find(p => p.id === stat.pokemonId);
    const row = { id: (edit ? "edit-" : "") + id + p.id, pokemonId: p.id, series: "Kanto", gym: 1,
      action: "Stat Edited", notes: stat.kos + " KOs, 0 deaths from " + match.id };
    p.log.unshift(row);
    s.pokemonLog.unshift(row);
    s.pokemonLog.length = Math.min(300, s.pokemonLog.length);
  }
  s.pendingBattle = { scheduledBattleId: s.battleSchedules[key].generatedBattles[index + 1]?.id || "" };
  s.log.unshift({ id: (edit ? "edit-" : "add-") + index, type: "battle", action: "battle", item: "Report " + match.id,
    undoable: !edit, ...(!edit && { undoData: { actionType: "removeBattleRecord", battleRecordId: id } }) });
}
function results(s) {
  const phase = s.phaseState[key];
  s.currentPhase = phase.currentPhase = "battle-results";
  phase.flowState = "gymPayout";
  phase.phaseHistory.at(-1).completedAt = "payout";
  phase.phaseHistory.push({ phase: "battle-results", enteredAt: "payout", completedAt: null });
  s.log.unshift({ id: "to-payout", type: "phase-advance", action: "phase", undoable: true, undoData: { actionType: "undoPhaseAdvance" } });
}
async function play(room) {
  for (let i = 0; i < 10; i++) await room.save(s => report(s, i));
  await room.save(results);
  const paid = await room.api("gym-payment", { command: "pay", requestId: "pay", expectedVersion: room.read().version, gymKey: key });
  assert.equal(paid.status, 200, paid.body.error);
}
test("Five trainers can preview and rewind payment, phase and all ten battles", async () => {
  const room = seed("rewind-gym");
  const initialRoom = room.read(), initial = initialRoom.state;
  const previewPhase = initial.phaseState[key];
  previewPhase.flowState = "teamPreview";
  previewPhase.battlePhase = { substep: "teamPreview", teamPreviewRevealedAt: "revealed" };
  room.write(initialRoom);
  await room.save(s => {
    const p = s.phaseState[key];
    p.flowState = "rivalBattles";
    p.flowStateUpdatedAt = "battles";
    Object.assign(p.battlePhase, { substep: "rivalBattles", substepUpdatedAt: "battles" });
    p.phaseHistory.push({ phase: "battle", flowState: p.flowState, enteredAt: "battles", completedAt: null });
    s.log.unshift({ id: "battles", type: "gameflow-advance", action: "phase", undoable: true, undoData: { actionType: "undoPhaseAdvance" } });
  });
  await play(room);
  const paid = room.read(), payment = paid.gymPayments.payments[0];
  const expected = [payment.log.id, "to-payout", ...Array.from({ length: 10 }, (_, i) => "add-" + (9 - i)), "battles"];
  const view = (await room.api("undo")).body;
  assert.deepEqual(view.decisions.map(d => d.id).reverse(), expected);
  const preview = { command: "preview-rewind", requestId: "range", decisionId: "battles", expectedVersion: paid.version };
  const plan = await room.api("undo", preview);
  assert.equal(plan.status, 200, JSON.stringify(plan.body));
  assert.deepEqual(plan.body.decisionIds, expected);
  assert.deepEqual(room.read(), paid);
  const confirm = { ...preview, command: "rewind", decisionIds: expected };
  const result = await room.api("undo", confirm);
  assert.equal(result.status, 200, JSON.stringify(result.body));
  const saved = room.read();
  assert.equal(saved.version, paid.version + 1);
  for (const field of ["players","battleRecords","battleSchedules","phaseState","pokemonRecords","pokemonLog"]) {
    assert.deepEqual(saved.state[field], initial[field], field);
  }
  assert.equal(saved.state.gymResults[0].undone, true);
  assert.equal(saved.state.moneyLedger.length, 10);
  assert.equal((await room.api("undo", confirm)).body.duplicate, true);
  assert.deepEqual(room.read(), saved);
  await room.save(s => { s.activePlayerId = "red"; });
});

const step = (room, decisionId, requestId = "undo-" + decisionId) => ({
  command: "undo", requestId, decisionId, expectedVersion: room.read().version
});

test("Correcting a result and undoing twice restores the prior result, then the original capped feed", async () => {
  const room = seed("rewind-edit");
  const g = room.read();
  g.state.pokemonLog = Array.from({ length: 300 }, (_, i) => ({ id: "past-" + i }));
  room.write(g);
  await room.save(s => report(s, 0));
  const first = room.read();
  await room.save(s => report(s, 0, true));
  const second = room.read();
  assert.equal(second.state.battleRecords[0].winnerId, ids[1]);
  assert.equal((await room.api("undo", step(room, "add-0"))).status, 409);
  for (const user of ids.slice(1)) {
    assert.equal((await room.api("undo", step(room, "edit-0"), user)).status, 403);
    assert.deepEqual((await room.api("undo", undefined, user)).body.decisions, []);
  }
  assert.deepEqual(room.read(), second);
  for (const [id, original] of [["edit-0", first], ["add-0", g]]) {
    const cmd = step(room, id);
    const result = await room.api("undo", cmd);
    assert.equal(result.status, 200, JSON.stringify(result.body));
    const saved = room.read();
    for (const field of ["battleRecords", "battleSchedules", "pokemonRecords", "pokemonLog", "pendingBattle"]) {
      assert.deepEqual(saved.state[field], original.state[field], field);
    }
    assert.equal((await room.api("undo", cmd)).body.duplicate, true);
    assert.deepEqual(room.read(), saved);
  }
});

test("Reopen any of ten results, retain the other nine and then undo every remaining report", async () => {
  const room = seed("rewind-selective");
  const initial = room.read(), s = initial.state;
  s.pokemonLog = Array.from({ length: 300 }, (_, i) => ({ id: "older-" + i }));
  delete s.pokemonRecords[0].log;
  room.write(initial);
  for (let i = 0; i < 10; i++) await room.save(s => { s.pokemonRecords[0].log ||= []; report(s, i); });
  const full = room.read();
  const cmd = step(room, "add-0");
  assert.equal((await room.api("undo", cmd, "green")).status, 403);
  assert.equal((await room.api("undo", { ...cmd, expectedVersion: 1 })).status, 409);
  assert.deepEqual(room.read(), full);
  const view = (await room.api("undo")).body;
  assert.equal(view.decisions.filter(d => d.correction === "reopenMatch" && !d.blockedReason).length, 10);
  const response = await room.api("undo", cmd);
  assert.equal(response.status, 200, response.body.error);
  const partial = room.read(), kept = partial.state;
  assert.deepEqual(kept.battleRecords, full.state.battleRecords.slice(0, 9));
  assert.deepEqual(kept.battleSchedules[key].generatedBattles.slice(1), full.state.battleSchedules[key].generatedBattles.slice(1));
  assert.deepEqual(kept.battleSchedules[key].generatedBattles[0], s.battleSchedules[key].generatedBattles[0]);
  assert.deepEqual(kept.pokemonLog, [...full.state.pokemonLog.slice(0, 18), ...s.pokemonLog].slice(0, 300));
  assert.equal(kept.log.filter(e => e.undone).length, 1);
  assert.equal((await room.api("undo", cmd)).body.duplicate, true);
  assert.deepEqual(room.read(), partial);
  for (const user of ids) {
    const reload = (await room.api("state", undefined, user)).body;
    assert.deepEqual(reload.state.battleRecords, kept.battleRecords);
    assert.ok(!reload.undoFoundation);
  }
  for (const i of [5, 2, 7]) {
    const result = await room.api("undo", step(room, "add-" + i));
    assert.equal(result.status, 200, result.body.error);
  }
  const preview = { ...step(room, "add-1"), command: "preview-rewind" };
  const plan = await room.api("undo", preview);
  assert.equal(plan.status, 200, plan.body.error);
  assert.deepEqual(plan.body.decisionIds, [9, 8, 6, 4, 3, 1].map(i => "add-" + i));
  const result = await room.api("undo", { ...preview, command: "rewind", decisionIds: plan.body.decisionIds });
  assert.equal(result.status, 200, result.body.error);
  const end = room.read().state;
  for (const field of ["battleRecords", "battleSchedules", "pokemonRecords", "pokemonLog", "pendingBattle", "moneyLedger"]) {
    assert.deepEqual(end[field], s[field], field);
  }
});

test("Undo one score edit beneath unrelated results but reject missing evidence and newer edits", async () => {
  const room = seed("rewind-edit-middle");
  await room.save(s => report(s, 0));
  await room.save(s => report(s, 0, true));
  await room.save(s => report(s, 1));
  const saved = room.read();
  assert.equal((await room.api("undo", step(room, "add-0"))).status, 409);
  for (const change of [s => s.log.shift(), s => s.pokemonLog[0].notes = "modified", s => s.log.unshift({ id: "unknown", undoable: true })]) {
    const damaged = structuredClone(saved);
    change(damaged.state);
    room.write(damaged);
    assert.equal((await room.api("undo", step(room, "edit-0"))).status, 409);
    assert.deepEqual(room.read(), damaged);
  }
  room.write(saved);
  const result = await room.api("undo", step(room, "edit-0"));
  assert.equal(result.status, 200, result.body.error);
  assert.equal(room.read().state.battleRecords[1].winnerId, "red");
  assert.deepEqual(room.read().state.battleRecords[0], saved.state.battleRecords[0]);
});

function simulate(s, first) {
  const schedule = s.battleSchedules[key].generatedBattles, count = schedule.length - first;
  const records = [];
  for (let i = first; i < schedule.length; i++) {
    const previousStatus = schedule[i].status;
    report(s, i);
    s.log.shift();
    const record = s.battleRecords.shift();
    record.simulation = { id: "batch", count, previousStatus };
    record.createdAt = record.updatedAt = "now";
    records.push(record);
    for (const row of s.pokemonLog.slice(0, 2)) row.simulationId = "batch";
  }
  s.battleRecords.unshift(...records);
  s.log.unshift({ id: "sim", type: "battle-simulation", action: "battle", item: "Simulated battles", quantity: count, undoable: false });
}

test("Only an exact batch receives a checkpoint and the old simulation control closes it once", () => {
  const game = seed("simulation-compat").read(), undo = require("../undo-commands");
  const simulated = structuredClone(game);
  simulate(simulated.state, 0);
  for (const change of [s => s.log[0].quantity--, s => s.pokemonLog[0].notes = "changed",
    s => s.battleRecords[0].simulation.previousStatus = "Completed", s => s.log[0].simulationId = "wrong"]) {
    const bad = structuredClone(simulated);
    change(bad.state);
    undo.capture(game, bad);
    assert.ok(!bad.undoFoundation?.decisions.length);
  }
  undo.capture(game, simulated);
  assert.equal(simulated.undoFoundation.decisions[0].status, "available");
  const removed = structuredClone(simulated);
  removed.state = structuredClone(game.state);
  removed.state.log = [{ id: "remove", type: "battle-simulation", action: "battle", quantity: 10 }, ...simulated.state.log];
  undo.capture(simulated, removed);
  assert.equal(removed.undoFoundation.decisions[0].status, "undone");
  assert.equal(removed.state.log[1].undone, true);
  assert.equal(removed.state.log[0].linkedDecisionId, "sim");
});

test("Rewind a paid Gym across a simulation batch without losing the earlier real match", async () => {
  const room = seed("rewind-simulation");
  const g = room.read();
  g.state.pokemonLog = Array.from({ length: 299 }, (_, i) => ({ id: "old-" + i }));
  room.write(g);
  await room.save(s => report(s, 0));
  const real = room.read();
  await room.save(s => simulate(s, 1));
  const batch = room.read();
  assert.equal(batch.undoFoundation.decisions.at(-1).type, "undoBattleSimulation");
  assert.equal((await room.api("undo", step(room, "sim"), "blue")).status, 403);
  const changed = structuredClone(batch);
  changed.state.battleRecords[0].winnerId = "changed";
  room.write(changed);
  assert.equal((await room.api("undo", step(room, "sim"))).status, 409);
  assert.deepEqual(room.read(), changed);
  room.write(batch);
  await room.save(results);
  const paid = await room.api("gym-payment", { command: "pay", requestId: "pay", expectedVersion: room.read().version, gymKey: key });
  assert.equal(paid.status, 200, paid.body.error);
  const before = room.read(), preview = { ...step(room, "sim"), command: "preview-rewind" };
  const plan = await room.api("undo", preview);
  assert.equal(plan.status, 200, plan.body.error);
  assert.deepEqual(plan.body.decisionIds, [before.gymPayments.payments[0].log.id, "to-payout", "sim"]);
  assert.deepEqual(room.read(), before);
  const cmd = { ...preview, command: "rewind", decisionIds: plan.body.decisionIds };
  const result = await room.api("undo", cmd);
  assert.equal(result.status, 200, result.body.error);
  const end = room.read();
  assert.equal(end.version, before.version + 1);
  for (const field of ["battleRecords", "battleSchedules", "pokemonRecords", "pokemonLog", "pendingBattle", "players"]) {
    assert.deepEqual(end.state[field], real.state[field], field);
  }
  assert.equal((await room.api("undo", cmd)).body.duplicate, true);
  assert.deepEqual(room.read(), end);
  const last = await room.api("undo", step(room, "add-0"));
  assert.equal(last.status, 200, last.body.error);
  assert.deepEqual(room.read().state.pokemonLog, g.state.pokemonLog);
});

test("Return from payout to correct the first match, report it again and rewind all ten", async () => {
  const room = seed("rewind-replay-first"), initial = room.read();
  await play(room);
  assert.equal((await room.api("undo", step(room, "add-0", "paid"))).status, 409);
  async function rewind(id) {
    const preview = { ...step(room, id, "rewind-" + id), command: "preview-rewind" };
    const plan = await room.api("undo", preview);
    assert.equal(plan.status, 200, plan.body.error);
    const result = await room.api("undo", { ...preview, command: "rewind", decisionIds: plan.body.decisionIds });
    assert.equal(result.status, 200, result.body.error);
    return plan.body.decisionIds;
  }
  assert.equal((await rewind("to-payout")).length, 2);
  const correction = await room.api("undo", step(room, "add-0"));
  assert.equal(correction.status, 200, correction.body.error);
  const retained = room.read().state.battleRecords;
  assert.equal(retained.length, 9);
  await room.save(s => {
    report(s, 0);
    s.log[0].id = "replacement";
    s.pendingBattle = { scheduledBattleId: "" };
  });
  assert.deepEqual(room.read().state.battleRecords.slice(1), retained);
  assert.deepEqual(await rewind("add-1"), ["replacement", ...Array.from({ length: 9 }, (_, i) => "add-" + (9 - i))]);
  const final = room.read().state;
  for (const field of ["battleRecords", "battleSchedules", "pokemonLog", "pokemonRecords", "pendingBattle", "players"]) {
    assert.deepEqual(final[field], initial.state[field], field);
  }
  assert.equal(final.moneyLedger.length, 10);
});

test("A changed stat on the earliest result blocks the entire rewind after nine valid inverses", async () => {
  const room = seed("rewind-blocked");
  for (let i = 0; i < 10; i++) await room.save(s => report(s, i));
  const g = room.read();
  g.state.pokemonRecords[0].log.at(-1).notes = "Corrected separately";
  room.write(g);
  const decisionIds = Array.from({ length: 10 }, (_, i) => "add-" + (9 - i));
  const rejected = await room.api("undo", { ...step(room, "add-0"), command: "rewind", decisionIds });
  assert.equal(rejected.status, 409);
  assert.equal(rejected.body.blockedId, "add-0");
  assert.deepEqual(room.read(), g);
});

test("Payment screen and Activity Log share one correction, preserving any revealed roll", async () => {
  const room = seed("rewind-rewards");
  await play(room);
  const paid = room.read(), payment = paid.gymPayments.payments[0];
  const protectedGame = structuredClone(paid);
  protectedGame.victoryRoad.rolls.push({ id: "known", playerId: "red", resultId: payment.result.id, stage: "completed" });
  room.write(protectedGame);
  const rejected = await room.api("undo", step(room, payment.log.id));
  assert.equal(rejected.status, 409);
  assert.match(rejected.body.error, /saved Victory Road outcome/);
  assert.deepEqual(room.read(), protectedGame);
  room.write(paid);
  const result = await room.api("gym-payment", { command: "undo", paymentId: payment.id, requestId: "direct",
    expectedVersion: paid.version, gymKey: key });
  assert.equal(result.status, 200, result.body.error);
  assert.equal((await room.api("undo")).body.decisions.at(-1).status, "undone");
  assert.equal((await room.api("undo", step(room, payment.log.id))).status, 409);
  assert.equal((await room.api("undo", step(room, "to-payout"))).status, 200);
  assert.equal(room.read().state.currentPhase, "battle");
  assert.equal(room.read().state.moneyLedger.length, 10);
});

test("Five private orders return to their owners when Gym End and settlement rewind together", async () => {
  const room = seed("rewind-shop");
  await play(room);
  await room.save(s => {
    const p = s.phaseState[key];
    p.flowState = "victoryRoad";
    p.flowStateUpdatedAt = "road";
    p.phaseHistory.push({ phase: "battle-results", flowState: "victoryRoad", enteredAt: "road", completedAt: null });
    s.log.unshift({ id: "road", type: "gameflow-advance", action: "phase", undoable: true, undoData: { actionType: "undoPhaseAdvance" } });
  });
  // Freeze five completed rewards and any earned wheel spins for the Shop case.
  const g = room.read(), payout = g.state.gymResults[0];
  g.victoryRoad.rolls = g.victoryRoad.entitlements.map(e => ({ ...e, stage: "completed" }));
  g.momentumWheel = { spins: payout.momentumRewards.filter(r => r.kind === "momentum-wheel").map(r => ({
    id: "spin-" + r.id, entitlementId: r.id, playerId: r.playerId, paymentId: payout.paymentId,
    resultId: payout.id, completedAt: "saved"
  })) };
  room.write(g);
  await room.save(s => {
    const phase = s.phaseState[key];
    phase.currentPhase = s.currentPhase = "shop";
    phase.flowState = "shopping";
    phase.phaseHistory.at(-1).completedAt = "shop";
    phase.phaseHistory.push({ phase: "shop", enteredAt: "shop", completedAt: null });
    s.log.unshift({ id: "shop", type: "phase-advance", action: "phase", undoable: true, undoData: { actionType: "undoPhaseAdvance" } });
  });
  for (const [index, playerId] of ids.entries()) {
    const result = await room.api("shop", { command: "edit-order", playerId, requestId: "order-" + playerId,
      expectedOrder: [], expectedVersion: room.read().version, lines: [{ shopType: "items", id: "item-berry-juice", quantity: 1 + index % 2 }] }, playerId);
    assert.equal(result.status, 200, result.body.error);
  }
  const ordered = room.read();
  const closed = await room.api("shop", { command: "settle-orders", playerId: ids[0], requestId: "settle", expectedVersion: ordered.version });
  assert.equal(closed.status, 200, closed.body.error);
  const settlement = room.read().undoFoundation.decisions.at(-1);
  await room.save(state => {
    const p = state.phaseState[key];
    p.flowState = "endGym";
    p.flowStateUpdatedAt = "end";
    p.phaseHistory.push({ phase: "shop", flowState: "endGym", enteredAt: "end", completedAt: null });
    state.log.unshift({ id: "end", action: "phase", type: "gameflow-advance", undoable: true, undoData: { actionType: "undoPhaseAdvance" } });
  });
  const preview = { ...step(room, settlement.id), command: "preview-rewind" };
  const plan = await room.api("undo", preview);
  assert.equal(plan.status, 200, JSON.stringify(plan.body));
  assert.deepEqual(plan.body.decisionIds, ["end", settlement.id]);
  const result = await room.api("undo", { ...preview, command: "rewind", decisionIds: plan.body.decisionIds });
  assert.equal(result.status, 200, result.body.error);
  const saved = room.read();
  assert.deepEqual(saved.pendingShopOrders, ordered.pendingShopOrders);
  assert.deepEqual(saved.state.players, ordered.state.players);
  assert.deepEqual(saved.state.moneyLedger, ordered.state.moneyLedger);
  assert.deepEqual(saved.victoryRoad.rolls, ordered.victoryRoad.rolls);
  assert.equal(saved.state.phaseState[key].flowState, "shopping");
  assert.equal((await room.api("undo", step(room, "shop"))).status, 409);
  for (const playerId of ids) {
    const result = await room.api("shop", { command: "edit-order", playerId, requestId: "clear-" + playerId,
      expectedOrder: saved.pendingShopOrders.byPlayer[playerId], expectedVersion: room.read().version, lines: [] }, playerId);
    assert.equal(result.status, 200, result.body.error);
  }
  const back = await room.api("undo", step(room, "shop"));
  assert.equal(back.status, 200, back.body.error);
  assert.equal(room.read().state.phaseState[key].flowState, "victoryRoad");
  assert.deepEqual(room.read().victoryRoad.rolls, ordered.victoryRoad.rolls);
  assert.deepEqual(room.read().momentumWheel, ordered.momentumWheel);
});
