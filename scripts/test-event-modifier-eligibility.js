'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const modifiers = require('../opening-event-modifiers');
const catalog = require('../event-catalog.json');

test('Forecast targets use the same live eligibility as Event evaluation', () => {
  for (const hasHistory of [false, true]) {
    const game = {state: {series: 'Kanto', gym: 3}};
    if (hasHistory) game.latestCompletedBattleTargets = {pokemonIds: ['exact-pokemon']};
    const before = structuredClone(game);
    const providers = modifiers.providersFor(game);
    const eligibility = require('../event-roster').eligibility(game);
    const eligible = catalog.entries.filter(e => game.state.gym >= e.earliestGym
      && game.state.gym <= e.latestGym && eligibility[e.id]?.status !== 'ineligible');
    assert.deepEqual(providers['event-forecast'].inspect(game.state).legalParameters,
      eligible.map(e => ({eventId: e.id})));
    assert.deepEqual(providers['family-forecast'].inspect(game.state).legalParameters,
      [...new Set(eligible.map(e => e.family))].map(family => ({family})));
    assert.equal(eligible.some(e => e.id === 'final-cut'), hasHistory);
    assert.deepEqual(game, before);
  }
});

test('Weighted opening providers exclude unavailable roster Events too', () => {
  const state = {series: 'Kanto', gym: 3, modifierInstances: []};
  const providers = require('../opening-modifier-adapters').providersFor(state, '2026-12-06T12:00:00Z', {state});
  const ids = providers['event-forecast'].inspect(state).legalParameters.map(p => p.eventId);
  assert.ok(!ids.includes('final-cut'));
  assert.ok(!ids.includes('roster-roulette'));
  assert.ok(ids.length > 0);
});
