"use strict";
const { isDeepStrictEqual: equal } = require("node:util");

function managedIds(game) {
  const ids = new Set([...Object.values(game.refereePassReceipts || {}), ...Object.values(game.refereeResolutionReceipts || {}),
    ...Object.values(game.refereeResponseResolutionReceipts || {}), ...Object.values(game.refereeResponseReceipts || {}), ...Object.values(game.refereeDeclarationReceipts || {})]
    .map(receipt => JSON.parse(receipt.identity)[0]));
  for (const record of game.state?.delayedEffects || []) if (require("./referee-teleport.js").verifiedRecord(game, record) && record.returnInteractionEventId) ids.add(record.returnInteractionEventId);
  for (const receipt of Object.values(game.refereeResolutionReceipts || {})) if (receipt.resolution?.forcedDeclarationId) ids.add(receipt.resolution.forcedDeclarationId);
  for (const id of Object.keys(game.rebrandOrigins || {})) ids.add(id);
  for (const roll of game.victoryRoad?.rolls || []) if (roll.hostileResponse?.activityId) ids.add(roll.hostileResponse.activityId);
  for(const session of Object.values(game.pandaemoniumBallots||{}))ids.add(session.id);
  return ids;
}
function ownsActivity(game, id) { return managedIds(game).has(id); }
function protectedView(game, state) {
  const ids = managedIds(game);
  const canonical = (game.state?.interactionEvents || []).filter(entry => ids.has(entry.id));
  const tokens = new Set([
    ...Object.values(game.refereeResolutionReceipts || {}).flatMap(receipt => receipt.resolution?.protectedInventoryIds || []),
    ...canonical.map(entry => entry.payload?.consumedTokenId),
    ...(game.state?.tokenConsumptions || []).filter(entry => ids.has(entry.linkedEventId)).map(entry => entry.tokenId),
    ...canonical.flatMap(entry => (entry.responses || []).flatMap(response => [response.temporaryCopyTokenId, response.restoredTokenId]))
  ].filter(Boolean));
  const statusIds = new Set(Object.values(game.refereeResolutionReceipts || {}).flatMap(receipt => [
    ...(receipt.resolution?.statusIds || []), ...(receipt.resolution?.protectedStatusIds || [])
  ]));
  const ruleKeys = new Set(Object.entries(game.state?.globalPokemonRules || {}).filter(([, rule]) => statusIds.has(rule.sourceStatusId)).map(([key]) => key));
  const rows = (key, predicate) => (state[key] || []).filter(predicate).sort((a, b) => String(a.id).localeCompare(String(b.id)));
  return {
    pandaemonium: Object.values(game.pandaemoniumBallots||{}).filter(s=>s.consequences).map(s=>({id:s.id,legality:require('./pandaemonium-consequences').legalityView(state,s.consequences.keys),pokemon:(state.pokemonRecords||[]).filter(p=>p.id===s.consequences.pokemonPatch?.pokemon.id),history:rows('banlistHistory',h=>h.sourceEffectId===s.id)})),
    rosterLoans:state.rosterLoans||[],
    purge: require('./referee-purge').protectedView(state),
    revenge: (()=>{const released=new Set(Object.values(game.refereeResolutionReceipts||{}).flatMap(r=>r.resolution?.resultData?.releasedPokemonIds||[]));return (state.pokemonRecords||[]).filter(p=>released.has(p.id)).map(p=>({id:p.id,trainerId:p.trainerId,status:p.status,rosterType:p.rosterType,releasedByEffectId:p.releasedByEffectId,releaseReason:p.releaseReason}));})(),
    clearSmog: require("./clear-smog-authority.js").view(game.state, state, ids),
    steals: require("./steal-authority.js").view(game.state, state, ids),
    wickedBlow: require("./wicked-blow-authority.js").view(game.state, state, ids),
    pending: ids.has(state.liveTable?.currentPendingEventId) ? state.liveTable.currentPendingEventId : "",
    timing: canonical.some(entry => entry.status === "open")
      ? { series: state.series, gym: state.gym, phaseState: state.phaseState, currentPhase: state.currentPhase } : null,
    activities: rows("interactionEvents", entry => ids.has(entry.id)),
    revisions: Object.entries(state.phaseState || {}).flatMap(([key, phase]) => (phase.battlePhase?.revisionWindows || [])
      .filter(window => ids.has(window.sourceEffectId)).map(window => ({ key, window }))),
    delayed: rows("delayedEffects", entry => ids.has(entry.parentEffect?.id) || entry.serverManaged),
    statuses: rows("lingeringStatuses", entry => statusIds.has(entry.id) || ids.has(entry.sourceEffectId)),
    rules: Object.fromEntries(Object.entries(state.globalPokemonRules || {}).filter(([key, rule]) => ruleKeys.has(key) || statusIds.has(rule.sourceStatusId))),
    history: rows("banlistHistory", entry => statusIds.has(entry.sourceStatusId)),
    consumptions: rows("tokenConsumptions", entry => ids.has(entry.linkedEventId)),
    activations: rows("tokenActivations", entry => ids.has(entry.eventId)),
    audit: rows("effectAuditRecords", entry => ids.has(entry.effectId)),
    operations: rows("effectOperations", entry => ids.has(entry.sourceEffectId)),
    pokemonBuffs: (state.pokemonRecords || []).flatMap(pokemon => (pokemon.effectBuffs || [])
      .filter(buff => ids.has(buff.sourceEventId) || ids.has(buff.sourceEffectId) || statusIds.has(buff.sourceStatusId))
      .map(buff => ({ pokemonId: pokemon.id, trainerId: pokemon.trainerId, buff })))
      .sort((a, b) => JSON.stringify([a.pokemonId, a.buff.id]).localeCompare(JSON.stringify([b.pokemonId, b.buff.id]))),
    log: rows("log", entry => ids.has(entry.linkedEventId)),
    inventories: (state.players || []).flatMap(player => (player.inventory || []).filter(item => tokens.has(item.id)).map(item => ({ playerId: player.id, item })))
  };
}
function snapshotConflict(game, incoming) {
  if(!equal(game.state?.rosterLoans||[],incoming.rosterLoans||[]))return 'Loan Shark provenance and returns require authoritative commands.';
  if((incoming.effectOperations||[]).some(op=>['revengePostPayout','purgePostPayout'].includes(op.operationType)&&!(game.state.effectOperations||[]).some(old=>equal(old,op))))return 'Revenge and Purge must resolve through authoritative server handling.';
  if (!managedIds(game).size) return "";
  const phase = require("./provisional-declaration-runtime.js").phaseFor(game.state);
  const nextPhase = require("./provisional-declaration-runtime.js").phaseFor(incoming);
  if ((game.state.delayedEffects || []).some(record => record.serverManaged && record.status === "pending"
    && record.dueAt?.series === game.state.series && Number(record.dueAt.gym) === Number(game.state.gym) && record.dueAt.phase === phase)
    && (incoming.series !== game.state.series || Number(incoming.gym) !== Number(game.state.gym) || nextPhase !== phase))
    return "A delayed declaration is due. Refresh and finish its return before advancing.";
  return equal(protectedView(game, game.state), protectedView(game, incoming)) ? ""
    : "Server-managed Referee progress must change through Referee or undo commands. Refresh before saving.";
}
module.exports = { ownsActivity, snapshotConflict };
