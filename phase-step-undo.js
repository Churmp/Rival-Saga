"use strict";
const { createHash } = require("node:crypto");
const { isDeepStrictEqual: equal } = require("node:util");
const timing = require("./provisional-declaration-runtime");
const lifecycle = require("./referee-lifecycle");

// Only adjacent, non-disclosing transitions. Opening a Gym, revealing teams
// and rolling over to a new Gym have separate one-time procedures.
const transitions = new Map([
  ["gymStart", ["start", "action", "action"]],
  ["action", ["action", "battle", "teamBuild"]],
  ["teamBuild", ["battle", "battle", "teamLock"]],
  ["teamLock", ["battle", "battle", "sabotage"]],
  ["teamPreview", ["battle", "battle", "rivalBattles"]],
  ["rivalBattles", ["battle", "battle-results", "gymPayout"]],
  ["gymPayout", ["battle-results", "battle-results", "victoryRoad"]],
  ["victoryRoad", ["battle-results", "shop", "shopping"]],
  ["shopping", ["shop", "shop", "endGym", "marketWatcher"]],
  ["marketWatcher", ["shop", "shop", "endGym"]]
]);

const labels = { gymStart: "Gym Start", action: "Action Phase", teamBuild: "Team Building", teamLock: "Team Lock",
  teamPreview: "Team Preview", rivalBattles: "Rival Battles", gymPayout: "Gym Payout", victoryRoad: "Victory Road", shopping: "Shopping", marketWatcher: "Market Watcher" };

function phaseReturn(before, after, entry) {
  if (before.series !== after.series || before.gym !== after.gym) return null;
  const prior = timing.phaseStateRecord(before), current = timing.phaseStateRecord(after);
  const from = prior?.flowState, to = current?.flowState;
  const step = transitions.get(from);
  if (!step || step[0] !== prior.currentPhase || step[1] !== current?.currentPhase || !step.slice(2).includes(to)) return null;
  if (entry.type !== (step[0] === step[1] ? "gameflow-advance" : "phase-advance")) return null;
  const history = current.phaseHistory || [], last = history.at(-1);
  if (!last?.enteredAt || last.completedAt || last.phase !== current.currentPhase || (last.flowState && last.flowState !== to)) return null;
  const priorHistory = structuredClone(prior.phaseHistory || []);
  if (step[0] !== step[1]) {
    const open = priorHistory.findLast(row => row.phase === step[0] && !row.completedAt);
    if (open) open.completedAt = last.enteredAt;
  }
  if (!equal(history.slice(0, -1), priorHistory)) return null;
  return { from, to };
}

const ignored = new Set(["log", "chronologyCounter", "activityToasts", "activePlayerId", "activeTab",
  "activeView", "activeShop", "activityLogCollapsed", "activityLogFilters", "liveRefereeCollapsed", "liveRefereeScreen"]);
function gameplay(state) {
  return Object.fromEntries(Object.entries(state).filter(([key]) => !ignored.has(key)));
}

// Store the small inverse, never a full room or a client-supplied restore point.
const digest = value => createHash("sha256").update(JSON.stringify(value)).digest("hex");
function signature(state) {
  const view = gameplay(state);
  view.phaseState = require("./referee-resolution-undo").comparablePhaseState(view.phaseState);
  view.moneyLedger ??= [];
  return digest(view);
}

function capture(before, after, entry, patch) {
  const phase = phaseReturn(before, after, entry);
  // Preserve the dedicated Market Watcher inverse and its pass/copy checks.
  if (!phase || phase.from === "marketWatcher" || phase.to === "marketWatcher" || lifecycle.hasChanges(patch) || before.teamReadiness || after.teamReadiness) return null;
  const key = after.series + ":G" + after.gym;
  const previous = before.phaseState?.[key], current = after.phaseState?.[key];
  if (!previous || !current) return null;
  const fields = ["currentPhase", "flowState", "flowStateUpdatedAt", "phaseHistory"];
  if (phase.to === "teamBuild") fields.push("teamBuildingTotals");
  const expected = { ...previous };
  const changes = [];
  for (const field of fields) {
    if (equal(previous[field], current[field])) continue;
    changes.push({ field, existed: Object.hasOwn(previous, field), value: structuredClone(previous[field]) });
    expected[field] = current[field];
  }
  if (!equal(previous.battlePhase, current.battlePhase)) {
    expected.battlePhase = { ...previous.battlePhase };
    for (const key of ["revisionWindows", "revisionOperations"]) {
      if (!expected.battlePhase[key] && equal(current.battlePhase?.[key], [])) expected.battlePhase[key] = [];
    }
    if (["teamLock", "sabotage", "rivalBattles"].includes(phase.to)) {
      const { substep, substepUpdatedAt } = current.battlePhase || {};
      Object.assign(expected.battlePhase, { substep, substepUpdatedAt });
    }
    changes.push({ field: "battlePhase", existed: Object.hasOwn(previous, "battlePhase"), value: structuredClone(previous.battlePhase) });
  }
  const next = { ...before, phaseState: { ...before.phaseState, [key]: expected }, currentPhase: current.currentPhase };
  if (phase.to === "action") {
    next.actionPhaseState = { seriesTrackers: {}, ...structuredClone(before.actionPhaseState) };
    require("./class-window-commands").initializeActionOrder(next);
  }
  // Entering Battle draws the schedule. Keep the exact draw on return and re-entry.
  let retainedDraw;
  if (phase.to === "teamBuild" && !before.battleSchedules?.[key] && after.battleSchedules?.[key]) {
    next.battleSchedules = { ...before.battleSchedules, [key]: after.battleSchedules[key] };
    retainedDraw = { digest: digest(after.battleSchedules[key]), hadSchedules: !!before.battleSchedules };
  }
  if (!equal(gameplay(next), gameplay(after))) return null;
  return { type: "undoPhaseStep", id: entry.id, status: "available", playerId: "", phaseReturn: phase,
    ...(retainedDraw && { retainedDraw }),
    series: after.series, gym: after.gym, key, changes, previousPhase: previous.currentPhase, expectedSignature: signature(after) };
}

