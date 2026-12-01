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
function reason(state, player) {
  const owned = state.classStateByPlayerId?.[player.id], lock = owned?.classLock;
  if (!lock) return String(player.trainerClass).toLowerCase() === 'painter'
    ? 'This legacy Painter requires verified Class-lock history before replacement.' : '';
  if (lock.status !== 'active') return '';
  // Legacy active locks without a source receipt remain blocked; never infer their age.
  if (lock.source !== 'artists-toolkit' || lock.classInstanceId !== player.trainerClassInstanceId
      || owned.instanceId !== player.trainerClassInstanceId || lock.durationGyms !== 2) return "The target's Class is locked against replacement.";
  const start = ordinal(state,lock.obtainedSeries,lock.obtainedGym), current = ordinal(state,state.series,state.gym);
  return start !== null && current !== null && current >= start + 2 ? '' : "The target's Class is locked against replacement.";
}
module.exports = { create, reason };
