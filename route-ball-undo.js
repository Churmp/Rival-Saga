"use strict";
const { isDeepStrictEqual: equal } = require("node:util");
function locate(game, d) {
  return game.state.v2?.routeEncounterBySeriesId?.[d.series]?.routes?.find(r => r.routeId === d.routeId)
    ?.pendingEncounterOpportunities?.find(o => o.opportunityId === d.opportunityId);
}
function capture(before, after, entry) {
  const d = { ...entry.undoData, id: entry.id, type: "undoEncounterBall", series: after.state.series,
    gym: after.state.gym, phaseState: structuredClone(after.state.phaseState), status: "available" };
  const prior = locate(before, d), next = locate(after, d);
  if (!prior || !next || prior.status !== "pending" || next.status !== "pending" || next.playerId !== d.playerId
    || before.state.series !== d.series || before.state.gym !== d.gym || !equal(before.state.phaseState, d.phaseState)) return null;
  const declaration = next.encounterBalls?.find(row => row.id === d.declarationId);
  if (!declaration || prior.encounterBalls?.some(row => row.id === declaration.id)) return null;
  const restored = structuredClone(next);
  restored.encounterBalls = restored.encounterBalls.filter(row => row.id !== declaration.id);
  if (!Object.hasOwn(prior, "encounterBalls")) delete restored.encounterBalls;
  if (!equal(restored, prior)) return null;
  const oldInventory = before.state.players.find(p => p.id === d.playerId)?.inventory;
  const newInventory = after.state.players.find(p => p.id === d.playerId)?.inventory;
  if(declaration.perkId==='beast-in-a-dream'){
    if(!equal(oldInventory,newInventory)||declaration.tokenInventoryId||declaration.consumedToken)return null;
    return {...d,perkId:declaration.perkId,beforeOpportunity:structuredClone(prior),afterOpportunity:structuredClone(next)};
  }
  if (!oldInventory || !newInventory) return null;
  const expected = structuredClone(oldInventory), index = expected.findIndex(t => t.id === declaration.tokenInventoryId && equal(t, declaration.consumedToken));
  if (index < 0) return null;
  expected.splice(index, 1);
  if (!equal(expected, newInventory)) return null;
  return { ...d, beforeOpportunity: structuredClone(prior), afterOpportunity: structuredClone(next),
    beforeInventory: structuredClone(oldInventory), afterInventory: structuredClone(newInventory) };
}
function reason(game, d) {
  const opportunity = locate(game, d);
  if (opportunity?.status !== "pending" || !equal(opportunity, d.afterOpportunity)) return "The encounter changed or was revealed. Its Ball choice cannot be changed after seeing the Pokémon.";
  if (!d.perkId && !equal(game.state.players.find(p => p.id === d.playerId)?.inventory, d.afterInventory)) return "Inventory changed after the Ball declaration.";
  return "";
}
function reverse(game, d) {
  const opportunity = locate(game, d);
  Object.keys(opportunity).forEach(key => delete opportunity[key]);
  Object.assign(opportunity, structuredClone(d.beforeOpportunity));
  if(!d.perkId)game.state.players.find(p => p.id === d.playerId).inventory = structuredClone(d.beforeInventory);
  game.state.v2.routeEncounterBySeriesId[d.series].revision++;
}
module.exports = { capture, reason, reverse };
