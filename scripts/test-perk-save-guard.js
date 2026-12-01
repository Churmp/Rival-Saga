'use strict';
const { test } = require('node:test'), assert = require('node:assert/strict');
const { snapshotConflict } = require('../perk-save-guard.js');
const game = () => ({ state: { series: 'Kanto', gym: 1, seriesOrder: ['Kanto', 'Johto'], players: [{ id: 'p', perks: [] }],
  perkSystem: { assignments: [], pendingRolls: [{ rollId: 'r', playerId: 'p', choices: [] }] } } });
test('Perk snapshot protection rejects ownership, choices and threshold forgery', () => {
  for (const change of [s => s.players[0].perks.push('House Player'), s => s.perkSystem.assignments.push({ id: 'fake' }),
    s => s.perkSystem.pendingRolls[0].choices.push({ perkId: 'fake' }), s => s.perkSystem.pendingRolls[0].claimed = true,
    s => s.perkSystem.highestThresholdAwardedByPlayerId = { p: 800 }, s => s.perkSystem.aTierSafetyTriggered = true]) {
    const source = game(), incoming = structuredClone(source.state); change(incoming); assert.ok(snapshotConflict(source, incoming));
  }
});
test('Perk snapshot protection accepts normalization and unrelated gameplay changes', () => {
  const source = game(), incoming = structuredClone(source.state);
  Object.assign(incoming.perkSystem.pendingRolls[0], { claimed: false, skipped: false, chosenPerkId: null });
  incoming.players[0].balance = 123; incoming.activeTab = 'info';
  assert.equal(snapshotConflict(source, incoming), '');
});
test('Perk snapshot protection permits only the canonical Vending expiry changes', () => {
  const source = game(); source.state.players[0].perks = ['House Player'];
  source.state.perkSystem.assignments.push({ id: 'temp', playerId: 'p', perkId: 'house-player', perkName: 'House Player', tier: 'C',
    status: 'active', vendingTemporary: true, mirroredPerkAdded: true, series: 'Kanto', gym: 1 });
  const incoming = structuredClone(source.state); incoming.gym = 3;
  require('../temporary-vending-rules.js').applyDue(incoming);
  assert.equal(snapshotConflict(source, incoming), '');
  incoming.perkSystem.assignments[0].status = 'consumed'; assert.ok(snapshotConflict(source, incoming));
});
