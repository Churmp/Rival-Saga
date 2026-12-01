"use strict";
const { randomUUID } = require("node:crypto");
const { isDeepStrictEqual: equal } = require("node:util");
const authority = require("./room-authority.js");
const engine = require("./versions/next-action-phase/implementation/route-encounter-engine.js");
const fail = (status, error) => ({ ok: false, status, error });

function execute(game, userId, command, now) {
  if (!userId) return fail(401, "Sign in to reroll an encounter.");
  if (!authority.controlledTrainerIds(game, userId).includes(command.playerId)) return fail(403, "Only the Trainer's account can reroll this encounter.");
  const allowed = new Set(["command", "playerId", "actionId", "tokenId", "requestId", "expectedVersion", "clientId"]);
  if (Object.keys(command).some(key => !allowed.has(key)) || !["duplicate-reroll", "token-reroll"].includes(command.command)
    || ![command.playerId, command.actionId, command.requestId].every(value => typeof value === "string" && value.length > 0 && value.length <= 160)
    || (command.command === "token-reroll" && typeof command.tokenId !== "string")) return fail(400, "Invalid Route reroll command.");
  const fingerprint = JSON.stringify([command.command, command.playerId, command.actionId, command.tokenId || ""]);
  const receipt = game.routeRollReceipts?.find(row => row.id === command.requestId && row.userId === userId);
  if (receipt) return receipt.fingerprint === fingerprint ? { ok: true, duplicate: true, game } : fail(409, "Request ID already used.");
  if (!Number.isInteger(command.expectedVersion) || command.expectedVersion !== game.version) return fail(409, "The game changed. Refresh before rerolling.");
  if(command.command==='duplicate-reroll')return fail(409,'Free duplicate rerolls have been replaced by active-roster exclusion.');
  const state = game.state, series = state.series;
  if (command.command === "token-reroll" && require("./token-control-effects.js").playerHasEmbargo(state, command.playerId)) return fail(409, "Embargo prevents all Token use until Gym End.");
  if ((state.phaseState?.[`${series}:G${Number(state.gym)}`]?.currentPhase || state.currentPhase) !== "action") return fail(409, "Routes are only available during the Action Phase.");
  const record = [...(state.v2?.actionPhaseBySeriesId?.[series]?.actions || []), ...(state.v2?.routeEffectOperationsBySeriesId?.[series] || [])]
    .find(row => (row.actionId || row.operationId) === command.actionId);
  if (!record || record.playerId !== command.playerId || (record.gym != null && Number(record.gym) !== Number(state.gym))) return fail(409, "This Route encounter does not belong to this Trainer and Gym.");
  const routes = state.v2?.routeEncounterBySeriesId?.[series];
  const route = routes?.routes?.find(row => row.encounterResults?.some(result => result.resultId === record.resultId));
  const result = route?.encounterResults.find(row => row.resultId === record.resultId);
  if (!result || result.playerId !== command.playerId || result.status !== "unresolved") return fail(409, "Choose your unresolved Route encounter.");
  const player = state.players.find(row => row.id === command.playerId);
  const token = command.command === "token-reroll" ? player?.inventory?.find(row => row.id === command.tokenId) : null;
  const key = value => String(value || "").toLowerCase().replace(/[^a-z0-9]/g, "");
  if (command.command === "token-reroll" && (!token || ![token.canonicalId, token.canonicalDefinitionId, token.tokenDefinitionId, token.name, token.id].some(value => ["reroll", "rerolltoken"].includes(key(value))))) return fail(409, "The exact Reroll Token is unavailable.");
  if ((state.interactionEvents || []).some(require('./interaction-situation-lifecycle').isBlocking)) return fail(409, "Finish the pending interaction first.");
  if (token) {
    try {
      const next = require('./referee-route-reroll').declare(game, command, token, now);
      (next.routeRollReceipts ||= []).push({ id: command.requestId, userId, fingerprint, activityId: next.state.liveTable.currentPendingEventId });
      next.version++; next.updatedAt = now;
      return { ok: true, game: next };
    } catch (error) { return fail(409, error.message); }
  }
  const source = { kind: token ? "reroll-token" : "free-duplicate-reroll", reason: token ? "reroll-token" : "personal-duplicate-reroll", tokenInventoryId: token?.id || "" };
  const replay = result.undoRerollReplay?.find(row => row.fromRevision === result.currentRevision);
  const ownedPokemon = (state.pokemonRecords || []).filter(row => row.trainerId === command.playerId).flatMap(row =>
    [row, ...(!["Released", "Removed"].includes(row.status) && !["Released", "Removed"].includes(row.rosterType)
      ? [row.acquiredSpeciesId, row.rosterSpeciesId, row.baseSpecies, row.currentSpecies].filter(Boolean) : [])]);
  const next = structuredClone(game), s = next.state;
  let rolled;
  try {
    rolled = require('./infestation-route').reroll(s,require('./route-repel-context')(state,routes), { resultId: result.resultId, ownedPokemon, requireDuplicate: !token,
      source, reason: source.reason, seed: randomUUID(), ...(replay ? (replay.replacement.kind === "infestation" ? {hazardReplay:replay.replacement} : { residentId: replay.replacement.residentId }) : {}) }, now);
  } catch (error) { return fail(409, error.message); }
  s.v2.routeEncounterBySeriesId[series] = rolled.state;
  if (replay) rolled.result.undoRerollReplay = rolled.result.undoRerollReplay.filter(row => row.fromRevision !== result.currentRevision);
  const window = next.postRollWindows?.find(w => w.source.kind === 'route' && w.source.actionId === command.actionId);
  if (window) { window.revision = rolled.result.currentRevision; if(rolled.result.status === "lost")window.status="lost"; }
  rolled.result.lastRerollSource = { kind: source.kind, playerId: player.id, tokenInventoryId: token?.id || "", createdAt: now };
  if (token) {
    s.players.find(row => row.id === player.id).inventory = player.inventory.filter(row => row.id !== token.id);
    const operationId = `v2-reroll-token-${randomUUID()}`;
    s.v2.routeEffectOperationsBySeriesId ||= {};
    (s.v2.routeEffectOperationsBySeriesId[series] ||= []).push({ operationId, type: "reroll-token", status: "resolved", playerId: player.id,
      seriesId: series, gym: s.gym, routeNumber: route.routeNumber, resultId: result.resultId, tokenInventoryId: token.id, consumedToken: structuredClone(token),
      causalChain: { operationId, tokenInventoryId: token.id, resultId: result.resultId, revisionNumber: rolled.result.currentRevision } });
  }
  (s.log ||= []).unshift({ id: randomUUID(), action: "pokemon", category: "pokemon", type: "route-reroll", playerId: player.id, player: player.name,
    item: `Rerolled a Route ${route.routeNumber} encounter`, series, gym: s.gym, phase: "action", timestamp: now, undoable: true, undone: false,
    undoData: { actionType: "undoRouteReroll", playerId: player.id, routeId: route.routeId, resultId: result.resultId } });
  require("./undo-commands.js").capture(game, next);
  (next.routeRollReceipts ||= []).push({ id: command.requestId, userId, fingerprint });
  next.version++; next.updatedAt = now;
  return { ok: true, game: next };
}

// Roll history and acquisition settlement change only through authoritative commands.
function snapshotConflict(game, incoming) {
  if (!authority.linked(game)) return "";
  for (const [series, routes] of Object.entries(game.state?.v2?.routeEncounterBySeriesId || {})) {
    for (const route of routes.routes || []) for (const result of route.encounterResults || []) {
      const candidate = incoming.v2?.routeEncounterBySeriesId?.[series]?.routes?.find(row => row.routeId === route.routeId)?.encounterResults?.find(row => row.resultId === result.resultId);
      if (!candidate || ["playerId", "routeId", "routeNumber", "opportunityId", "currentRevision", "revisions", "undoRerollReplay", "lastRerollSource", "selectionVisibility", "status", "finalizedAcquisitionId"].some(key => !equal(result[key], candidate[key]))) return "Route roll history is server-owned. Refresh and use the Route controls.";
    }
  }
  return "";
}
module.exports = { execute, snapshotConflict };
