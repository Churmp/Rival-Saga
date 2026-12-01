"use strict";

const { randomUUID } = require("node:crypto");
const { isDeepStrictEqual: equal } = require("node:util");
const authority = require("./room-authority.js");
const policy = require("./undo-authority.js");
const clone = value => value === undefined ? undefined : structuredClone(value);
const fail = (status, error) => ({ ok: false, status, error });
const fields = ["balance", "inventory", "badgePoints", "badgePurchasesThisSeries", "legacyTicketPurchasesThisSeries"];
const adapters = new Set(["undoPurchase", "undoBadgePointPurchase", "undoManualTokenAdd"]);

// Capture from accepted server state, not client-supplied reverse instructions.
// Only one known decision may be captured per save. Ambiguous batches fail closed.
function capture(before, after, { tokenLifecycle } = {}) {
  if (!authority.linked(after) || !before.state) return;
  const oldIds = new Set((before.state.log || []).map(entry => entry.id));
  const fresh = (after.state.log || []).filter(entry => !oldIds.has(entry.id) && entry.undoable && !entry.undone);
  if (fresh.length !== 1) return;
  const entry = fresh[0], type = entry.undoData?.actionType, playerId = entry.undoData?.playerId || entry.playerId;
  if (type === "undoPhaseAdvance" && entry.type === "phase-advance") {
    const decision = require("./referee-boundary-undo.js").capture(before, after, entry, tokenLifecycle);
    if (decision) (after.undoFoundation ||= { decisions: [], requests: [], receipts: [] }).decisions.push(decision);
    return;
  }
  if (type === "undoRouteStart") {
    const decision = require("./route-start-undo.js").capture(before, after, entry);
    if (decision) (after.undoFoundation ||= { decisions: [], requests: [], receipts: [] }).decisions.push(decision);
    return;
  }
  if (type === "undoEncounterBall") {
    const decision = require("./route-ball-undo.js").capture(before, after, entry);
    if (decision) (after.undoFoundation ||= { decisions: [], requests: [], receipts: [] }).decisions.push(decision);
    return;
  }
  if (type === "undoRouteRepel") {
    const decision = require("./route-repel-undo.js").capture(before, after, entry);
    if (decision) (after.undoFoundation ||= { decisions: [], requests: [], receipts: [] }).decisions.push(decision);
    return;
  }
  if (["undoRouteAcquisition", "undoRouteReroll"].includes(type)) {
    const routes = require("./route-undo.js");
    const decision = type === "undoRouteAcquisition" ? routes.capture(before, after, entry) : routes.captureReroll(before, after, entry);
    if (decision) (after.undoFoundation ||= { decisions: [], requests: [], receipts: [] }).decisions.push(decision);
    return;
  }
  if (!adapters.has(type) || !playerId) return;
  const allowedStateChanges = new Set(["players", "moneyLedger", "log", "chronologyCounter", "shopCart", "activityLogFilters", "activePlayerId", "activeShop", "activeTab"]);
  if (Object.keys({ ...before.state, ...after.state }).some(key => !allowedStateChanges.has(key) && !equal(before.state[key], after.state[key]))) return;
  const old = before.state.players?.find(player => player.id === playerId);
  const next = after.state.players?.find(player => player.id === playerId);
  if (!old || !next) return;
  if (!equal(before.state.players.filter(player => player.id !== playerId), after.state.players.filter(player => player.id !== playerId))) return;
  const changes = fields.filter(key => !equal(old[key], next[key])).map(key => ({ key,
    before: clone(old[key]), beforeExists: Object.hasOwn(old, key), after: clone(next[key]), afterExists: Object.hasOwn(next, key) }));
  if (!changes.length) return;
  // Unknown changes on the same Trainer need a dedicated adapter.
  if (Object.keys({ ...old, ...next }).some(key => !fields.includes(key) && !equal(old[key], next[key]))) return;
  const priorLedger = before.state.moneyLedger || [], nextLedger = after.state.moneyLedger || [];
  if (priorLedger.some(row => !equal(row, nextLedger.find(candidate => candidate.id === row.id)))) return;
  const addedLedger = nextLedger.filter(row => !priorLedger.some(candidate => candidate.id === row.id));
  if (addedLedger.some(row => !row.id)) return;
  (after.undoFoundation ||= { decisions: [], requests: [], receipts: [] }).decisions.push({
    id: entry.id, playerId, type, series: after.state.series, gym: after.state.gym,
    phaseState: clone(after.state.phaseState), changes, addedLedger: clone(addedLedger), status: "available"
  });
}

