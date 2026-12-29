'use strict';
const lifecycle = require('./interaction-situation-lifecycle');
const { candidates } = require('./series-carryover-rules');
const { phaseFor } = require('./provisional-declaration-runtime');
const sourceType = 'youngster-partner-replacement';

function partner(state, playerId) {
  const source = require('./class-ability-source').forClass(state, playerId, 'Youngster');
  return source?.kind === 'primary' ? source.record : null;
}
function stage(state, now) {
  let next = state;
  for (const player of state.players || []) {
    const record = partner(state, player.id);
    const departed = record?.partnerPokemonId || record?.departedPartnerPokemonId;
    if (!departed) continue;
    const roster = candidates(state, player.id);
    if (roster.some(mon => mon.id === record.partnerPokemonId)) continue;
    const id = [sourceType, record.instanceId, player.id, state.series, state.gym].join(':');
    if (state.interactionEvents?.some(event => event.id === id)) continue;
    if (next === state) next = { ...state, classStateByPlayerId: { ...state.classStateByPlayerId } };
    const updated = { ...record, departedPartnerPokemonId: departed };
    delete updated.partnerPokemonId;
    next.classStateByPlayerId[player.id] = updated;
    if (!roster.length) continue;
    const event = { id, actorPlayerId: player.id, sourceType, title: 'Choose a Partner',
      message: 'Mark a Pokémon from your Active Roster as your new Partner.', phase: 'action',
      series: state.series, gym: state.gym, status: 'open', createdAt: now, transactions: [],
      payload: { classInstanceId: record.instanceId, responsesAllowed: false, serverRefereeOwned: true } };
    lifecycle.syncActivity(event, { status: 'awaitingRequiredChoice', actingPlayerId: player.id,
      requiredAction: event.message, blockingReason: 'Choose your new Partner.' }, { now });
    next.interactionEvents = [...(next.interactionEvents || []), event];
    const current = next.interactionEvents.find(e => e.id === next.liveTable?.currentPendingEventId && lifecycle.isBlocking(e));
    next.liveTable = { ...next.liveTable, currentPendingEventId: (current || next.interactionEvents.find(e => lifecycle.isBlocking(e))).id };
  }
  return next;
}
function view(game, playerId) {
  const s = game.state, record = partner(s, playerId);
  if (!record?.departedPartnerPokemonId || record.partnerPokemonId || phaseFor(s) !== 'action') return null;
  const event = s.interactionEvents?.find(e => e.sourceType === sourceType && e.status === 'open' && e.actorPlayerId === playerId
    && e.payload.classInstanceId === record.instanceId && e.series === s.series && Number(e.gym) === Number(s.gym));
  return event ? { eventId: event.id, playerId, options: candidates(s, playerId).map(p => ({ id: p.id, name: p.nickname || p.name })) } : null;
}
function execute(game, userId, c, now) {
  const fail = (error, status = 409) => ({ ok: false, status, error });
  if (!userId || !require('./room-authority').controlledTrainerIds(game, userId).includes(c.playerId)) return fail('Only the owner can choose.', 403);
  if (![c.requestId,c.eventId,c.pokemonId].every(v => typeof v === 'string' && v.length > 0 && v.length <= 240)) return fail('Invalid Partner choice.', 400);
  const fingerprint = JSON.stringify([sourceType,c.playerId,c.eventId,c.pokemonId]);
  const receipt = game.rosterReceipts?.find(r => r.id === c.requestId && r.userId === userId);
  if (receipt) return receipt.fingerprint === fingerprint ? { ok: true, duplicate: true, game } : fail('Request already used.');
  if (c.expectedVersion !== game.version) return fail('Refresh before choosing a Partner.');
  const choice = view(game, c.playerId);
  if (choice?.eventId !== c.eventId || game.state.liveTable?.currentPendingEventId !== c.eventId || !choice.options.some(p => p.id === c.pokemonId)) return fail('Choose a current Pokémon for the pending Partner choice.');
  const s = game.state, record = { ...s.classStateByPlayerId[c.playerId], partnerPokemonId: c.pokemonId };
  delete record.departedPartnerPokemonId;
  const events = s.interactionEvents.map(e => {
    if (e.id !== c.eventId) return e;
    const done = structuredClone(e);
    done.status = 'resolved'; done.resolvedAt = now;
    lifecycle.syncActivity(done, { status: 'resolved', actingPlayerId: c.playerId }, { now });
    return done;
  });
  const entry = { id: require('node:crypto').randomUUID(), linkedEventId: c.eventId, playerId: c.playerId, playerIds: [c.playerId],
    type: sourceType, action: 'class', category: 'classes', phase: 'action', gym: s.gym, series: s.series, timestamp: now,
    item: 'Youngster marked a new Partner.', undoable: true };
  const next = { ...game, version: game.version + 1, updatedAt: now,
    rosterReceipts: [...(game.rosterReceipts || []), { id: c.requestId, userId, fingerprint }],
    state: { ...s, interactionEvents: events, liveTable: { ...s.liveTable, currentPendingEventId: events.find(e => lifecycle.isBlocking(e))?.id || '' },
      classStateByPlayerId: { ...s.classStateByPlayerId, [c.playerId]: record }, log: [entry,...(s.log || [])] } };
  const decision = require('./referee-resolution-undo').capture(game, next, entry);
  next.undoFoundation = { ...(game.undoFoundation || { requests: [], receipts: [] }), decisions: [...(game.undoFoundation?.decisions || []), decision] };
  return { ok: true, game: next };
}
module.exports = { stage, view, execute, sourceType };
