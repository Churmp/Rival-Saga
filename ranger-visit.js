"use strict";
const { randomUUID } = require("node:crypto");
const { isDeepStrictEqual: equal } = require("node:util");
const timing = require("./provisional-declaration-runtime.js");
function start(game, playerId, now) {
  const state = game.state, gym = timing.actionGymState(state), decision = timing.actionDecisionContext(state);
  const vending=require('./temporary-vending-rules.js');
  if(vending.locationBlocked(state,playerId,'ranger-base'))throw Error('Ranger Base is unavailable this Gym after Malfunctioning Upgrade.');
  if (timing.phaseFor(state) !== "action" || !gym?.turnOrderPlayerIds?.length || decision.operation
    || (!(state.testingTools?.freeMode || state.testingTools?.ignoreTurnOrder) && decision.currentPlayerId !== playerId) || timing.actionUsed(gym, playerId, state) >= timing.actionAllowance(state, playerId)) throw Error("Ranger requires your available Action turn.");
  if (state.actionServiceSessions?.some(v => v.locationId === "ranger-base" && v.playerId === playerId && v.series === state.series && Number(v.gym) === Number(state.gym) && v.status === "active")) throw Error("Finish the existing Ranger visit first.");
  const accepted = timing.activeDestinationCommit(gym);
  if (!accepted || accepted.status !== timing.DESTINATION_STATES.ACCEPTED || accepted.playerId !== playerId
    || accepted.locationId !== "ranger-base" || accepted.serviceId !== "ranger-base-visit") throw Error("Reserve Ranger before starting this visit.");
  if (timing.blockingActivity(state)) throw Error("Finish the current gameplay situation before starting this visit.");
  Object.assign(accepted, { releasedAt: accepted.releasedAt || "", releaseReason: accepted.releaseReason || "", completedAt: accepted.completedAt || "" });
  ensureRentalPool(game,gym);
  const beforeGym = structuredClone(gym);
  // Undo refunds the decision rather than leaving a stale reservation blocking play.
  beforeGym.destinationCommit = null;
  const player = state.players.find(p => p.id === playerId);
  const mobilization=require('./modifier-facilities').rangerRules(state);
  const visitId = randomUUID(), actionVisitId = randomUUID(), operationId = `action-operation-${actionVisitId}`;
  const action = { id: actionVisitId, playerId, locationId: "ranger-base", locationName: "Ranger",
    serviceId: "ranger-base-visit", serviceLabel: "Visit Ranger", actionCost: 1, series: state.series, gym: Number(state.gym),
    phase: "action", createdAt: now, placeholder: false, actionOperationId: operationId, actionOperationStatus: "resolving" };
  (gym.playerVisits[playerId] ||= []).push(action);
  gym.actionOperations.push({ id: operationId, visitId: actionVisitId, playerId, actionNumber: accepted.actionNumber,
    locationId: action.locationId, locationName: action.locationName, serviceId: action.serviceId, committed: true, committedAt: now, status: "resolving",
    linkedFeatureType: "action-service", linkedFeatureSessionId: visitId, linkedPendingSituationId: "", completedAt: "", completionReason: "" });
  gym.activeActionOperationId = operationId;
  accepted.status = timing.DESTINATION_STATES.RESOLVING; accepted.operationId = operationId;
  const visit = {id:visitId,actionVisitId,playerId,series:state.series,gym:Number(state.gym),locationId:'ranger-base',status:'active',createdAt:now,serverOwned:true,
    ...(vending.cityUpgrade(state,playerId,'ranger-base')?{cityGrantId:vending.cityUpgrade(state,playerId,'ranger-base').id}:{}),
    purchases:[],results:[],permits:[],rangerContract:vending.upgradeActive(state,playerId,'ranger-base'),rangerMobilization:mobilization.active,
    modifierInstanceId:mobilization.modifierId,freeFieldServiceUsed:false,battleReport:{status:'available-at-preview'}};
  (state.actionServiceSessions ||= []).unshift(visit);
  const id = randomUUID();
  (state.log ||= []).unshift({ id, action: "phase", category: "action", playerId, player: player.name,
    item: `${player.name} visited Ranger`, summary: "Spent 1 Action at Ranger", type: "ranger-base-action",
    actionServiceSessionId: visitId, actionVisitId, series: state.series, gym: state.gym, phase: "action", timestamp: now,
    undoable: true, undoData: { actionType: "undoRangerVisit", playerId } });
  (game.undoFoundation ||= { decisions: [], requests: [], receipts: [] }).decisions.push({ id, type: "undoRangerVisit", playerId,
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
function ensureRentalPool(game,gym){
 if(gym.rentalPool?.length===3)return;
 const forms=require('./team-form-rules.js'),identity=require('./pokemon-identity.js'),state=game.state;
 const map=forms.buildTierMap({...require('./pokemon-balance-tiers.js'),overrides:state.pokemonTierOverrides||{},key:identity.getPokemonIndexKey,normalizeName:identity.normalizePokemonName,displayName:v=>String(v)});
 const tier=forms.tierIndex(forms.naturalTier(state.gym)),candidates=Object.values(map).filter(e=>forms.tierIndex(e.balanceTier)===tier).sort((a,b)=>a.displayName.localeCompare(b.displayName));
 let randomState=2166136261;for(const char of (game.id||'local')+':'+state.series+':'+state.gym+':ranger-rentals')randomState=Math.imul(randomState^char.charCodeAt(0),16777619)>>>0;
 for(let index=candidates.length-1;index>0;index--){randomState^=randomState<<13;randomState^=randomState>>>17;randomState^=randomState<<5;const selected=(randomState>>>0)%(index+1);[candidates[index],candidates[selected]]=[candidates[selected],candidates[index]];}
 if(candidates.length<3)throw Error('Ranger Rentals need three eligible species.');
 gym.rentalPool=candidates.slice(0,3).map((entry,index)=>({id:'rental-option-'+(index+1),name:entry.displayName,tier:entry.balanceTier}));
}
function initializeMissing(game,now){
 const s=game.state;if(!s||!(s.actionServiceSessions||[]).some(v=>v.locationId==='ranger-base'&&v.status==='active'&&v.series===s.series&&Number(v.gym)===Number(s.gym)))return false;
 const gym=timing.actionGymState(s);if(!gym||gym.rentalPool?.length===3)return false;
 ensureRentalPool(game,gym);game.version=Number(game.version||0)+1;game.updatedAt=now;return true;
}
module.exports={start,reason,reverse,ensureRentalPool,initializeMissing};