function reason(game, decision) {
  if (!decision || decision.status !== "available") return "This decision has no available server reversal.";
  if (require("./rebrand-save-guard.js").pending(game) && decision.type !== "undoRebrandDecision"
    && !(decision.type === "undoRefereeResolution" && ((game.state.classAcquisitions || []).some(s => s.sourceEventId === decision.activityId && s.status === "awaiting-roll")
      || (game.state.interactionEvents||[]).some(e=>e.id===decision.activityId&&e.payload?.tokenId==='reroll-token'&&game.rebrandOrigins?.[e.payload.rebrandSessionId])))) return "Finish or undo the pending Rebrand wheel first.";
  if (decision.type === "undoRebrandDecision") return require("./rebrand-acquisition.js").reason(game, decision);
  if (decision.type === "undoLegacyWheelCleanup") return require("./legacy-wheel-cleanup.js").reason(game, decision);
  if (decision.forcedTauntDeclaration) {
    const id = decision.forcedTauntDeclaration.id;
    const child = (game.state.interactionEvents || []).find(row => row.id === id);
    if (!child || child.status !== "resolved" || child.payload?.declarationStage !== "confirmed") return "The completed forced use has changed; it cannot be reopened safely.";
    if ((game.state.interactionEvents || []).some(row => row.id !== id && require("./interaction-situation-lifecycle.js").isBlocking(row))) return "Finish the current interaction before reopening this forced use.";
  }
  const paydayBlocked = require("./payday-costs.js").directUndoReason(game, decision);
  if (paydayBlocked) return paydayBlocked;
  if (decision.type === 'undoPerkDecision') return require('./perk-undo.js').reason(game, decision);
  if (decision.type === "undoRefereeResolution") return require("./referee-resolution-undo.js").reason(game, decision);
  if (decision.type === "undoPurgeBoundary") return require('./referee-purge').reason(game,decision);
  if (decision.type === "undoRefereeBoundary") return require("./referee-boundary-undo.js").reason(game, decision);
  if (game.state.series !== decision.series || game.state.gym !== decision.gym || !equal(game.state.phaseState, decision.phaseState)) return "The phase has advanced since this decision.";
  if (decision.type === 'undoTemporaryAction') return require('./temporary-action-commands.js').reason(game, decision);
  if (decision.type === 'undoTemporaryOffer') return require('./temporary-offer-commands.js').reason(game, decision);
  if (decision.type === 'undoVendingFollowup') return require('./temporary-vending-followups.js').reason(game, decision);
  if (decision.type === "undoInfestationChoice") return require("./infestation-choice").reason(game, decision);
  if (decision.type === "undoRouteStart") return require("./route-start-undo.js").reason(game, decision);
  if (decision.type === "undoRouteAcquisition") return require("./route-undo.js").reason(game, decision);
  if (decision.type === "undoRouteReroll") return require("./route-undo.js").rerollReason(game, decision);
  if (decision.type === "undoRouteRepel") return require("./route-repel-undo.js").reason(game, decision);
  if (decision.type === "undoEncounterBall") return require("./route-ball-undo.js").reason(game, decision);
  if (decision.type === "undoEncounterToken") return require("./route-encounter-commands.js").reason(game, decision);
  if (decision.type === "undoDepartmentTransaction") return require("./department-store-commands.js").reason(game, decision);
  if (decision.type === "undoCenterTreatment") return require("./pokemon-center-treatment.js").reason(game, decision);
  if (decision.type === "undoGraveyardRitual") return require("./graveyard-ritual-undo.js").reason(game, decision);
  if (decision.type === "undoGraveyardSacrifice") return require("./graveyard-sacrifice.js").reason(game, decision);
  if (decision.type === "undoGraveyardRiteChoice") return require("./graveyard-rite-choice.js").reason(game, decision);
  if (decision.type === "undoGraveyardResolution") return require("./graveyard-rite-resolution.js").reason(game, decision);
  if (decision.type === "undoGraveyardToken") return require("./graveyard-token-command.js").reason(game, decision);
  if (decision.type === "undoTokenRoulette") return require("./token-roulette-commands.js").reason(game, decision);
  if (decision.type === "undoLegendaryHunt") return require("./legendary-hunt-commands.js").reason(game, decision);
  if (decision.type === "undoRangerVisit") return require("./ranger-visit.js").reason(game, decision);
  if (decision.type === "undoSeriesCarryover") return require("./series-transition-commands.js").reason(game, decision);
  if (decision.type === "undoLegacyService") return require("./legacy-services.js").reason(game, decision);
  if (decision.type === "undoLegacyVisit") return require("./legacy-visit.js").reason(game, decision);
  if (decision.type === "undoRosterRepair") return require("./roster-repair.js").reason(game, decision);
  if (decision.type === "undoRosterEvolution") return require("./roster-evolution.js").reason(game, decision);
  if (decision.type === "undoRosterRelease") return require("./roster-commands.js").reason(game, decision);
  if (decision.type === "undoBulletinDraft") return require("./bulletin-draft.js").reason(game, decision);
  if (decision.type === "undoBulletinVisit") return require("./bulletin-visit.js").reason(game, decision);
  if (decision.type === "undoBulletinOutcome") return require("./bulletin-commands.js").reason(game, decision);
  if (decision.type === "undoServerTransaction") return require("./transaction-commands.js").reason(game, decision);
  if (decision.type === "undoInventoryConversion") return require("./inventory-commands.js").reason(game, decision);
  if (decision.type === "undoServerShopPurchase") return require("./shop-checkout.js").reason(game, decision);
  if (decision.type === "undoServerBadgePurchase") return require("./shop-commands.js").reason(game, decision);
  if (decision.type === "undoRangerPurchase") return require("./ranger-commands.js").reason(game, decision);
  if (decision.type === "undoGameCornerVisit") return require("./game-corner-visit.js").reason(game, decision);
  if (decision.type === "undoGraveyardVisit") return require("./graveyard-visit.js").reason(game, decision);
  if (decision.type === "undoCenterVisit") return require("./pokemon-center-visit.js").reason(game, decision);
  if (decision.type === "undoDepartmentVisit") return require("./department-store-visit.js").reason(game, decision);
  if (["undoFrontierCompletion", "undoActionCompletion"].includes(decision.type)) return require("./action-completion-undo.js").reason(game, decision);
  if (["undoFrontierStart", "undoFrontierReady"].includes(decision.type)) return require("./frontier-commands.js").reason(game, decision);
  if (decision.type === "undoCenterService") return require("./pokemon-center-commands.js").reason(game, decision);
  if (decision.type === "undoFrontierTraining") return require("./frontier-training-commands.js").reason(game, decision);
  const player = game.state.players?.find(entry => entry.id === decision.playerId);
  if (!player || decision.changes.some(change => Object.hasOwn(player, change.key) !== change.afterExists || !equal(player[change.key], change.after))) return "Later changes depend on this Trainer's decision. Undo those changes first.";
  if (decision.addedLedger.some(row => !equal(row, (game.state.moneyLedger || []).find(entry => entry.id === row.id)))) return "The related ledger entries have changed.";
  return "";
}

