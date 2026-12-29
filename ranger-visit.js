"use strict";
const { randomUUID } = require("node:crypto");
const { isDeepStrictEqual: equal } = require("node:util");
const timing = require("./provisional-declaration-runtime.js");
function checkVisit(game, playerId, passId) {
  const state = game.state, gym = timing.actionGymState(state), decision = timing.actionDecisionContext(state);
  const rules=require('./modifier-action-rules');
  const closure=rules.closureReason(state,'ranger-base');
  if(closure)throw Error(closure);
  const cost = rules.visitCost(state, playerId, 'ranger-base');
  const vending=require('./temporary-vending-rules.js');
  if(vending.locationBlocked(state,playerId,'ranger-base'))throw Error('Ranger Base is unavailable this Gym after Malfunctioning Upgrade.');
  if (timing.phaseFor(state) !== "action" || !gym?.turnOrderPlayerIds?.length || decision.operation
    || (!(state.testingTools?.freeMode || state.testingTools?.ignoreTurnOrder) && decision.currentPlayerId !== playerId) || timing.actionUsed(gym, playerId, state) + (passId ? 1 : Math.max(1, cost.actionCost)) > timing.actionAllowanceForLocation(state, playerId, 'ranger-base')) throw Error("Ranger requires your available Action turn.");
  if (state.actionServiceSessions?.some(v => v.locationId === "ranger-base" && v.playerId === playerId && v.series === state.series && Number(v.gym) === Number(state.gym) && v.status === "active")) throw Error("Finish the existing Ranger visit first.");
  return {state,gym,cost,vending};
}
function reviewAuthority(game,playerId){
  try{
    const {state,gym,cost}=checkVisit(game,playerId);
    if(timing.activeDestinationCommit(gym)||timing.blockingActivity(state))
      return {status:'waiting',reason:'Finish the current decision first.'};
    if(!cost.rangerAuthority)return {status:'waiting',reason:'Another rule already covers this visit.'};
    return {status:'ready',reason:'Review Ranger Base for free. Starting the visit uses Ranger Authority.'};
  }catch(error){return {status:'waiting',reason:error.message};}
}
function start(game, playerId, now, passId) {
  const {state,gym,cost,vending}=checkVisit(game,playerId,passId);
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
  const passChange=require('./facility-visit-pass').spend(game,player,'ranger-base',passId,cost,visitId,now);
  const action = { id: actionVisitId, playerId, locationId: "ranger-base", locationName: "Ranger",
    serviceId: "ranger-base-visit", serviceLabel: "Visit Ranger", ...cost, series: state.series, gym: Number(state.gym),
    phase: "action", createdAt: now, placeholder: false, actionOperationId: operationId, actionOperationStatus: "resolving" };
  (gym.playerVisits[playerId] ||= []).push(action);
  timing.recordActionGrant(state,playerId,action,'ranger-base');
  gym.actionOperations.push({ id: operationId, visitId: actionVisitId, playerId, actionNumber: accepted.actionNumber,
    locationId: action.locationId, locationName: action.locationName, serviceId: action.serviceId, committed: true, committedAt: now, status: "resolving",
    linkedFeatureType: "action-service", linkedFeatureSessionId: visitId, linkedPendingSituationId: "", completedAt: "", completionReason: "" });
  gym.activeActionOperationId = operationId;
  accepted.status = timing.DESTINATION_STATES.RESOLVING; accepted.operationId = operationId;
  const visit = {id:visitId,actionVisitId,playerId,series:state.series,gym:Number(state.gym),locationId:'ranger-base',status:'active',createdAt:now,serverOwned:true,...(passId?{passAssignmentId:passId}:{}),
    ...(vending.cityUpgrade(state,playerId,'ranger-base')?{cityGrantId:vending.cityUpgrade(state,playerId,'ranger-base').id}:{}),
    purchases:[],results:[],permits:[],rangerContract:vending.upgradeActive(state,playerId,'ranger-base',cost.actionCost),rangerMobilization:mobilization.active,
    modifierInstanceId:mobilization.modifierId,freeFieldServiceUsed:false,battleReport:{status:'available-at-preview'}};
  (state.actionServiceSessions ||= []).unshift(visit);
  const id = randomUUID();
  (state.log ||= []).unshift({ id, action: "phase", category: "action", playerId, player: player.name,
    item: `${player.name} visited Ranger`, summary: cost.rangerAuthority ? 'Ranger Authority · Free Ranger Base visit' : `Spent ${cost.actionCost} Action at Ranger`, type: "ranger-base-action",
    actionServiceSessionId: visitId, actionVisitId, series: state.series, gym: state.gym, phase: "action", timestamp: now,
    undoable: true, undoData: { actionType: "undoRangerVisit", playerId } });
  (game.undoFoundation ||= { decisions: [], requests: [], receipts: [] }).decisions.push({ id, type: "undoRangerVisit", playerId,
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
function rentalCandidates(game){
 const forms=require('./team-form-rules.js'),identity=require('./pokemon-identity.js'),state=game.state;
 const map=forms.buildTierMap({...require('./pokemon-balance-tiers.js'),overrides:state.pokemonTierOverrides||{},key:identity.getPokemonIndexKey,normalizeName:identity.normalizePokemonName,displayName:v=>String(v)});
 const tier=forms.tierIndex(forms.gymNaturalTier(state)),candidates=Object.values(map).filter(e=>forms.tierIndex(e.balanceTier)===tier).sort((a,b)=>a.displayName.localeCompare(b.displayName));
 let randomState=2166136261;for(const char of (game.id||'local')+':'+state.series+':'+state.gym+':ranger-rentals')randomState=Math.imul(randomState^char.charCodeAt(0),16777619)>>>0;
 for(let index=candidates.length-1;index>0;index--){randomState^=randomState<<13;randomState^=randomState>>>17;randomState^=randomState<<5;const selected=(randomState>>>0)%(index+1);[candidates[index],candidates[selected]]=[candidates[selected],candidates[index]];}
 return candidates;
}
function savedRentalPool(game,gym){
 if(gym?.rentalPool?.length===3)return gym.rentalPool;
 const opening=game.rentalScoutOpening;
 if(opening?.gymKey===JSON.stringify([game.state.series,Number(game.state.gym)]) && opening.shared?.length===3){
   return opening.shared;
 }
}
function ensureRentalPool(game,gym,candidates){
 const saved=savedRentalPool(game,gym);
 if(saved){
   if(saved!==gym.rentalPool)gym.rentalPool=structuredClone(saved);
   return;
 }
 candidates ||= rentalCandidates(game);
 if(candidates.length<3)throw Error('Ranger Rentals need three eligible species.');
 gym.rentalPool=candidates.slice(0,3).map((entry,index)=>({id:'rental-option-'+(index+1),name:entry.displayName,tier:entry.balanceTier}));
}
function captureRentalScout(game){
 const state=game.state;
 if(!state?.players?.length || timing.phaseFor(state)!=='start')return;
 const gymKey=JSON.stringify([state.series,Number(state.gym)]);
 if(game.rentalScoutOpening?.gymKey===gymKey)return;
 const owners=state.players.filter(p=>require('./perk-runtime').has(state,p.id,'rental-scout'));
 const options=[];
 let sharedPool;
 if(owners.length){
   const gym={rentalPool:timing.actionGymState(state)?.rentalPool}, candidates=rentalCandidates(game);
   ensureRentalPool(game,gym,candidates);
   sharedPool=gym.rentalPool;
   const shared=new Set(gym.rentalPool.map(o=>o.name));
   const extra=candidates.filter(e=>!shared.has(e.displayName));
   for(const player of owners){
     if(!extra.length)break;
     const entry=extra[require('node:crypto').randomInt(extra.length)];
     options.push({playerId:player.id,id:'rental-scout-'+require('node:crypto').randomUUID(),name:entry.displayName,tier:entry.balanceTier});
   }
 }
 game.rentalScoutOpening={gymKey,options,shared:sharedPool};
}
function scoutOption(game,playerId){
 const opening=game.rentalScoutOpening;
 if(opening?.gymKey!==JSON.stringify([game.state.series,Number(game.state.gym)]))return null;
 return opening.options.find(o=>o.playerId===playerId)||null;
}
function initializeMissing(game,now){
 const s=game.state;if(!s||!(s.actionServiceSessions||[]).some(v=>v.locationId==='ranger-base'&&v.status==='active'&&v.series===s.series&&Number(v.gym)===Number(s.gym)))return false;
 const gym=timing.actionGymState(s);if(!gym||gym.rentalPool?.length===3)return false;
 ensureRentalPool(game,gym);game.version=Number(game.version||0)+1;game.updatedAt=now;return true;
}
module.exports={start,reviewAuthority,reason,reverse,savedRentalPool,ensureRentalPool,captureRentalScout,scoutOption,initializeMissing};
