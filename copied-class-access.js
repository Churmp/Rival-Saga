'use strict';
// One authoritative secondary slot. Retain the existing Double Major storage,
// counter consumers, private delivery and inverse rather than duplicating them.
const key = s => `${s.series}:G${Number(s.gym)}`;
function age(state, record) {
  return require('./temporary-vending-rules').elapsed(state, record.copiedAccess);
}
function reserved(state, record) {
  return Boolean(record && (!record.copiedAccess || age(state, record) >= 0 && age(state, record) <= record.copiedAccess.durationGyms));
}
function current(state, playerId) {
  const assignment = state.doubleMajor, record = assignment?.byPlayerId?.[playerId];
  const phase = state.phaseState?.[key(state)] || state.phaseState?.[`${state.series}-G${Number(state.gym)}`];
  if (!record?.instanceId || phase?.flowState === 'endGym') return null;
  if (record.copiedAccess) return reserved(state, record) && age(state, record) >= (record.copiedAccess.startsCurrentGym ? 0 : 1) ? record : null;
  return assignment.gymKey === key(state) && (state.modifierInstances || []).some(m => m.id === assignment.sourceId && m.modifierId === 'double-major' && m.gymKey === key(state) && m.status === 'active' && !m.suppressed) ? record : null;
}
function settle(game, previous, patch) {
  const state = game.state, gymKey = key(state);
  if (!previous || key(previous) !== gymKey || require('./provisional-declaration-runtime').phaseFor(state) !== 'shop'
    || require('./provisional-declaration-runtime').phaseStateRecord(previous)?.flowState === 'endGym'
    || require('./provisional-declaration-runtime').phaseStateRecord(state)?.flowState !== 'endGym') return;
  const assignment = state.doubleMajor;
  if (!assignment) return;
  const byPlayerId = Object.fromEntries(Object.entries(assignment.byPlayerId || {}).filter(([,record]) => !record.copiedAccess || age(state, record) < record.copiedAccess.durationGyms));
  if (Object.keys(byPlayerId).length === Object.keys(assignment.byPlayerId || {}).length) return;
  const after = Object.keys(byPlayerId).length ? {...assignment, byPlayerId} : null;
  patch.doubleMajor = {before: patch.doubleMajor?.before ?? structuredClone(assignment), after: structuredClone(after)};
  state.doubleMajor = after;
}
module.exports = {current, reserved, age, settle};
