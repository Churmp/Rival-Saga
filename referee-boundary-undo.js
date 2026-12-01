"use strict";
const { isDeepStrictEqual: equal } = require("node:util");
const lifecycle = require("./referee-lifecycle.js");
const timing = require("./provisional-declaration-runtime.js");
const phases = require("./token-inventory-runtime.js").PHASE_ORDER;
const ignored = new Set(["log", "chronologyCounter", "activityToasts", "activePlayerId", "activeTab", "activeShop", "activityLogFilters"]);
const snapshot = state => Object.fromEntries(Object.entries(state).filter(([key]) => !ignored.has(key)));
function capture(before, after, entry, patch) {
  if (!lifecycle.hasChanges(patch) || before.state.series !== after.state.series) return null;
  const oldPhase = timing.phaseFor(before.state), newPhase = timing.phaseFor(after.state);
  if (!phases.includes(oldPhase) || !phases.includes(newPhase)) return null;
  const sameGym = Number(before.state.gym) === Number(after.state.gym);
  if (sameGym ? phases.indexOf(newPhase) !== phases.indexOf(oldPhase) + 1
    : oldPhase !== "shop" || newPhase !== "start" || Number(after.state.gym) !== Number(before.state.gym) + 1) return null;
  // Only phase controls plus this exact lifecycle patch are adopted. Facility,
  // reward, random or other gameplay changes need their own reversal adapters.
  const expected = structuredClone(before.state);
  for (const key of ["gym", "currentPhase", "phase", "phaseState", "battleLogView"]) {
    if (Object.hasOwn(after.state, key)) expected[key] = structuredClone(after.state[key]);
    else delete expected[key];
  }
  if (!lifecycle.merge(expected, patch) || !equal(snapshot(expected), snapshot(after.state))) return null;
  const changes = Object.keys({ ...before.state, ...after.state }).filter(key => !ignored.has(key) && !equal(before.state[key], after.state[key]))
    .map(key => ({ key, existed: Object.hasOwn(before.state, key), before: structuredClone(before.state[key]) }));
  return { id: entry.id, type: "undoRefereeBoundary", playerId: "", status: "available", expected: structuredClone(snapshot(after.state)),
    changes, lifecycleLogIds: (patch.log || []).map(log => log.id), series: after.state.series, gym: after.state.gym };
}
function reason(game, decision) {
  return equal(snapshot(game.state), decision.expected) ? "" : "Gameplay changed after this phase boundary. Undo dependent decisions first.";
}
function reverse(game, decision, now) {
  for (const change of decision.changes) {
    if (change.existed) game.state[change.key] = structuredClone(change.before);
    else delete game.state[change.key];
  }
  for (const log of game.state.log || []) if (decision.lifecycleLogIds.includes(log.id)) Object.assign(log, { undone: true, undoneAt: now });
}
module.exports = { capture, reason, reverse };
