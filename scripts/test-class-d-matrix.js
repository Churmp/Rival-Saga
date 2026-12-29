'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const catalog = Object.values(require('../class-copy-registry'));
const classes = require('../effect-matrix').build().rows.filter(row => row.kind === 'class');
const bindings = new Map(classes.map(row => [row.id, row.binding]));
const reload = game => JSON.parse(JSON.stringify(game));

// Follow the published references in tests only. Production commands still
// own authorization, payment, pending responses and undo eligibility.
function linked(id, facet) {
  const [file, name] = bindings.get(id).links[facet].split('#');
  return require('../' + file)[name];
}

test('every Class card has a native resolver and test evidence', () => {
  assert.deepEqual(classes.map(row => row.id).sort(), catalog.map(row => row.id).sort());
  for (const [id, binding] of bindings) {
    assert.ok(binding?.surfaces.includes('sheet'), id);
    assert.ok(binding.tests.length, id);
    assert.equal(typeof linked(id, 'resolution'), 'function', id);
  }
});

test('Track D links mutable effects to undo and leaves continuous permissions derived', () => {
  const derived = new Set(['aroma-lady.berry-access', 'ruin-maniac.smashed', 'plasma-grunt.pokemon-center-shutdown']);
  for (const key of Object.keys(require('../class-track-d-matrix'))) {
    const id = key.slice('class:'.length);
    const {links} = bindings.get(id);
    if (derived.has(id)) {
      assert.equal(links.undo, undefined, id);
      assert.equal(links.protection, undefined, id);
    } else {
      assert.equal(typeof linked(id, 'undo'), 'function', id);
    }
  }
  for (const id of ['guitarist.screech', 'guitarist.improved-screech', 'mystic.emergency-escape',
    'ninja.smoke-bomb', 'plasma-grunt.dirty-trick']) {
    assert.equal(linked(id, 'response'), require('../referee-response-command').apply, id);
    assert.equal(linked(id, 'protection'), require('../referee-response-resolution').apply, id);
    assert.equal(linked(id, 'undo'), require('../referee-resolution-undo').reverse, id);
  }
  for (const id of ['plasma-grunt.liberation-tactics', 'ruin-maniac.artifact-find']) {
    assert.equal(linked(id, 'protection'), require('../class-dirty-trick').resolve, id);
    assert.equal(linked(id, 'lifecycle'), require('../class-liberation-tactics').resolve, id);
  }
  assert.equal(linked('mystic.foresight-preview', 'protection'), require('../universal-defense').resolve);
});

test('Cursed Mark uses the protected root and its undo restores Substitute after reload', () => {
  const id = 'hex-maniac.cursed-mark';
  const now = '2026-12-13T16:30:00.000Z';
  const game = require('./cursed-mark-fixture')();
  require('../token-control-effects').resolveSubstitutePlacement(game.state, {targetPokemonId:'marked'},
    {series:'Kanto', gym:1, makeId:() => 'marked-sub', now});
  const ready = require('./referee-response-fixture').passAll(game);
  const result = linked(id, 'protection')(ready, {activityId:'root', promptId:'event:root',
    playerId:'a', requestId:'apply-root', expectedVersion:ready.version}, now);
  assert.ok(result.ok, result.error);
  const saved = reload(result.game);
  const curses = () => saved.state.lingeringStatuses.filter(row => row.isCurse && row.sourceEffectId === 'root');
  const shield = () => saved.state.lingeringStatuses.find(row => row.id === 'marked-sub').status;
  const state = saved.state;
  const context = {state, series:state.series, gym:state.gym, phase:'action'};
  const affected = state.pokemonRecords.filter(mon => curses().some(row =>
    require('../token-control-effects').statusAffectsPokemon(row, mon, context)));
  assert.deepEqual(affected.map(mon => mon.id), ['abra']);
  assert.equal(shield(), 'consumed');
  const decision = saved.undoFoundation.decisions.at(-1);
  assert.equal(require('../referee-resolution-undo').reason(saved, decision), '');
  linked(id, 'undo')(saved, decision);
  assert.deepEqual(curses(), []);
  assert.equal(shield(), 'active');
});

test('Martyrdom absorbs effects without using a shield and reverses the whole transaction', () => {
  const id = 'sage.martyrdom';
  const now = '2026-12-21T05:00:00.000Z';
  const tx = require('../class-martyrdom-transaction');
  const game = tx.open(require('./martyrdom-fixture')(), {gymId:'Kanto:G3', requestId:'start'}, 'host', now).game;
  const cmd = {command:'martyrdom', requestId:'take', playerId:'ninja', activate:true, choices:['n-1','n-2',''],
    expectedVersion:game.version, windowId:game.martyrdomWindow.id};
  const execute = linked(id, 'resolution');
  const result = execute(game, 'ninja-user', cmd, now);
  assert.ok(result.ok, result.error);
  const saved = reload(result.game);
  assert.ok(execute(saved, 'ninja-user', cmd, now).duplicate);
  assert.equal(saved.state.lingeringStatuses.find(row => row.id === 'shield').status, 'active');
  assert.equal(saved.state.lingeringStatuses.find(row => row.martyrdomOriginId === 'embargo').targetPlayerId, 'ninja');
  const decision = saved.undoFoundation.decisions.at(-1);
  assert.equal(tx.reason(saved, decision), '');
  linked(id, 'undo')(saved, decision);
  for (const field of ['players', 'lingeringStatuses', 'classStateByPlayerId', 'battleTeams', 'pokemonRecords']) {
    assert.deepEqual(saved.state[field], game.state[field], field);
  }
});
