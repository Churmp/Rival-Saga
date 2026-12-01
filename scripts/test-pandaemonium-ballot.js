'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const engine = require('../pandaemonium-ballot');

function fixture() {
  const players = ['a', 'b', 'c'].map(id => ({ id, name: id, siteUserId: id + '-user' }));
  const session = engine.create({ id: 'ballot', rollId: 'reward', rollerId: 'a',
    participants: [{ playerId: 'a', placement: 1 }, { playerId: 'b', placement: 2 }, { playerId: 'c', placement: 2 }],
    eligibleSpecies: Array.from({ length: 20 }, (_, i) => ({ speciesKey: 's' + i, name: 'Species ' + i })) });
  return { version: 1, members: [{ userId: 'host', role: 'owner' }], state: { players }, pandaemoniumBallots: { ballot: session } };
}
function command(game, playerId, allocations = [], requestId = playerId + '-' + game.version) {
  return { command: 'lock', sessionId: 'ballot', playerId, allocations, requestId, expectedVersion: game.version };
}
function lock(game, playerId, allocations = [], options) {
  const result = engine.execute(game, playerId + '-user', command(game, playerId, allocations), options);
  assert.equal(result.ok, true, result.reason);
  return result.game;
}
function undo(game) {
  const result = engine.execute(game, 'host', { command: 'undo-last', sessionId: 'ballot', requestId: 'undo-' + game.version, expectedVersion: game.version });
  assert.equal(result.ok, true, result.reason);
  return result.game;
}
test('frozen shared-rank allowances, abstention, fewer than eleven positive-vote Bans', () => {
  let g = fixture();
  assert.deepEqual(g.pandaemoniumBallots.ballot.participants.map(p => p.allowance), [5, 7, 7]);
  g = lock(g, 'b', [{ speciesKey: 's1', points: 2 }]);
  g = lock(g, 'c');
  g = lock(g, 'a');
  assert.deepEqual(g.pandaemoniumBallots.ballot.result.selected, [{ speciesKey: 's1', points: 2 }]);
  assert.equal(g.state.players.length, 3, 'calculation does not mutate gameplay legality');
});
test('roller waits; opponents cannot read ballots or totals before or during roller choice', () => {
  let g = fixture();
  assert.equal(engine.execute(g, 'a-user', command(g, 'a')).ok, false);
  g = lock(g, 'b', [{ speciesKey: 's1', points: 7 }]);
  assert.equal(engine.view(g, 'a-user', 'ballot').totals, null);
  assert.deepEqual(engine.view(g, 'c-user', 'ballot').ownBallots, {});
  g = lock(g, 'c', [{ speciesKey: 's2', points: 3 }]);
  assert.equal(engine.view(g, 'a-user', 'ballot').totals.length, 2);
  assert.equal(engine.view(g, 'b-user', 'ballot').totals, null);
  assert.equal(engine.view(g, 'host', 'ballot').totals, null, 'host does not get private votes by default');
  assert.equal(engine.view(g, 'a-user', 'ballot').receipts, undefined);
  g = lock(g, 'a');
  assert.equal(engine.view(g, 'b-user', 'ballot').totals.length, 2);
});
test('authorization, malformed points, budget injection, duplicate rows and ineligible species reject without mutation', () => {
  const g = fixture(), original = structuredClone(g);
  assert.equal(engine.execute(g, 'a-user', command(g, 'b')).status, 403);
  for (const allocations of [[{ speciesKey: 's1', points: 8 }], [{ speciesKey: 's1', points: -1 }],
    [{ speciesKey: 's1', points: 1.5 }], [{ speciesKey: 's1', points: 1 }, { speciesKey: 's1', points: 2 }],
    [{ speciesKey: 'unknown', points: 1 }], [{ speciesKey: 's1', points: 1, allowance: 99 }]]) {
    assert.equal(engine.execute(g, 'b-user', command(g, 'b', allocations)).ok, false);
  }
  assert.equal(engine.execute(g, 'b-user', { ...command(g, 'b'), allowance: 99 }).ok, false);
  assert.deepEqual(g, original);
});
test('locked submissions survive serialization and exact retry; stale concurrent submissions fail', () => {
  const original = fixture(), c = command(original, 'b'), first = engine.execute(original, 'b-user', c);
  const saved = JSON.parse(JSON.stringify(first.game));
  assert.equal(engine.execute(saved, 'b-user', c).duplicate, true);
  assert.equal(engine.execute(saved, 'b-user', { ...c, allocations: [{ speciesKey: 's1', points: 1 }] }).ok, false);
  assert.equal(engine.execute(saved, 'c-user', command(original, 'c')).ok, false);
  assert.equal(engine.execute(saved, 'b-user', command(saved, 'b')).ok, false);
});
test('host correction preserves saved cutoff randomness when identical totals are relocked', () => {
  let g = fixture();
  g = lock(g, 'b', Array.from({ length: 7 }, (_, i) => ({ speciesKey: 's' + i, points: 1 })));
  g = lock(g, 'c', Array.from({ length: 7 }, (_, i) => ({ speciesKey: 's' + (i + 7), points: 1 })));
  g = lock(g, 'a', [], { draw: () => 0 });
  const result = structuredClone(g.pandaemoniumBallots.ballot.result);
  g = undo(JSON.parse(JSON.stringify(g)));
  assert.equal(g.pandaemoniumBallots.ballot.stage, 'roller');
  g = lock(g, 'a', [], { draw: () => { throw Error('Do not reroll saved results'); } });
  assert.deepEqual(g.pandaemoniumBallots.ballot.result, result);
  g.pandaemoniumBallots.ballot.applicationId = 'applied-bans';
  assert.equal(engine.execute(g, 'host', { command: 'undo-last', sessionId: 'ballot', requestId: 'dependent', expectedVersion: g.version }).ok, false);
});
test('all abstaining yields no Bans; player cannot invoke host correction', () => {
  let g = fixture();g = lock(g, 'b');g = lock(g, 'c');g = lock(g, 'a');
  assert.deepEqual(g.pandaemoniumBallots.ballot.result.selected, []);
  assert.equal(engine.execute(g, 'b-user', { command: 'undo-last', sessionId: 'ballot', requestId: 'forged', expectedVersion: g.version }).status, 403);
});
