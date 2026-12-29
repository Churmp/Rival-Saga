"use strict";
const { randomUUID } = require("node:crypto");
const { isDeepStrictEqual: equal } = require("node:util");
const timing = require("./provisional-declaration-runtime.js");
function start(game, playerId, now, appraisalId) {
  const state = game.state, gym = timing.actionGymState(state), decision = timing.actionDecisionContext(state);
  const rules = require('./modifier-action-rules');
  const closure = rules.closureReason(state,'gamecorner');
  if (closure) throw Error(closure);
  // Only the server can attach a just-committed appraisal to a free visit.
  if(appraisalId){
    const d=game.undoFoundation?.decisions.at(-1);
    if(d?.id!==appraisalId||d.type!=='undoAppraisal'||d.playerId!==playerId||d.owner!==playerId||d.choice!=='gamecorner'||
      d.visitId||d.status!=='available'||timing.activeDestinationCommit(gym))throw Error('A fresh appraisal is required.');
  }
  const cost = appraisalId?{actionCost:0,appraisalId}:rules.visitCost(state, playerId, 'gamecorner');
  const vending=require('./temporary-vending-rules.js');
  if(vending.locationBlocked(state,playerId,'gamecorner'))throw Error('Game Corner is unavailable this Gym after Malfunctioning Upgrade.');
  const highRoller=vending.upgradeActive(state,playerId,'gamecorner');
  if (timing.phaseFor(state) !== "action" || !gym?.turnOrderPlayerIds?.length || decision.operation
    || !appraisalId&&((!(state.testingTools?.freeMode || state.testingTools?.ignoreTurnOrder) && decision.currentPlayerId !== playerId) || timing.actionUsed(gym, playerId, state) + Math.max(1, cost.actionCost) > timing.actionAllowanceForLocation(state, playerId, 'gamecorner'))) throw Error("Game Corner requires your available Action turn.");
  if (state.actionServiceSessions?.some(v => v.locationId === "gamecorner" && v.playerId === playerId && v.series === state.series && Number(v.gym) === Number(state.gym) && v.status === "active")) throw Error("Finish the existing Game Corner visit first.");
  if(appraisalId)gym.destinationCommit={id:'destination-'+appraisalId,requestId:appraisalId,status:timing.DESTINATION_STATES.ACCEPTED,
    playerId,actionNumber:Math.min(timing.actionAllowance(state,playerId),timing.actionUsed(gym,playerId,state)+1),locationId:'gamecorner',serviceId:'gamecorner-visit',acceptedAt:now,operationId:''};
  const accepted = timing.activeDestinationCommit(gym);
  if (!accepted || accepted.status !== timing.DESTINATION_STATES.ACCEPTED || accepted.playerId !== playerId
    || accepted.locationId !== "gamecorner" || accepted.serviceId !== "gamecorner-visit") throw Error("Reserve Game Corner before starting this visit.");
  if (timing.blockingActivity(state)) throw Error("Finish the current gameplay situation before starting this visit.");
  Object.assign(accepted, { releasedAt: accepted.releasedAt || "", releaseReason: accepted.releaseReason || "", completedAt: accepted.completedAt || "" });
  const beforeGym = structuredClone(gym);
  // Undo refunds the decision rather than leaving a stale reservation blocking play.
  beforeGym.destinationCommit = null;
  const player = state.players.find(p => p.id === playerId);
  const visitId = randomUUID(), actionVisitId = randomUUID(), operationId = `action-operation-${actionVisitId}`;
  const action = { id: actionVisitId, playerId, locationId: "gamecorner", locationName: "Game Corner",
    serviceId: "gamecorner-visit", serviceLabel: "Visit Game Corner", ...cost, series: state.series, gym: Number(state.gym),
    phase: "action", createdAt: now, placeholder: false, actionOperationId: operationId, actionOperationStatus: "resolving" };
  (gym.playerVisits[playerId] ||= []).push(action);
  timing.recordActionGrant(state,playerId,action,'gamecorner');
  gym.actionOperations.push({ id: operationId, visitId: actionVisitId, playerId, actionNumber: accepted.actionNumber,
    locationId: action.locationId, locationName: action.locationName, serviceId: action.serviceId, committed: true, committedAt: now, status: "resolving",
    linkedFeatureType: "action-service", linkedFeatureSessionId: visitId, linkedPendingSituationId: "", completedAt: "", completionReason: "" });
  gym.activeActionOperationId = operationId;
  accepted.status = timing.DESTINATION_STATES.RESOLVING; accepted.operationId = operationId;
  const perkSources=require('./perk-runtime.js').effectiveSources(state,playerId,'house-player'),housePlayer=perkSources.length>0;
  const casinoNight = require('./modifier-facilities').active(state, 'casino-night');
  const visit = {id:visitId,actionVisitId,playerId,series:state.series,gym:Number(state.gym),locationId:'gamecorner',status:'active',createdAt:now,serverOwned:true,
    ...(vending.cityUpgrade(state,playerId,'gamecorner')?{cityGrantId:vending.cityUpgrade(state,playerId,'gamecorner').id}:{}),
    ...cost, purchases:[],results:[],houseCredit:(highRoller?5000:housePlayer?3000:2000)+(casinoNight?2000:0),
    ...(casinoNight ? { casinoNightId: casinoNight.id } : {}),highRoller,playedGames:[],appliedPerks:highRoller?[]:perkSources};
  const jackpot=require('./class-gambler-rewards').jackpot(game,playerId);
  if(jackpot){
    jackpot.visitId=visitId;
    visit.fullHouseJackpot=true;
    visit.results.push('Full House Jackpot · Base entries are free this visit.');
  }
  (state.actionServiceSessions ||= []).unshift(visit);
  const id = randomUUID();
  (state.log ||= []).unshift({ id, action: "phase", category: "action", playerId, player: player.name,
    item: `${player.name} visited Game Corner`, summary: (appraisalId?'Appraise Collection · Free Game Corner visit':cost.casinoRegular?'Casino Regular · Free Game Corner visit':`Spent ${cost.actionCost} Action at Game Corner`)+(visit.appliedPerks.length?' · House Player: $3,000 House Credit.':'')+(casinoNight?' · Casino Night: +$2,000 House Credit.':''), type: "gamecorner-action",
    actionServiceSessionId: visitId, actionVisitId, series: state.series, gym: state.gym, phase: "action", timestamp: now,
    undoable: true, undoData: { actionType: "undoGameCornerVisit", playerId } });
  (game.undoFoundation ||= { decisions: [], requests: [], receipts: [] }).decisions.push({ id, type: "undoGameCornerVisit", playerId,
    series: state.series, gym: state.gym, phaseState: structuredClone(state.phaseState), status: "available", visitId,
    beforeGym, afterGym: structuredClone(gym), afterVisit: structuredClone(visit) });
  require('./perk-franchise-owner').settle(state,game.undoFoundation.decisions.at(-1),action,now);
}
function reason(game, d) {
  const gym = timing.actionGymState(game.state);
  return !equal(gym, d.afterGym)
    || !equal(game.state.actionServiceSessions?.find(v => v.id === d.visitId), d.afterVisit)
    ? "Undo later visit choices before refunding this Action." : "";
}
function reverse(game, d) {
  for(const payment of game.gymPayments?.payments||[])for(const reward of payment.gamblerRewards||[])
    if(reward.visitId===d.visitId)delete reward.visitId;
  const gym = timing.actionGymState(game.state);
  for (const key of Object.keys(gym)) delete gym[key];
  Object.assign(gym, structuredClone(d.beforeGym));
  game.state.actionServiceSessions = game.state.actionServiceSessions.filter(v => v.id !== d.visitId);
}
module.exports={start,reason,reverse};
