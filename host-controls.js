"use strict";

const { randomUUID } = require("node:crypto");
const { isDeepStrictEqual: equal } = require("node:util");
const authority = require("./room-authority");
const timing = require("./provisional-declaration-runtime");
const tokens = require("./token-effect-contract");
const roster = require("./roster-repair");
const resourceRepairs = require("./host-resource-repairs");

const phases = {
  start: "Start of Gym", action: "Action", battle: "Battle",
  "battle-results": "Battle Results", shop: "Shop"
};
const evolutionReset = require("./host-evolution-reset");
const actionLabels = {
  "reset-evolution": "Evolution reset",
  ...resourceRepairs.labels,
  "add-pokemon": "Roster addition", "rename-pokemon": "Pokémon nickname correction", "force-release": "Forced Pokémon release",
  "grant-token": "Token grant", "remove-token": "Token removal", "set-balance": "Balance correction",
  "cancel-class-reroll": "Cancel pending Class Reroll"
};
const categories = { roster: "Roster", inventory: "Inventory", balance: "Balance", phase: "Phase status" };
// Reroll is usable at its contextual result even though generic activation is blocked.
const grantable = token => token.id === "reroll-token" || tokens.activationUsabilityFor(token).ok;
const repairTickets = require("./shop-data").utilityShopData.filter(item =>
  item.type === "TICKET" && ["game-corner", "legacy"].includes(item.tokenType));
const fail = (status, error) => ({ ok: false, status, error });
const text = (value, length) => typeof value === "string" && value.trim().length > 0 && value.length <= length;

function kitPicks(game) {
  const picks = [...(game.starterKitHistory || [])];
  // Older rooms retained only the selected kit. A later Series replaces the rolls.
  const starter = game.state?.seriesStarter;
  for (const roll of starter?.rolls || []) {
    if (!roll.kit || picks.some(row => row.playerId === roll.playerId && row.series === starter.series)) continue;
    picks.push({ playerId: roll.playerId, series: starter.series, starter: roll.name,
      selected: roll.kit.name, offers: [roll.kit] });
  }
  for (const receipt of game.seriesStarterReceipts || []) {
    if (!receipt.kitName || picks.some(row => row.playerId === receipt.playerId && row.series === receipt.series)) continue;
    picks.push({ playerId: receipt.playerId, series: receipt.series, selected: receipt.kitName, offers: [] });
  }
  return picks;
}

function metadata(game, user, { logOnly = false } = {}) {
  if (!authority.members(game).some(member => member.userId === user.id)) return fail(403, "Join this room to view its Host Log.");
  const canRepair = authority.ownerId(game) === user.id;
  return { ok: true, canRepair, entries: (game.hostAudit || []).map(({ reason, ...entry }) => entry),
    ...(canRepair && !logOnly ? { options: {
      kitPicks: kitPicks(game),
      trainers: (game.state?.players || []).map(({ id, name }) => ({ id, name })),
      tokens: [...tokens.list.filter(grantable), ...repairTickets].map(({ id, name }) => ({ id, name })),
      context: context(game.state || {}),
      pendingClassReroll: (game.state?.interactionEvents || []).find(row => row.status === "open"
        && row.payload?.tokenId === "reroll-token" && row.payload?.rebrandSessionId)?.id || ""
    } } : {}) };
}

function context(state) {
  return { series: state.series, gym: state.gym, phase: timing.phaseFor(state) };
}

function audit(game, user, id, verb, label, now, { reason, decisionId } = {}) {
  const player = user.displayName || "Room host";
  (game.hostAudit ||= []).unshift({ id, player, title: `${player} ${verb.toLowerCase()} ${label}`,
    item: `${verb} ${label}`, ...context(game.state), timestamp: now, ...(decisionId ? { decisionId } : {}),
    ...(reason ? { reason } : {}) });
}

