'use strict';
const engine = require('./event-pressure-engine');
const authority = require('./room-authority');
const { randomBytes } = require('node:crypto');
const fail = (reason, status = 409) => ({ ok: false, reason, status });
function random() { return randomBytes(6).readUIntBE(0, 6) / 281474976710656; }
function policy() { return engine.catalog; }
function view(game) {
  const ledger = game.gymEventEngine;
  return { gameId: game.id, version: game.version, naturalEvaluationEnabled: false,
    evaluations: (ledger?.evaluations || []).map(row => ({ id: row.id, gymKey: row.gymKey, status: row.status,
      unsupported: row.eligibility?.unsupported || [], triggers: row.checks.filter(check => check.fired).length })),
    procedures: (ledger?.procedures || []).map(row => ({
      id: row.id, evaluationId: row.evaluationId, eventId: row.eventId, family: row.family,
      series: row.series, gym: row.gym, timing: row.timing, status: row.status,
      resolverBatch: row.resolverBatch, announcedAt: row.announcedAt, rulesVersion: row.rulesVersion,
      completedAt: row.completedAt
    })) };
}
function execute(game, userId, body, { now, random: rng = random, policy: startup = policy(), eligibility = {}, rules = {} } = {}) {
  if (!userId || authority.ownerId(game) !== userId) return fail('Only the room host can manage Event evaluation.', userId ? 403 : 401);
  if (!game.state?.testingTools?.freeMode) return fail('E1 evaluation is available only in controlled Demo QA.');
  if (!['begin', 'evaluate', 'undo'].includes(body.command) || typeof body.requestId !== 'string' || !body.requestId.trim() || body.requestId.length > 160) return fail('Valid Event command and request ID required.', 400);
  const prior = game.eventEngineReceipts?.find(row => row.requestId === body.requestId);
  if (prior) return prior.command === body.command && prior.gymKey === body.gymKey ? { ok: true, duplicate: true, game } : fail('Request ID belongs to another Event command.');
  if (!Number.isInteger(body.expectedVersion)) return fail('expectedVersion is required.', 400);
  if (body.expectedVersion !== game.version) return fail('The game changed. Reload before evaluating Events.');
  const key = `${game.state.series}:G${game.state.gym}`;
  const phase = game.state.phaseState?.[key]?.currentPhase || game.state.currentPhase;
  if (body.gymKey !== key || phase !== 'start') return fail('Event evaluation requires the current Gym Start.');
  if (body.command === 'evaluate' && game.gymEventEngine?.evaluations.find(row => row.gymKey === key)?.status === 'complete') return fail('This Event evaluation is already complete.');
  try {
    const ledger = body.command === 'begin'
      ? engine.begin(game.gymEventEngine, { gameId: game.id, series: game.state.series, gym: game.state.gym, now, random: rng, policy: startup })
      : body.command === 'evaluate' ? engine.evaluate(game.gymEventEngine, { gymKey: key, now, random: rng, eligibility:{...eligibility,...require('./event-roster').eligibility(game)}, rules })
        : engine.undo(game.gymEventEngine, { gymKey: key, now });
    return { ok: true, game: { ...game, gymEventEngine: ledger, version: game.version + 1, updatedAt: now,
      eventEngineReceipts: [...(game.eventEngineReceipts || []), { requestId: body.requestId, command: body.command, gymKey: key }] } };
  } catch (error) { return fail(error.message); }
}
function snapshotConflict(game, next) {
  if (Object.hasOwn(next, 'gymEventEngine') || Object.hasOwn(next, 'eventEngineReceipts')) return 'Event Pressure and evaluation records are server-owned.';
  const pending = game.gymEventEngine?.evaluations.find(row => row.status !== 'complete');
  if (pending && (`${next.series}:G${next.gym}` !== pending.gymKey
    || (next.phaseState?.[pending.gymKey]?.currentPhase || next.currentPhase) !== 'start'
    || next.currentPhase !== game.state.currentPhase)) return 'Finish the pending Event evaluation before leaving Gym opening.';
  return '';
}
module.exports = { execute, view, snapshotConflict, random, policy };
