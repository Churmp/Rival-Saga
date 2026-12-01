'use strict';

const rules = require('./ban-point-ballot');
const authority = require('./room-authority');
const hash = value => require('node:crypto').createHash('sha256').update(JSON.stringify(value)).digest('hex');

// Internal initialization only. The production source adapter must supply a
// verified reward, frozen Series placements and a server-built eligible pool.
function create({ id, rollId, rollerId, participants, eligibleSpecies }) {
  if (!id || !rollId || !Array.isArray(participants) || !participants.length
    || participants.length > 5 || new Set(participants.map(p => p.playerId)).size !== participants.length
    || participants.some(p => typeof p.playerId !== 'string' || !p.playerId)
    || !participants.some(p => p.playerId === rollerId)) throw Error('Invalid ballot participants.');
  if (!Array.isArray(eligibleSpecies) || eligibleSpecies.some(p => !p.speciesKey || !p.name)
    || new Set(eligibleSpecies.map(p => p.speciesKey)).size !== eligibleSpecies.length) throw Error('Invalid eligible species pool.');
  return { id, rollId, rollerId, participants: participants.map(p => ({
    playerId: p.playerId, placement: p.placement, allowance: rules.pointAllowance(p.placement)
  })), eligibleSpecies: eligibleSpecies.map(p => ({ speciesKey: p.speciesKey, name: p.name })),
  stage: participants.length === 1 ? 'roller' : 'others', ballots: {}, lockOrder: [],
  result: null, savedResolutions: {}, receipts: {} };
}

function totals(session) {
  const totals = new Map();
  for (const ballot of Object.values(session.ballots)) for (const row of ballot) {
    totals.set(row.speciesKey, (totals.get(row.speciesKey) || 0) + row.points);
  }
  // Official Pandaemonium exception: zero-vote species never fill empty slots.
  return [...totals].filter(([, points]) => points > 0)
    .map(([speciesKey, points]) => ({ speciesKey, points })).sort((a, b) => a.speciesKey.localeCompare(b.speciesKey));
}

function execute(game, userId, command, { now = new Date().toISOString(), draw } = {}) {
  const fail = (reason, status = 409) => ({ ok: false, reason, status });
  if (!userId) return fail('Sign in to submit a ballot.', 401);
  if (!command || Object.keys(command).some(k => !['command', 'sessionId', 'playerId', 'allocations', 'requestId', 'expectedVersion'].includes(k))
    || !['lock', 'undo-last'].includes(command.command)
    || ![command.sessionId, command.requestId].every(v => typeof v === 'string' && v.length > 0 && v.length <= 200)) return fail('Invalid ballot command.', 400);
  const session = game.pandaemoniumBallots?.[command.sessionId];
  if (!session) return fail('This ballot is unavailable.');
  const undo = command.command === 'undo-last';
  if (undo ? authority.ownerId(game) !== userId : !authority.controlledTrainerIds(game, userId).includes(command.playerId)) return fail('You cannot submit or correct this Trainer’s ballot.', 403);
  const identity = hash([userId, command.command, command.playerId, command.allocations]);
  const receipt = session.receipts[command.requestId];
  if (receipt) return receipt.identity === identity ? { ok: true, duplicate: true, game } : fail('Request identity changed.');
  if (!Number.isInteger(command.expectedVersion) || command.expectedVersion !== game.version) return fail('Refresh before submitting this ballot.');
  if (session.applicationId) return fail('Reverse the applied ballot consequences before correcting its votes.');
  const next = { ...session, ballots: { ...session.ballots }, lockOrder: [...session.lockOrder],
    receipts: { ...session.receipts }, savedResolutions: { ...session.savedResolutions } };
  try {
    if (undo) {
      if (command.allocations !== undefined || command.playerId !== undefined || !next.lockOrder.length) throw Error('No latest ballot can be corrected.');
      delete next.ballots[next.lockOrder.pop()];
      next.result = null;
    } else {
      const participant = next.participants.find(p => p.playerId === command.playerId);
      if (!participant || next.stage === 'resolved' || Object.hasOwn(next.ballots, command.playerId)) throw Error('This Trainer’s ballot is already locked or unavailable.');
      if ((next.stage === 'roller') !== (command.playerId === next.rollerId)) throw Error('The roller submits only after all other Trainers lock.');
      const allocations = command.allocations;
      if (!Array.isArray(allocations) || allocations.length > participant.allowance
        || allocations.some(row => !row || Object.keys(row).some(k => !['speciesKey', 'points'].includes(k))
          || !Number.isSafeInteger(row.points) || row.points <= 0
          || !next.eligibleSpecies.some(p => p.speciesKey === row.speciesKey))
        || new Set(allocations.map(row => row.speciesKey)).size !== allocations.length
        || allocations.reduce((sum, row) => sum + row.points, 0) > participant.allowance) throw Error('Assign whole positive points within your allowance to eligible species, or submit an empty ballot.');
      next.ballots[command.playerId] = allocations.map(p => ({ speciesKey: p.speciesKey, points: p.points })).sort((a, b) => a.speciesKey.localeCompare(b.speciesKey));
      next.lockOrder.push(command.playerId);
    }
    const othersLocked = next.participants.filter(p => p.playerId !== next.rollerId).every(p => Object.hasOwn(next.ballots, p.playerId));
    next.stage = othersLocked ? Object.hasOwn(next.ballots, next.rollerId) ? 'resolved' : 'roller' : 'others';
    if (next.stage === 'resolved') {
      const ranked = totals(next), key = hash(ranked);
      next.result = next.savedResolutions[key] || rules.resolveCutoff(ranked, { draw });
      next.savedResolutions[key] = next.result;
    }
    next.receipts[command.requestId] = { identity, at: now };
    return { ok: true, game: { ...game, pandaemoniumBallots: { ...game.pandaemoniumBallots, [session.id]: next },
      version: game.version + 1, updatedAt: now } };
  } catch (error) { return fail(error.message); }
}

function view(game, userId, sessionId) {
  const session = game.pandaemoniumBallots?.[sessionId];
  if (!session) return null;
  const controlled = authority.controlledTrainerIds(game, userId);
  const own = session.participants.filter(p => controlled.includes(p.playerId));
  return { id: session.id, rollId: session.rollId, rollerId: session.rollerId, stage: session.stage,
    participants: session.participants.map(p => ({ ...p, locked: Object.hasOwn(session.ballots, p.playerId) })),
    eligibleSpecies: structuredClone(session.eligibleSpecies),
    ownBallots: Object.fromEntries(own.filter(p => Object.hasOwn(session.ballots, p.playerId)).map(p => [p.playerId, structuredClone(session.ballots[p.playerId])])),
    totals: session.stage === 'resolved' || session.stage === 'roller' && controlled.includes(session.rollerId) ? totals(session) : null,
    result: session.stage === 'resolved' ? structuredClone(session.result) : null };
}

module.exports = { create, execute, view };
