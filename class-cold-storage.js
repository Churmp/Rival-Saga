'use strict';
const { randomUUID } = require('node:crypto');
const { isDeepStrictEqual: equal } = require('node:util');
const life = require('./interaction-situation-lifecycle');
const sourceType = 'class-cold-storage';
const awards = game => game.coldStorageAwards || [];
const pending = game => awards(game).filter(row => !row.choiceId);
const uses = (game, tokenId) => (game.state.tokenConsumptions || []).filter(row => row.tokenId === tokenId && !['refunded', 'undone'].includes(row.status)).map(row => row.id);
const tokenLike = item => item?.id && !item.consumed && !['consumed', 'destroyed', 'removed'].includes(item.status)
  && Number(item.quantity ?? 1) > 0 && (item.type === 'TOKEN' || item.tokenType || require('./token-effect-contract').inventoryDefinitionFor(item));
function tokens(state, playerId) {
  const all = (state.players || []).flatMap(p => p.inventory || []);
  return (state.players?.find(p => p.id === playerId)?.inventory || []).filter(item => tokenLike(item)
    && all.filter(other => other.id === item.id).length === 1);
}
function eventFor(award, now) {
  const event = { id: award.id, sourceType, actorPlayerId: award.playerId, title: 'Cold Storage',
    message: 'Choose a Token to protect in Live Referee.', status: 'open', series: award.series, gym: award.gym,
    phase: award.phase, createdAt: now, transactions: [], payload: { responsesAllowed: false, serverRefereeOwned: true } };
  life.syncActivity(event, { status: 'awaitingRequiredChoice', actingPlayerId: award.playerId,
    requiredAction: 'Choose a Token for Cold Storage.', blockingReason: 'Finish Cold Storage before continuing.' }, { now });
  return event;
}

