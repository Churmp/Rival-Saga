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
function signature(state) {
  const view = gameplay(state);
  view.phaseState = require("./referee-resolution-undo").comparablePhaseState(view.phaseState);
  view.moneyLedger ??= [];
  return createHash("sha256").update(JSON.stringify(view)).digest("hex");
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
  if (phase.to === "teamBuild" && !before.battleSchedules?.[key] && after.battleSchedules?.[key]) {
    next.battleSchedules = { ...before.battleSchedules, [key]: after.battleSchedules[key] };
  }
  if (!equal(gameplay(next), gameplay(after))) return null;
  return { type: "undoPhaseStep", id: entry.id, status: "available", playerId: "", phaseReturn: phase,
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

function reason(game, decision) {
  if (Object.keys(require("./shop-orders").orders(game)).length) return "Clear pending Shop orders first.";
  if (signature(game.state) !== decision.expectedSignature) return "Gameplay changed after this phase began. Undo dependent changes first.";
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
