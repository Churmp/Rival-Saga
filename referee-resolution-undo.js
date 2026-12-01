"use strict";
const { isDeepStrictEqual: equal } = require("node:util");
const navigation = new Set(["liveRefereeCollapsed", "log", "activePlayerId", "activeTab", "activeShop", "activityLogFilters", "activityToasts", "chronologyCounter"]);
const dependencies = state => Object.fromEntries(Object.entries(state).filter(([key]) => !navigation.has(key)));
function dependencyView(state, activityId) {
  const view=dependencies(state);
  if(!state.interactionEvents?.some(event=>event.id===activityId&&event.payload?.tokenId==='infestation')||!view.v2)return view;
  // Route undo deliberately retains monotonic IDs/revision and private replay.
  // They are not surviving gameplay dependencies of the restored hazard.
  const v2={...view.v2};
  if(v2.routeEncounterBySeriesId)v2.routeEncounterBySeriesId=Object.fromEntries(Object.entries(v2.routeEncounterBySeriesId).map(([series,routes])=>{
    const copy={...routes};delete copy.counters;delete copy.revision;return [series,copy];
  }));
  for(const key of ['actionPhaseBySeriesId','routeEffectOperationsBySeriesId']){
    if(!v2[key])continue;
    const entries=Object.entries(v2[key]).filter(([,value])=>Array.isArray(value)?value.length:Object.keys(value||{}).length);
    if(entries.length)v2[key]=Object.fromEntries(entries);else delete v2[key];
  }
  return {...view,v2};
}

// A fully refunded later use remains in history. It is not an outstanding
// gameplay dependency of an earlier decision, and must survive that undo too.
function refundedHistoryAfter(game, decision) {
  const expectedIds = new Set((decision.expected?.interactionEvents || []).map(row => row.id));
  const ids = new Set((game.state.interactionEvents || []).filter(row =>
    !expectedIds.has(row.id) && row.id !== decision.activityId
    && row.status === 'canceled' && row.resolution === 'canceledRefunded'
    && row.payload?.refunded === true && row.payload?.mutationState === 'rolledBack'
    && (game.undoFoundation?.decisions || []).some(d => d.activityId === row.id
      && d.type === 'undoRefereeResolution' && d.status === 'undone')
    && (game.state.tokenConsumptions || []).filter(c => c.linkedEventId === row.id).length > 0
    && (game.state.tokenConsumptions || []).filter(c => c.linkedEventId === row.id)
      .every(c => c.status === 'refunded' && c.refundStatus === 'refunded')
  ).map(row => row.id));
  return {
    interactionEvents: (game.state.interactionEvents || []).filter(row => ids.has(row.id)),
    tokenConsumptions: (game.state.tokenConsumptions || []).filter(row => ids.has(row.linkedEventId)),
    effectAuditRecords: (game.state.effectAuditRecords || []).filter(row => ids.has(row.effectId))
  };
}

function comparableDependencies(state, activityId, history = {}) {
  const view = dependencyView(state, activityId);
  for (const [key, rows] of Object.entries(history)) {
    if (!rows.length || !Array.isArray(view[key])) continue;
    const ids = new Set(rows.map(row => row.id));
    view[key] = view[key].filter(row => !ids.has(row.id));
  }
  // Browser hydration fills these optional empty lists without changing a phase.
  if (view.phaseState) view.phaseState = Object.fromEntries(Object.entries(view.phaseState).map(([id, phase]) => {
    if (!phase.battlePhase) return [id, phase];
    const battlePhase = { ...phase.battlePhase };
    for (const key of ['revisionWindows', 'revisionOperations']) if (Array.isArray(battlePhase[key]) && !battlePhase[key].length) delete battlePhase[key];
    return [id, { ...phase, battlePhase }];
  }));
  return view;
}

