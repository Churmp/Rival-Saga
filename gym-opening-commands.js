'use strict';
const { isDeepStrictEqual: equal } = require('node:util');
const { createHash } = require('node:crypto');
const authority = require('./room-authority');
const key = state => `${state.series}:G${state.gym}`;
const phase = state => state.phaseState?.[key(state)]?.currentPhase || state.currentPhase;
const fail = (reason, status = 409) => ({ ok: false, status, reason });
// Captured only for this opening decision, never on routine Referee clicks.
function dependencyStamp(state) {
  const hash = createHash('sha256');
  for (const name of ['series', 'gym', 'currentPhase', 'phaseState', 'players', 'pokemonRecords',
    'interactionEvents', 'transactions', 'moneyLedger', 'lingeringStatuses', 'gymResults', 'log']) {
    hash.update(name).update(JSON.stringify(state[name] ?? null));
  }
  return hash.digest('hex');
}
function execute(game, body, userId, now) {
  if (!userId || authority.ownerId(game) !== userId) return fail('Only the room host can manage Gym opening.', userId ? 403 : 401);
  if (!['stage', 'resolve', 'undo'].includes(body.command) || typeof body.requestId !== 'string' || !body.requestId.trim() || body.requestId.length > 160) return fail('A valid opening command and request ID are required.', 400);
  const ledger = game.gymOpeningLedger || { schemaVersion: 1, instances: [], receipts: [], events: [] };
  if (ledger.schemaVersion !== 1) return fail('Unsupported opening ledger.');
  const prior = ledger.receipts.find(row => row.requestId === body.requestId);
  if (prior) return prior.command === body.command && prior.gymKey === body.gymKey
    ? { ok: true, duplicate: true } : fail('This request ID belongs to another command.');
  if (!Number.isInteger(body.expectedVersion)) return fail('expectedVersion is required.', 400);
  if (body.expectedVersion !== game.version) return fail('The game changed. Refresh before continuing.');
  const state = game.state;
  if (!Number.isInteger(state.gym) || state.gym < 1 || state.gym > 9) return fail('Invalid Gym.');
  if (body.gymKey !== key(state) || phase(state) !== 'start') return fail('Opening work requires the current Gym Start phase.');
  const existing = ledger.instances.find(row => row.gymKey === body.gymKey);
  let instance;
  let players = state.players;
  if (body.command === 'stage') {
    if (!state.testingTools?.freeMode) return fail('Named Modifier setup is available only in Demo Mode. Natural generation is not enabled.');
    if (existing) return fail('This Gym already has a saved opening. Resume it.');
    if (!(players?.length) || players.some(p => !p.id || !Number.isFinite(p.balance)) || new Set(players.map(p => p.id)).size !== players.length) return fail('Opening needs valid Trainer balances and unique seats.');
    if ((state.interactionEvents || []).some(e => !['resolved', 'cancelled', 'completed', 'undone'].includes(e.status))) return fail('Finish the pending interaction before staging opening.');
    instance = { id: `opening:${body.gymKey}:league-stimulus`, gymKey: body.gymKey, series: state.series, gym: state.gym,
      modifierId: 'league-stimulus', source: 'controlled-qa', rulesVersion: '2026-11-20', status: 'pending', activationOrder: 1, createdAt: now };
  } else {
    if (!existing) return fail('There is no saved opening for this Gym.');
    instance = { ...existing };
    if (body.command === 'resolve') {
      if (instance.status !== 'pending') return fail('League Stimulus already resolved.');
      if (players.some(p => !Number.isFinite(p.balance) || !Number.isSafeInteger(p.balance + 3000))) return fail('Invalid Trainer balance.');
      instance.grants = players.map(p => ({ playerId: p.id, before: p.balance, amount: 3000, after: p.balance + 3000 }));
      players = players.map(p => ({ ...p, balance: p.balance + 3000 }));
      instance.status = 'resolved'; instance.resolvedAt = now;
    } else {
      if (instance.status !== 'resolved') return fail('Only a resolved opening can be undone.');
      if (instance.dependencyStamp !== dependencyStamp(state)) return fail('Later gameplay depends on this opening. Undo those decisions first.');
      players = players.map(p => ({ ...p, balance: instance.grants.find(g => g.playerId === p.id).before }));
      instance.status = 'pending'; instance.undoneAt = now;
      delete instance.dependencyStamp;
    }
  }
  const event = { id: `opening-audit:${body.requestId}`, type: 'gym-opening', command: body.command, instanceId: instance.id,
    actorUserId: userId, timestamp: now, item: body.command === 'resolve' ? 'League Stimulus: every Trainer gained $3,000.'
      : body.command === 'undo' ? 'Host undid League Stimulus. Opening is pending again.' : 'Demo opening staged: League Stimulus.' };
  const view = { id: instance.id, gymKey: instance.gymKey, modifierId: instance.modifierId, source: instance.source, status: instance.status };
  const entries = body.command === 'stage' ? [] : players.map(p => ({ id: `${event.id}:${p.id}`, playerId: p.id,
    amount: body.command === 'undo' ? -3000 : 3000, direction: body.command === 'undo' ? 'spend' : 'gain',
    sourceType: 'gym-opening', sourceLabel: 'League Stimulus', instanceId: instance.id, timestamp: now,
    series: state.series, gym: state.gym, balanceBefore: state.players.find(old => old.id === p.id).balance, balanceAfter: p.balance }));
  const nextState = { ...state, players, gymOpening: view, log: [event, ...(state.log || [])],
    moneyLedger: [...entries, ...(state.moneyLedger || [])] };
  if (body.command === 'resolve') instance.dependencyStamp = dependencyStamp(nextState);
  return { ok: true, game: { ...game, state: nextState, gymOpeningLedger: { ...ledger,
    instances: [...ledger.instances.filter(row => row.id !== instance.id), instance],
    receipts: [...ledger.receipts, { requestId: body.requestId, command: body.command, gymKey: body.gymKey }], events: [...ledger.events, event] } } };
}
function snapshotConflict(game, next) {
  if (!equal(game.state?.gymOpening, next.gymOpening) || Object.hasOwn(next, 'gymOpeningLedger')) return 'Gym opening is server-owned.';
  for (const event of game.gymOpeningLedger?.events || []) {
    if (!equal((next.log || []).find(row => row.id === event.id), event)) return 'Opening history must be retained unchanged.';
  }
  const moneyRows = state => (state?.moneyLedger || []).filter(row => row.sourceType === 'gym-opening');
  if (!equal(moneyRows(game.state), moneyRows(next))) return 'Opening money history is server-owned.';
  if (game.state?.gymOpening?.status === 'pending' && (key(next) !== key(game.state) || phase(next) !== 'start'
    || next.currentPhase !== game.state.currentPhase || !equal(next.phaseState, game.state.phaseState))) return 'Finish Gym opening before entering Action or changing Gym.';
  return '';
}
module.exports = { execute, snapshotConflict };
