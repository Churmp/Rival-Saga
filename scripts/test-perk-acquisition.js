'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createEngine } = require('../perk-acquisition.js');
const definitions = ['C', 'B', 'A'].flatMap(tier => Array.from({ length: 8 }, (_, i) => ({
  id: `${tier}-${i}`, name: `${tier} Perk ${i}`, tier, description: '', isConsumable: false, uses: null
})));
let sequence = 0;
const engine = (random = () => 0) => createEngine(definitions, random, () => `id-${++sequence}`);
const fixture = () => ({ players: [{ id: 'p', sagaPoints: 8, perks: [] }, { id: 'q', sagaPoints: 8, perks: [] }] });
function award(e, state, playerId = 'p') { return e.transact(state, { command: 'award-earned', playerId }, 'now').state; }
function claim(e, state, playerId = 'p', extra = {}) {
  const roll = state.perkSystem.pendingRolls.find(r => r.playerId === playerId && !r.claimed);
  return e.transact(state, { command: 'claim', playerId, rollId: roll.rollId, perkId: roll.choices[0].perkId, ...extra }, 'later');
}
test('earned offers persist distinct choices and do not repeat thresholds', () => {
  const e = engine(), original = fixture(), state = award(e, original);
  assert.equal(original.perkSystem, undefined);
  assert.equal(new Set(state.perkSystem.pendingRolls[0].choices.map(c => c.perkId)).size, 3);
  assert.deepEqual(award(e, JSON.parse(JSON.stringify(state))), state);
  state.players[0].sagaPoints = 24;
  assert.equal(award(e, state).perkSystem.pendingRolls.length, 3);
});
test('claim refreshes competing offers and rejects stale selections', () => {
  const e = engine(); let state = award(e, award(e, fixture()), 'q');
  const stale = structuredClone(state.perkSystem.pendingRolls[1]);
  const result = claim(e, state); state = result.state;
  assert.equal(result.outcome, 'claimed');
  assert.ok(!state.perkSystem.pendingRolls[1].choices.some(c => c.perkId === stale.choices[0].perkId));
  assert.throws(() => e.transact(state, { command: 'claim', playerId: 'q', rollId: stale.rollId, perkId: stale.choices[0].perkId }, 'later'));
  state.perkSystem.pendingRolls[1] = stale;
  assert.equal(claim(e, state, 'q').outcome, 'refreshed');
  assert.equal(state.perkSystem.assignments.length, 1, 'input was not mutated');
});
test('full tier requires own same-tier replacement, including legacy names', () => {
  const e = engine(), input = fixture(); input.players[0].perks = ['C Perk 4', 'C Perk 5', 'C Perk 6'];
  let state = award(e, input);
  assert.throws(() => claim(e, state), /same tier/);
  assert.equal(state.perkSystem.assignments.length, 0, 'failed transaction is atomic');
  state.perkSystem.assignments = input.players[0].perks.map((name, i) => ({ id: `owned-${i}`, playerId: 'p', perkId: `C-${i + 4}`, perkName: name, tier: 'C', status: 'active' }));
  assert.throws(() => claim(e, state, 'p', { replacementId: 'someone-elses' }), /same tier/);
  const result = claim(e, state, 'p', { replacementId: 'owned-0' });
  assert.equal(result.state.perkSystem.assignments.filter(a => a.status === 'active').length, 3);
  assert.equal(result.state.perkSystem.assignments[0].status, 'replaced');
  assert.ok(!result.state.players[0].perks.includes('C Perk 4'));
});
test('Crystal appearance guarantees only the next offer for other Trainers', () => {
  let high = true;
  const e = engine(() => high ? .99 : 0); let state = award(e, fixture()); high = false;
  state = award(e, state, 'q');
  const roll = state.perkSystem.pendingRolls[1];
  assert.equal(roll.choices[0].tier, 'A'); assert.equal(roll.safetyGuaranteed, true);
  state.players[1].sagaPoints = 16; state = award(e, state, 'q');
  assert.equal(state.perkSystem.pendingRolls[2].safetyGuaranteed, false);
});
test('decline grants nothing; other Trainer cannot resolve an offer', () => {
  const e = engine(), state = award(e, fixture()), rollId = state.perkSystem.pendingRolls[0].rollId;
  assert.throws(() => e.transact(state, { command: 'decline', playerId: 'q', rollId }, 'now'));
  const result = e.transact(state, { command: 'decline', playerId: 'p', rollId }, 'now');
  assert.equal(result.state.perkSystem.pendingRolls[0].skipped, true);
  assert.deepEqual(result.state.players[0].perks, []);
});
