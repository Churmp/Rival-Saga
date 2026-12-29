"use strict";
const { randomUUID } = require("node:crypto");
const { isDeepStrictEqual: equal } = require("node:util");
const timing = require("./provisional-declaration-runtime.js");
function start(game, playerId, now) {
  const state = game.state, gym = timing.actionGymState(state), decision = timing.actionDecisionContext(state);
  const free=require('./bulletin-lifecycle.js').freeVisitSource(state,playerId);
  const cost=require('./modifier-action-rules').visitCost(state,playerId,'bulletin-board',free?0:1);
  const vending = require('./temporary-vending-rules.js');
  if (vending.locationBlocked(state, playerId, 'bulletin-board')) throw Error('Bulletin is unavailable this Gym after Malfunctioning Upgrade.');
  const bulletinInsider = vending.upgradeActive(state, playerId, 'bulletin-board');
  if (timing.phaseFor(state) !== "action" || !gym?.turnOrderPlayerIds?.length || decision.operation
    || (!(state.testingTools?.freeMode || state.testingTools?.ignoreTurnOrder) && decision.currentPlayerId !== playerId) || timing.actionUsed(gym, playerId, state) + Math.max(1,cost.actionCost) > timing.actionAllowanceForLocation(state, playerId, 'bulletin-board')) throw Error("Bulletin requires your available Action turn.");
  if (state.bulletinBoardSessions?.some(v => v.playerId === playerId && v.series === state.series && Number(v.gym) === Number(state.gym) && !['undone','expired'].includes(v.status))) throw Error("Finish the existing Bulletin visit first.");
  const accepted = timing.activeDestinationCommit(gym);
  if (!accepted || accepted.status !== timing.DESTINATION_STATES.ACCEPTED || accepted.playerId !== playerId
    || accepted.locationId !== "bulletin-board" || accepted.serviceId !== "bulletin-board-take-quests") throw Error("Reserve Bulletin before starting this visit.");
  if (timing.blockingActivity(state)) throw Error("Finish the current gameplay situation before starting this visit.");
  Object.assign(accepted, { releasedAt: accepted.releasedAt || "", releaseReason: accepted.releaseReason || "", completedAt: accepted.completedAt || "" });
  const beforeFree=free?structuredClone(free):null;
  const beforeGym = structuredClone(gym);
  // Undo refunds the decision rather than leaving a stale reservation blocking play.
  beforeGym.destinationCommit = null;
  const player = state.players.find(p => p.id === playerId);
  const visitId = randomUUID(), actionVisitId = randomUUID(), operationId = `action-operation-${actionVisitId}`;
  const action = { id: actionVisitId, playerId, locationId: "bulletin-board", locationName: "Bulletin",
    serviceId: "bulletin-board-take-quests", serviceLabel: "Visit Bulletin", ...cost, series: state.series, gym: Number(state.gym),
    phase: "action", createdAt: now, placeholder: false, actionOperationId: operationId, actionOperationStatus: "resolving" };
  (gym.playerVisits[playerId] ||= []).push(action);
  timing.recordActionGrant(state,playerId,action,'bulletin-board');
  gym.actionOperations.push({ id: operationId, visitId: actionVisitId, playerId, actionNumber: accepted.actionNumber,
    locationId: action.locationId, locationName: action.locationName, serviceId: action.serviceId, committed: true, committedAt: now, status: "resolving",
    linkedFeatureType: "bulletin-board", linkedFeatureSessionId: visitId, linkedPendingSituationId: "", completedAt: "", completionReason: "" });
  gym.activeActionOperationId = operationId;
  accepted.status = timing.DESTINATION_STATES.RESOLVING; accepted.operationId = operationId;
  const perkSources=require('./perk-runtime.js').effectiveSources(state,playerId,'quest-log'),questLog=perkSources.length>0;
  const replayKey=JSON.stringify([state.series,Number(state.gym),playerId,...(bulletinInsider?['insider']:[])]);game.bulletinReplay||={};
  const quests = game.bulletinReplay[replayKey] ||= [];
  if (!quests.length) {
    while (quests.length < (bulletinInsider ? 6 : questLog ? 4 : 3)) quests.push(rollQuest(quests.map(q => q.title)));
  }
  const visit={id:visitId,actionVisitId,playerId,series:state.series,gym:Number(state.gym),locationId:'bulletin-board',status:'active',createdAt:now,serverOwned:true,...(vending.cityUpgrade(state,playerId,'bulletin-board')?{cityGrantId:vending.cityUpgrade(state,playerId,'bulletin-board').id}:{}),bulletinInsider,actionCost:action.actionCost,freeVisitSourceId:free?.id||'',quests:structuredClone(quests),questLogSelectionPending:quests.length>3,confirmed:false,confirmedAt:null,freeRerollUsed:false,rerollTokensUsed:[],completedAll:false,freeNextGymVisit:false};
  require('./perk-lucky-break').offerQuests(state,visit,visit.quests);
  if(free)free.freeVisitUsedBy=visitId;
  visit.appliedPerks=!bulletinInsider && quests.length===4?perkSources:[];
  (state.bulletinBoardSessions ||= []).unshift(visit);
  const id = randomUUID();
  (state.log ||= []).unshift({ id, action: "phase", category: "action", playerId, player: player.name,
    item: `${player.name} visited Bulletin`, summary: "Spent "+action.actionCost+" Action at Bulletin"+(visit.appliedPerks.length?' · Quest Log: choose 3 of 4 quests.':''), type: "bulletin-board-action",
    bulletinBoardSessionId: visitId, actionVisitId, series: state.series, gym: state.gym, phase: "action", timestamp: now,
    undoable: true, undoData: { actionType: "undoBulletinVisit", playerId } });
  (game.undoFoundation ||= { decisions: [], requests: [], receipts: [] }).decisions.push({ id, type: "undoBulletinVisit", playerId,
    series: state.series, gym: state.gym, phaseState: structuredClone(state.phaseState), status: "available", visitId,
    beforeFree,afterFree:free?structuredClone(free):null,beforeGym, afterGym: structuredClone(gym), afterVisit: structuredClone(visit) });
  require('./perk-franchise-owner').settle(state,game.undoFoundation.decisions.at(-1),action,now);
}
function reason(game, d) {
  const gym = timing.actionGymState(game.state);
  return (d.afterFree&&!equal(game.state.bulletinBoardSessions?.find(v=>v.id===d.afterFree.id),d.afterFree)) || !equal(gym, d.afterGym)
    || !equal(game.state.bulletinBoardSessions?.find(v => v.id === d.visitId), d.afterVisit)
    ? "Undo later visit choices before refunding this Action." : "";
}
function reverse(game, d) {
  if(d.beforeFree)game.state.bulletinBoardSessions[game.state.bulletinBoardSessions.findIndex(v=>v.id===d.beforeFree.id)]=structuredClone(d.beforeFree);
  const gym = timing.actionGymState(game.state);
  for (const key of Object.keys(gym)) delete gym[key];
  Object.assign(gym, structuredClone(d.beforeGym));
  game.state.bulletinBoardSessions = game.state.bulletinBoardSessions.filter(v => v.id !== d.visitId);
}
function rollQuest(exclude = []) {
  return require('./bulletin-automation').draw(exclude, require('node:crypto').randomInt);
}
module.exports={start,reason,reverse,rollQuest};