function inspect(game, body) {
  const state = game.state;
  if (body.area === "phase") {
    if (!Object.hasOwn(phases, body.phase)) throw Error("Choose a Gym phase.");
    const stage = timing.phaseStateRecord(state) || {};
    const blockers = [];
    if (body.phase === "start" && timing.phaseFor(state) === "start" && state.openingFlow && state.openingFlow.stage !== "complete") {
      blockers.push("Finish the opening procedures and pre-Gym decisions in Live Referee.");
    }
    if (body.phase === "action" && timing.phaseFor(state) === "action") {
      const next = { series: state.series, gym: state.gym, currentPhase: "battle" };
      blockers.push(require("./action-operation-readiness").phaseTransitionBlockReason(state, next, { enforceRemaining: true }));
    }
    if (body.phase === "battle-results" && timing.phaseFor(state) === "battle-results") {
      const boundary = require("./post-payout-boundary");
      blockers.push(stage.flowState === "victoryRoad" ? boundary.shopReason(game) : boundary.entryReason(game));
    }
    if (body.phase === "shop" && timing.phaseFor(state) === "battle-results") {
      blockers.push(require("./post-payout-boundary").shopReason(game));
    }
    return { label: `${phases[body.phase]} phase status`, data: {
      current: timing.phaseFor(state) === body.phase,
      history: (stage.phaseHistory || []).filter(entry => entry.phase === body.phase)
        .map(({ enteredAt, completedAt }) => ({ enteredAt, completedAt })),
      blockers: blockers.filter(Boolean)
    } };
  }
  const player = (state.players || []).find(row => row.id === body.playerId);
  if (!player || !Object.hasOwn(categories, body.area)) throw Error("Choose a current Trainer and repair area.");
  // The room sees the kind of inspection. Exact records and private repair reasons stay scoped.
  const label = categories[body.area].toLowerCase();
  if (body.area === "balance") return { label, data: { balance: Number(player.balance || 0) } };
  if (body.area === "inventory") return { label, data: { records: (player.inventory || [])
    .filter(item => tokens.inventoryDefinitionFor(item) && item.type === "TOKEN").map(({ id, name }) => ({ id, name })) } };
  return { label, data: { records: (state.pokemonRecords || []).filter(p => p.trainerId === player.id
    && !p.rental && !["Released", "Removed"].includes(p.status)).map(p => ({ id: p.id,
    name: p.currentSpecies || p.name, nickname: p.nickname || "" })) } };
}

function references(value, id) {
  if (typeof value === "string") return value === id;
  return Boolean(value && typeof value === "object" && Object.values(value).some(child => references(child, id)));
}

function tokenBusy(game, id) {
  const state = game.state;
  const active = (state.interactionEvents || []).filter(event => !["resolved", "completed", "cancelled", "undone"].includes(event.status));
  const trades = (state.transactions || []).filter(row => !["accepted", "declined", "completed", "cancelled", "undone", "rejected"].includes(row.status));
  return references(active, id) || references(trades, id)
    || references((state.actionServiceSessions || []).filter(row => row.status === "active"), id);
}

