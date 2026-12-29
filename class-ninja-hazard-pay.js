'use strict';

const { randomUUID } = require('node:crypto');
const { isDeepStrictEqual: equal } = require('node:util');
const authority = require('./room-authority');
const history = require('./completed-battle-targets');
const classes = require('./class-ability-source');
const timing = require('./provisional-declaration-runtime');
const paymentBoundary = require('./post-payout-boundary');

const statuses = Object.freeze({ poisoned: 300, 'badly-poisoned': 300, paralyzed: 150, asleep: 150 });
const total = targets => targets.reduce((sum, target) => sum + statuses[target.status], 0);
const gymKey = state => `${state.series}:G${Number(state.gym)}`;
const paid = game => Boolean(paymentBoundary.currentResult(game)?.finalizedAt)
  || (game.gymPayments?.payments || []).some(row => row.gymKey === gymKey(game.state) && !row.reversal);
const current = (game, row) => row.gymKey === gymKey(game.state);
const reports = game => (game.ninjaHazardPayReports || []).filter(row => current(game, row));
const reportFor = (game, id) => reports(game).find(row => row.playerId === id);

function reportStatus(game, playerId) {
  return reportFor(game, playerId)?.status;
}

function evidence(game) {
  const s = game.state;
  const completed = history.completionCandidate(game, s.series, s.gym);
  if (!completed.ok || !equal(completed.source, game.latestCompletedBattleTargets)) return null;
  const ids = new Set(completed.source.battleRecordIds);
  const participants = [];
  for (const battle of s.battleRecords.filter(row => ids.has(row.id))) {
    for (const side of [1, 2]) {
      const playerId = battle[`player${side}Id`];
      const slots = s.battleTeams?.[gymKey(s)]?.[playerId]?.lockedSlots || [];
      for (const p of battle[`player${side}Pokemon`]) {
        const slot = slots.find(row => row.pokemonRecordId === p.pokemonId);
        participants.push({ pokemonId: p.pokemonId, playerId, name: p.pokemonName || slot?.selectedBattleSpecies || 'Pokémon' });
      }
    }
  }
  return { source: completed.source, participants };
}

function context(game, playerId, completed) {
  const source = classes.forAbility(game.state, playerId, 'ninja.hazard-pay');
  if (!source?.record || !completed) return null;
  const rivals = completed.participants.filter(row => row.playerId !== playerId);
  const targets = [...new Map(rivals.map(row => [row.pokemonId, row])).values()];
  return { sourceId: history.sourceId(completed.source), battleIds: completed.source.battleRecordIds,
    classInstanceId: source.instanceId, classSourceKind: source.kind, targets };
}

function matches(report, ctx) {
  return ctx && report.sourceId === ctx.sourceId && equal(report.battleIds, ctx.battleIds) &&
    report.classInstanceId === ctx.classInstanceId && report.classSourceKind === ctx.classSourceKind &&
    report.targets.every(row => ctx.targets.some(target => target.pokemonId === row.pokemonId && target.playerId === row.playerId));
}

function view(game, userId) {
  if (timing.phaseFor(game.state) !== 'battle-results' || paid(game)) return null;
  const controlled = authority.controlledTrainerIds(game, userId);
  const host = !!userId && authority.ownerId(game) === userId;
  const candidates = controlled.filter(id => classes.forAbility(game.state, id, 'ninja.hazard-pay') && !reportFor(game, id));
  const completed = candidates.length ? evidence(game) : null;
  return {
    choices: candidates.flatMap(playerId => {
      const ctx = context(game, playerId, completed);
      return ctx ? [{ playerId, targets: ctx.targets }] : [];
    }),
    reports: reports(game).filter(row => row.status === 'pending' && (host || controlled.includes(row.playerId)))
      .map(({ id, playerId, targets }) => ({ id, playerId, targets, canConfirm: host, amount: total(targets) }))
  };
}