function capturePass(before, after, entry) {
  const original = before.state.interactionEvents.find(event => event.id === entry.linkedEventId);
  // Keep the existing special Taunt dependency policy and legacy format intact.
  if (!original || after.state.interactionEvents.some(event => event.payload?.tauntParentId === entry.linkedEventId)) return capture(before, after, entry);
  const beforeEvents = before.state.interactionEvents, afterEvents = after.state.interactionEvents;
  if (beforeEvents.length !== afterEvents.length || beforeEvents.some((event, i) => event.id !== entry.linkedEventId && !equal(event, afterEvents[i]))
    || Object.keys({ ...before.state, ...after.state }).some(key => key !== 'interactionEvents' && !navigation.has(key) && !equal(before.state[key], after.state[key]))) return capture(before, after, entry);
  let expectedFingerprint;
  try { expectedFingerprint = require('./referee-state-fingerprint').fingerprint(dependencyView(after.state,entry.linkedEventId), { persisted: true }); }
  catch { return capture(before, after, entry); }
  return { id: entry.id, type: 'undoRefereeResolution', playerId: entry.playerIds[0], status: 'available',
    series: after.state.series, gym: after.state.gym, phaseState: structuredClone(after.state.phaseState),
    dependencyFormat: 'pass-state-sha256-v1', dependencyViewVersion: 1, expectedFingerprint,
    expectedActivityFingerprint: require('./referee-state-fingerprint').fingerprint(afterEvents.find(event => event.id === entry.linkedEventId)),
    passActivityBefore: structuredClone(original), activityId: entry.linkedEventId,
    changes: [], paydayPaymentIds: [], wholeUse: null };
}

