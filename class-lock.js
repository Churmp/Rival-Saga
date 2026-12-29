"use strict";
// Server-owned acquisition locks. Elapsed Gyms are evaluated without rewriting history.
const defaultOrder = ["Kanto", "Johto", "Hoenn", "Sinnoh", "Unova", "Kalos", "Alola", "Galar", "Paldea"];
function ordinal(state, series, gym) {
  const order = state.seriesOrder?.length ? state.seriesOrder : defaultOrder;
  const index = order.indexOf(series), number = Number(gym);
  return index < 0 || !Number.isInteger(number) || number < 1 || number > 9 ? null : index * 9 + number - 1;
}
function create(state, playerId, now) {
  const player = state.players.find(p => p.id === playerId), owned = state.classStateByPlayerId?.[playerId];
  if (!now || player?.trainerClass !== 'Painter' || !player.trainerClassInstanceId || owned?.instanceId !== player.trainerClassInstanceId
      || ordinal(state,state.series,state.gym) === null) throw Error('Painter lock requires a valid finalized Class and Gym.');
  return { status: 'active', source: 'artists-toolkit', classInstanceId: owned.instanceId,
    obtainedSeries: state.series, obtainedGym: Number(state.gym), durationGyms: 2, createdAt: now };
}
// A verified Sage sacrifice locks primary acquisition only. Secondary grants
// keep their own durations and permissions.
function martyrdom(state, playerId) {
  const owned = state.classStateByPlayerId?.[playerId], lock = owned?.classLock;
  if (lock?.source !== 'sage-martyrdom') return null;
  const player = state.players.find(p => p.id === playerId);
  const loss = state.classChangeRecords?.find(row => row.id === lock.sourceEventId);
  const start = ordinal(state, lock.obtainedSeries, lock.obtainedGym), current = ordinal(state, state.series, state.gym);
  if (!player || player.trainerClass || player.trainerClassInstanceId || owned.instanceId || owned.className
      || lock.status !== 'active' || lock.durationGyms !== 2 || !lock.classInstanceId || !lock.createdAt
      || !loss || !lock.sourceEventId || loss.sourceEventId !== lock.sourceEventId || loss.playerId !== playerId
      || loss.previousClass !== 'Sage' || loss.previousInstanceId !== lock.classInstanceId
      || loss.previousClassState?.instanceId !== lock.classInstanceId || loss.previousClassState.className !== 'Sage'
      || loss.className !== '' || loss.acquisition !== 'none'
      || loss.createdAt !== lock.createdAt || loss.series !== lock.obtainedSeries || loss.gym !== lock.obtainedGym
      || start === null || current === null || current < start) return 'recovery-required';
  return current < start + lock.durationGyms ? 'martyrdom-locked' : 'martyrdom-return';
}
function reason(state, player) {
  const status = martyrdom(state, player.id);
  if (status === 'recovery-required') return 'Restore the verified Martyrdom Class loss first.';
  if (status === 'martyrdom-locked') return 'Martyrdom prevents obtaining a primary Class through the end of the following Gym.';
  if (status === 'martyrdom-return') return '';
  if(require('./victory-road-identity-crisis').locked(state,player.id))return 'This Trainer’s original Class must be restored before another Class change.';
  const owned = state.classStateByPlayerId?.[player.id], lock = owned?.classLock;
  if(owned?.temporaryModifierId&&owned.temporaryModifierId===state.identityCrisis?.sourceId)
    return 'This Trainer’s original Class returns at Gym End.';
  if (!lock) return String(player.trainerClass).toLowerCase() === 'painter'
    ? 'This legacy Painter requires verified Class-lock history before replacement.' : '';
  if (lock.status !== 'active') return '';
  // Legacy active locks without a source receipt remain blocked; never infer their age.
  if (lock.source !== 'artists-toolkit' || lock.classInstanceId !== player.trainerClassInstanceId
      || owned.instanceId !== player.trainerClassInstanceId || lock.durationGyms !== 2) return "The target's Class is locked against replacement.";
  const start = ordinal(state,lock.obtainedSeries,lock.obtainedGym), current = ordinal(state,state.series,state.gym);
  return start !== null && current !== null && current >= start + 2 ? '' : "The target's Class is locked against replacement.";
}
module.exports = { create, reason, martyrdom };
