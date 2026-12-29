'use strict';

const classes = require('./class-ability-source');
const counters = require('./class-presence-counter');
const {isDeepStrictEqual: equal} = require('node:util');

function balance(source) {
  const count = source.record.spotlight === undefined ? 2 : source.record.spotlight;
  if (!Number.isInteger(count) || count < 0 || count > 2)
    throw Error('Recover the Actor Spotlight balance before continuing.');
  return count;
}

function change(state, playerId, delta) {
  const source = classes.forClass(state, playerId, 'Actor');
  if (!source?.record) return;
  const before = balance(source);
  const after = Math.min(2, before + delta);
  if (after < 0) throw Error('No Spotlight remains.');
  if (after === before) return;
  counters.write(state, playerId, source.kind, {...source.record, spotlight: after});
  return {playerId, kind: source.kind, instanceId: source.instanceId, before: source.record.spotlight ?? null, after};
}

function reason(state, patch) {
  if (!patch) return '';
  const source = classes.sourcesForPlayer(state, patch.playerId).find(row => row.kind === patch.kind);
  if (source?.className !== 'Actor' || source.instanceId !== patch.instanceId || source.record?.spotlight !== patch.after)
    return 'Undo later Spotlight uses or Class changes first.';
  return '';
}

function restore(state, patch) {
  if (!patch) return;
  const blocked = reason(state, patch);
  if (blocked) throw Error(blocked);
  const record = {...counters.record(state, patch.playerId, patch.kind)};
  if (patch.before === null) delete record.spotlight;
  else record.spotlight = patch.before;
  counters.write(state, patch.playerId, patch.kind, record);
}

function snapshotConflict(before, after, decision) {
  const balances = state => Object.fromEntries(Object.entries(state?.classStateByPlayerId || {})
    .filter(([, row]) => row?.className === 'Actor' && Object.hasOwn(row, 'spotlight'))
    .map(([id, row]) => [id, [row.instanceId, row.spotlight]]));
  const expected=balances(before);
  const patch=decision?.type==='undoActorTakeover'?decision.payment:
    decision?.type==='undoCastingCall'?decision.actorPatch?.payment:null;
  if(patch?.kind==='primary'&&expected[patch.playerId]?.[0]===patch.instanceId){
    if(patch.before===null)delete expected[patch.playerId];
    else expected[patch.playerId][1]=patch.before;
  }
  return equal(expected, balances(after)) ? '' : 'Spotlight requires an Actor command or Gym payment.';
}

module.exports = {change, reason, restore, snapshotConflict};