function capture(before, after, entry) {
  const activity = before.state.interactionEvents.find(event => event.id === entry.linkedEventId);
  const consumption = before.state.tokenConsumptions?.find(record => record.id === activity?.payload?.consumptionRecordId);
  const originalInventory = activity?.payload?.tokenDeclarationUndo?.previousPlayers?.find(player => player.id === entry.playerIds[0])?.inventory || [];
  const wholeUse = !entry.responseId && !(activity?.responses || []).some(response => response.type !== "pass")
    && consumption?.inventoryItem && !activity?.payload?.teleportReturn && !activity?.payload?.lingeringAromaDeclarationCostOperationId
    ? { consumptionId: consumption.id, token: structuredClone(consumption.inventoryItem),
      originalIndex: originalInventory.findIndex(item => item.id === consumption.tokenId) } : null;
  const changes = Object.keys({ ...before.state, ...after.state }).filter(key => !navigation.has(key)
    && !equal(before.state[key], after.state[key])).map(key => ({ key, existed: Object.hasOwn(before.state, key),
    before: structuredClone(before.state[key]) }));
  return { id: entry.id, type: "undoRefereeResolution", playerId: entry.playerIds[0], status: "available",
    series: after.state.series, gym: after.state.gym, phaseState: structuredClone(after.state.phaseState),
    expected: structuredClone(dependencyView(after.state,entry.linkedEventId)), changes,
    paydayPaymentIds: (after.paydayPaymentReceipts || []).filter(receipt =>
      !(before.paydayPaymentReceipts || []).some(old => old.id === receipt.id)).map(receipt => receipt.id),
    postRollPrivate: require("./referee-route-reroll").capture(before, after, entry.linkedEventId),
    partingShotPrivate: require("./referee-parting-shot").captureUndo(before, after, entry.linkedEventId),
    foresightPrivate: require("./referee-foresight").captureUndo(before, after, entry.linkedEventId),
    modifierInsurance: require('./modifier-economy').insurancePatch(before,after),
    activityId: entry.linkedEventId, wholeUse };
}
function reason(game, decision) {
  if(decision.formatReplacementHostile&&!equal(game.formatReplacementLedger?.records.find(r=>r.id===decision.formatReplacementHostile.id),decision.formatReplacementHostile.after))return 'Reverse later Format replacement outcomes first.';
  if(decision.hostileReward){const p=decision.hostileReward;if(!equal(game.victoryRoad?.rolls.find(r=>r.id===p.rollId),p.after)||!equal(game.victoryRoad?.grants.find(g=>g.id===p.grant.id),p.grant))return 'Reverse later changes to this Victory Road reward first.';}
  const postRollReason = require("./referee-route-reroll").reason(game, decision);
  if (postRollReason) return postRollReason;
  const partingReason = require("./referee-parting-shot").undoReason(game, decision);
  if (partingReason) return partingReason;
  const privateReason = require("./referee-foresight").undoReason(game, decision);
  if (privateReason) return privateReason;
  const insuranceReason = require('./modifier-economy').insuranceReason(game, decision.modifierInsurance);
  if (insuranceReason) return insuranceReason;
  if (decision.dependencyFormat === 'pass-state-sha256-v1') {
    try {
      const fingerprint = require('./referee-state-fingerprint').fingerprint;
      const currentActivity = game.state.interactionEvents?.find(event => event.id === decision.activityId);
      if (!currentActivity || fingerprint(currentActivity) !== decision.expectedActivityFingerprint) return 'Gameplay changed after this Referee decision. Undo dependent decisions first.';
      return fingerprint(decision.dependencyViewVersion === 1 ? dependencyView(game.state,decision.activityId) : dependencies(game.state)) === decision.expectedFingerprint
      ? '' : 'Gameplay changed after this Referee decision. Undo dependent decisions first.'; }
    catch { return 'The Referee dependency state could not be verified.'; }
  }
  if (!(decision.expected.interactionEvents || []).some(activity => activity.payload?.tauntParentId === decision.activityId)) {
    return equal(comparableDependencies(game.state, decision.activityId, refundedHistoryAfter(game, decision)),
      comparableDependencies(decision.expected, decision.activityId)) ? "" : "Gameplay changed after this Referee decision. Undo dependent decisions first.";
  }
  const childIds = new Set(decision.expected.interactionEvents.filter(row => row.payload?.tauntParentId === decision.activityId).map(row => row.id));
  if ((game.state.tokenConsumptions || []).some(row => childIds.has(row.linkedEventId))
    || (game.undoFoundation?.decisions || []).some(row => childIds.has(row.forcedTauntDeclaration?.id))) {
    return "This Taunt has a confirmed forced-use history. Reverse the child use if needed; its mandatory choice remains. The parent cannot be refunded independently.";
  }
  const normalize = value => {
    const copy = structuredClone(value);
    for (const activity of copy.interactionEvents || []) {
      if (activity.payload?.tauntParentId !== decision.activityId || activity.payload.declarationStage !== "provisional") continue;
      delete activity.updatedAt;
      if (activity.situation) delete activity.situation.updatedAt;
      delete activity.payload.draftSelections;
      delete activity.payload.declarationRevision;
    }
    return copy;
  };
  return equal(normalize(dependencies(game.state)), normalize(decision.expected)) ? "" : "Gameplay changed after this Referee decision. Undo dependent decisions first.";
}
function wholeUseReason(game, decision) {
  if (!decision.wholeUse?.token?.id) return wholeChainPlan(game, decision).reason;
  const player = game.state.players.find(entry => entry.id === decision.playerId);
  if (!player || game.state.players.some(entry => (entry.inventory || []).some(item => item.id === decision.wholeUse.token.id))) return "The exact Token cannot be restored without duplicating it.";
  const consumption = game.state.tokenConsumptions?.find(entry => entry.id === decision.wholeUse.consumptionId);
  const paymentId = game.state.interactionEvents.find(entry => entry.id === decision.activityId)?.payload?.paydayPaymentId;
  if (paymentId) {
    const next = structuredClone(game);
    for (const change of decision.changes) {
      if (change.existed) next.state[change.key] = structuredClone(change.before);
      else delete next.state[change.key];
    }
    const blocked = require("./payday-costs.js").undoReason(next, paymentId);
    if (blocked) return blocked;
  }
  return consumption?.status === "consumed" ? "" : "The Token consumption has already changed.";
}
function wholeChainPlan(game, decision, { now = new Date().toISOString(), userId = "" } = {}) {
  const fail = reason => ({ reason });
  const decisions = (game.undoFoundation?.decisions || []).filter(entry => entry.type === "undoRefereeResolution"
    && entry.activityId === decision.activityId && entry.status === "available");
  if (!decisions.length || decisions.at(-1).id !== decision.id) return fail("Choose the latest Referee decision to reverse this whole interaction.");
  const next = structuredClone(game);
  for (const entry of [...decisions].reverse()) {
    const blocked = reason(next, entry);
    if (blocked) return fail(blocked);
    reverse(next, entry);
  }
  const activity = next.state.interactionEvents.find(entry => entry.id === decision.activityId);
  if (activity?.sourceType !== "token-use" || !Object.hasOwn(require("./referee-resolution-command.js").supportedRoots, activity.payload?.tokenId || "")
    || activity.payload?.declarationStage !== "confirmed" || activity.payload?.lingeringAromaDeclarationCostOperationId
    || (activity.responses || []).some(response => response.type !== "pass")) {
    return fail("This chain includes an untracked response or additional activation costs; reverse its supported decisions individually.");
  }
  const consumptions = (next.state.tokenConsumptions || []).filter(record => record.linkedEventId === activity.id && record.status !== "refunded");
  const consumption = consumptions[0];
  if (consumptions.length !== 1 || consumption.id !== activity.payload.consumptionRecordId || consumption.status !== "consumed"
    || !(consumption.source === "provisional-declaration-confirmation" || activity.payload.tokenId === "reroll-token" && consumption.source === "route-reroll-confirmation") || consumption.playerId !== activity.actorPlayerId
    || consumption.tokenDefinitionId !== activity.payload.tokenId
    || consumption.inventoryItem?.id !== consumption.tokenId || !consumption.tokenId) return fail("The exact original Token consumption could not be verified for a whole-chain refund.");
  const player = next.state.players.find(entry => entry.id === consumption.playerId);
  if (!player || next.state.players.some(entry => (entry.inventory || []).some(item => item.id === consumption.tokenId))) return fail("The exact original Token cannot be refunded without duplication.");
  const originalInventory = activity.payload.tokenDeclarationUndo?.previousPlayers?.find(entry => entry.id === player.id)?.inventory || [];
  const wholeDecision = { ...decision, dependencyFormat: undefined, playerId: player.id, changes: [], paydayPaymentIds: [], wholeUse: { consumptionId: consumption.id,
    token: structuredClone(consumption.inventoryItem), originalIndex: originalInventory.findIndex(item => item.id === consumption.tokenId) } };
  const blocked = wholeUseReason(next, wholeDecision);
  if (blocked) return fail(blocked);
  reverse(next, wholeDecision, { wholeUse: true, now });
  const ids = new Set(decisions.map(entry => entry.id));
  for (const log of next.state.log || []) {
    if (ids.has(log.id)) Object.assign(log, { undone: true, undoneBy: userId, undoneAt: now });
  }
  return { reason: "", game: next, decisionIds: ids };
}

