'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const ballot = require('../ban-point-ballot');
const rows = n => Array.from({ length: n }, (_, i) => ({ speciesKey: 'species-' + i, points: 30 - i }));

test('canonical placement budgets reject missing or invented ranks', () => {
  assert.deepEqual([1, 2, 3, 4, 5].map(ballot.pointAllowance), [5, 7, 9, 11, 13]);
  for (const rank of [0, 6, 1.5, '1', undefined]) assert.throws(() => ballot.pointAllowance(rank));
});
test('selects the top eleven without drawing when no cutoff tie exists', () => {
  const totals = rows(15), before = structuredClone(totals);
  const result = ballot.resolveCutoff(totals, { draw: () => { throw Error('Unneeded RNG'); } });
  assert.deepEqual(result.selected, totals.slice(0, 11));
  assert.equal(result.cutoffTie, null);
  assert.deepEqual(totals, before);
});
test('randomizes only the cutoff tie and chooses exactly the missing slots', () => {
  const totals = rows(9).concat(['a', 'b', 'c', 'd'].map(speciesKey => ({ speciesKey, points: 1 })));
  const bounds = [];
  const result = ballot.resolveCutoff(totals, { draw: max => { bounds.push(max); return max - 1; } });
  assert.equal(result.selected.length, 11);
  assert.deepEqual(result.selected.slice(0, 9), totals.slice(0, 9));
  assert.deepEqual(result.cutoffTie.selected, ['d', 'c']);
  assert.deepEqual(bounds, [4, 3]);
  assert.equal(new Set(result.selected.map(row => row.speciesKey)).size, 11);
});
test('ties wholly inside the selected pool need no randomness; shortfalls fabricate nothing', () => {
  const totals = ['a', 'b', 'c'].map(speciesKey => ({ speciesKey, points: 5 }));
  const result = ballot.resolveCutoff(totals, { draw: () => { throw Error('Unneeded RNG'); } });
  assert.equal(result.selected.length, 3);
  assert.equal(result.cutoffTie, null);
  assert.deepEqual(ballot.resolveCutoff([]).selected, []);
});
test('rejects ambiguous totals and invalid random draws', () => {
  for (const totals of [[{ speciesKey: 'a', points: -1 }], [{ speciesKey: 'a', points: 1.5 }],
    [{ speciesKey: 'a', points: 1 }, { speciesKey: 'a', points: 2 }]]) {
    assert.throws(() => ballot.resolveCutoff(totals));
  }
  assert.throws(() => ballot.resolveCutoff([{ speciesKey: 'a', points: 1 }, { speciesKey: 'b', points: 1 }],
    { count: 1, draw: () => 2 }));
});
