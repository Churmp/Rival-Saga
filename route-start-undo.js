"use strict";
const { isDeepStrictEqual: equal } = require("node:util");
const clone = structuredClone;
// Only bind a changed counter to the Route that triggered the hazard.
function infestationInfamy(before,after,playerId){
  if(before.classStateByPlayerId===after.classStateByPlayerId&&before.doubleMajor===after.doubleMajor)return [];
  const changes=[];
  for(const status of after.lingeringStatuses||[]){
    if(status.type!=='infestation'||status.targetPlayerId!==playerId||!status.trigger||
      !before.lingeringStatuses?.some(s=>s.id===status.id&&s.status==='active'))continue;
    const id=status.actorPlayerId;
    const source=s=>require('./class-ability-source').sourcesForPlayer(s,id).find(row=>row.className==='Rival');
    const prior=source(before),next=source(after);
    if(prior?.record&&next?.record&&prior.instanceId===next.instanceId&&prior.kind===next.kind&&!equal(prior.record.infamy,next.record.infamy)){
      changes.push(clone({id,kind:prior.kind,instanceId:prior.instanceId,before:prior.record.infamy,after:next.record.infamy}));
    }
  }
  return changes;
}
function parts(game, d) {
  const v2 = game.state.v2 || {};
  const statuses = (game.state.lingeringStatuses || []).filter(row => row.type === "infestation" && row.targetPlayerId === d.playerId);
  const ids = new Set(statuses.map(row => row.id));
  const owners = new Set(statuses.flatMap(row => [row.actorPlayerId, row.targetPlayerId]));
  return { routes: v2.routeEncounterBySeriesId?.[d.series], phase: v2.actionPhaseBySeriesId?.[d.series],
    effects: v2.routeEffectOperationsBySeriesId?.[d.series] || [], inventory: game.state.players.find(p => p.id === d.playerId)?.inventory || [],
    ...(statuses.length ? { infestation: { statuses,
      resources: game.state.players.filter(row => owners.has(row.id)).map(row => ({ id: row.id, inventory: row.inventory || [], ...(row.balance===undefined?{}:{balance:row.balance}) })),
      ledger: (game.state.moneyLedger || []).filter(row => statuses.some(s => s.trigger?.insurancePaymentId===row.id || (row.sourceType === "infestation" && row.infestationPaymentId?.startsWith(`infestation:${s.id}:`)))),
      choices: (game.state.interactionEvents || []).filter(row => row.sourceType === "infestation-choice" && ids.has(row.payload?.sourceStatusId))
    } } : {}) };
}
function comparableResult(result){
  // These retained choices also live in the private replay history across whole-visit undo.
  if(!result?.undoRerollReplay?.some(entry=>entry.duplicateReroll))return result;
  const copy={...result,undoRerollReplay:result.undoRerollReplay.filter(entry=>!entry.duplicateReroll)};
  if(!copy.undoRerollReplay.length)delete copy.undoRerollReplay;
  return copy;
}
function comparable(routes) {
  const value = clone(routes); delete value.revision; delete value.counters;
  for (const route of value.routes || []) {
    delete route.publicDiscoveryResidentIds;
    route.finalizedAcquisitions ||= [];
    if(route.encounterResults)route.encounterResults=route.encounterResults.map(comparableResult);
  }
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
  } else if (d.selectionKind === "random-start" || ["expert-choice","ball-draw"].includes(d.selectionKind)) {
    const result = next.routes.routes.flatMap(r => r.encounterResults).find(r => r.resultId === opportunity.consumedByResultId);
    if (opportunity.status !== "consumed" || !["unresolved", "lost"].includes(result?.status) || result.revisions?.length !== 1) return null;
  } else if(d.selectionKind==="excavation"){
    if(opportunity.status!=="consumed"||opportunity.consumedByResultId||d.excavationColors?.length!==3)return null;
  } else if (opportunity.status !== "pending") return null;
  return { ...d, infestationGains:infestationInfamy(before.state,after.state,d.playerId), before: clone(prior), after: clone(next) };
}
function visitPayments(d) {
  return d.visitPaymentIds || (d.routePassPaymentId ? [d.routePassPaymentId] : []);
}
function refundVisitPayments(game,d) {
  let refunded=game;
  for(const id of [...visitPayments(d)].reverse())refunded=require('./payday-costs').reverse(refunded,id);
  return refunded;
}
function reason(game, d) {
  const blocked=require('./class-rival-infamy').reason(game.state,d.infestationGains);
  if(blocked)return blocked;
  if(d.laterLoser){
    const why=require('./class-later-loser').reason(game,d);
    if(why)return why;
  }
  const current = parts(game, d);
  if (!equal(current.infestation, d.after.infestation)) return "Undo later Infestation choices or resource changes first.";
  if(d.routePassUndo) {
    const pass=d.routePassUndo, state=game.state, perks=require('./perk-runtime');
    if(!equal(state.perkSystem?.assignments?.find(a=>a.id===pass.after.id),pass.after)
      || !equal(state.players.find(p=>p.id===d.playerId)?.perks||[],pass.afterNames)) return 'Undo later changes to this Route Pass first.';
    if(pass.after.status==='consumed' && state.players.some(p=>p.id!==d.playerId && perks.sources(state,p.id,'grotto-pass').length)) return 'Resolve conflicting Route Pass ownership before undo.';
  }
  const paymentIds=visitPayments(d);
  if(paymentIds.length) {
    const players=game.state.players.map(p=>{
      const saved=d.before.infestation?.resources.find(r=>r.id===p.id);
      return saved?{...p,balance:saved.balance}:p;
    });
    const paymentState={...game,state:{...game.state,players}};
    for(const id of [...paymentIds].reverse()){
      const reason=require('./payday-costs').undoReason(paymentState,id);
      if(reason)return reason;
      const receipt=game.paydayPaymentReceipts.find(row=>row.id===id);
      paymentState.state.players=paymentState.state.players.map(p=>{
        const before=receipt.before.find(row=>row.playerId===p.id);
        return before?{...p,balance:before.balance}:p;
      });
    }
  }
  if ((d.after.routes.routes || []).some(route => (route.publicDiscoveryResidentIds || []).some(id =>
    !current.routes.routes.find(r=>r.routeId===route.routeId)?.publicDiscoveryResidentIds?.includes(id)))) return 'Previously revealed Route knowledge is missing.';
  if (!equal(comparable(current.routes), comparable(d.after.routes)) || !equal(current.phase, d.after.phase)
    || !equal(current.effects, d.after.effects) || !equal(current.inventory, d.after.inventory)) return "The Route decision changed or its encounter was revealed. Undo dependent decisions first.";
  return "";
}
function reverse(game, d, allowBallChanges = false) {
  if(d.laterLoser)require('./class-later-loser').reverse(game,d);
  if(d.familyVisitKey && game.familyVisits)delete game.familyVisits[d.familyVisitKey];
  if (allowBallChanges && d.replayKey && game.routeDrawReplay?.[d.replayKey]) game.routeDrawReplay[d.replayKey].allowBallChanges = true;
  const v2 = game.state.v2, current = parts(game, d);
  const spark=current.effects.find(op=>op.type==='steel-spark'&&op.opportunityId===d.opportunityId);
  if(spark&&!d.before.effects.some(op=>op.operationId===spark.operationId)){
    for(const window of game.postRollWindows||[]){
      if(window.source?.kind==='route'&&window.source.actionId===spark.actionId)window.status='undone';
    }
  }
  v2.routeEncounterBySeriesId[d.series] = { ...clone(d.before.routes), counters: clone(current.routes.counters), revision: Number(current.routes.revision || 0) + 1 };
  for (const route of v2.routeEncounterBySeriesId[d.series].routes) {
    const revealed = current.routes.routes.find(row => row.routeId === route.routeId);
    route.publicDiscoveryResidentIds = [...new Set([...(route.publicDiscoveryResidentIds || []), ...(revealed?.publicDiscoveryResidentIds || [])])].sort();
  }
  if (d.before.phase) (v2.actionPhaseBySeriesId ||= {})[d.series] = clone(d.before.phase);
  else if (v2.actionPhaseBySeriesId) delete v2.actionPhaseBySeriesId[d.series];
  (v2.routeEffectOperationsBySeriesId ||= {})[d.series] = clone(d.before.effects);
  game.state.players.find(p => p.id === d.playerId).inventory = clone(d.before.inventory);
  require('./class-rival-infamy').restore(game.state,d.infestationGains);
  restoreInfestation(game,d.before.infestation);
  if(d.routePassUndo) {
    const before=d.routePassUndo.before;
    game.state.perkSystem.assignments[game.state.perkSystem.assignments.findIndex(a=>a.id===before.id)]=clone(before);
    game.state.players.find(p=>p.id===d.playerId).perks=clone(d.routePassUndo.beforeNames);
  }
  if(visitPayments(d).length) {
    const refunded=refundVisitPayments(game,d);
    for(const id of visitPayments(d)){
      const receipt=refunded.paydayPaymentReceipts.find(row=>row.id===id);
      for(const row of receipt.before)game.state.players.find(p=>p.id===row.playerId).balance=refunded.state.players.find(p=>p.id===row.playerId).balance;
    }
    game.state.moneyLedger=refunded.state.moneyLedger;
    game.paydayPaymentReceipts=refunded.paydayPaymentReceipts;
  }
}
function restoreInfestation(game,saved) {
  if (saved) {
    const ids = new Set(saved.statuses.map(row => row.id));
    const payments=new Set((game.state.lingeringStatuses||[]).filter(s=>ids.has(s.id)).map(s=>s.trigger?.insurancePaymentId).filter(Boolean));
    // Preserve status order for earlier Referee decisions and deterministic Route draws.
    const restored = new Map(clone(saved.statuses).map(row => [row.id, row]));
    game.state.lingeringStatuses = (game.state.lingeringStatuses || []).map(row => {
      const original = restored.get(row.id);
      restored.delete(row.id);
      return original || row;
    });
    game.state.lingeringStatuses.push(...restored.values());
    for (const resource of saved.resources) {
      const owner = game.state.players.find(row => row.id === resource.id);
      owner.inventory = clone(resource.inventory);
      if (resource.balance === undefined) delete owner.balance; else owner.balance = resource.balance;
    }
    game.state.moneyLedger = (game.state.moneyLedger || []).filter(row => !payments.has(row.id) && !(row.sourceType === "infestation"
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
  decision.infestationGains=infestationInfamy(before.state,after.state,decision.playerId);
  decision.after = clone(parts(after, decision));
  decision.selectionKind = "random-start";
}
function extendDeclaration(before, after, opportunityId) {
  const decision = (after.undoFoundation?.decisions || []).find(d => d.type === "undoRouteStart" && d.opportunityId === opportunityId && d.status === "available");
  if (decision && !reason(before, decision)) decision.after = clone(parts(after, decision));
}
module.exports = { infestationInfamy, comparableResult, capture, reason, reverse, extendDraw, extendDeclaration, restoreInfestation,
  infestationSnapshot: (game, playerId) => structuredClone(parts(game,{playerId}).infestation) };
