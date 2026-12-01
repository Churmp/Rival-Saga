"use strict";
const { isDeepStrictEqual: equal } = require("node:util");
const clone = structuredClone;
const infestationUndo = require("./route-start-undo");
function linkedRerollRecords(state, decision) {
  return [...(state.v2?.actionPhaseBySeriesId?.[decision.series]?.actions || []),
    ...(state.v2?.routeEffectOperationsBySeriesId?.[decision.series] || [])].filter(row => row.resultId === decision.resultId && row.type !== "reroll-token");
}
function locate(state, decision) {
  const series = state.v2?.routeEncounterBySeriesId?.[decision.series];
  const route = series?.routes?.find(row => row.routeId === decision.routeId);
  const action = state.v2?.actionPhaseBySeriesId?.[decision.series]?.actions?.find(row => row.actionId === decision.actionId)
    || state.v2?.routeEffectOperationsBySeriesId?.[decision.series]?.find(row => row.operationId === decision.actionId);
  return { series, route, action, result: route?.encounterResults?.find(row => row.resultId === decision.resultId) };
}
function capture(before, after, entry) {
  const data = entry.undoData;
  const decision = { id: entry.id, type: "undoRouteAcquisition", playerId: data.playerId, series: after.state.series,
    gym: after.state.gym, phaseState: clone(after.state.phaseState), actionId: data.actionId,
    routeId: data.routeId, resultId: data.resultId, pokemonId: data.pokemonId, acquisitionId: data.acquisitionId, status: "available" };
  const previous = locate(before.state, decision), current = locate(after.state, decision);
  const pokemon = after.state.pokemonRecords?.find(row => row.id === decision.pokemonId);
  const previousPokemon=before.state.pokemonRecords?.find(row=>row.id===decision.pokemonId);
  const legacy=Boolean(previousPokemon&&data.legacyPokemonId===previousPokemon.id&&previousPokemon.trainerId===decision.playerId&&previousPokemon.rosterType==='Legacy'&&pokemon?.routeEncounterMetadata?.legacyPokemonId===previousPokemon.id);
  const acquisition = current.route?.finalizedAcquisitions?.find(row => row.acquisitionId === decision.acquisitionId);
  if (!previous.action || previous.action.playerId !== decision.playerId || previous.action.pokemonRecordId
    || previous.result?.status !== "unresolved" || !acquisition || !pokemon || pokemon.trainerId !== decision.playerId
    || before.state.series !== after.state.series || before.state.gym !== after.state.gym || !equal(before.state.phaseState, after.state.phaseState)
    || (previousPokemon && !legacy)
    || current.action?.pokemonRecordId !== pokemon.id || current.result?.finalizedAcquisitionId !== decision.acquisitionId
    || !equal(previous.result.revisions, current.result.revisions)) return null;
  const oldInventory = before.state.players.find(p => p.id === decision.playerId)?.inventory || [];
  const newInventory = after.state.players.find(p => p.id === decision.playerId)?.inventory || [];
  const expectedInventory = clone(oldInventory);
  const opportunity = previous.route?.pendingEncounterOpportunities?.find(o => o.opportunityId === previous.result.opportunityId);
  for (const outcome of pokemon.routeEncounterMetadata?.ballOutcomes || []) {
    if (outcome.status !== "refunded") continue;
    const token = opportunity?.encounterBalls?.find(d => d.tokenInventoryId === outcome.tokenInventoryId)?.consumedToken;
    if (!token) return null;
    if (!expectedInventory.some(t => t.id === token.id)) expectedInventory.push(clone(token));
  }
  if (!equal(expectedInventory, newInventory)) return null;
  const linked = state => [...(state.v2?.actionPhaseBySeriesId?.[decision.series]?.actions || []), ...(state.v2?.routeEffectOperationsBySeriesId?.[decision.series] || [])]
    .filter(row => row.resultId === decision.resultId && (row.actionId || row.operationId) !== decision.actionId
      && ["route-exploration", "extra-encounter-token", "master-ball-token"].includes(row.type));
  const relatedBefore = linked(before.state), relatedAfter = linked(after.state);
  const recoveryEntries=(after.state.moneyLedger||[]).filter(e=>e.sourceType==='encounter-ball-recovery'&&e.acquisitionId===decision.acquisitionId);
  const recovery=recoveryEntries.length?{before:Number(before.state.players.find(p=>p.id===decision.playerId).balance||0),after:Number(after.state.players.find(p=>p.id===decision.playerId).balance||0),entries:clone(recoveryEntries)}:null;
  if(recovery&&(recovery.entries.length!==1||recovery.after!==recovery.before+recovery.entries[0].amount))return null;
  return { ...decision, relatedBefore: clone(relatedBefore), relatedAfter: clone(relatedAfter), actionIdsAtCapture: (after.state.v2?.actionPhaseBySeriesId?.[decision.series]?.actions || []).map(row => row.actionId),
    ballRecovery:recovery,
    refundedInventory: !equal(before.state.players.find(p => p.id === decision.playerId)?.inventory, after.state.players.find(p => p.id === decision.playerId)?.inventory)
      ? { before: clone(before.state.players.find(p => p.id === decision.playerId).inventory || []), after: clone(after.state.players.find(p => p.id === decision.playerId).inventory || []) } : null,
    previousPokemon: legacy?clone(previousPokemon):null, addedPokemonLogIds:(after.state.pokemonLog||[]).filter(row=>row.pokemonId===decision.pokemonId&&!(before.state.pokemonLog||[]).some(old=>old.id===row.id)).map(row=>row.id),
    beforeAction: clone(previous.action), afterAction: clone(current.action), beforeResult: clone(previous.result),
    afterResult: clone(current.result), pokemon: clone(pokemon), acquisition: clone(acquisition) };
}
function captureReroll(before, after, entry) {
  const data = entry.undoData;
  const decision = { id: entry.id, type: "undoRouteReroll", playerId: data.playerId, series: after.state.series,
    gym: after.state.gym, phaseState: clone(after.state.phaseState), routeId: data.routeId, resultId: data.resultId, status: "available" };
  const previous = locate(before.state, decision), current = locate(after.state, decision);
  if (previous.result?.status !== "unresolved" || !["unresolved","lost"].includes(current.result?.status)
    || before.state.series !== after.state.series || before.state.gym !== after.state.gym || !equal(before.state.phaseState, after.state.phaseState)
    || current.result.playerId !== data.playerId || current.result.currentRevision !== previous.result.currentRevision + 1) return null;
  const oldPlayer = before.state.players.find(p => p.id === data.playerId), newPlayer = after.state.players.find(p => p.id === data.playerId);
  const oldOps = before.state.v2?.routeEffectOperationsBySeriesId?.[decision.series] || [];
  const newOps = after.state.v2?.routeEffectOperationsBySeriesId?.[decision.series] || [];
  const addedOperations = newOps.filter(op => !oldOps.some(old => old.operationId === op.operationId));
  if (!oldPlayer || !newPlayer || addedOperations.some(op => op.type !== "reroll-token" || op.playerId !== data.playerId || op.resultId !== data.resultId)
    || oldOps.some(op => !equal(current.result.status === "lost" && op.resultId === decision.resultId
      ? {...op,status:"settled",settlementStatus:"settled"} : op, newOps.find(row => row.operationId === op.operationId)))) return null;
  const expectedInventory = clone(oldPlayer.inventory || []);
  for (const op of addedOperations) {
    const index = expectedInventory.findIndex(token => token.id === op.tokenInventoryId && equal(token, op.consumedToken));
    if (index < 0) return null;
    expectedInventory.splice(index, 1);
  }
  if (!equal(expectedInventory, newPlayer.inventory || [])) return null;
  return { ...decision, beforeResult: clone(previous.result), afterResult: clone(current.result),
    postRollBefore: clone((before.postRollWindows || []).filter(row=>row.identity?.resultId===decision.resultId)),
    postRollAfter: clone((after.postRollWindows || []).filter(row=>row.identity?.resultId===decision.resultId)),
    infestationBefore: infestationUndo.infestationSnapshot(before,decision.playerId),
    infestationAfter: infestationUndo.infestationSnapshot(after,decision.playerId),
    linkedBefore: clone(linkedRerollRecords(before.state,decision)), linkedAfter: clone(linkedRerollRecords(after.state,decision)),
    beforeInventory: clone(oldPlayer.inventory || []), afterInventory: clone(newPlayer.inventory || []),
    addedOperations: clone(addedOperations) };
}
function rerollReason(game, decision) {
  if (decision.postRollAfter && !equal((game.postRollWindows || []).filter(row=>row.identity?.resultId===decision.resultId),decision.postRollAfter)) return "The post-roll decision changed after this reroll.";
  if (!equal(infestationUndo.infestationSnapshot(game,decision.playerId),decision.infestationAfter)) return "Undo later Infestation choices or resource changes first.";
  if (decision.linkedAfter && !equal(linkedRerollRecords(game.state,decision),decision.linkedAfter)) return "The Route settlement changed after this reroll.";
  const found = locate(game.state, decision);
  if (!equal(found.result, decision.afterResult)) return "The encounter changed after this reroll. Undo its later decisions first.";
  if (!equal(game.state.players.find(p => p.id === decision.playerId)?.inventory || [], decision.afterInventory)) return "Inventory changed after this reroll.";
  const operations = game.state.v2?.routeEffectOperationsBySeriesId?.[decision.series] || [];
  if (decision.addedOperations.some(op => !equal(op, operations.find(row => row.operationId === op.operationId)))) return "The reroll Token operation changed.";
  return "";
}
function reverseReroll(game, decision) {
  if(decision.postRollBefore)game.postRollWindows=(game.postRollWindows||[]).filter(row=>row.identity?.resultId!==decision.resultId).concat(clone(decision.postRollBefore));
  infestationUndo.restoreInfestation(game,decision.infestationBefore);
  for (const row of linkedRerollRecords(game.state,decision)) {
    const prior=decision.linkedBefore?.find(old=>(old.actionId||old.operationId)===(row.actionId||row.operationId));
    if(prior){Object.keys(row).forEach(key=>delete row[key]);Object.assign(row,clone(prior));}
  }
  const found = locate(game.state, decision), replacement = decision.afterResult.revisions.find(row => row.revisionNumber === decision.afterResult.currentRevision)
    || decision.afterResult.revisions.at(-1);
  Object.keys(found.result).forEach(key => delete found.result[key]);
  Object.assign(found.result, clone(decision.beforeResult));
  found.result.undoRerollReplay = [{ fromRevision: decision.beforeResult.currentRevision, replacement: clone(replacement) },
    ...(decision.afterResult.undoRerollReplay || []).filter(row => row.fromRevision !== decision.beforeResult.currentRevision)];
  game.state.players.find(p => p.id === decision.playerId).inventory = clone(decision.beforeInventory);
  const ids = new Set(decision.addedOperations.map(op => op.operationId));
  const ops = game.state.v2.routeEffectOperationsBySeriesId?.[decision.series];
  if (ops) game.state.v2.routeEffectOperationsBySeriesId[decision.series] = ops.filter(op => !ids.has(op.operationId));
  for (const [key, value] of Object.entries(game.state.v2.routeOperationRequests || {})) if (ids.has(value.operationId)) delete game.state.v2.routeOperationRequests[key];
  found.series.revision = Number(found.series.revision || 0) + 1;
}
function contains(value, id) {
  if (value === id) return true;
  if (!value || typeof value !== "object") return false;
  return Object.values(value).some(entry => contains(entry, id));
}
function reason(game, decision) {
  if(decision.ballRecovery&&(Number(game.state.players.find(p=>p.id===decision.playerId)?.balance)!==decision.ballRecovery.after||decision.ballRecovery.entries.some(e=>!equal(e,(game.state.moneyLedger||[]).find(row=>row.id===e.id)))))return 'Undo later balance or recovery ledger changes first.';
  const related = [...(game.state.v2?.actionPhaseBySeriesId?.[decision.series]?.actions || []), ...(game.state.v2?.routeEffectOperationsBySeriesId?.[decision.series] || [])];
  if ((decision.relatedAfter || []).some(record => !equal(record, related.find(row => (row.actionId || row.operationId) === (record.actionId || record.operationId))))) return "A linked Route Action changed after this acquisition.";
  const found = locate(game.state, decision);
  if (decision.refundedInventory && !equal(game.state.players.find(p => p.id === decision.playerId)?.inventory, decision.refundedInventory.after)) return "Inventory changed after the encounter's Ball refund.";
  if (!equal(found.action, decision.afterAction) || !equal(found.result, decision.afterResult)
    || !equal(found.route?.finalizedAcquisitions?.find(row => row.acquisitionId === decision.acquisitionId), decision.acquisition)) return "This encounter changed after acquisition.";
  if (!equal(game.state.pokemonRecords?.find(row => row.id === decision.pokemonId), decision.pokemon)) return "This Pokémon was modified, moved or removed after acquisition.";
  function currentContains(value){if(!value||typeof value!=='object')return false;if(value.series&&value.gym&&(value.series!==game.state.series||Number(value.gym)!==Number(game.state.gym)))return false;return value.pokemonRecordId===decision.pokemonId||value.rosterInstanceId===decision.pokemonId||Object.values(value).some(currentContains);}
  const gymKey=require('./private-gameplay-delivery.js').gymKey(game.state);
  if(decision.previousPokemon&&[game.state.teambuilder,game.state.battleTeams?.[gymKey],game.serverLockedTeams?.[gymKey]].some(currentContains))return 'Remove this Pokémon from current team builds before undoing its acquisition.';
  if (!decision.previousPokemon && (contains(game.state.teambuilder, decision.pokemonId) || contains(game.state.battleTeams, decision.pokemonId)
    || contains(game.state.previousBattleTeams, decision.pokemonId))) return "Remove this Pokémon from team builds before undoing its acquisition.";
  const actions = game.state.v2?.actionPhaseBySeriesId?.[decision.series]?.actions || [];
  const laterActions = decision.actionIdsAtCapture ? actions.filter(row => !decision.actionIdsAtCapture.includes(row.actionId))
    : actions.slice(actions.findIndex(row => row.actionId === decision.actionId) + 1);
  if (laterActions.some(row => Number(row.gym) === Number(decision.gym))) return "A later Route Action has started. Undo acquisition before continuing Route Actions.";
  return "";
}
function reverse(game, decision) {
  const state = game.state, found = locate(state, decision);
  const linked = [...(state.v2?.actionPhaseBySeriesId?.[decision.series]?.actions || []), ...(state.v2?.routeEffectOperationsBySeriesId?.[decision.series] || [])];
  for (const before of decision.relatedBefore || []) {
    const record = linked.find(row => (row.actionId || row.operationId) === (before.actionId || before.operationId));
    if (record) { Object.keys(record).forEach(key => delete record[key]); Object.assign(record, clone(before)); }
  }
  Object.keys(found.action).forEach(key => delete found.action[key]);
  Object.assign(found.action, clone(decision.beforeAction));
  Object.keys(found.result).forEach(key => delete found.result[key]);
  Object.assign(found.result, clone(decision.beforeResult));
  found.route.finalizedAcquisitions = found.route.finalizedAcquisitions.filter(row => row.acquisitionId !== decision.acquisitionId);
  if(decision.previousPokemon)state.pokemonRecords=state.pokemonRecords.map(row=>row.id===decision.pokemonId?clone(decision.previousPokemon):row);
  else state.pokemonRecords = state.pokemonRecords.filter(row => row.id !== decision.pokemonId);
  const player = state.players.find(row => row.id === decision.playerId);
  if (decision.refundedInventory) player.inventory = clone(decision.refundedInventory.before);
  if(decision.ballRecovery){player.balance=decision.ballRecovery.before;for(const entry of decision.ballRecovery.entries){const ledger=state.moneyLedger.find(row=>row.id===entry.id);ledger.undone=true;}}
  player.pokemonIds = state.pokemonRecords.filter(row=>row.trainerId===player.id&&!['Released','Removed'].includes(row.status)).map(row=>row.id);
  player.pokemon = state.pokemonRecords.filter(row => row.trainerId === player.id && !["Released", "Removed"].includes(row.status)).map(row => row.name);
  (state.pokemonLog || []).filter(row => row.pokemonId === decision.pokemonId && (!decision.previousPokemon || decision.addedPokemonLogIds?.includes(row.id))).forEach(row => { row.undone = true; });
  found.series.revision = Number(found.series.revision || 0) + 1;
  // Never rewind counters, residents, discovery, the Action spend, or RNG state.
}
module.exports = { capture, reason, reverse, captureReroll, rerollReason, reverseReroll };
