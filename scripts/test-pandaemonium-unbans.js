'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const api = require('../pandaemonium-unbans');
function state(names = ['Pikachu', 'Eevee', 'Ralts']) {
  return { series: 'Kanto', gym: 1, players: [], globalPokemonRules: Object.fromEntries(names.map(name => [name.toLowerCase(), { name, status: 'Banned' }])), lingeringStatuses: [] };
}
test('simultaneous choices overlap without replacement, mutate only after everyone locks', () => {
  const s = state(); let stage = api.create(s, ['a', 'b']);
  stage = api.lock(stage, 'a', ['pikachu', 'eevee']);
  assert.throws(() => api.apply(s, stage, 'reward', 'now'), /every Trainer/);
  stage = api.lock(JSON.parse(JSON.stringify(stage)), 'b', ['eevee', 'pikachu']);
  const result = api.apply(s, stage, 'reward', 'now');
  assert.equal(result.unbannedSpecies.length, 2);
  assert.equal(result.state.globalPokemonRules.ralts.status, 'Banned');
  assert.equal(result.state.banlistHistory.length, 2);
  assert.ok(result.state.banlistHistory.every(row => row.notes.startsWith('Pandaemonium')));
  assert.deepEqual(result.state.lingeringStatuses, [], 'no Token-only re-Ban protection');
  assert.equal(s.globalPokemonRules.pikachu.status, 'Banned', 'input remains unchanged for transaction rollback');
});
test('shortfalls use all available; empty pool requires no invented species', () => {
  for (const names of [[], ['Pikachu']]) {
    const s = state(names); let stage = api.create(s, ['a', 'b']);
    for (const id of ['a', 'b']) stage = api.lock(stage, id, names.map(n => n.toLowerCase()));
    assert.equal(api.apply(s, stage, 'reward', 'now').unbannedSpecies.length, names.length);
  }
});
test('reject wrong participants, duplicate or missing selections, relocks and stale Bans', () => {
  const s = state(), stage = api.create(s, ['a']);
  assert.throws(() => api.lock(stage, 'b', ['pikachu', 'eevee']));
  for (const keys of [[], ['pikachu'], ['pikachu', 'pikachu'], ['pikachu', 'missing']]) assert.throws(() => api.lock(stage, 'a', keys));
  const locked = api.lock(stage, 'a', ['pikachu', 'eevee']);
  assert.throws(() => api.lock(locked, 'a', ['pikachu', 'ralts']));
  s.globalPokemonRules.eevee.status = 'Unbanned';
  assert.throws(() => api.apply(s, locked, 'reward', 'now'), /changed/);
  assert.equal(s.globalPokemonRules.pikachu.status, 'Banned');
});
