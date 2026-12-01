"use strict";
const { isDeepStrictEqual: equal } = require("node:util");
const clone = structuredClone;
function parts(game, d) {
  const v2 = game.state.v2 || {};
  const statuses = (game.state.lingeringStatuses || []).filter(row => row.type === "infestation" && row.targetPlayerId === d.playerId);
  const ids = new Set(statuses.map(row => row.id));
  const owners = new Set(statuses.flatMap(row => [row.actorPlayerId, row.targetPlayerId]));
  return { routes: v2.routeEncounterBySeriesId?.[d.series], phase: v2.actionPhaseBySeriesId?.[d.series],
    effects: v2.routeEffectOperationsBySeriesId?.[d.series] || [], inventory: game.state.players.find(p => p.id === d.playerId)?.inventory || [],
    ...(statuses.length ? { infestation: { statuses,
      resources: game.state.players.filter(row => owners.has(row.id)).map(row => ({ id: row.id, inventory: row.inventory || [], balance: row.balance })),
      ledger: (game.state.moneyLedger || []).filter(row => row.sourceType === "infestation" && statuses.some(s => row.infestationPaymentId?.startsWith(`infestation:${s.id}:`))),
      choices: (game.state.interactionEvents || []).filter(row => row.sourceType === "infestation-choice" && ids.has(row.payload?.sourceStatusId))
    } } : {}) };
}
function comparable(routes) {
  const value = clone(routes); delete value.revision; delete value.counters;
  for (const route of value.routes || []) { delete route.publicDiscoveryResidentIds; route.finalizedAcquisitions ||= []; }
  return value;
}
function capture(before, after, entry) {
  const d = { ...entry.undoData, id: entry.id, type: "undoRouteStart", series: after.state.series, gym: after.state.gym,
    phaseState: clone(after.state.phaseState), status: "available" };
  const prior = parts(before, d), next = parts(after, d);
  const opportunity = next.routes?.routes.flatMap(r => r.pendingEncounterOpportunities).find(o => o.opportunityId === d.opportunityId);
  if (!prior.routes || !opportunity || opportunity.playerId !== d.playerId) return null;
  if (d.selectionKind === "master-ball") {
    const previous = prior.routes.routes.flatMap(r => r.pendingEncounterOpportunities).find(o => o.opportunityId === d.opportunityId);
    const result = next.routes.routes.flatMap(r => r.encounterResults).find(r => r.resultId === opportunity.consumedByResultId);
    if (previous?.status !== "pending" || opportunity.status !== "consumed" || result?.status !== "unresolved"
      || result.revisions?.length !== 1 || result.revisions[0].reason !== "master-ball-selection") return null;
  } else if (d.selectionKind === "random-start") {
    const result = next.routes.routes.flatMap(r => r.encounterResults).find(r => r.resultId === opportunity.consumedByResultId);
    if (opportunity.status !== "consumed" || !["unresolved", "lost"].includes(result?.status) || result.revisions?.length !== 1) return null;
  } else if (opportunity.status !== "pending") return null;
  return { ...d, before: clone(prior), after: clone(next) };
}
function reason(game, d) {
  const current = parts(game, d);
  if (!equal(current.infestation, d.after.infestation)) return "Undo later Infestation choices or resource changes first.";
  if ((d.after.routes.routes || []).some(route => (route.publicDiscoveryResidentIds || []).some(id =>
    !current.routes.routes.find(r=>r.routeId===route.routeId)?.publicDiscoveryResidentIds?.includes(id)))) return 'Previously revealed Route knowledge is missing.';
  if (!equal(comparable(current.routes), comparable(d.after.routes)) || !equal(current.phase, d.after.phase)
    || !equal(current.effects, d.after.effects) || !equal(current.inventory, d.after.inventory)) return "The Route decision changed or its encounter was revealed. Undo dependent decisions first.";
  return "";
}
function reverse(game, d, allowBallChanges = false) {
  if (allowBallChanges && d.replayKey && game.routeDrawReplay?.[d.replayKey]) game.routeDrawReplay[d.replayKey].allowBallChanges = true;
  const v2 = game.state.v2, current = parts(game, d);
  v2.routeEncounterBySeriesId[d.series] = { ...clone(d.before.routes), counters: clone(current.routes.counters), revision: Number(current.routes.revision || 0) + 1 };
  for (const route of v2.routeEncounterBySeriesId[d.series].routes) {
    const revealed = current.routes.routes.find(row => row.routeId === route.routeId);
    route.publicDiscoveryResidentIds = [...new Set([...(route.publicDiscoveryResidentIds || []), ...(revealed?.publicDiscoveryResidentIds || [])])].sort();
  }
  if (d.before.phase) (v2.actionPhaseBySeriesId ||= {})[d.series] = clone(d.before.phase);
  else if (v2.actionPhaseBySeriesId) delete v2.actionPhaseBySeriesId[d.series];
  (v2.routeEffectOperationsBySeriesId ||= {})[d.series] = clone(d.before.effects);
  game.state.players.find(p => p.id === d.playerId).inventory = clone(d.before.inventory);
  restoreInfestation(game,d.before.infestation);
}
function restoreInfestation(game,saved) {
  if (saved) {
    const ids = new Set(saved.statuses.map(row => row.id));
    game.state.lingeringStatuses = (game.state.lingeringStatuses || []).filter(row => !ids.has(row.id)).concat(clone(saved.statuses));
    for (const resource of saved.resources) {
      const owner = game.state.players.find(row => row.id === resource.id);
      owner.inventory = clone(resource.inventory);
      if (resource.balance === undefined) delete owner.balance; else owner.balance = resource.balance;
    }
    game.state.moneyLedger = (game.state.moneyLedger || []).filter(row => !(row.sourceType === "infestation"
      && saved.statuses.some(s => row.infestationPaymentId?.startsWith(`infestation:${s.id}:`)))).concat(clone(saved.ledger));
    game.state.interactionEvents = (game.state.interactionEvents || []).filter(row => !(row.sourceType === "infestation-choice"
      && ids.has(row.payload?.sourceStatusId))).concat(clone(saved.choices));
    if (game.state.liveTable?.currentPendingEventId && !game.state.interactionEvents.some(row => row.id === game.state.liveTable.currentPendingEventId)) {
      game.state.liveTable.currentPendingEventId = "";
    }
  }
}
function extendDraw(before, after, opportunityId) {
  const decision = (after.undoFoundation?.decisions || []).find(d => d.type === "undoRouteStart" && d.opportunityId === opportunityId && d.status === "available");
  if (!decision || reason(before, decision)) return;
  decision.after = clone(parts(after, decision));
  decision.selectionKind = "random-start";
}
function extendDeclaration(before, after, opportunityId) {
  const decision = (after.undoFoundation?.decisions || []).find(d => d.type === "undoRouteStart" && d.opportunityId === opportunityId && d.status === "available");
  if (decision && !reason(before, decision)) decision.after = clone(parts(after, decision));
}
module.exports = { capture, reason, reverse, extendDraw, extendDeclaration, restoreInfestation,
  infestationSnapshot: (game, playerId) => structuredClone(parts(game,{playerId}).infestation) };
