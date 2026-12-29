"use strict";
const { randomUUID } = require("node:crypto");
const { isDeepStrictEqual: equal } = require("node:util");
const timing = require("./provisional-declaration-runtime.js");
function start(game, playerId, now, passId) {
  const state = game.state, gym = timing.actionGymState(state), decision = timing.actionDecisionContext(state);
  const cost = require('./modifier-action-rules').visitCost(state, playerId, 'pokemon-center');
  const vending = require('./temporary-vending-rules.js');
  if (vending.locationBlocked(state, playerId, 'pokemon-center')) throw Error('Pokémon Center is unavailable this Gym after Malfunctioning Upgrade.');
  const subsidy = require('./modifier-facilities').centerRules(state);
  if (timing.phaseFor(state) !== "action" || !gym?.turnOrderPlayerIds?.length || decision.operation
    || (!(state.testingTools?.freeMode || state.testingTools?.ignoreTurnOrder) && decision.currentPlayerId !== playerId) || timing.actionUsed(gym, playerId, state) + (passId ? 1 : Math.max(1, cost.actionCost)) > timing.actionAllowanceForLocation(state, playerId, 'pokemon-center')) throw Error("Pokémon Center requires your available Action turn.");
  if (state.pokemonCenterSessions?.some(v => v.playerId === playerId && v.series === state.series && Number(v.gym) === Number(state.gym) && v.status === "active")) throw Error("Finish the existing Pokémon Center visit first.");
  const accepted = timing.activeDestinationCommit(gym);
  if (!accepted || accepted.status !== timing.DESTINATION_STATES.ACCEPTED || accepted.playerId !== playerId
    || accepted.locationId !== "pokemon-center" || accepted.serviceId !== "pokemon-center-visit") throw Error("Reserve Pokémon Center before starting this visit.");
  if (timing.blockingActivity(state)) throw Error("Finish the current gameplay situation before starting this visit.");
  Object.assign(accepted, { releasedAt: accepted.releasedAt || "", releaseReason: accepted.releaseReason || "", completedAt: accepted.completedAt || "" });
  const beforeGym = structuredClone(gym);
  // Undo refunds the decision rather than leaving a stale reservation blocking play.
  beforeGym.destinationCommit = null;
  const player = state.players.find(p => p.id === playerId);

  const tracker = state.actionPhaseState.seriesTrackers?.[state.series]?.[playerId];
  const beforeTracker = structuredClone(tracker || null);
  const visitId = randomUUID(), actionVisitId = randomUUID(), operationId = `action-operation-${actionVisitId}`;
  const passChange=require('./facility-visit-pass').spend(game,player,'pokemon-center',passId,cost,visitId,now);
  const centerPlatinum = vending.upgradeActive(state, playerId, 'pokemon-center',cost.actionCost);
  const beforePlayer=structuredClone(player);
  const action = { id: actionVisitId, playerId, locationId: "pokemon-center", locationName: "Pokémon Center",
    serviceId: "pokemon-center-visit", serviceLabel: "Visit Pokémon Center", ...cost, series: state.series, gym: Number(state.gym),
    phase: "action", createdAt: now, placeholder: false, actionOperationId: operationId, actionOperationStatus: "resolving" };
  (gym.playerVisits[playerId] ||= []).push(action);
  timing.recordActionGrant(state,playerId,action,'pokemon-center');
  gym.actionOperations.push({ id: operationId, visitId: actionVisitId, playerId, actionNumber: accepted.actionNumber,
    locationId: action.locationId, locationName: action.locationName, serviceId: action.serviceId, committed: true, committedAt: now, status: "resolving",
    linkedFeatureType: "pokemon-center", linkedFeatureSessionId: visitId, linkedPendingSituationId: "", completedAt: "", completionReason: "" });
  gym.activeActionOperationId = operationId;
  accepted.status = timing.DESTINATION_STATES.RESOLVING; accepted.operationId = operationId;
  const fullService = require('./perk-runtime').has(state,playerId,'full-service');
  const visit = { id: visitId, actionVisitId, playerId, series: state.series, gym: Number(state.gym), locationId:'pokemon-center', status:'active', serverOwned:true,...(passId?{passAssignmentId:passId}:{}), createdAt:now,
    ...(vending.cityUpgrade(state,playerId,'pokemon-center')?{cityGrantId:vending.cityUpgrade(state,playerId,'pokemon-center').id}:{}),centerPlatinum, restorationCredit:centerPlatinum?4000:0, platinumImmunityUsed:false,
    fullService, centerSubsidy:subsidy.active,modifierInstanceId:subsidy.modifierId,freeTreatmentLimit:subsidy.freeTreatmentLimit,
    paidTreatmentPrice:subsidy.paidTreatmentPrice,freeTreatmentCount:0,freeTreatmentTypes:[], freeCurseCleanseUsed:false, centerCredit:Number(player.pokemonCenterCredit || 0), carePackageGranted:false,
    carePackageDiscountAvailable:false,carePackageDiscountUsed:false,restrictTreatmentUsed:false,restorationUsed:false,emergencyImmunityBought:false,
    services:[],tokenIds:[],tokenNames:[],ledgerEntryIds:[],restoredPokemonIds:[],restoredPokemonNames:[],removedStatuses:[],moneyChanges:[] };
  if (!Number.isFinite(visit.centerCredit) || visit.centerCredit < 0) throw Error('Invalid Center credit.');
  const level = careLevel(state, playerId, tracker);
  if (level) {
    const count = level === 3 ? 2 : 1;
    player.momentum = Number(player.momentum || 0) + count;
    const token = (name, tokenType, temporary=false) => ({id:randomUUID(),name,type:'TOKEN',tokenType,tier:'Reward',price:0,source:"Nurse Joy's Care Package",awardedAt:now,sourceActionVisitId:actionVisitId,
      ...(temporary ? {temporary:true,expiresAtSeries:state.series,expiresAtGym:Number(state.gym)} : {})});
    const rewards = Array.from({length:count},()=>token('Reroll Token','reroll'));
    if(level>=2) rewards.push({...token('Emergency Immunity Token','immunity',true),tokenDefinitionId:'immunity'});
    (player.inventory ||= []).unshift(...rewards);
    state.actionPhaseState.seriesTrackers ||= {};
    state.actionPhaseState.seriesTrackers[state.series] ||= {};
    const currentTracker = state.actionPhaseState.seriesTrackers[state.series][playerId] ||= {itemDiscountStacks:0,tmDiscountStacks:0,rangerCredits:0,rangerMilestones:[],rangerVisits:0,rangerEffects:[],pokemonCenterCarePackages:[]};
    (currentTracker.pokemonCenterCarePackages ||= []).push(Number(state.gym));
    visit.carePackageGranted=true;visit.carePackageLevel=level;visit.centerCredit += [0,2500,4000,6000][level];player.pokemonCenterCredit=visit.centerCredit;
    visit.tokenIds=rewards.map(t=>t.id);visit.tokenNames=rewards.map(t=>t.name);
    visit.services.push({type:'care-package',detail:'Care Package '+level+': +'+count+' Momentum, '+visit.tokenNames.join(', ')+', and $'+visit.centerCredit+' Center Credit.'});
  }
  (state.pokemonCenterSessions ||= []).unshift(visit);
  const id = randomUUID();
  (state.log ||= []).unshift({ id, action: "phase", category: "purchases", playerId, player: player.name,
    item: `${player.name} visited Pokémon Center`, summary: `Spent ${cost.actionCost} Action at Pokémon Center`, type: "pokemon-center-action",
    pokemonCenterSessionId: visitId, actionVisitId, series: state.series, gym: state.gym, phase: "action", timestamp: now,
    undoable: true, undoData: { actionType: "undoCenterVisit", playerId } });
  (game.undoFoundation ||= { decisions: [], requests: [], receipts: [] }).decisions.push({ id, type: "undoCenterVisit", playerId,
    series: state.series, gym: state.gym, phaseState: structuredClone(state.phaseState), status: "available", visitId,
    ...passChange,beforePlayer, afterPlayer:structuredClone(player), beforeTracker, afterTracker:structuredClone(state.actionPhaseState.seriesTrackers?.[state.series]?.[playerId] || null), beforeGym, afterGym: structuredClone(gym), afterVisit: structuredClone(visit) });
  require('./perk-franchise-owner').settle(state,game.undoFoundation.decisions.at(-1),action,now);
}
function reason(game, d) {
  const passReason=require('./facility-visit-pass').reason(game.state,d);if(passReason)return passReason;
  const gym = timing.actionGymState(game.state);
  return !equal(game.state.players.find(p=>p.id===d.playerId),d.afterPlayer)
    || !equal(game.state.actionPhaseState.seriesTrackers?.[d.series]?.[d.playerId] || null,d.afterTracker)
    || !equal(gym, d.afterGym)
    || !equal(game.state.pokemonCenterSessions?.find(v => v.id === d.visitId), d.afterVisit)
    ? "Undo later visit choices before refunding this Action." : "";
}
function reverse(game, d) {
  const gym = timing.actionGymState(game.state);
  for (const key of Object.keys(gym)) delete gym[key];
  Object.assign(gym, structuredClone(d.beforeGym));
  game.state.players[game.state.players.findIndex(p=>p.id===d.playerId)] = structuredClone(d.beforePlayer);
  require('./facility-visit-pass').reverse(game.state,d);
  const trackers=game.state.actionPhaseState.seriesTrackers?.[d.series];
  if(trackers){if(d.beforeTracker)trackers[d.playerId]=structuredClone(d.beforeTracker);else delete trackers[d.playerId];}
  game.state.pokemonCenterSessions = game.state.pokemonCenterSessions.filter(v => v.id !== d.visitId);
}
function careLevel(state, playerId, tracker) {
  if(tracker?.pokemonCenterCarePackages?.includes(Number(state.gym)))return 0;
  const regions=['Kanto','Johto','Hoenn','Sinnoh','Unova','Kalos','Alola','Galar','Paldea'];
  const index=(series,gym)=>regions.indexOf(series)<0 ? NaN : regions.indexOf(series)*9+Number(gym);
  const previous=state.gymResults?.find(r=>!r.undone && index(state.series,state.gym)-index(r.series,r.gym)===1);
  const placement=previous?.placements?.find(p=>p.playerId===playerId);
  if(!placement || !['0-4','1-3'].includes(placement.record || placement.wins+'-'+placement.losses))return 0;
  const ids=new Set((state.broughtTeamSnapshots || []).filter(s=>s.series===previous.series && Number(s.gym)===Number(previous.gym)).flatMap(s=>(s.players || []).filter(p=>p.playerId===playerId).flatMap(p=>(p.pokemon || p.entries || []).map(v=>v.rosterInstanceId))));
  const team=state.battleTeams?.[previous.series+':G'+Number(previous.gym)]?.[playerId];
  for(const slot of team?.lockedSlots || [])ids.add(slot.pokemonRecordId);
  const applications=new Set((state.lingeringStatuses || []).filter(s=>s.isCurse && s.status!=='undone' && s.series===previous.series && Number(s.gym)===Number(previous.gym) && (s.targetPokemonId ? ids.has(s.targetPokemonId) : s.targetPlayerId===playerId)).map(s=>s.sourceEffectId || s.id));
  return Math.min(3,applications.size);
}
module.exports = { start, reason, reverse, careLevel };
