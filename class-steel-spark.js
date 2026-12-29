'use strict';
const timing = require('./provisional-declaration-runtime');
const engine = require('./versions/next-action-phase/implementation/route-encounter-engine');
const {randomUUID} = require('node:crypto');

function award(state, playerId) {
  return state.rosterAcquisitions?.find(row => row.steelSpark && row.playerId === playerId &&
    row.series === state.series && row.gym === Number(state.gym) && row.phase === timing.phaseFor(state));
}

function operation(state, playerId) {
  const row = award(state, playerId);
  return row && state.v2?.routeEffectOperationsBySeriesId?.[state.series]?.find(op =>
    op.type === 'steel-spark' && op.playerId === playerId && op.sparkId === row.steelSpark.id);
}

function view(game, playerId, checkingBoundary = false) {
  const state = game.state, row = award(state, playerId);
  if (!row) return null;
  const root = operation(state, playerId);
  const op = root && (require('./class-collector-wheel').pending(state,root.operationId)||require('./perk-family-reunion').pending(state,root.operationId)||root);
  const series = state.v2?.routeEncounterBySeriesId?.[state.series];
  if (op) {
    const result = series?.routes.find(r => r.routeId === op.routeId)?.encounterResults.find(r => r.resultId === op.resultId);
    if (result && ['lost','acquired'].includes(result.status) && result.webHarvest?.status !== 'pending') return null;
    return {playerId,status:'encounter',operationId:op.operationId||op.actionId,opportunityId:op.opportunityId,routeNumber:op.routeNumber};
  }
  if (require('./modifier-action-rules').closureReason(state,'routes')) return null;
  const routes = require('./victory-road-migration').routes(state,playerId).map(r => ({routeNumber:r.routeNumber}));
  if (!routes.length) return null;
  if (checkingBoundary) return {playerId,status:'pending'};
  const grant = game.victoryRoad?.grants?.find(g => g.id === row.decisionId);
  const roll = grant && game.victoryRoad.rolls?.find(r => r.id === grant.rollId);
  if (roll && roll.stage !== 'completed') return null;
  if (Object.values(game.victoryRoad?.migrationRecords || {}).some(record =>
    record.playerId === playerId && record.status === 'encounter' && record.series === state.series && record.gym === row.gym)) return null;
  if (row.phase==='action' && timing.actionDecisionContext(state).operation?.playerId===playerId) return null;
  if (state.interactionEvents?.some(require('./interaction-situation-lifecycle').isBlocking) ||
      game.postRollWindows?.some(w => !['accepted','lost','cancelled','undone'].includes(w.status)) ||
      series?.routes.some(r => r.pendingEncounterOpportunities.some(o => o.playerId === playerId && o.status === 'pending') ||
        r.encounterResults.some(result => result.playerId === playerId && (result.status === 'unresolved'||result.webHarvest?.status === 'pending')))) return null;
  return {playerId,status:'choose-route',routes};
}

function start(game, player, routeNumber, now) {
  const state = game.state, playerId = player.id, choice = view(game,playerId);
  if (!choice?.routes?.some(r => r.routeNumber === routeNumber)) throw Error('Choose an available Steel Spark Route after finishing the current reward.');
  const sparkId = award(state,playerId).steelSpark.id;
  const routes = state.v2.routeEncounterBySeriesId[state.series];
  const route = routes.routes.find(r => r.routeNumber === routeNumber);
  const {routeId} = route;
  const regionalVisitors = require('./modifier-route-acquisition').regionalVisitors(game,routeId);
  const injected = require('./modifier-route-injection').residents(state,playerId);
  const drafted = require('./modifier-type-draft').residents(game,playerId,route,[...injected,...regionalVisitors]);
  const actionId = 'steel-spark:'+randomUUID();
  const created = engine.createRouteEncounterOpportunity(routes,{routeId,playerId,kind:'steel-spark',regionalVisitors,
    injectedResidents:[...injected,...drafted],source:{kind:'steel-spark',operationId:actionId}});
  const opportunityId = created.opportunity.opportunityId;
  state.v2.routeEncounterBySeriesId[state.series] = created.state;
  const effects = state.v2.routeEffectOperationsBySeriesId ||= {};
  (effects[state.series] ||= []).push({type:'steel-spark',sparkId,operationId:actionId,actionId,playerId,
    seriesId:state.series,gym:Number(state.gym),routeId,routeNumber,opportunityId,status:'committed',
    settlementStatus:'pending-encounter',resultId:'',acquisitionId:'',pokemonRecordId:''});
  (state.log ||= []).unshift({id:randomUUID(),action:'pokemon',category:'pokemon',type:'steel-spark',playerId,player:player.name,
    series:state.series,gym:state.gym,phase:timing.phaseFor(state),timestamp:now,item:'Steel Spark · Route '+routeNumber});
  return {actionId,opportunityId,routeNumber,resultId:''};
}
module.exports = {operation,view,start};