function orderReason(game, decision) {
  const decisions = game.undoFoundation.decisions;
  if (decisions.slice(decisions.findIndex(d => d.id === decision.id) + 1).some(d => d.status !== "undone")) {
    return "Undo the later decisions first, or preview a rewind to this phase.";
  }
  const index = game.state.log.findIndex(row => row.id === decision.id);
  if (index < 0 || game.state.log.slice(0, index).some(row => row.undoable && !row.undone)) {
    return "A newer decision still needs to be undone before returning to this phase.";
  }
  return "";
}

// Payout corrections must keep their original and balancing entries. For the
// phase comparison only, peel exact evidence from payments made after this step.
function matchesBeforePayment(game, decision) {
  const history = game.undoFoundation.decisions;
  const ids = new Set(history.slice(history.findIndex(d => d.id === decision.id) + 1)
    .filter(d => d.type === "undoGymPayment" && d.status === "undone").map(d => d.paymentId));
  if (!ids.size) return false;
  const state = { ...game.state };
  const entries = new Map();
  const results = new Map();
  for (const payment of game.gymPayments?.payments || []) {
    if (!ids.delete(payment.id)) continue;
    if (!payment.reversal || payment.gymKey !== decision.key) return false;
    const { result, money } = payment.reversal;
    results.set(result.id, result);
    for (const change of payment.changes) {
      for (const row of [change.money, change.costumeCharge, change.fullPaletteCharge]) if (row) entries.set(row.id, row);
    }
    for (const row of money) entries.set(row.id, row);
  }
  if (ids.size) return false;
  const keep = map => row => {
    if (!equal(map.get(row.id), row)) return true;
    map.delete(row.id);
    return false;
  };
  state.moneyLedger = (state.moneyLedger || []).filter(keep(entries));
  state.gymResults = (state.gymResults || []).filter(keep(results));
  if (entries.size || results.size) return false;
  if (signature(state) === decision.expectedSignature) return true;
  if (equal(state.modifierInstances, [])) delete state.modifierInstances;
  return signature(state) === decision.expectedSignature;
}

// Returning to Actions retains the server's draw. An earlier checkpoint can
// still match if this exact, unchanged draw is the only difference.
function matchesBeforeDraw(game, decision) {
  if (decision.phaseReturn.to !== "action") return false;
  const history = game.undoFoundation.decisions;
  const drawn = history.slice(history.findIndex(d => d.id === decision.id) + 1)
    .find(d => d.retainedDraw && d.key === decision.key && d.status === "undone");
  const schedules = game.state.battleSchedules;
  if (!drawn || !schedules?.[decision.key] || digest(schedules[decision.key]) !== drawn.retainedDraw.digest) return false;
  const state = { ...game.state, battleSchedules: { ...schedules } };
  delete state.battleSchedules[decision.key];
  if (!drawn.retainedDraw.hadSchedules && !Object.keys(state.battleSchedules).length) delete state.battleSchedules;
  return signature(state) === decision.expectedSignature;
}

function reason(game, decision) {
  if (Object.keys(require("./shop-orders").orders(game)).length) return "Clear pending Shop orders first.";
  if (signature(game.state) !== decision.expectedSignature && !matchesBeforePayment(game, decision) && !matchesBeforeDraw(game, decision)) return "Gameplay changed after this phase began. Undo dependent changes first.";
  return "";
}

function reverse(state, decision) {
  const row = state.phaseState[decision.key];
  for (const { field, existed, value } of decision.changes) {
    if (existed) row[field] = structuredClone(value);
    else delete row[field];
  }
  state.currentPhase = decision.previousPhase;
}

module.exports = { capture, reason, orderReason, reverse, phaseReturn, label: flow => labels[flow] };
