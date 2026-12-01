"use strict";
const runtime = require("./infestation-runtime");
const engine = require("./versions/next-action-phase/implementation/route-encounter-engine");

function draw(state, routes, options, now) {
  const matches = routes.routes.flatMap(route => route.pendingEncounterOpportunities
    .filter(op => op.opportunityId === options.opportunityId).map(opportunity => ({ route, opportunity })));
  if (matches.length !== 1 || matches[0].opportunity.status !== "pending") throw Error("Choose one pending Route opportunity.");
  const { route, opportunity } = matches[0];
  if (!runtime.active(state, opportunity.playerId).length) return engine.drawRouteEncounter(routes, options);
  const residents = engine.getEligibleRouteResidents(routes, { routeId: route.routeId,
    opportunityId: opportunity.opportunityId, playerId: opportunity.playerId, ownedPokemon: options.ownedPokemon });
  const selection = runtime.draw(state, opportunity.playerId, residents, options.seed);
  if (selection.kind === "resident") return engine.drawRouteEncounter(routes, { ...options, residentId: selection.id });
  const next = structuredClone(routes), target = next.routes.find(row => row.routeId === route.routeId);
  const op = target.pendingEncounterOpportunities.find(row => row.opportunityId === opportunity.opportunityId);
  next.counters ||= {}; next.counters.result = Number(next.counters.result || 0) + 1;
  const resultId = `infestation-result:${op.opportunityId}`;
  if (next.routes.some(row => row.encounterResults.some(result => result.resultId === resultId))) throw Error("Infestation result already exists.");
  const result = { resultId, playerId: op.playerId, routeId: route.routeId, routeNumber: route.routeNumber,
    opportunityId: op.opportunityId, status: "lost", currentRevision: 1, finalizedAcquisitionId: "",
    infestationStatusId: selection.id, revisions: [{ revisionNumber: 1, kind: "infestation",
      displayName: "Infestation", reason: "infestation", hazardId: selection.id, theftCategory: selection.category }], publicDiscoveryEvents: [] };
  op.status = "consumed"; op.consumedByResultId = resultId;
  target.encounterResults.push(result); next.revision = Number(next.revision || 0) + 1;
  settleHazard(state, selection, op.playerId, resultId, now);
  return { state: next, result };
}
function settleHazard(state, selection, playerId, resultId, now) {
  runtime.trigger(state, { statusId: selection.id, playerId, resultId, category: selection.category }, now);
  const status = state.lingeringStatuses.find(row => row.id === selection.id);
  if (selection.category === "money" || status.actorPlayerId === status.targetPlayerId
    || !runtime.eligibleResources(state, status.targetPlayerId, selection.category).length) {
    runtime.settle(state, { statusId: status.id, resultId, playerId: status.actorPlayerId }, now);
  }
  if (status.trigger.status === "pending") {
    const id = `infestation-choice:${status.id}`;
    const activity = { id, sourceType: "infestation-choice", actorPlayerId: status.actorPlayerId,
      targetPlayerId: status.targetPlayerId, status: "open", title: "Choose the stolen resource",
      series: state.series, gym: state.gym, phase: "action", createdAt: now, updatedAt: now,
      eligiblePlayerIds: [], responses: [], transactions: [], promptPriority: {}, promptResolutions: {}, payload: { requiredChoice: true, responsesAllowed: false,
        sourceStatusId: status.id, resultId, category: selection.category,
        requiredChoiceText: "Choose one resource to steal." },
      situation: { status: "awaitingRequiredChoice", actingPlayerId: status.actorPlayerId,
        mutationState: "notStarted", requiredAction: "Choose one resource to steal." } };
    (state.interactionEvents ||= []).unshift(activity);
    (state.liveTable ||= {}).currentPendingEventId = id;
  }
}
function reroll(state, routes, options, now) {
  const matches = routes.routes.flatMap(route => route.encounterResults.filter(row => row.resultId === options.resultId)
    .map(result => ({route,result})));
  if (matches.length !== 1 || matches[0].result.status !== "unresolved") throw Error("Choose one unresolved Route result.");
  const {route,result} = matches[0], current = result.revisions.find(row => row.revisionNumber === result.currentRevision);
  if (options.requireDuplicate && !engine.isPersonalDuplicateEncounterResult(routes,options)) throw Error("Result is not a personal duplicate.");
  const hazards = runtime.active(state,result.playerId);
  if (options.residentId || (!hazards.length && !options.hazardReplay)) return engine.rerollRouteEncounterResult(routes,options);
  const residents = engine.getEligibleRouteResidents(routes,{routeId:route.routeId,opportunityId:result.opportunityId,
    playerId:result.playerId,ownedPokemon:options.ownedPokemon,excludeResidentIds:[current.residentId]});
  const selection = options.hazardReplay ? {kind:"infestation",id:options.hazardReplay.hazardId,category:options.hazardReplay.theftCategory}
    : runtime.draw(state,result.playerId,residents,options.seed);
  if (selection.kind === "resident") return engine.rerollRouteEncounterResult(routes,{...options,residentId:selection.id});
  if (!hazards.some(row=>row.id===selection.id)) throw Error("Restore the original Infestation before replaying this result.");
  const next=structuredClone(routes), changed=next.routes.find(row=>row.routeId===route.routeId).encounterResults.find(row=>row.resultId===result.resultId);
  changed.currentRevision++;
  changed.status="lost";changed.infestationStatusId=selection.id;
  changed.revisions.push({revisionNumber:changed.currentRevision,kind:"infestation",displayName:"Infestation",reason:"infestation",
    hazardId:selection.id,theftCategory:selection.category});
  next.revision=Number(next.revision||0)+1;
  settleHazard(state,selection,result.playerId,result.resultId,now);
  for(const record of [...(state.v2?.actionPhaseBySeriesId?.[state.series]?.actions||[]),...(state.v2?.routeEffectOperationsBySeriesId?.[state.series]||[])]) {
    if(record.resultId===result.resultId)Object.assign(record,{status:"settled",settlementStatus:"settled"});
  }
  return {state:next,result:changed};
}
function forkState(state) {
  const series=state.series;
  return {...state,players:state.players.map(row=>({...row,inventory:[...(row.inventory||[])]})),
    lingeringStatuses:(state.lingeringStatuses||[]).map(row=>row.type==='infestation'?structuredClone(row):row),
    interactionEvents:[...(state.interactionEvents||[])],moneyLedger:[...(state.moneyLedger||[])],liveTable:{...state.liveTable},
    v2:{...state.v2,actionPhaseBySeriesId:{...state.v2?.actionPhaseBySeriesId,
      ...(state.v2?.actionPhaseBySeriesId?.[series]?{[series]:{...state.v2.actionPhaseBySeriesId[series],actions:state.v2.actionPhaseBySeriesId[series].actions.map(row=>({...row}))}}:{})},
      routeEffectOperationsBySeriesId:{...state.v2?.routeEffectOperationsBySeriesId,
        [series]:(state.v2?.routeEffectOperationsBySeriesId?.[series]||[]).map(row=>({...row}))}}};
}
module.exports = { draw, reroll, forkState };
