"use strict";
const { isDeepStrictEqual: equal } = require("node:util");
const contract = require("./token-effect-contract.js");
const ids = new Set(["class-change", "infestation", "reroll-token", "arena-trap","rebrand", "taunt", "payday", "embargo", "cold-wave", "restrict-token", "extra-ban-token", "unban-token", "substitute", "safeguard", "incinerate", "move-deleter",
  "inverse-candy", "devolve", "devolve-token", "knock-off", "knock-off-curse", "haze", "haze-curse", "iron-ball", "iron-ball-curse", "flame-orb", "flame-curse", "silencing", "silencing-curse", "imprison", "imprison-curse", "toxic-orb", "toxic-curse", "surging-strikes", "wicked-blow", "steal-token", "clear-smog", "rare-candy", "common-candy", "rage-candy-bar", "immunity", "counterspell", "brick-break", "teleport", "snatch", "smokescreen"]);
const statusTypes = new Set(["infestation", "arena-trap","curse-haze", "curse-silencing", "curse-imprison", "curse-toxic-orb", "curse-iron-ball", "curse-flame-orb", "payday", "embargo", "cold-wave-suppression", "restrict", "ban", "unban-protection", "substitute-attached", "ban-phase-protection", "safeguard",
  "global-move-restriction", "rage-candy-enhancement"]);
function definition(value) {
  const key = String(value || "").trim().toLowerCase();
  const current = require("./token-notion-catalog.js").entries.find(entry => entry.id === key || entry.name.toLowerCase() === key);
  const id = current?.id || contract.definitionFor(value)?.id || "";
  return id === "follow-me" ? "snatch" : id;
}
function tokenRecord(record = {}) {
  return [record.tokenDefinitionId, record.canonicalDefinitionId, record.canonicalId, record.sourceDefinitionId,
    record.sourceTokenName, record.tokenName, record.effectContractId, record.tokenId, record.name].some(value => ids.has(definition(value)));
}
function activity(record) {
  return Boolean(record && (tokenRecord(record.payload) || tokenRecord({ tokenId: record.sourceId })
    || (record.responses || []).some(tokenRecord)));
}
function hasAuthoritativeDeclaration(game, id) {
  const root = (game.state?.interactionEvents || []).find(entry => entry.id === id);
  if (!root) return false;
  if(root.sourceType==='victory-road-hostile'){
    try{require('./victory-road-hostile-response').verify(game,root);return true;}catch{return false;}
  }
  const receipt = game.refereeDeclarationReceipts?.[id];
  if (root.payload?.consumptionRecordId && receipt?.identity === JSON.stringify([id, root.payload.consumptionRecordId, root.actorPlayerId])) return true;
  return (game.state?.delayedEffects || []).some(record => record.returnInteractionEventId === id
    && require("./referee-teleport.js").verifiedRecord(game, record));
}
function view(state, baseline) {
  const activityIds = new Set([...(baseline.interactionEvents || []), ...(state.interactionEvents || [])].filter(activity).map(entry => entry.id));
  const statusIds = new Set([...(baseline.lingeringStatuses || []), ...(state.lingeringStatuses || [])]
    .filter(entry => statusTypes.has(entry.type) || tokenRecord(entry) || activityIds.has(entry.sourceEffectId)).map(entry => entry.id));
  const tokenIds = new Set([...(baseline.players || []), ...(state.players || [])].flatMap(player => (player.inventory || [])
    .filter(item => tokenRecord(item) || item.tokenRuntimeState).map(item => item.id)));
  const rows = (key, predicate) => (state[key] || []).filter(predicate).map(entry => structuredClone(entry)).sort((a,b) => String(a.id).localeCompare(String(b.id)));
  return {
    infestationChoices: rows("interactionEvents", entry => entry.sourceType === "infestation-choice"),
    infestationLedger: rows("moneyLedger", entry => entry.sourceType === "infestation"),
    activities: rows("interactionEvents", entry => activityIds.has(entry.id)),
    statuses: rows("lingeringStatuses", entry => statusIds.has(entry.id)).map(status => ({ ...status,
      payload: status.payload || {}, isCurse: Boolean(status.isCurse || String(status.type || "").startsWith("curse-")),
      phase: status.phase || "action", gym: Number(status.gym || 1) })),
    rules: state.globalPokemonRules || {},
    consumptions: rows("tokenConsumptions", entry => tokenRecord(entry) || activityIds.has(entry.linkedEventId)),
    activations: rows("tokenActivations", entry => tokenRecord(entry) || activityIds.has(entry.eventId)),
    operations: rows("effectOperations", entry => tokenRecord(entry) || activityIds.has(entry.sourceEffectId)),
    delayed: rows("delayedEffects", entry => activity(entry.parentEffect) || tokenRecord(entry)),
    buffs: (state.pokemonRecords || []).flatMap(pokemon => (pokemon.effectBuffs || [])
      .filter(buff => tokenRecord(buff) || statusIds.has(buff.sourceStatusId) || activityIds.has(buff.sourceEffectId) || activityIds.has(buff.sourceEventId))
      .map(buff => ({ pokemonId: pokemon.id, trainerId: pokemon.trainerId, buff }))).sort((a,b) => JSON.stringify(a).localeCompare(JSON.stringify(b))),
    inventory: (state.players || []).flatMap(player => (player.inventory || []).filter(item => tokenIds.has(item.id)).map(item => ({
      playerId: player.id, id: item.id, definitionId: definition(item.tokenDefinitionId || item.canonicalDefinitionId || item.canonicalId || item.name),
      type: String(item.type || "TOKEN").toUpperCase(),
      quantity: Number(item.quantity ?? 1), status: item.status || "", reserved: Boolean(item.reserved), consumed: Boolean(item.consumed),
      runtime: require("./token-inventory-runtime.js").itemRuntimeState(item)
    }))).sort((a,b) => String(a.id).localeCompare(String(b.id)))
  };
}
function snapshotConflict(game, incoming) {
  // Initial game import remains the existing host/bootstrap boundary. Once a
  // roster exists, even receipt-free legacy Token records are server-owned.
  if (!game.state?.players?.length) return "";
  const before = view(game.state, incoming), after = view(incoming, game.state);
  const changed = Object.keys(before).filter(key => !equal(before[key], after[key]));
  return !changed.length ? ""
    : `Token effects and inventory must change through server commands (${changed.join(", ")}). Legacy Token records cannot be edited by a shared snapshot.`;
}
module.exports = { activity, tokenRecord, snapshotConflict, hasAuthoritativeDeclaration };