function reverse(game, decision, { wholeUse = false, now = new Date().toISOString(), userId = "" } = {}) {
  if(decision.formatReplacementHostile){const p=decision.formatReplacementHostile;game.formatReplacementLedger={...game.formatReplacementLedger,records:game.formatReplacementLedger.records.map(r=>r.id===p.id?structuredClone(p.before):r)};}
  if(decision.hostileReward){const p=decision.hostileReward;game.victoryRoad={...game.victoryRoad,rolls:game.victoryRoad.rolls.map(r=>r.id===p.rollId?structuredClone(p.before):r),grants:game.victoryRoad.grants.filter(g=>g.id!==p.grant.id)};}
  if (wholeUse && !decision.wholeUse) {
    const plan = wholeChainPlan(game, decision, { now, userId });
    if (plan.reason) throw new Error(plan.reason);
    game.state = plan.game.state;
    game.activity = plan.game.activity;
    game.paydayPaymentReceipts = plan.game.paydayPaymentReceipts;
    game.postRollWindows = plan.game.postRollWindows;
    if (plan.game.victoryRoad) game.victoryRoad = plan.game.victoryRoad;
    for (const entry of game.undoFoundation.decisions) if (plan.decisionIds.has(entry.id)) entry.status = "undone";
    for (const request of game.undoFoundation.requests || []) {
      if (plan.decisionIds.has(request.decisionId) && request.status === "pending") Object.assign(request, { status: "approved", reviewedBy: userId, reviewedAt: now });
    }
    return;
  }
  const retainedHistory = decision.expected ? refundedHistoryAfter(game, decision) : {};
  for (const change of decision.changes) {
    if (change.existed) game.state[change.key] = structuredClone(change.before);
    else delete game.state[change.key];
  }
  require('./modifier-economy').reverseInsurance(game, decision.modifierInsurance);
  if (decision.dependencyFormat === 'pass-state-sha256-v1') {
    const index = game.state.interactionEvents.findIndex(row => row.id === decision.activityId);
    if (index < 0 || decision.passActivityBefore?.id !== decision.activityId) throw new Error('The original Pass activity could not be restored.');
    game.state.interactionEvents[index] = structuredClone(decision.passActivityBefore);
  }
  require("./referee-route-reroll").reverse(game, decision, wholeUse);
  require("./referee-foresight").reverse(game, decision);
  require("./referee-parting-shot").reverse(game, decision);
  for (const [key, rows] of Object.entries(retainedHistory)) {
    if (!rows.length) continue;
    const ids = new Set((game.state[key] || []).map(row => row.id));
    game.state[key] = [...rows.filter(row => !ids.has(row.id)), ...(game.state[key] || [])];
  }
  // Parent reversal removes the unconfirmed child from both persisted mirrors.
  const removedChildren = new Set((decision.expected?.interactionEvents || []).filter(row => row.payload?.tauntParentId === decision.activityId
    && !(game.state.interactionEvents || []).some(current => current.id === row.id)).map(row => row.id));
  if (removedChildren.size) game.activity = (game.activity || []).filter(row => !removedChildren.has(row.id));
  // State diffs already restore response costs; retain the receipt as a tombstone
  // so retries cannot recreate a refunded activation or refund it twice.
  for (const id of decision.paydayPaymentIds || []) {
    const receipt = game.paydayPaymentReceipts?.find(row => row.id === id);
    if (receipt) receipt.status = "reversed";
  }
  const activity = game.state.interactionEvents.find(entry => entry.id === decision.activityId);
  if (wholeUse) {
    if (activity.payload?.paydayPaymentId) {
      const refunded = require("./payday-costs.js").reverse(game, activity.payload.paydayPaymentId);
      for (const p of game.state.players) p.balance = refunded.state.players.find(row => row.id === p.id).balance;
      game.state.moneyLedger = refunded.state.moneyLedger;
      game.paydayPaymentReceipts = refunded.paydayPaymentReceipts;
    }
    const player = game.state.players.find(entry => entry.id === decision.playerId);
    player.inventory ||= [];
    const index = decision.wholeUse.originalIndex;
    player.inventory.splice(index < 0 ? player.inventory.length : Math.min(index, player.inventory.length), 0, structuredClone(decision.wholeUse.token));
    const consumption = game.state.tokenConsumptions.find(entry => entry.id === decision.wholeUse.consumptionId);
    Object.assign(consumption, { status: "refunded", refundStatus: "refunded", refundedAt: now, refundReason: "Host reversed the whole Token use." });
    activity.resolution = "canceledRefunded";
    activity.resolvedAt = now;
    activity.updatedAt = now;
    activity.payload.mutationState = "rolledBack";
    activity.payload.refunded = true;
    activity.payload.resolutionResult = "canceledRefunded";
    activity.payload.persistentStateIds = [];
    for (const resolution of Object.values(activity.promptResolutions || {})) {
      resolution.status = "canceled";
      resolution.outcome = "canceledRefunded";
      resolution.resolvedAt = now;
    }
    require("./interaction-situation-lifecycle.js").markCanceledRefunded(activity, { tokenConsumed: false }, { now });
    if (game.state.liveTable?.currentPendingEventId === activity.id) game.state.liveTable.currentPendingEventId = "";
    for (const activation of game.state.tokenActivations || []) {
      if (activation.eventId === activity.id) Object.assign(activation, { status: "canceled", result: "canceledRefunded", refunded: true });
    }
    (game.state.effectAuditRecords ||= []).unshift({ id: `referee-whole-use-undo:${decision.id}`, effectId: activity.id,
      stage: "undo", tokenId: decision.wholeUse.token.id, tokenDefinitionId: activity.payload.tokenId, timestamp: now,
      userPlayerId: decision.playerId, resolutionResult: "canceledRefunded", undoStatus: "completed" });
  }
  if (wholeUse && activity.payload?.tauntParentId) {
    const reopened = require("./taunt-runtime.js").reopen(activity, now);
    for (const key of Object.keys(activity)) delete activity[key];
    Object.assign(activity, reopened);
    game.state.liveTable = { ...(game.state.liveTable || {}), currentPendingEventId: activity.id };
  }
  const index = (game.activity || []).findIndex(entry => entry.id === decision.activityId);
  if (index >= 0) game.activity[index] = structuredClone(activity);
  else (game.activity ||= []).unshift(structuredClone(activity));
}
module.exports = { capture, capturePass, reason, reverse, wholeUseReason };
