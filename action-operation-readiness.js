"use strict";

const lifecycle = require("./interaction-situation-lifecycle.js");
const timing = require("./provisional-declaration-runtime.js");
const { linkedSession, completionBlockReason, terminal } = timing;

function phaseTransitionBlockReason(state, next, { enforceRemaining = true } = {}) {
  if (timing.phaseFor(state) !== "action") return "";
  if (state.series === next.series && Number(state.gym) === Number(next.gym) && timing.phaseFor(next) === "action") return "";
  const gym = timing.actionGymState(state);
  if (timing.activeActionOperation(gym) || timing.currentRouteActions(state).some(action => action.settlementStatus !== "settled")) {
    return "Finish or undo the current Action before advancing phases.";
  }
  if (["accepted", "resolving"].includes(gym?.destinationCommit?.status)) return "Finish or release the committed Action destination before advancing phases.";
  if ((state.interactionEvents || []).some(event => lifecycle.isBlocking(event))) return "Resolve the pending effect before advancing phases.";
  if ((state.playerNotifications || []).some(entry => entry.requiresAction !== false
    && !terminal(entry.status) && (entry.payload?.actionVisitId || ["breeder-egg-move", "daycare-tm-move", "dragons-den-reward"].includes(entry.type)))) {
    return "Complete required Action rewards before entering Team Building.";
  }
  if (enforceRemaining && gym?.turnOrderPlayerIds?.length && !timing.actionDecisionContext(state).allComplete) return "Every Trainer must use their remaining Actions before entering Team Building.";
  return "";
}

function seriesTransitionBlockReasons(state) {
  const reasons = [];
  const retiredRewards = new Set(['breeder-egg-move', 'daycare-tm-move', 'dragons-den-reward']);
  for (const notification of state.playerNotifications || []) {
    if (notification.requiresAction === false || terminal(notification.status) || notification.status === 'expired') continue;
    if (retiredRewards.has(notification.type)) reasons.push('Resolve the saved legacy facility reward '+notification.id+' before Series transition; it is not a new facility visit.');
    else if (notification.payload?.actionVisitId) reasons.push('Complete required Action reward '+notification.id+' before Series transition.');
  }
  for (const session of state.actionServiceSessions || []) {
    if (session.series !== state.series || ['undone','cancelled','canceled'].includes(session.status)) continue;
    const operation = { linkedFeatureType: 'action-service', linkedFeatureSessionId: session.id, playerId: session.playerId, visitId: session.actionVisitId };
    const reason = completionBlockReason(state, operation);
    if (reason) reasons.push((session.locationName || session.locationId || 'Action')+' ['+session.id+']: '+reason);
  }
  return [...new Set(reasons)];
}
module.exports = { linkedSession, completionBlockReason, phaseTransitionBlockReason, seriesTransitionBlockReasons };
