"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const undo = require("../undo-commands");
const range = require("../undo-range");
const timing = require("../provisional-declaration-runtime");
const key = "Kanto:G3";
const phases = { preGym: "start", gymStart: "start", action: "action", teamBuild: "battle", teamLock: "battle",
  sabotage: "battle", teamPreview: "battle", rivalBattles: "battle", gymPayout: "battle-results",
  victoryRoad: "battle-results", shopping: "shop", marketWatcher: "shop", endGym: "shop" };
function room(flowState) {
  const currentPhase = phases[flowState];
  return { version: 1, members: [{ userId: "host", role: "owner" }, { userId: "alice", role: "player" }],
    state: { series: "Kanto", gym: 3, currentPhase, players: [{ id: "a", siteUserId: "alice", balance: 5000, inventory: [] }],
      log: [], moneyLedger: [], phaseState: { [key]: { currentPhase, flowState, battlePhase: {},
        phaseHistory: [{ phase: currentPhase, enteredAt: "initial", completedAt: null }] } } } };
}
function advance(before, to, change = () => {}) {
  const game = structuredClone(before), s = game.state, phase = s.phaseState[key];
  const major = s.currentPhase !== phases[to];
  if (major) phase.phaseHistory.at(-1).completedAt = to;
  else phase.flowStateUpdatedAt = to;
  phase.flowState = to;
  s.currentPhase = phase.currentPhase = phases[to];
  phase.phaseHistory.push({ phase: phases[to], enteredAt: to, completedAt: null, ...(!major && { flowState: to }) });
  if (to === "action") {
    s.actionPhaseState = { seriesTrackers: {} };
    require("../class-window-commands").initializeActionOrder(s);
  }
  if (["teamLock", "sabotage", "rivalBattles"].includes(to)) {
    Object.assign(phase.battlePhase, { substep: to === "teamLock" ? "teamSubmissionLock" : to, substepUpdatedAt: to });
  }
  s.log.unshift({ id: to, type: major ? "phase-advance" : "gameflow-advance", undoable: true,
    undoData: { actionType: "undoPhaseAdvance", previousState: { gym: 7, players: [] } } });
  change(s);
  game.version++;
  undo.capture(before, game, { tokenLifecycle: {} });
  return JSON.parse(JSON.stringify(game));
}
const command = (game, decisionId) => ({ decisionId, command: "undo", requestId: decisionId, expectedVersion: game.version });
for (const [from, to] of [["gymStart", "action"], ["action", "teamBuild"], ["teamBuild", "teamLock"],
  ["teamLock", "sabotage"], ["teamPreview", "rivalBattles"], ["rivalBattles", "gymPayout"],
  ["gymPayout", "victoryRoad"], ["victoryRoad", "shopping"], ["shopping", "endGym"], ["shopping", "marketWatcher"], ["marketWatcher", "endGym"]]) {
  test("Host can return from " + to + " to " + from + " after reload", () => {
    const before = room(from), game = advance(before, to);
    assert.deepEqual(undo.view(game, "host").decisions[0]?.phaseReturn, { from, to });
    assert.equal(undo.view(game, "alice").decisions.length, 0);
    const cmd = command(game, to);
    assert.equal(undo.execute(game, "alice", cmd, "now").status, 403);
    assert.equal(undo.execute(game, "host", { ...cmd, expectedVersion: 1 }, "now").status, 409);
    const result = undo.execute(game, "host", cmd, "now");
    assert.ok(result.ok, result.error);
    assert.deepEqual(result.game.state.phaseState, before.state.phaseState);
    assert.equal(result.game.state.currentPhase, phases[from]);
    assert.deepEqual(result.game.state.players, before.state.players);
    assert.match(result.game.state.log[0].item, /^Host returned to /);
    assert.equal(undo.execute(result.game, "host", cmd, "now").duplicate, true);
  });
}

test("One preview can rewind three phases, retaining the original payout", () => {
  const original = room("gymPayout");
  original.state.moneyLedger.push({ id: "paid", amount: 200 });
  const game = advance(advance(advance(original, "victoryRoad"), "shopping"), "endGym");
  const preview = { ...command(game, "victoryRoad"), command: "preview-rewind" };
  const execute = cmd => range.execute(game, { id: "host" }, cmd, "now", (g, u, c, t) => undo.execute(g, u.id, c, t));
  const plan = execute(preview);
  assert.ok(plan.ok, plan.error);
  assert.deepEqual(plan.decisionIds, ["endGym", "shopping", "victoryRoad"]);
  const result = execute({ ...preview, command: "rewind", decisionIds: plan.decisionIds });
  assert.ok(result.ok, result.error);
  assert.equal(result.game.version, game.version + 1);
  assert.deepEqual(result.game.state.phaseState, original.state.phaseState);
  assert.deepEqual(result.game.state.moneyLedger, original.state.moneyLedger);
  assert.match(result.game.state.log[0].item, /returned to Gym Payout/);
  assert.equal(game.state.phaseState[key].flowState, "endGym");
});

test("Opening, new disclosures, skipped phases, unrelated spending and changed history are excluded", () => {
  for (const game of [advance(room("preGym"), "gymStart"), advance(room("sabotage"), "teamPreview"),
    advance(room("gymPayout"), "shopping"), advance(room("shopping"), "endGym", s => s.players[0].balance--),
    advance(room("shopping"), "endGym", s => s.phaseState[key].phaseHistory.shift()),
    advance(room("shopping"), "endGym", s => s.gym++)]) {
    assert.equal(game.undoFoundation?.decisions?.length || 0, 0);
  }
});

