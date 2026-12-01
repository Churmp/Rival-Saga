"use strict";

const lifecycle = require("./interaction-situation-lifecycle.js");
const timing = require("./provisional-declaration-runtime.js");

const sessionFields = Object.freeze({
  "action-service": "actionServiceSessions", wheel: "wheelSessions",
  "silph-co": "silphCoSessions", "bulletin-board": "bulletinBoardSessions",
  breeder: "breederVisits", "game-corner": "gameCornerSessions",
  "pokemon-center": "pokemonCenterSessions", graveyard: "graveyardSessions",
  "department-store": "departmentStoreVisits", pc: "pcSessions"
});
const terminal = value => ["completed", "resolved", "cancelled", "canceled", "dismissed", "undone", "negated"].includes(String(value || "").toLowerCase());

function linkedSession(state, operation) {
  return (state[sessionFields[operation.linkedFeatureType]] || [])
    .find(session => session.id === operation.linkedFeatureSessionId) || null;
}

// Read-only: rejecting completion must not expire credit or partially close a visit.
function completionBlockReason(state, operation) {
  if ((state.interactionEvents || []).some(event => lifecycle.isBlocking(event))) {
    return "A pending effect or response chain must finish before this visit can close.";
  }
  if ((state.playerNotifications || []).some(entry =>
    (entry.id === operation.linkedPendingSituationId || entry.payload?.actionVisitId === operation.visitId)
    && entry.requiresAction !== false && !terminal(entry.status))) {
    return "A required location follow-up is still open.";
  }
  if ((state.wheelSessions || []).some(session =>
    (session.sourceActionVisitId === operation.visitId || session.actionVisitId === operation.visitId)
    && !terminal(session.status))) return "The linked wheel session is still open.";
  const session = linkedSession(state, operation);
  if (operation.linkedFeatureSessionId && !session) return "The linked location session is missing; recover it before finishing.";
  if (session?.playerId && session.playerId !== operation.playerId) return "The linked session belongs to another Trainer.";
  if (session?.actionVisitId && session.actionVisitId !== operation.visitId) return "The linked session belongs to another visit.";
  if (operation.linkedFeatureType === "action-service") {
    if (!session) return "The linked location session is missing; recover it before finishing.";
    if (session.locationId === "legacy-access" && !session.selection?.resolved) return "Complete the Legacy service before leaving.";
    if (session.pending) return "Choose the pending rewards before finishing this visit.";
    if (session.pendingEffectId || session.rites?.some(rite => !terminal(rite.status))) return "Resolve the Graveyard Rites and pending effect before leaving.";
    if (session.roulette?.status === "playing") return "Finish all Token Roulette spins before leaving.";
    if (session.hunt?.status === "playing") return "Finish Legendary Hunt before leaving.";
    if (session.alterEgo?.status === "playing") return "Finish Alter Ego before leaving.";
    if (session.modifierRoulette?.status === "playing") return "Finish Modifier Roulette before leaving.";
    if (session.locationId === "battle-tent" && !session.battleReadyPokemonId) return "Choose a Pokémon for Battle Ready before finishing this visit.";
  }
  if (operation.linkedFeatureType === "bulletin-board" && !session?.confirmed) return "Confirm the required quest choices before leaving.";
  if (["silph-co", "wheel"].includes(operation.linkedFeatureType) && !terminal(session?.status)) return "The linked location session is still unfinished.";
  return "";
}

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