function plan(game, repair, now) {
  const state = game.state, player = (state.players || []).find(row => row.id === repair.playerId);
  if (!player || !Object.hasOwn(actionLabels, repair.action)) throw Error("Choose a current Trainer and repair.");
  if (repair.action === "reset-evolution") return evolutionReset.plan(game, player, repair, now);
  if (Object.hasOwn(resourceRepairs.labels, repair.action)) return resourceRepairs.plan(state, player, repair);
  if (repair.action === "force-release") {
    const pokemon = require("./roster-commands").releaseTarget(game, player.id, repair.recordId);
    return { player, pokemon, before: pokemon.rosterType || pokemon.status, after: "Released" };
  }
  if (repair.action === "set-balance") {
    const before = Number(player.balance || 0), after = repair.value;
    if (!Number.isSafeInteger(before) || !Number.isSafeInteger(after) || after < 0 || after > 999999999 || before === after) throw Error("Enter a different whole-dollar balance between 0 and 999,999,999.");
    return { player, before, after };
  }
  if (repair.action === "rename-pokemon") {
    const matches = (state.pokemonRecords || []).filter(row => row.id === repair.recordId);
    const pokemon = matches.length === 1 && matches[0];
    if (!pokemon || pokemon.trainerId !== player.id || pokemon.rental || ["Released", "Removed"].includes(pokemon.status)) throw Error("Choose one available Pokémon.");
    const before = pokemon.nickname || "", after = repair.value;
    if (typeof after !== "string" || after.length > 40 || before === after) throw Error("Enter a different nickname of up to 40 characters.");
    return { player, pokemon, before, after };
  }
  if (repair.action === "add-pokemon") {
    const species = roster.speciesFor(repair.value);
    if (!species) throw Error("Choose a supported Pokémon species or form.");
    return { player, before: null, after: species.name };
  }
  if (repair.action === "grant-token") {
    const ticket = repairTickets.find(item => item.id === repair.value);
    if (ticket) return { player, ticket, before: null, after: ticket.name };
    const token = tokens.definitions[repair.value];
    if (!token || token.id !== repair.value || !grantable(token)) throw Error("Choose an available Token from the catalog.");
    return { player, token, before: null, after: token.name };
  }
  const matches = state.players.flatMap(row => (row.inventory || []).filter(item => item.id === repair.recordId));
  const item = matches.length === 1 && matches[0];
  const token = item && tokens.inventoryDefinitionFor(item);
  if (!token || !player.inventory.includes(item) || item.type !== "TOKEN" || item.temporary || item.copied || item.reserved
    || item.consumed || item.tokenRuntimeState || (item.status && item.status !== "available")
    || (item.quantity !== undefined && Number(item.quantity) !== 1) || tokenBusy(game, item.id)) {
    throw Error("Choose one unreserved permanent Token with no active dependencies.");
  }
  return { player, item, before: token.name, after: null };
}