test("Later decisions, orders, team changes and new Gym prevent a phase return", () => {
  for (const mutate of [g => g.state.log.unshift({ id: "extra", undoable: true }),
    g => g.pendingShopOrders = { gymKey: key, byPlayer: { a: [{}] } },
    g => g.state.phaseState[key].battlePhase.locked = true, g => g.state.gym++]) {
    const game = advance(room("victoryRoad"), "shopping");
    mutate(game);
    assert.equal(undo.execute(game, "host", command(game, "shopping"), "now").status, 409);
  }
});

test("Empty battle controls from browsing preserve purchase and completed visit undo, real revisions block it", () => {
  const before = room("action");
  const gym = timing.actionGymState(before.state, { create: true });
  gym.playerVisits.a = [{ id: "visit" }];
  before.state.actionServiceSessions = [{ id: "visit-session", status: "active" }];
  const game = structuredClone(before);
  game.state.actionServiceSessions[0].status = "complete";
  require("../action-completion-undo").capture(before.state, game, { playerId: "a", linkedFeatureSessionId: "visit-session" }, "then");
  const purchase = structuredClone(game);
  purchase.state.players[0].balance -= 500;
  purchase.state.moneyLedger.push({ id: "ledger", amount: -500 });
  purchase.state.phaseState[key].battlePhase.revisionOperations = [];
  purchase.state.log.unshift({ id: "buy", playerId: "a", undoable: true, undoData: { actionType: "undoPurchase" } });
  undo.capture(game, purchase);
  const battle = purchase.state.phaseState[key].battlePhase;
  battle.revisionWindows = [{ id: "live" }];
  const cmd = command(purchase, "buy");
  assert.equal(undo.execute(purchase, "host", cmd, "now").status, 409);
  battle.revisionWindows = [];
  const refund = undo.execute(purchase, "host", cmd, "now");
  assert.ok(refund.ok, refund.error);
  assert.deepEqual(refund.game.state.moneyLedger, []);
  const reopened = undo.execute(refund.game, "host", command(refund.game, game.state.log[0].id), "now");
  assert.ok(reopened.ok, reopened.error);
  assert.equal(reopened.game.state.actionServiceSessions[0].status, "active");
});

test("Rewind from Gym End through Market Watcher reopens original orders without a second charge", () => {
  const original = room("shopping");
  original.pendingShopOrders = { gymKey: key, byPlayer: { a: [{ shopType: "items", id: "item-berry-juice", quantity: 1 }] } };
  const settled = require("./shop-order-test-settlement")(original);
  const game = advance(settled, "endGym");
  const [orders, close] = undo.view(game, "host").decisions;
  assert.deepEqual(orders.phaseReturn, { from: "shopping", to: "marketWatcher", restoresOrders: true });
  assert.deepEqual(close.phaseReturn, { from: "marketWatcher", to: "endGym" });
  const cmd = { ...command(game, orders.id), command: "rewind", decisionIds: [close.id, orders.id] };
  const result = range.execute(game, { id: "host" }, cmd, "now", (g, u, c, t) => undo.execute(g, u.id, c, t));
  assert.ok(result.ok, result.error);
  assert.deepEqual(result.game.pendingShopOrders, original.pendingShopOrders);
  assert.deepEqual(result.game.state.phaseState, original.state.phaseState);
  assert.deepEqual(result.game.state.moneyLedger, []);
  assert.equal(result.game.state.players[0].balance, 5000);
  assert.deepEqual(result.game.state.players[0].inventory, []);
});

test("Five Trainers rewind past Team Building, fifteen purchases and Action entry without redrawing", () => {
  const initial = room("gymStart");
  const players = initial.state.players = Array.from({ length: 5 }, (_, i) => ({
    id: "p" + i, siteUserId: "trainer" + i, balance: 5000, inventory: []
  }));
  let game = advance(initial, "action");
  for (let i = 0; i < 15; i++) {
    const before = game;
    game = structuredClone(game);
    const p = game.state.players[i % 5], id = "buy-" + i;
    p.balance -= 500;
    p.inventory.push({ id });
    game.state.moneyLedger.unshift({ id, amount: -500, playerId: p.id });
    game.state.log.unshift({ id, playerId: p.id, undoable: true, undoData: { actionType: "undoPurchase" } });
    game.version++;
    undo.capture(before, game);
  }
  const draw = { generatedBattles: players.flatMap((p, i) => players.slice(i + 1).map(q => ({
    player1Id: p.id, player2Id: q.id, status: "Not Started"
  }))) };
  game = advance(game, "teamBuild", s => { s.battleSchedules = { [key]: draw }; });
  const execute = (source, cmd) => range.execute(source, { id: "host" }, cmd, "now", (g, u, c, t) => undo.execute(g, u.id, c, t));
  const preview = { ...command(game, "action"), command: "preview-rewind" };
  const plan = execute(game, preview);
  assert.ok(plan.ok, plan.error);
  assert.equal(plan.decisionIds.length, 17);
  const result = execute(game, { ...preview, command: "rewind", decisionIds: plan.decisionIds });
  assert.ok(result.ok, result.error);
  assert.deepEqual(result.game.state.players, players);
  assert.deepEqual(result.game.state.moneyLedger, []);
  assert.deepEqual(result.game.state.phaseState, initial.state.phaseState);
  assert.deepEqual(result.game.state.battleSchedules[key], draw);
  const returned = undo.execute(game, "host", command(game, "teamBuild"), "now").game;
  returned.state.battleSchedules[key].generatedBattles.reverse();
  const invalid = execute(returned, { ...preview, expectedVersion: returned.version });
  assert.equal(invalid.status, 409);
  assert.equal(invalid.blockedId, "action");
});
