'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {fixture} = require('./victory-road-certification-fixture');
const catalog = require('../victory-road-catalog');
const runtime = require('../victory-road-runtime');
const eligibility = require('../victory-road-eligibility');
const ledger = require('../victory-road-ledger');

test('V6.1 every generic weighted outcome has a live eligibility decision at all five placements', () => {
  const game = fixture();
  assert.equal(catalog.gates.length, 12);
  assert.equal(catalog.gates.reduce((n, g) => n + g.slices.length, 0), 124);
  for (const [i, player] of game.state.players.entries()) {
    const placement = i + 1;
    for (const gate of runtime.gatePool(placement, game.state)) {
      if (gate.selectionMode === 'persistent-token-wheel' || gate.id === 'token') continue;
      const roll = {playerId: player.id, placement, gym: game.state.gym, series: game.state.series, gateId: gate.id};
      const source = runtime.slicePool(gate.id, placement);
      const legal = source.filter(row => {
        const eligible = eligibility.forRoll(game, roll)(row.id);
        assert.equal(typeof eligible, 'boolean', `${placement}: ${gate.id}/${row.id}`);
        return eligible;
      });
      assert.ok(legal.length, `${gate.id} has a usable pool`);
      const actual = eligibility.pool(game, roll);
      assert.deepEqual(actual.map(p => [p.id, p.weight]), legal.map(p => [p.id, p.weight]), 'Only explicit ineligibility removes a weighted result');
      const total = legal.reduce((n, p) => n + p.weight, 0);
      for (const row of actual) assert.equal(row.probability, row.weight / total);
    }
  }
});

test('V6.1 full-pool production starts preserve Gate odds, saved results and exact retries', () => {
  const game = fixture();
  for (const [i, player] of game.state.players.entries()) {
    const pool = runtime.gatePool(i + 1, game.state), total = pool.reduce((n, r) => n + r.weight, 0);
    let offset = 0;
    for (const gate of pool) {
      if (gate.id !== ['training', 'discovery', 'mastery', 'identity', 'chaos'][i]) { offset += gate.weight; continue; }
      const draws = [(offset + gate.weight / 2) / total, .99];
      const command = {playerId: player.id, requestId: `start-${player.id}-${gate.id}`, expectedVersion: 1};
      const before = JSON.stringify(game);
      const result = ledger.startTurn(game, command, {requireLivePool: true, random: () => draws.shift(), now: 'now'});
      assert.equal(result.ok, true, `${player.id}/${gate.id}: ${result.reason}`);
      assert.equal(result.roll.gateId, gate.id);
      assert.equal(result.roll.shiny, false);
      assert.equal(draws.length, 0, 'Exactly one Gate and one independent Shiny draw');
      assert.equal(JSON.stringify(game), before, 'Readiness and start do not mutate the input');
      const saved = JSON.parse(JSON.stringify({...game, victoryRoad: result.ledger, version: 2}));
      const retry = ledger.startTurn(saved, command, {requireLivePool: true, random: () => assert.fail('Retry cannot draw'), now: 'later'});
      assert.equal(retry.duplicate, true);
      assert.deepEqual(retry.roll, result.roll);
      assert.equal(ledger.startTurn(saved, {...command, requestId: 'second', expectedVersion: 2}, {requireLivePool: true, random: () => assert.fail('No second base roll'), now: 'later'}).ok, false);
      // Seed a completed prior turn before testing the next placement.
      game.victoryRoad=result.ledger;
      Object.assign(result.roll,{stage:"completed",rewardStatus:"completed",shinyStatus:"not-earned"});
      offset += gate.weight;
    }
  }
});

test('V6.1 unresolved readiness fails before RNG, entitlement consumption or mutation', t => {
  const game = fixture(), originalPool = eligibility.pool;
  t.mock.method(eligibility, 'pool', (g, roll) => {
    if (roll.gateId === 'identity') throw Error('Unresolved source contract');
    return originalPool(g, roll);
  });
  const before = JSON.stringify(game);
  const result = ledger.startTurn(game, {playerId: game.state.players[0].id, requestId: 'blocked', expectedVersion: 1}, {
    requireLivePool: true, random: () => assert.fail('No randomness before complete readiness'), now: 'now'
  });
  assert.equal(result.ok, false);
  assert.match(result.reason, /Identity Gate: Unresolved source contract.*No roll was spent/);
  assert.equal(JSON.stringify(game), before);
});
