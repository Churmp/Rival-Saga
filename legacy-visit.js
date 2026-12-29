"use strict";
const { randomUUID } = require("node:crypto");
const { isDeepStrictEqual: equal } = require("node:util");
const timing = require("./provisional-declaration-runtime.js");
function start(game, playerId, now) {
  const state = game.state, gym = timing.actionGymState(state), decision = timing.actionDecisionContext(state);
  const cost = require('./modifier-action-rules').visitCost(state, playerId, 'legacy-access');
  if (timing.phaseFor(state) !== "action" || !gym?.turnOrderPlayerIds?.length || decision.operation
    || (!(state.testingTools?.freeMode || state.testingTools?.ignoreTurnOrder) && decision.currentPlayerId !== playerId) || timing.actionUsed(gym, playerId, state) + Math.max(1, cost.actionCost) > timing.actionAllowanceForLocation(state, playerId, 'legacy-access')) throw Error("Legacy Access requires your available Action turn.");
  if (state.actionServiceSessions?.some(v => v.locationId === "legacy-access" && v.playerId === playerId && v.series === state.series && Number(v.gym) === Number(state.gym) && v.status === "active")) throw Error("Finish the existing Legacy Access visit first.");
  const accepted = timing.activeDestinationCommit(gym);
  if (!accepted || accepted.status !== timing.DESTINATION_STATES.ACCEPTED || accepted.playerId !== playerId
    || accepted.locationId !== "legacy-access" || accepted.serviceId !== "legacy-access-visit") throw Error("Reserve Legacy Access before starting this visit.");
  if (timing.blockingActivity(state)) throw Error("Finish the current gameplay situation before starting this visit.");
  Object.assign(accepted, { releasedAt: accepted.releasedAt || "", releaseReason: accepted.releaseReason || "", completedAt: accepted.completedAt || "" });
  const beforeGym = structuredClone(gym);
  // Undo refunds the decision rather than leaving a stale reservation blocking play.
  beforeGym.destinationCommit = null;
  const player = state.players.find(p => p.id === playerId);
  const visitId = randomUUID(), actionVisitId = randomUUID(), operationId = `action-operation-${actionVisitId}`;
  const action = { id: actionVisitId, playerId, locationId: "legacy-access", locationName: "Legacy Access",
    serviceId: "legacy-access-visit", serviceLabel: "Visit Legacy Access", ...cost, series: state.series, gym: Number(state.gym),
    phase: "action", createdAt: now, placeholder: false, actionOperationId: operationId, actionOperationStatus: "resolving" };
  (gym.playerVisits[playerId] ||= []).push(action);
  timing.recordActionGrant(state,playerId,action,'legacy-access');
  gym.actionOperations.push({ id: operationId, visitId: actionVisitId, playerId, actionNumber: accepted.actionNumber,
    locationId: action.locationId, locationName: action.locationName, serviceId: action.serviceId, committed: true, committedAt: now, status: "resolving",
    linkedFeatureType: "action-service", linkedFeatureSessionId: visitId, linkedPendingSituationId: "", completedAt: "", completionReason: "" });
  gym.activeActionOperationId = operationId;
  accepted.status = timing.DESTINATION_STATES.RESOLVING; accepted.operationId = operationId;
  const visit = {id:visitId,actionVisitId,playerId,series:state.series,gym:Number(state.gym),locationId:'legacy-access',status:'active',createdAt:now,serverOwned:true,
    purchases:[],results:[],selection:null};
  (state.actionServiceSessions ||= []).unshift(visit);
  const id = randomUUID();
  (state.log ||= []).unshift({ id, action: "phase", category: "action", playerId, player: player.name,
    item: `${player.name} visited Legacy Access`, summary: `Spent ${cost.actionCost} Action at Legacy Access`, type: "legacy-access-action",
    actionServiceSessionId: visitId, actionVisitId, series: state.series, gym: state.gym, phase: "action", timestamp: now,
    undoable: true, undoData: { actionType: "undoLegacyVisit", playerId } });
  (game.undoFoundation ||= { decisions: [], requests: [], receipts: [] }).decisions.push({ id, type: "undoLegacyVisit", playerId,
    series: state.series, gym: state.gym, phaseState: structuredClone(state.phaseState), status: "available", visitId,
    beforeGym, afterGym: structuredClone(gym), afterVisit: structuredClone(visit) });
}
function reason(game, d) {
  const gym = timing.actionGymState(game.state);
  return !equal(gym, d.afterGym)
    || !equal(game.state.actionServiceSessions?.find(v => v.id === d.visitId), d.afterVisit)
    ? "Undo later visit choices before refunding this Action." : "";
}
function reverse(game, d) {
  const gym = timing.actionGymState(game.state);
  for (const key of Object.keys(gym)) delete gym[key];
  Object.assign(gym, structuredClone(d.beforeGym));
  game.state.actionServiceSessions = game.state.actionServiceSessions.filter(v => v.id !== d.visitId);
}
module.exports={start,reason,reverse};
