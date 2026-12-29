"use strict";
const { randomUUID } = require("node:crypto");
const engine = require("./versions/next-action-phase/implementation/route-encounter-engine.js");

// Called on the command's isolated snapshot after seat, version and phase checks.
function apply(state, routes, player, command, now) {
  const token = (player.inventory || []).find(row => row.id === command.tokenId);
  const key = value => String(value || "").toLowerCase().replace(/[^a-z0-9]/g, "");
  if (!token || ![token.canonicalId, token.canonicalDefinitionId, token.tokenDefinitionId, token.name, token.id].some(value => ["repel", "repeltoken"].includes(key(value)))) throw new Error("The exact Repel Token is unavailable.");
  const route = routes.routes.find(row => row.routeNumber === command.routeNumber);
  if (!route) throw new Error("Route not found.");
  const tier = command.battleTierId;
  const replay = route.undoRepelReplay?.[JSON.stringify([token.id, tier])];
  const suppressed = new Set((route.suppressions || []).filter(row => !["removed", "expired"].includes(row.status)&&(!row.context||(row.context.playerId===player.id&&row.context.gym===Number(state.gym)))).flatMap(row => row.residentIds));
  const eligible = route.residents.filter(row => row.battleTier?.id === tier && !suppressed.has(row.residentId));
  if (replay && (replay.length !== 5 || new Set(replay).size !== 5 || replay.some(id => !eligible.some(row => row.residentId === id)))) throw new Error("The saved Repel selection is no longer eligible. Restore its eligibility before repeating this use.");
  const source = { kind: "repel-token", playerId: player.id, tokenInventoryId: token.id };
  const resolved = engine.applyRouteRepel(routes, { routeNumber: command.routeNumber, battleTierId: tier, count: 5, seed: randomUUID(), source,context:{playerId:player.id,gym:Number(state.gym),phase:'action'} });
  if (replay) resolved.suppression.residentIds = [...replay];
  state.v2.routeEncounterBySeriesId[state.series] = resolved.state;
  const decisionId = randomUUID();
  if (!require('./modifier-token-holiday').retainDirect(state,player.id,token.id,'repel-token',decisionId)) {
    player.inventory = player.inventory.filter(row => row.id !== token.id);
  }
  const operationId = `v2-repel-${randomUUID()}`, suppression = resolved.suppression;
  state.v2.routeEffectOperationsBySeriesId ||= {};
  (state.v2.routeEffectOperationsBySeriesId[state.series] ||= []).push({ operationId, type: "repel-token", status: "resolved", playerId: player.id, seriesId: state.series,
    routeNumber: route.routeNumber, tokenInventoryId: token.id, consumedToken: structuredClone(token), suppressionId: suppression.suppressionId, battleTierId: tier,
    residentIds: [...suppression.residentIds], count: 5, source, createdAt: now, createdRevision: suppression.createdRevision,
    causalChain: { operationId, tokenInventoryId: token.id, suppressionId: suppression.suppressionId } });
  (state.log ||= []).unshift({ id: decisionId, action: "pokemon", category: "pokemon", type: "route-repel", playerId: player.id, player: player.name,
    item: `Applied Repel to Route ${route.routeNumber}`, series: state.series, gym: state.gym, phase: "action", timestamp: now, undoable: true, undone: false,
    undoData: { actionType: "undoRouteRepel", playerId: player.id, routeId: route.routeId, operationId } });
  return { routeNumber: route.routeNumber, suppressionId: suppression.suppressionId };
}
module.exports = { apply };
