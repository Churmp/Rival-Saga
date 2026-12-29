'use strict';
const { isDeepStrictEqual: equal } = require('node:util');
const timing = require('./provisional-declaration-runtime');
const handlers = {
  'monotype-cup':null,
  'monotype-campaign':null,
  'gate-breach':null,
  'gate-closure':null,
  'gate-spotlight':null,
  detour:null,
  'victory-road-festival':null,
  'road-toll':null,
  'equal-road':null,
  'golden-road':null,
  'inventory-purge': require('./modifier-inventory-purge').settle,
  'trade-deadline': require('./modifier-trade-deadline').settle,
  'token-holiday': null,
  'token-embargo': null,
  'open-format': null,
  'power-creep': null,
  'power-recession': null,
  'identity-crisis': require('./modifier-identity-crisis').settle,
  'open-enrollment': require('./modifier-identity-crisis').settle,
  'double-major': require('./modifier-double-major').settle,
  'classless-gym': null,
  ceasefire: null
};
const settlesAtGymEnd = id => Object.hasOwn(handlers,id);
const active = state => (state.modifierInstances || []).filter(row => settlesAtGymEnd(row.modifierId) &&
  row.status==='active' && row.gymKey===`${state.series}:G${state.gym}` &&
  (row.modifierId!=='ceasefire' || row.source!=='victory-road'));
const ending = state => timing.phaseFor(state)==='shop' && timing.phaseStateRecord(state)?.flowState==='endGym';

function snapshotConflict(game, incoming) {
  const before = game.state;
  if (!before || !active(before).length) return '';
  if (before.series!==incoming.series || Number(before.gym)!==Number(incoming.gym)) return 'Finish End Shopping before advancing this Gym.';
  if (timing.phaseStateRecord(incoming)?.flowState==='endGym' &&
    (timing.phaseFor(before)!=='shop' || !ending(incoming) || timing.blockingActivity(before))) {
    return 'Finish Shopping and pending gameplay before settling Gym-end Modifiers.';
  }
  return '';
}

function settle(game, previous, patch, now, {restoreClasses = false} = {}) {
  const state = game.state;
  if (!previous || previous.series!==state.series || Number(previous.gym)!==Number(state.gym) ||
    timing.phaseFor(previous)!=='shop' || ending(previous) || !ending(state)) return;
  for (const modifier of active(state)) {
    if (['identity-crisis','open-enrollment','classless-gym','double-major'].includes(modifier.modifierId)!==restoreClasses) continue;
    const saved = game.modifierEffectLedger?.instances.find(row=>row.id===modifier.id && row.status==='active');
    if (!saved) throw Error('Missing Gym-end Modifier history.');
    handlers[modifier.modifierId]?.(game, saved, patch, now, previous);
    const after = { ...modifier,status:'expired',expiredAt:now };
    (patch.modifiers ||= []).push({ id:modifier.id,before:structuredClone(modifier),after });
    state.modifierInstances = state.modifierInstances.map(row=>row.id===modifier.id?after:row);
    Object.assign(saved,{ status:'expired',expiredAt:now });
  }
}

// Retain compatibility with boundary decisions saved before multiple modifiers could expire together.
const expiries = decision => decision?.gymEndModifierExpiries || (decision?.inventoryPurgeExpiry ? [decision.inventoryPurgeExpiry] : []);
function undoIds(before, after, changes) {
  return new Set((changes || []).filter(change=>settlesAtGymEnd(change.before?.modifierId) &&
    equal(before?.modifierInstances?.find(row=>row.id===change.id),change.after) &&
    equal(after.modifierInstances?.find(row=>row.id===change.id),change.before)).map(change=>change.id));
}

module.exports = { settlesAtGymEnd, snapshotConflict, settle, expiries, undoIds };