function execute(game, userId, command, now = new Date().toISOString()) {
  const fail = (error, status = 409) => ({ ok: false, status, error });
  const { choice, playerId, reportId, requestId } = command;
  if (!userId) return fail('Sign in before changing a Hazard Pay report.', 401);
  if (!['report', 'confirm', 'return'].includes(choice) || typeof requestId !== 'string' || !requestId.trim() || requestId.length > 160)
    return fail('Choose a valid Hazard Pay operation.', 400);
  if (choice === 'report' ? !authority.controlledTrainerIds(game, userId).includes(playerId) : authority.ownerId(game) !== userId)
    return fail('Only Ninja reports and only the host confirms Hazard Pay.', 403);
  const selections = new Map();
  if (choice === 'report') {
    if (!Array.isArray(command.statuses)) return fail('Choose the statuses to report.', 400);
    for (const row of command.statuses) {
      if (typeof row?.pokemonId !== 'string' || typeof row.status !== 'string' || !Object.hasOwn(statuses, row.status))
        return fail('Choose an opposing Pokémon and a qualifying status.', 400);
      if ((statuses[selections.get(row.pokemonId)] || 0) < statuses[row.status]) selections.set(row.pokemonId, row.status);
    }
  }
  const fingerprint = JSON.stringify([choice, playerId, reportId || '', [...selections].sort()]);
  const receipt = (game.ninjaHazardPayReceipts || []).find(row => row.userId === userId && row.requestId === requestId);
  if (receipt) return receipt.fingerprint === fingerprint ? { ok: true, duplicate: true, game } : fail('That request belongs to a different report.');
  if (command.expectedVersion !== game.version) return fail('Refresh before changing this report.');
  const s = game.state;
  if (timing.phaseFor(s) !== 'battle-results' || paid(game) || timing.blockingActivity(s))
    return fail('Resolve Hazard Pay in Battle Results before Gym payment and after pending interactions.');

  const before = reportFor(game, playerId) || null;
  if (choice === 'report' ? before : before?.status !== 'pending' || before.id !== reportId)
    return fail('This Trainer’s pending report has changed.');
  const id = 'ninja-hazard-pay:' + randomUUID();
  let after = null;
  if (choice !== 'return') {
    const ctx = context(game, playerId, evidence(game));
    if (!ctx) return fail('Hazard Pay requires active Ninja access and a completed Battle Phase.');
    if (choice === 'confirm') {
      if (!matches(before, ctx)) return fail('The Class or Battle evidence changed. Return the report for correction.');
      after = { ...before, status: 'confirmed', confirmedAt: now, confirmedBy: userId };
    } else {
      const { targets, ...source } = ctx;
      if ([...selections.keys()].some(key => !targets.some(row => row.pokemonId === key)))
        return fail('Report only opposing Pokémon recorded in this completed Battle Phase.');
      after = { ...source, id, gymKey: gymKey(s), playerId, status: 'pending', reportedAt: now,
        targets: targets.filter(row => selections.has(row.pokemonId)).map(row => ({ ...row, status: selections.get(row.pokemonId) })) };
    }
  }
  const logs = { report: 'Hazard Pay report submitted.', confirm: 'Hazard Pay report confirmed for Gym payment.', return: 'Hazard Pay report returned for correction.' };
  const log = { id, type: 'ninja-hazard-pay', action: 'class', category: 'classes', playerId, series: s.series, gym: s.gym,
    phase: 'battle-results', timestamp: now, undoable: true, item: logs[choice] };
  const foundation = game.undoFoundation || { requests: [], receipts: [] };
  const decision = { id, type: 'undoNinjaHazardPay', status: 'available', playerId, gymKey: gymKey(s), series: s.series, gym: Number(s.gym), before, after };
  return { ok: true, game: { ...game, version: game.version + 1, updatedAt: now, state: { ...s, log: [log, ...(s.log || [])] },
    ninjaHazardPayReports: [...(game.ninjaHazardPayReports || []).filter(row => row !== before), ...(after ? [after] : [])],
    ninjaHazardPayReceipts: [...(game.ninjaHazardPayReceipts || []), { userId, requestId, fingerprint }],
    undoFoundation: { ...foundation, decisions: [...(foundation.decisions || []), decision] } } };
}

function payouts(game) {
  const s = game.state;
  const active = s.players.filter(player => classes.forAbility(s, player.id, 'ninja.hazard-pay'));
  const saved = reports(game);
  if (!active.length) return new Map();
  const completed = evidence(game);
  const awards = new Map();
  for (const { id } of active) {
    const ctx = context(game, id, completed);
    const report = saved.find(row => row.playerId === id);
    if (!ctx) throw Error('Restore the completed Battle Phase and Ninja Class evidence before settling Hazard Pay.');
    if (report?.status !== 'confirmed' || !matches(report, ctx)) throw Error('Submit and confirm a current Hazard Pay report before Gym payment.');
    const amount = total(report.targets);
    if (amount) awards.set(id, { name: 'Hazard Pay', amount, count: report.targets.length, classInstanceId: report.classInstanceId, reportId: report.id });
  }
  return awards;
}

function reason(game, decision) {
  if (!current(game, decision) || timing.phaseFor(game.state) !== 'battle-results') return 'Return to these Battle Results before correcting Hazard Pay.';
  if (paid(game)) return 'Undo Gym payment before correcting Hazard Pay.';
  if (!equal(reportFor(game, decision.playerId) || null, decision.after)) return 'Undo later Hazard Pay report changes first.';
  return '';
}

function reverse(game, decision) {
  game.ninjaHazardPayReports = (game.ninjaHazardPayReports || []).filter(row => !current(game, row) || row.playerId !== decision.playerId);
  if (decision.before) game.ninjaHazardPayReports.push(structuredClone(decision.before));
}

module.exports = { execute, view, reportStatus, payouts, reason, reverse };