function apply(game, user, receipt, now) {
  if (receipt.repair.action === "cancel-class-reroll") {
    const { decision } = require("./referee-route-reroll").pendingClassCancellation(game, receipt.repair.recordId);
    const next = structuredClone(game);
    require("./referee-resolution-undo").reverse(next, decision, { wholeUse: true, now, userId: user.id });
    // Preserve the refund as terminal history when checking older undo dependencies.
    (next.undoFoundation ||= { decisions: [], requests: [], receipts: [] }).decisions.push({
      id: decision.id, type: "undoRefereeResolution", activityId: decision.activityId,
      playerId: decision.playerId, status: "undone"
    });
    const declaration = next.state.log.find(row => row.linkedEventId === decision.activityId && row.type === "interaction-declaration");
    if (declaration) Object.assign(declaration, { undone: true, undoneBy: user.id, undoneAt: now });
    audit(next, user, randomUUID(), "Reversed", "the pending Class Reroll and refunded its Token", now,
      { reason: receipt.repair.reason, decisionId: declaration?.id });
    next.version += 1;
    next.updatedAt = now;
    return { ok: true, game: next };
  }
  const repair = receipt.repair, planned = plan(game, repair, now), id = randomUUID();
  const { before, after } = planned;
  if (repair.action === "add-pokemon" || repair.action === "force-release") {
    const result = repair.action === "force-release"
      ? require("./roster-commands").forceRelease(game, user.id, repair.playerId, repair.recordId, `host:${receipt.id}`, now)
      : roster.execute(game, user.id, { command: "repair-add", playerId: repair.playerId,
      species: after, requestId: `host:${receipt.id}`, reason: "Host roster correction", expectedVersion: game.version }, now);
    if (!result.ok) return result;
    const decisionId = result.game.state.log[0].id;
    audit(result.game, user, decisionId, "Changed", actionLabels[repair.action].toLowerCase(), now,
      { reason: repair.reason, decisionId });
    return { ok: true, game: result.game };
  }
  const next = structuredClone(game), state = next.state;
  const player = state.players.find(row => row.id === repair.playerId);
  const decision = { id, type: "undoHostCorrection", action: repair.action, playerId: player.id,
    phaseState: structuredClone(state.phaseState), series: state.series, gym: state.gym,
    status: "available", before, after };
  if (repair.action === "reset-evolution") {
    delete decision.before;
    decision.changes = planned.changes;
    evolutionReset.write(state, planned.changes);
  } else if (Object.hasOwn(resourceRepairs.labels, repair.action)) {
    resourceRepairs.apply(state, player, decision, now);
  } else if (repair.action === "set-balance") {
    const ledger = { id: randomUUID(), playerId: player.id, player: player.name, series: state.series,
      gym: state.gym, phase: timing.phaseFor(state), amount: after - before, balanceBefore: before,
      balanceAfter: after, direction: after > before ? "gain" : "spend", sourceType: "host-correction",
      sourceLabel: "Host balance correction", timestamp: now };
    player.balance = after;
    (state.moneyLedger ||= []).unshift(ledger);
    decision.ledger = ledger;
    decision.ledgerIds = state.moneyLedger.filter(row => row.playerId === player.id).map(row => row.id);
  } else if (repair.action === "rename-pokemon") {
    decision.recordId = planned.pokemon.id;
    state.pokemonRecords.find(p => p.id === decision.recordId).nickname = after;
  } else if (repair.action === "grant-token") {
    const { token, ticket } = planned;
    const catalog = ticket ? { ...ticket, catalogId: ticket.id }
      : { name: token.name, type: "TOKEN", canonicalDefinitionId: token.id, tokenType: token.timingCategory };
    decision.item = { ...catalog, id: randomUUID(), source: "Host correction", createdAt: now };
    (player.inventory ||= []).unshift(decision.item);
  } else {
    decision.item = planned.item;
    player.inventory = player.inventory.filter(item => item.id !== planned.item.id);
  }
  const label = actionLabels[repair.action].toLowerCase();
  const detail = repair.action === "reset-evolution" ? label + " · " + after + " Pokémon" : repair.action === "set-balance" ? `${label} for ${player.name} ($${before} → $${after})` : label;
  (state.log ||= []).unshift({ id, action: "admin", type: "host-correction", category: "other", item: label,
    player: user.displayName, ...context(state), timestamp: now, undoable: true,
    undoData: { actionType: decision.type, playerId: player.id } });
  (next.undoFoundation ||= { decisions: [], requests: [], receipts: [] }).decisions.push(decision);
  audit(next, user, id, "Changed", detail, now, { reason: repair.reason, decisionId: id });
  next.version += 1;
  next.updatedAt = now;
  return { ok: true, game: next };
}

function execute(game, user, body, now) {
  if (authority.ownerId(game) !== user.id) return fail(403, "Only the current room host can use Host Controls.");
  if (!game.state || !text(body.requestId, 100) || !["inspect", "preview", "apply"].includes(body.command)) return fail(400, "Choose a valid host operation.");
  const previous = (game.hostRepairReceipts || []).find(row => row.userId === user.id && row.id === body.requestId);
  const fingerprint = JSON.stringify([body.command, body.area, body.phase, body.playerId, body.action, body.recordId, body.value, body.reason]);
  try {
    if (body.command === "apply") {
      if (!previous?.repair) return fail(409, "Open a repair preview first.");
      if (previous.applied) return { ok: true, duplicate: true, version: game.version };
      if (previous.version !== game.version) return fail(409, "The room changed. Open a new preview before applying the repair.");
      const result = apply(game, user, previous, now);
      if (result.ok) result.game.hostRepairReceipts.find(row => row.id === previous.id && row.userId === user.id).applied = true;
      return result;
    }
    if (previous) {
      return previous.fingerprint === fingerprint && previous.version === game.version
        ? { ok: true, duplicate: true, data: previous.data, version: game.version }
        : fail(409, "Open a new inspection or preview for the current room.");
    }
    const repair = body.command === "preview" ? { action: body.action, playerId: body.playerId,
      recordId: body.recordId, value: typeof body.value === "string" ? body.value.trim() : body.value, reason: body.reason?.trim?.() } : null;
    if (repair && !text(repair.reason, 500)) return fail(400, "Enter a reason of up to 500 characters.");
    if (repair && body.expectedVersion !== game.version) return fail(409, "The room changed. Open a new preview before applying the repair.");
    let result;
    if (repair?.action === "cancel-class-reroll") {
      const { decision, result: savedClass } = require("./referee-route-reroll").pendingClassCancellation(game, repair.recordId);
      const trainer = game.state.players.find(player => player.id === decision.playerId)?.name;
      result = { label: "pending Class Reroll cancellation preview", data: { trainer, before: "Reroll awaiting responses", after: "Original Class result ready to confirm" } };
      if (authority.controlledTrainerIds(game, user.id).includes(decision.playerId)) result.data.savedClass = savedClass;
    } else if (repair) {
      const { before, after, player } = plan(game, repair, now);
      result = { label: `${actionLabels[repair.action].toLowerCase()} preview`, data: { before, after, trainer: player.name } };
    } else result = inspect(game, body);
    const next = Object.defineProperties({}, Object.getOwnPropertyDescriptors(game));
    next.hostAudit = [...(game.hostAudit || [])];
    next.hostRepairReceipts = [...(game.hostRepairReceipts || [])];
    audit(next, user, randomUUID(), "Viewed", result.label, now);
    next.hostRepairReceipts.push({ id: body.requestId, userId: user.id, fingerprint, version: game.version, repair, data: result.data });
    return { ok: true, game: next, data: result.data };
  } catch (error) {
    return fail(409, error.message);
  }
}

