"use strict";
const { isDeepStrictEqual: equal } = require("node:util");
const clone = structuredClone;
function routeFor(game, decision) {
  return game.state.v2?.routeEncounterBySeriesId?.[decision.series]?.routes?.find(row => row.routeId === decision.routeId);
}
function capture(before, after, entry) {
  const data = entry.undoData;
  const decision = { id: entry.id, type: "undoRouteRepel", playerId: data.playerId, routeId: data.routeId,
    series: after.state.series, gym: after.state.gym, phaseState: clone(after.state.phaseState), status: "available" };
  if (before.state.series !== decision.series || before.state.gym !== decision.gym || !equal(before.state.phaseState, decision.phaseState)) return null;
  const prior = require('./route-repel-context')(before.state,before.state.v2.routeEncounterBySeriesId[decision.series]).routes.find(row=>row.routeId===decision.routeId), current = routeFor(after, decision);
  const operation = after.state.v2?.routeEffectOperationsBySeriesId?.[decision.series]?.find(row => row.operationId === data.operationId);
  const suppression = current?.suppressions?.find(row => row.suppressionId === operation?.suppressionId);
  if (!prior || !current || !operation || operation.type !== "repel-token" || operation.playerId !== decision.playerId
    || !suppression || !equal(suppression.residentIds, operation.residentIds)
    || prior.suppressions?.some(row => row.suppressionId === suppression.suppressionId)) return null;
  const withoutSuppression = clone(current);
  withoutSuppression.suppressions = withoutSuppression.suppressions.filter(row => row.suppressionId !== suppression.suppressionId);
  if (!equal(withoutSuppression, prior)) return null;
  const oldPlayer = before.state.players.find(row => row.id === decision.playerId);
  const newPlayer = after.state.players.find(row => row.id === decision.playerId);
  if (!oldPlayer || !newPlayer) return null;
  const expected = clone(oldPlayer.inventory || []);
  const index = expected.findIndex(token => token.id === operation.tokenInventoryId && equal(token, operation.consumedToken));
  if (index < 0) return null;
  if (!after.state.tokenHolidayUses?.some(row => row.decisionId === entry.id && row.tokenId === operation.tokenInventoryId)) expected.splice(index, 1);
  if (!equal(expected, newPlayer.inventory || [])) return null;
  return { ...decision, operation: clone(operation), afterRoute: clone(current),
    beforeInventory: clone(oldPlayer.inventory || []), afterInventory: clone(newPlayer.inventory || []) };
}
function reason(game, decision) {
  if (!equal(routeFor(game, decision), decision.afterRoute)) return "This Route changed after Repel. Its later decisions depend on the suppressed pool.";
  if (!equal(game.state.players.find(row => row.id === decision.playerId)?.inventory, decision.afterInventory)) return "Inventory changed after Repel.";
  const operation = game.state.v2?.routeEffectOperationsBySeriesId?.[decision.series]?.find(row => row.operationId === decision.operation.operationId);
  if (!equal(operation, decision.operation)) return "The Repel operation changed.";
  return "";
}
function reverse(game, decision) {
  const route = routeFor(game, decision), op = decision.operation;
  route.suppressions = route.suppressions.filter(row => row.suppressionId !== op.suppressionId);
  route.undoRepelReplay ||= {};
  route.undoRepelReplay[JSON.stringify([op.tokenInventoryId, op.battleTierId])] = [...op.residentIds];
  game.state.players.find(row => row.id === decision.playerId).inventory = clone(decision.beforeInventory);
  game.state.v2.routeEffectOperationsBySeriesId[decision.series] = game.state.v2.routeEffectOperationsBySeriesId[decision.series].filter(row => row.operationId !== op.operationId);
  for (const [key, value] of Object.entries(game.state.v2.routeOperationRequests || {})) {
    if (value.operationId === op.operationId) delete game.state.v2.routeOperationRequests[key];
  }
  game.state.v2.routeEncounterBySeriesId[decision.series].revision++;
}
module.exports = { capture, reason, reverse };