function view(game, userId) {
  game = require("./graveyard-ritual-undo.js").recover(game);
  const host = policy.canUndo(game, userId);
  const controlled = authority.controlledTrainerIds(game, userId);
  const store = game.undoFoundation || {};
  return { version: game.version, canUndo: host,
    actionGroups: require("./action-undo-groups.js").view(game, userId, execute),
    decisions: (store.decisions || []).filter(decision => host || controlled.includes(decision.playerId)).map(decision => ({
      id: decision.id, playerId: decision.playerId, status: decision.status, blockedReason: reason(game, decision),
      canUndoWholeTokenUse: host && decision.type === "undoRefereeResolution" && !reason(game, decision)
        && !require("./referee-resolution-undo.js").wholeUseReason(game, decision),
      canApproveBallChanges: host && decision.type === "undoRouteStart" && Boolean(decision.replayKey)
    })),
    requests: (store.requests || []).filter(request => host || request.userId === userId).map(request => ({ ...request }))
  };
}

function execute(game, userId, command, now) {
  game = require("./graveyard-ritual-undo.js").recover(game);
  if (["undo-action", "request-action", "decline-action"].includes(command?.command)) return require("./action-undo-groups.js").execute(game, userId, command, now, execute);
  if (!userId) return fail(401, "Sign in to use undo requests.");
  const host = policy.canUndo(game, userId), controlled = authority.controlledTrainerIds(game, userId);
  if (!host && !controlled.length) return fail(403, "Only seated players can request undo.");
  if (!command || !["request", "decline", "undo", "undo-change-balls", "undo-referee-use"].includes(command.command)
    || typeof command.requestId !== "string" || !command.requestId || command.requestId.length > 160
    || typeof command.decisionId !== "string" || command.decisionId.length > 160
    || (command.reason !== undefined && (typeof command.reason !== "string" || command.reason.length > 500))) return fail(400, "Invalid undo command.");
  if (command.command !== "request" && !host) return fail(403, "Only the room host can undo or decline.");
  const fingerprint = JSON.stringify([command.command, command.decisionId, command.reason || ""]);
  const receipt = game.undoFoundation?.receipts?.find(entry => entry.userId === userId && entry.id === command.requestId);
  if (receipt) return receipt.fingerprint === fingerprint ? { ok: true, duplicate: true, game } : fail(409, "Request ID already used for another command.");
  if (!Number.isInteger(command.expectedVersion) || command.expectedVersion !== game.version) return fail(409, "The game changed. Refresh before continuing.");
  const decision = game.undoFoundation?.decisions?.find(entry => entry.id === command.decisionId);
  if (!decision) return fail(409, "This decision has not been connected to safe server undo.");
  if (command.command === "undo-referee-use") {
    if (decision.type !== "undoRefereeResolution") return fail(409, "This decision is not a Referee Token resolution.");
    const blocked = require("./referee-resolution-undo.js").wholeUseReason(game, decision);
    if (blocked) return fail(409, blocked);
  }
  if (command.command === "undo-change-balls" && (decision.type !== "undoRouteStart" || !decision.replayKey)) return fail(409, "This decision has no saved encounter Ball choices to change.");
  if (!host && !controlled.includes(decision.playerId)) return fail(403, "You may only request undo of your own decisions.");
  if (!(game.state.log || []).some(entry => entry.id === decision.id && !entry.undone)) return fail(409, "The original decision history is unavailable.");
  if (command.command !== "decline") { const blocked = reason(game, decision); if (blocked) return fail(409, blocked); }
  const next = clone(game), store = next.undoFoundation;
  const pending = store.requests.find(entry => entry.decisionId === decision.id && !entry.scope && entry.status === "pending");
  if (command.command === "request") {
    if (!pending) store.requests.push({ id: randomUUID(), decisionId: decision.id, playerId: decision.playerId,
      userId, reason: command.reason || "", status: "pending", requestedAt: now });
  } else if (command.command === "decline") {
    if (!pending) return fail(409, "There is no pending request for this decision.");
    pending.status = "declined"; pending.reviewedBy = userId; pending.reviewedAt = now;
  } else {
    if (decision.type === "undoLegacyWheelCleanup") {
      require('./legacy-wheel-cleanup.js').reverse(next, decision);
    } else if (decision.type === "undoRebrandDecision") {
      const restored = require("./rebrand-acquisition.js").reverse(next, decision.id);
      next.state = restored.state; next.activity = restored.activity;
      next.paydayPaymentReceipts = restored.paydayPaymentReceipts; next.rebrandUndo = restored.rebrandUndo;
    } else if (decision.type === "undoPurgeBoundary") {
      require('./referee-purge').reverse(next,decision,now);
    } else if (decision.type === "undoRefereeBoundary") {
      require("./referee-boundary-undo.js").reverse(next, decision, now);
    } else if (decision.type === "undoRefereeResolution") {
      require("./referee-resolution-undo.js").reverse(next, decision, { wholeUse: command.command === "undo-referee-use", now, userId });
    } else if (decision.type === 'undoPerkDecision') {
      require('./perk-undo.js').reverse(next, decision);
    } else if (decision.type === "undoInfestationChoice") {
      require("./infestation-choice").reverse(next, decision);
    } else if (decision.type === "undoRouteStart") {
      require("./route-start-undo.js").reverse(next, decision, command.command === "undo-change-balls");
    } else if (decision.type === "undoCenterService") {
      require("./pokemon-center-commands.js").reverse(next, decision);
    } else if (["undoFrontierCompletion", "undoActionCompletion"].includes(decision.type)) {
      require("./action-completion-undo.js").reverse(next, decision);
    } else if (decision.type === "undoFrontierTraining") {
      require("./frontier-training-commands.js").reverse(next, decision);
    } else if (["undoFrontierStart", "undoFrontierReady"].includes(decision.type)) {
      require("./frontier-commands.js").reverse(next, decision);
    } else if (decision.type === "undoCenterTreatment") {
      require("./pokemon-center-treatment.js").reverse(next, decision);
    } else if (decision.type === "undoGraveyardRitual") {
      require("./graveyard-ritual-undo.js").reverse(next, decision);
    } else if (decision.type === "undoGraveyardSacrifice") {
      require("./graveyard-sacrifice.js").reverse(next, decision);
    } else if (decision.type === "undoGraveyardRiteChoice") {
      require("./graveyard-rite-choice.js").reverse(next, decision);
    } else if (decision.type === "undoGraveyardResolution") {
      require("./graveyard-rite-resolution.js").reverse(next, decision);
    } else if (decision.type === "undoGraveyardToken") {
      require("./graveyard-token-command.js").reverse(next, decision);
    } else if (decision.type === "undoTokenRoulette") {
      require("./token-roulette-commands.js").reverse(next, decision);
    } else if (decision.type === "undoLegendaryHunt") {
      require("./legendary-hunt-commands.js").reverse(next, decision);
    } else if (decision.type === "undoRangerVisit") {
      require("./ranger-visit.js").reverse(next, decision);
    } else if (decision.type === "undoSeriesCarryover") {
      require("./series-transition-commands.js").reverse(next, decision);
    } else if (decision.type === "undoLegacyService") {
      require("./legacy-services.js").reverse(next, decision);
    } else if (decision.type === "undoLegacyVisit") {
      require("./legacy-visit.js").reverse(next, decision);
    } else if (decision.type === "undoRosterRepair") {
      require("./roster-repair.js").reverse(next, decision);
    } else if (["undoRosterRelease", "undoRosterEvolution"].includes(decision.type)) {
      require("./roster-commands.js").reverse(next, decision);
    } else if (decision.type === "undoBulletinDraft") {
      require("./bulletin-draft.js").reverse(next, decision);
    } else if (decision.type === "undoBulletinVisit") {
      require("./bulletin-visit.js").reverse(next, decision);
    } else if (decision.type === "undoBulletinOutcome") {
      require("./bulletin-commands.js").reverse(next, decision);
    } else if (decision.type === "undoServerTransaction") {
      require("./transaction-commands.js").reverse(next, decision);
    } else if (decision.type === "undoInventoryConversion") {
      require("./inventory-commands.js").reverse(next, decision);
    } else if (decision.type === "undoServerShopPurchase") {
      require("./shop-checkout.js").reverse(next, decision);
    } else if (decision.type === "undoServerBadgePurchase") {
      require("./shop-commands.js").reverse(next, decision);
    } else if (decision.type === "undoRangerPurchase") {
      require("./ranger-commands.js").reverse(next, decision);
    } else if (decision.type === "undoGameCornerVisit") {
      require("./game-corner-visit.js").reverse(next, decision);
    } else if (decision.type === "undoGraveyardVisit") {
      require("./graveyard-visit.js").reverse(next, decision);
    } else if (decision.type === 'undoTemporaryAction') {
      require('./temporary-action-commands.js').reverse(next, decision);
    } else if (decision.type === 'undoTemporaryOffer') {
      require('./temporary-offer-commands.js').reverse(next, decision);
    } else if (decision.type === 'undoVendingFollowup') {
      require('./temporary-vending-followups.js').reverse(next, decision);
    } else if (decision.type === "undoCenterVisit") {
      require("./pokemon-center-visit.js").reverse(next, decision);
    } else if (decision.type === "undoDepartmentVisit") {
      require("./department-store-visit.js").reverse(next, decision);
    } else if (decision.type === "undoDepartmentTransaction") {
      require("./department-store-commands.js").reverse(next, decision);
    } else if (decision.type === "undoEncounterToken") {
      require("./route-encounter-commands.js").reverse(next, decision);
    } else if (decision.type === "undoEncounterBall") {
      require("./route-ball-undo.js").reverse(next, decision);
      require("./route-start-undo.js").extendDeclaration(game, next, decision.opportunityId);
    } else if (decision.type === "undoRouteRepel") {
      require("./route-repel-undo.js").reverse(next, decision);
    } else if (decision.type === "undoRouteAcquisition") {
      require("./route-undo.js").reverse(next, decision);
    } else if (decision.type === "undoRouteReroll") {
      require("./route-undo.js").reverseReroll(next, decision);
    } else {
    const player = next.state.players.find(entry => entry.id === decision.playerId);
    for (const change of decision.changes) {
      if (change.beforeExists) player[change.key] = clone(change.before); else delete player[change.key];
    }
    const removed = new Set(decision.addedLedger.map(entry => entry.id));
    // Keep the old transaction in the private checkpoint; the public log retains
    // the original decision and its reversal. Unrelated ledger rows remain intact.
    next.state.moneyLedger = (next.state.moneyLedger || []).filter(entry => !removed.has(entry.id));
    }
    if (decision.forcedTauntDeclaration) {
      const original = structuredClone(decision.forcedTauntDeclaration);
      const index = next.state.interactionEvents.findIndex(row => row.id === original.id);
      if (index < 0) return fail(409, "The forced-use declaration is missing.");
      next.state.interactionEvents[index] = original;
      next.state.liveTable = { ...(next.state.liveTable || {}), currentPendingEventId: original.id };
      const mirror = (next.activity || []).findIndex(row => row.id === original.id);
      if (mirror >= 0) next.activity[mirror] = structuredClone(original);
    }
    if (decision.directPaydayPaymentIds?.length) {
      try {
        const refunded = require("./payday-costs.js").reverseDirect(next, decision);
        for (const player of next.state.players) player.balance = refunded.state.players.find(row => row.id === player.id).balance;
        next.state.moneyLedger = refunded.state.moneyLedger;
        next.paydayPaymentReceipts = refunded.paydayPaymentReceipts;
      } catch (error) { return fail(409, error.message); }
    }
    const original = (next.state.log || []).find(entry => entry.id === decision.id);
    if (original) { original.undone = true; original.undoneBy = userId; original.undoneAt = now; }
    store.decisions.find(entry => entry.id === decision.id).status = "undone";
    if (pending) { pending.status = "approved"; pending.reviewedBy = userId; pending.reviewedAt = now; }
  }
  (next.state.log ||= []).unshift({ id: randomUUID(), action: "undo-review", category: "other", type: "undo-review",
    timestamp: now, series: next.state.series, gym: next.state.gym, linkedDecisionId: decision.id,
    item: command.command === "undo-referee-use" ? "Host reversed the whole Token use and restored its exact Token" : command.command === "undo-change-balls" ? "Host undid a Route decision and approved changing its Ball choices" : command.command === "undo" ? "Host undid a player decision" : command.command === "request" ? "Player requested an undo" : "Host declined an undo request",
    actorUserId: userId, undoable: false });
  store.receipts.push({ id: command.requestId, userId, fingerprint });
  next.version += 1; next.updatedAt = now;
  return { ok: true, duplicate: false, game: next };
}

module.exports = { capture, reason, view, execute };
