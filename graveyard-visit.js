"use strict";
const { randomUUID } = require("node:crypto");
const { isDeepStrictEqual: equal } = require("node:util");
const timing = require("./provisional-declaration-runtime.js");
function start(game, playerId, now, passId) {
  const state = game.state, gym = timing.actionGymState(state), decision = timing.actionDecisionContext(state);
  const cost = require('./modifier-action-rules').visitCost(state, playerId, 'graveyard');
  const vending = require('./temporary-vending-rules.js');
  if (vending.locationBlocked(state, playerId, 'graveyard')) throw Error('Graveyard is unavailable this Gym after Malfunctioning Upgrade.');
  if (timing.phaseFor(state) !== "action" || !gym?.turnOrderPlayerIds?.length || decision.operation
    || (!(state.testingTools?.freeMode || state.testingTools?.ignoreTurnOrder) && decision.currentPlayerId !== playerId) || timing.actionUsed(gym, playerId, state) + (passId ? 1 : Math.max(1, cost.actionCost)) > timing.actionAllowanceForLocation(state, playerId, 'graveyard')) throw Error("Graveyard requires your available Action turn.");
  if (state.actionServiceSessions?.some(v => v.locationId === "graveyard" && v.playerId === playerId && v.series === state.series && Number(v.gym) === Number(state.gym) && v.status === "active")) throw Error("Finish the existing Graveyard visit first.");
  const accepted = timing.activeDestinationCommit(gym);
  if (!accepted || accepted.status !== timing.DESTINATION_STATES.ACCEPTED || accepted.playerId !== playerId
    || accepted.locationId !== "graveyard" || accepted.serviceId !== "graveyard-visit") throw Error("Reserve Graveyard before starting this visit.");
  if (timing.blockingActivity(state)) throw Error("Finish the current gameplay situation before starting this visit.");
  Object.assign(accepted, { releasedAt: accepted.releasedAt || "", releaseReason: accepted.releaseReason || "", completedAt: accepted.completedAt || "" });
  const beforeGym = structuredClone(gym);
  // Undo refunds the decision rather than leaving a stale reservation blocking play.
  beforeGym.destinationCommit = null;
  const player = state.players.find(p => p.id === playerId);
  const visitId = randomUUID(), actionVisitId = randomUUID(), operationId = `action-operation-${actionVisitId}`;
  const passChange=require('./facility-visit-pass').spend(game,player,'graveyard',passId,cost,visitId,now);
  const action = { id: actionVisitId, playerId, locationId: "graveyard", locationName: "Graveyard",
    serviceId: "graveyard-visit", serviceLabel: "Visit Graveyard", ...cost, series: state.series, gym: Number(state.gym),
    phase: "action", createdAt: now, placeholder: false, actionOperationId: operationId, actionOperationStatus: "resolving" };
  (gym.playerVisits[playerId] ||= []).push(action);
  timing.recordActionGrant(state,playerId,action,'graveyard');
  gym.actionOperations.push({ id: operationId, visitId: actionVisitId, playerId, actionNumber: accepted.actionNumber,
    locationId: action.locationId, locationName: action.locationName, serviceId: action.serviceId, committed: true, committedAt: now, status: "resolving",
    linkedFeatureType: "action-service", linkedFeatureSessionId: visitId, linkedPendingSituationId: "", completedAt: "", completionReason: "" });
  gym.activeActionOperationId = operationId;
  accepted.status = timing.DESTINATION_STATES.RESOLVING; accepted.operationId = operationId;
  const visit = {id:visitId,actionVisitId,playerId,series:state.series,gym:Number(state.gym),locationId:'graveyard',status:'active',createdAt:now,serverOwned:true,...(passId?{passAssignmentId:passId}:{}),
    ...(vending.cityUpgrade(state,playerId,'graveyard')?{cityGrantId:vending.cityUpgrade(state,playerId,'graveyard').id}:{}),
    graveyardLicense:vending.upgradeActive(state,playerId,'graveyard',cost.actionCost),purchases:[],results:[],sacrificeLocked:false,destroyValue:0,spentValue:0,sacrifices:[],rites:[],destroyedTokens:[],robberyRemaining:0};
  (state.actionServiceSessions ||= []).unshift(visit);
  const id = randomUUID();
  (state.log ||= []).unshift({ id, action: "phase", category: "action", playerId, player: player.name,
    item: `${player.name} visited Graveyard`, summary: `Spent ${cost.actionCost} Action at Graveyard`, type: "graveyard-action",
    actionServiceSessionId: visitId, actionVisitId, series: state.series, gym: state.gym, phase: "action", timestamp: now,
    undoable: true, undoData: { actionType: "undoGraveyardVisit", playerId } });
  (game.undoFoundation ||= { decisions: [], requests: [], receipts: [] }).decisions.push({ id, type: "undoGraveyardVisit", playerId,
    series: state.series, gym: state.gym, phaseState: structuredClone(state.phaseState), status: "available", visitId,
    ...passChange,beforeGym, afterGym: structuredClone(gym), afterVisit: structuredClone(visit) });
  require('./perk-franchise-owner').settle(state,game.undoFoundation.decisions.at(-1),action,now);
}
function reason(game, d) {
  const passReason=require('./facility-visit-pass').reason(game.state,d);if(passReason)return passReason;
  const gym = timing.actionGymState(game.state);
  return !equal(gym, d.afterGym)
    || !equal(game.state.actionServiceSessions?.find(v => v.id === d.visitId), d.afterVisit)
    ? "Undo later visit choices before refunding this Action." : "";
}
function reverse(game, d) {
  require('./facility-visit-pass').reverse(game.state,d);
  const gym = timing.actionGymState(game.state);
  for (const key of Object.keys(gym)) delete gym[key];
  Object.assign(gym, structuredClone(d.beforeGym));
  game.state.actionServiceSessions = game.state.actionServiceSessions.filter(v => v.id !== d.visitId);
}
module.exports={start,reason,reverse};