// Explicit committed-release boundary. Call after the source actually releases
// its own selected material, before capturing/publishing the source decision.
// Use committed release evidence, after protection and before source undo capture.
function attach(game, decision, beforeRecords, now, releasedRecords = game.state.pokemonRecords) {
  const s = game.state, source = require('./class-ability-source').forAbility(s, decision.playerId, 'fisherman.cold-storage');
  if (!source?.record || !source.instanceId) return [];
  const inventory = tokens(s, decision.playerId);
  if (!inventory.length) return [];
  const created = [];
  for (const before of beforeRecords) {
    const matches = (releasedRecords || []).filter(p => p.id === before.id), after = matches[0];
    if (matches.length !== 1 || before.trainerId !== decision.playerId || after.trainerId !== decision.playerId
      || (before.rosterType || 'Active') !== 'Active' || ['Released', 'Removed'].includes(before.status) || before.rental
      || after.status !== 'Released' || after.rosterType !== 'Released' || after.releasedSeries !== s.series
      || Number(after.releasedGym) !== Number(s.gym)) continue;
    const species = require('pokemon-showdown').Dex.species.get(require('./pokemon-identity').normalizePokemonApiName(before.currentSpecies || before.name));
    if (!species.types?.some(type => ['Water', 'Ice'].includes(type))) continue;
    const id = `${sourceType}:${decision.id}:${before.id}`;
    if (awards(game).some(row => row.id === id)) continue;
    const award = { id, sourceId: decision.id, playerId: decision.playerId, pokemonId: before.id,
      pokemonName: before.nickname || before.currentSpecies || before.name, series: s.series, gym: Number(s.gym),
      phase: require('./provisional-declaration-runtime').phaseFor(s), classInstanceId: source.instanceId,
      classSourceKind: source.kind, tokenIds: inventory.map(item => item.id), createdAt: now,
      ...(decision.sessionId ? { sessionId: decision.sessionId } : {}) };
    game.coldStorageAwards = [...awards(game), award];
    const event = eventFor(award, now);
    s.interactionEvents = [...(s.interactionEvents || []), event];
    game.activity = [...(game.activity || []), structuredClone(event)];
    s.liveTable = { ...s.liveTable, currentPendingEventId: s.liveTable?.currentPendingEventId || id };
    created.push(id);
  }
  if (created.length) decision.coldStorageAwards = [...(decision.coldStorageAwards || []), ...created];
  return created;
}
// A hostile source can release Pokemon belonging to several different owners.
function attachReleased(game, originalState, decisionId, releasedIds, now, releasedRecords) {
  const owners = new Map();
  for (const id of new Set(releasedIds || [])) {
    const record = originalState.pokemonRecords.find(p => p.id === id);
    if (!record) continue;
    if (!owners.has(record.trainerId)) owners.set(record.trainerId, []);
    owners.get(record.trainerId).push(record);
  }
  const ids = [];
  for (const [playerId, records] of owners) {
    ids.push(...attach(game, { id: decisionId, playerId }, records, now, releasedRecords));
  }
  return ids.length ? { coldStorageAwards: ids } : {};
}
function view(game, playerId) {
  const award = pending(game).find(row => row.playerId === playerId);
  if (!award) return null;
  const available = tokens(game.state, playerId).filter(item => award.tokenIds.includes(item.id));
  const catalog = require('./token-shop-data');
  return { awardId: award.id, playerId, pokemonName: award.pokemonName, remaining: pending(game).filter(row => row.playerId === playerId).length,
    tokens: available.map(item => {
      const definition = require('./token-effect-contract').inventoryDefinitionFor(item);
      return { id: item.id, name: item.name || definition?.name || 'Token',
        value: require('./token-value').listedValue({ ...item, catalogId: item.catalogId || definition?.id }, catalog),
        description: definition?.rulesText || '' };
    })
      .sort((a, b) => b.value - a.value || a.name.localeCompare(b.name) || a.id.localeCompare(b.id)) };
}
function syncPending(game) {
  const id = game.state.liveTable?.currentPendingEventId;
  if (!id || !game.state.interactionEvents?.some(e => e.id === id && life.isBlocking(e))) {
    game.state.liveTable = { ...game.state.liveTable, currentPendingEventId: game.state.interactionEvents?.find(e => life.isBlocking(e))?.id || '' };
  }
}
function execute(game, userId, c, now = new Date().toISOString()) {
  const fail = (error, status = 409) => ({ ok: false, status, error });
  if (!userId) return fail('Sign in before choosing Cold Storage protection.', 401);
  if (!require('./room-authority').controlledTrainerIds(game, userId).includes(c.playerId)) return fail('Only this Trainer may choose their Token.', 403);
  if (c.command !== 'cold-storage' || ![c.playerId, c.awardId, c.requestId].every(v => typeof v === 'string' && v.trim() && v.length <= 240)
    || typeof c.inventoryId !== 'string' || c.inventoryId.length > 240) return fail('Choose a valid Cold Storage Token.', 400);
  const fingerprint = JSON.stringify([c.playerId, c.awardId, c.inventoryId]);
  const previous = (game.coldStorageReceipts || []).find(row => row.userId === userId && row.requestId === c.requestId);
  if (previous) return previous.fingerprint === fingerprint ? { ok: true, duplicate: true, game } : fail('This request belongs to another choice.');
  if (!Number.isInteger(c.expectedVersion) || c.expectedVersion !== game.version) return fail('Refresh before choosing your Token.');
  const current = game.state.interactionEvents?.find(e => e.id === game.state.liveTable?.currentPendingEventId && life.isBlocking(e))
    || game.state.interactionEvents?.find(e => life.isBlocking(e));
  if (current && current.id !== c.awardId) return fail('Finish the earlier Live Referee choice before Cold Storage.');
  const award = pending(game).find(row => row.id === c.awardId && row.playerId === c.playerId), option = view(game, c.playerId);
  const event = game.state.interactionEvents?.find(e => e.id === c.awardId);
  if (!award || option?.awardId !== award.id || !event || event.status !== 'open'
    || award.series !== game.state.series || award.gym !== Number(game.state.gym)) return fail('This Cold Storage choice is no longer available.');
  if (option.tokens.length ? !option.tokens.some(item => item.id === c.inventoryId) : c.inventoryId !== '') return fail('Choose one of the originally available Tokens you still own.');
  const next = { ...game, state: { ...game.state, players: game.state.players.map(p => ({ ...p, inventory: [...(p.inventory || [])] })),
    interactionEvents: game.state.interactionEvents.map(e => e.id === event.id ? structuredClone(e) : e), log: [...(game.state.log || [])] },
    coldStorageAwards: awards(game).map(row => ({ ...row })), coldStorageReceipts: [...(game.coldStorageReceipts || [])],
    undoFoundation: { ...(game.undoFoundation || { requests: [], receipts: [] }), decisions: [...(game.undoFoundation?.decisions || [])] } };
  const id = `${sourceType}-choice:${randomUUID()}`, owner = next.state.players.find(p => p.id === c.playerId);
  const index = owner.inventory.findIndex(item => item.id === c.inventoryId), before = index < 0 ? null : structuredClone(owner.inventory[index]);
  if (before) owner.inventory[index] = { ...before, coldStorageProtection: { sourceId: award.id, playerId: c.playerId,
    inventoryId: c.inventoryId, series: award.series, gym: award.gym, createdAt: now } };
  const resolved = next.state.interactionEvents.find(e => e.id === event.id);
  resolved.status = 'resolved'; resolved.resolvedAt = now;
  life.syncActivity(resolved, { status: 'resolved', actingPlayerId: c.playerId }, { now });
  next.activity = (game.activity || []).map(e => e.id === event.id ? structuredClone(resolved) : e);
  next.coldStorageAwards.find(row => row.id === award.id).choiceId = id;
  syncPending(next);
  const entry = { id, playerId: c.playerId, type: sourceType, action: 'class', category: 'classes', series: award.series,
    gym: award.gym, phase: award.phase, timestamp: now, item: before ? `Cold Storage protected ${option.tokens.find(item => item.id === before.id).name}.` : 'Cold Storage completed: no eligible Tokens remain.', undoable: true,
    ...(award.sessionId ? { actionServiceSessionId: award.sessionId } : {}) };
  next.state.log.unshift(entry);
  next.undoFoundation.decisions.push({ id, type: 'undoColdStorage', status: 'available', playerId: c.playerId,
    awardId: award.id, sourceId: award.sourceId, series: award.series, gym: award.gym, before,
    after: before ? structuredClone(owner.inventory[index]) : null, beforeEvent: structuredClone(event), consumptionIds: before ? uses(game, before.id) : [],
    afterPendingId: next.state.liveTable?.currentPendingEventId || '',
    beforePending: { hadLiveTable: !!game.state.liveTable, hadPointer: Object.hasOwn(game.state.liveTable || {}, 'currentPendingEventId'), id: game.state.liveTable?.currentPendingEventId || '' },
    ...(award.sessionId ? { sessionId: award.sessionId } : {}) });
  next.coldStorageReceipts.push({ userId, requestId: c.requestId, fingerprint });
  next.version++; next.updatedAt = now;
  return { ok: true, game: next };
}
function reason(game, d) {
  if (game.state.series !== d.series || Number(game.state.gym) !== d.gym || awards(game).find(r => r.id === d.awardId)?.choiceId !== d.id)
    return 'Correct Cold Storage in its original Gym.';
  if (d.after) {
    if (uses(game, d.after.id).some(id => !d.consumptionIds?.includes(id))) return 'Undo later use of this exact Token first.';
    const copies = game.state.players.flatMap(p => (p.inventory || []).filter(i => i.id === d.after.id).map(item => ({ playerId: p.id, item })));
    if (copies.length !== 1 || copies[0].playerId !== d.playerId || !equal(copies[0].item, d.after)) return 'Undo later use or changes to this exact Token first.';
  }
  return '';
}
function reverse(game, d) {
  const blocked = reason(game, d); if (blocked) throw Error(blocked);
  if (d.before) {
    const owner = game.state.players.find(p => p.id === d.playerId);
    owner.inventory[owner.inventory.findIndex(item => item.id === d.after.id)] = structuredClone(d.before);
  }
  game.coldStorageAwards = awards(game).map(row => { if (row.id !== d.awardId) return row; const copy = { ...row }; delete copy.choiceId; return copy; });
  game.state.interactionEvents = game.state.interactionEvents.map(e => e.id === d.awardId ? structuredClone(d.beforeEvent) : e);
  game.activity = (game.activity || []).map(e => e.id === d.awardId ? structuredClone(d.beforeEvent) : e);
  // Restore the source's exact Referee focus. Reopening this choice must not
  // manufacture a later dependency for its release/recovery source inverse.
  const current = game.state.liveTable?.currentPendingEventId;
  if (d.beforePending && (!current || current === d.afterPendingId || current === d.awardId || !game.state.interactionEvents.some(e => e.id === current && life.isBlocking(e)))) {
    game.state.liveTable = { ...game.state.liveTable };
    if (d.beforePending.hadPointer) game.state.liveTable.currentPendingEventId = d.beforePending.id;
    else delete game.state.liveTable.currentPendingEventId;
    if (!d.beforePending.hadLiveTable && !Object.keys(game.state.liveTable).length) delete game.state.liveTable;
  } else syncPending(game);
}
function sourceReason(game, d) {
  for (const id of d.coldStorageAwards || []) {
    const rows = awards(game).filter(row => row.id === id);
    if (rows.length !== 1 || rows[0].sourceId !== d.id || rows[0].choiceId) return 'Undo the Cold Storage Token choices from this release first.';
    if (!game.state.interactionEvents?.some(e => e.id === id && e.sourceType === sourceType && e.status === 'open')) return 'Restore the pending Cold Storage choice first.';
  }
  return '';
}
function reverseSource(game, d) {
  const ids = new Set(d.coldStorageAwards || []);
  game.coldStorageAwards = awards(game).filter(row => !ids.has(row.id));
  game.state.interactionEvents = (game.state.interactionEvents || []).filter(e => !ids.has(e.id));
  game.activity = (game.activity || []).filter(e => !ids.has(e.id));
  syncPending(game);
}
function snapshotConflict(game, incoming) {
  if (['coldStorageAwards', 'coldStorageReceipts'].some(key => Object.hasOwn(incoming, key))) return 'Cold Storage requires its server command.';
  const events = s => (s.interactionEvents || []).filter(e => e.sourceType === sourceType);
  if (!equal(events(game.state || {}), events(incoming))) return 'Cold Storage choices require their server command.';
  const phase = s => { const p = require('./provisional-declaration-runtime').phaseStateRecord(s); return [p?.currentPhase || s.currentPhase, p?.flowState, p?.battlePhase?.substep]; };
  if (pending(game).length && (incoming.series !== game.state.series || Number(incoming.gym) !== Number(game.state.gym)
    || !equal(phase(game.state), phase(incoming))))
    return 'Finish Cold Storage before advancing the game.';
  return '';
}
module.exports = { syncPending, attach, attachReleased, pending, view, execute, reason, reverse, sourceReason, reverseSource, snapshotConflict, sourceType };
