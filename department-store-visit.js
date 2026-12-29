"use strict";
const { randomUUID, randomInt } = require("node:crypto");
const { isDeepStrictEqual: equal } = require("node:util");
const timing = require("./provisional-declaration-runtime.js");
const shops = require("./shop-data.js");
const tokens = require("./token-shop-data.js");
function sample(pool, count) {
  const remaining = [...pool], result = [];
  while (remaining.length && result.length < count) result.push(remaining.splice(randomInt(remaining.length), 1)[0]);
  return result;
}
function start(game, playerId, now) {
  const state = game.state, gym = timing.actionGymState(state), decision = timing.actionDecisionContext(state);
  const cost = require('./modifier-action-rules').visitCost(state, playerId, 'department-store');
  const vending = require('./temporary-vending-rules.js');
  if (vending.locationBlocked(state, playerId, 'department-store')) throw Error('Department Store is unavailable this Gym after Malfunctioning Upgrade.');
  const departmentVip = vending.upgradeActive(state, playerId, 'department-store',cost.actionCost);
  const modifierVip = require('./modifier-facilities').departmentRules(state);
  if (timing.phaseFor(state) !== "action" || !gym?.turnOrderPlayerIds?.length || decision.operation
    || (!(state.testingTools?.freeMode || state.testingTools?.ignoreTurnOrder) && decision.currentPlayerId !== playerId) || timing.actionUsed(gym, playerId, state) + Math.max(1, cost.actionCost) > timing.actionAllowanceForLocation(state, playerId, 'department-store')) throw Error("Department Store requires your available Action turn.");
  if (state.departmentStoreVisits?.some(v => v.playerId === playerId && v.series === state.series && Number(v.gym) === Number(state.gym) && v.status === "active")) throw Error("Finish the existing Department Store visit first.");
  const accepted = timing.activeDestinationCommit(gym);
  if (!accepted || accepted.status !== timing.DESTINATION_STATES.ACCEPTED || accepted.playerId !== playerId
    || accepted.locationId !== "department-store" || accepted.serviceId !== "department-store-primary") throw Error("Reserve Department Store before starting this visit.");
  if (timing.blockingActivity(state)) throw Error("Finish the current gameplay situation before starting this visit.");
  Object.assign(accepted, { releasedAt: accepted.releasedAt || "", releaseReason: accepted.releaseReason || "", completedAt: accepted.completedAt || "" });
  const beforeGym = structuredClone(gym);
  // Undo refunds the decision rather than leaving a stale reservation blocking play.
  beforeGym.destinationCommit = null;
  const replayKey = JSON.stringify([state.series, state.gym, playerId, timing.actionUsed(gym, playerId, state) + 1,
    ...(departmentVip ? ['vip'] : []), ...(cost.actionCost===0&&cost.actionModifierId?[cost.actionModifierId]:[])]);
  game.departmentStoreReplay ||= {};
  const player = state.players.find(p => p.id === playerId);
  const perkSources=require('./perk-runtime.js').effectiveSources(state,playerId,'clearance-hunter');
  const clearanceHunter=perkSources.length>0;
  const offers = game.departmentStoreReplay[replayKey] ||= {
    appliedPerks:departmentVip?[]:perkSources,
    clearanceProducts: sample([
      ...shops.itemShopData.map(p => ({ ...p, shopType: "items", productKey: `items:${p.id}` })),
      ...shops.tmShopData.map(p => ({ ...p, shopType: "tms", productKey: `tms:${p.id}` }))
    ].filter(p => !p.cannotPurchase && Number(p.price || 0) >= 0), departmentVip ? 5 : clearanceHunter ? 4 : 3)
      .map(p => ({ productKey: p.productKey, id: p.id, shopType: p.shopType, name: p.name, listedPrice: Number(p.price || 0) })),
    tokenProducts: sample(tokens.filter(t => t.price > 0 && !t.cannotPurchase), 3).map(t => ({ ...t, catalogId: t.id }))
  };
  const visitId = randomUUID(), actionVisitId = randomUUID(), operationId = `action-operation-${actionVisitId}`;
  const action = { id: actionVisitId, playerId, locationId: "department-store", locationName: "Department Store",
    serviceId: "department-store-primary", serviceLabel: "Visit Department Store", ...cost, series: state.series, gym: Number(state.gym),
    phase: "action", createdAt: now, placeholder: false, actionOperationId: operationId, actionOperationStatus: "resolving" };
  (gym.playerVisits[playerId] ||= []).push(action);
  timing.recordActionGrant(state,playerId,action,'department-store');
  gym.actionOperations.push({ id: operationId, visitId: actionVisitId, playerId, actionNumber: accepted.actionNumber,
    locationId: action.locationId, locationName: action.locationName, serviceId: action.serviceId, committed: true, committedAt: now, status: "resolving",
    linkedFeatureType: "department-store", linkedFeatureSessionId: visitId, linkedPendingSituationId: "", completedAt: "", completionReason: "" });
  gym.activeActionOperationId = operationId;
  accepted.status = timing.DESTINATION_STATES.RESOLVING; accepted.operationId = operationId;
  const visit = { id: visitId, actionVisitId, playerId, series: state.series, gym: Number(state.gym), status: "active", ...structuredClone(offers),
    departmentVip, modifierDepartmentVip:modifierVip.active,modifierInstanceId:modifierVip.modifierId,normalDiscountRate:modifierVip.discountRate,normalSavingsCap:modifierVip.savingsCap,
    ...(vending.cityUpgrade(state,playerId,'department-store')?{cityGrantId:vending.cityUpgrade(state,playerId,'department-store').id}:{}), tokenPurchases: [], normalSavingsUsed: 0, normalPurchases: [], clearancePurchase: null, soldProduct: null, soldProducts: [], createdAt: now, serverOwned: true };
  (state.departmentStoreVisits ||= []).unshift(visit);
  const id = randomUUID();
  (state.log ||= []).unshift({ id, action: "phase", category: "purchases", playerId, player: player.name,
    item: `${player.name} visited Department Store`, summary: `Spent ${cost.actionCost} Action at Department Store`+(offers.appliedPerks?.length?' · Clearance Hunter: 4 Clearance offers.':''), type: "department-store-action",
    departmentStoreVisitId: visitId, actionVisitId, series: state.series, gym: state.gym, phase: "action", timestamp: now,
    undoable: true, undoData: { actionType: "undoDepartmentVisit", playerId } });
  (game.undoFoundation ||= { decisions: [], requests: [], receipts: [] }).decisions.push({ id, type: "undoDepartmentVisit", playerId,
    series: state.series, gym: state.gym, phaseState: structuredClone(state.phaseState), status: "available", visitId,
    beforeGym, afterGym: structuredClone(gym), afterVisit: structuredClone(visit) });
  require('./perk-franchise-owner').settle(state,game.undoFoundation.decisions.at(-1),action,now);
}
function reason(game, d) {
  const gym = timing.actionGymState(game.state);
  return !equal(gym, d.afterGym)
    || !equal(game.state.departmentStoreVisits?.find(v => v.id === d.visitId), d.afterVisit)
    ? "Undo later visit choices before refunding this Action." : "";
}
function reverse(game, d) {
  const gym = timing.actionGymState(game.state);
  for (const key of Object.keys(gym)) delete gym[key];
  Object.assign(gym, structuredClone(d.beforeGym));
  game.state.departmentStoreVisits = game.state.departmentStoreVisits.filter(v => v.id !== d.visitId);
}
module.exports = { start, reason, reverse };