function undoReason(game, decision) {
  const player = game.state.players.find(row => row.id === decision.playerId);
  if (!player) return "The Trainer is no longer in this room.";
  if (decision.action === "reset-evolution") return evolutionReset.undoReason(game, decision);
  if (decision.resource) return resourceRepairs.undoReason(game.state, player, decision);
  if (decision.ledger) {
    const rows = (game.state.moneyLedger || []).filter(row => row.playerId === player.id);
    return player.balance === decision.after && equal(rows.map(row => row.id), decision.ledgerIds) && equal(rows[0], decision.ledger)
      ? "" : "Reverse later balance or ledger changes first.";
  }
  if (decision.recordId) {
    const pokemon = game.state.pokemonRecords.find(row => row.id === decision.recordId);
    return pokemon?.trainerId === player.id && pokemon.nickname === decision.after ? "" : "The Pokémon or nickname changed after the correction.";
  }
  const items = game.state.players.flatMap(row => (row.inventory || []).filter(item => item.id === decision.item.id));
  const matches = decision.action === "grant-token" ? items.length === 1 && equal(items[0], decision.item)
    && player.inventory.some(item => item.id === decision.item.id) : items.length === 0;
  return matches && !tokenBusy(game, decision.item.id) ? "" : "Later inventory or gameplay changes depend on this Token.";
}

function reverse(game, decision) {
  const state = game.state, player = state.players.find(row => row.id === decision.playerId);
  if (decision.action === "reset-evolution") return evolutionReset.write(state, decision.changes, true);
  if (decision.resource) return resourceRepairs.reverse(state, player, decision);
  if (decision.ledger) {
    player.balance = decision.before;
    state.moneyLedger = state.moneyLedger.filter(row => row.id !== decision.ledger.id);
  } else if (decision.recordId) {
    state.pokemonRecords.find(row => row.id === decision.recordId).nickname = decision.before;
  } else if (decision.action === "grant-token") {
    player.inventory = player.inventory.filter(item => item.id !== decision.item.id);
  } else (player.inventory ||= []).unshift(structuredClone(decision.item));
}

function recordReversal(game, user, decisionId, now) {
  if (!game.hostAudit?.some(row => row.decisionId === decisionId && row.id === decisionId)) return;
  audit(game, user, randomUUID(), "Reversed", "a host correction", now, { decisionId });
}

function snapshotConflict(game, incoming) {
  const rows = state => (state?.moneyLedger || []).filter(row => row.sourceType === "host-correction");
  return equal(rows(game.state), rows(incoming)) ? "" : "Host balance correction history requires the Host Controls or Undo command.";
}

module.exports = { metadata, execute, undoReason, reverse, recordReversal, snapshotConflict };
