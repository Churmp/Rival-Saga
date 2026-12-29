'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const fixture = require('./berry-access-fixture');
const rules = require('../server-team-rules');
const assignSecondary = require('./double-major-test-fixture');
const { startTemporaryServer, stopTemporaryServer } = require('./token-controller-test-fixture');
const { seed, gymKey } = require('./class-d-payout-fixture');

test('Berry Access is derived from the exact active Class and loses access under suppression', () => {
  const { state } = fixture();
  const trainer = state.players[0];
  const options = () => rules.createValidationContext(state).legalHeldItemOptionsForPlayer(trainer);
  assert.match(options().find(row => row.name === 'Oran Berry').id, /^berry-access:/);
  assert.ok(options().some(row => row.name === 'Lum Berry'));
  assert.equal(options().some(row => row.name === 'Berry Juice'), false);
  trainer.trainerClass = 'Sage';
  assert.equal(options().length, 0);
  const copy = assignSecondary(state, 'a', 'Aroma Lady');
  assert.equal(options().find(row => row.name === 'Oran Berry').source, 'berry-access');
  state.lingeringStatuses.push({ type: 'cold-wave-suppression', status: 'active', series: state.series, gym: state.gym,
    targetPlayerId: 'a', payload: { suppressedSystem: 'class', suppressedClassInstanceId: copy.instanceId } });
  assert.equal(options().length, 0);
  state.lingeringStatuses.length = 0;
  assert.ok(options().some(row => row.name === 'Oran Berry'));
  state.modifierInstances.find(row => row.modifierId === 'double-major').status = 'expired';
  assert.equal(options().length, 0);
  trainer.inventory.push({ id: 'owned-oran', name: 'Oran Berry', type: 'ITEM' });
  assert.equal(options().find(row => row.name === 'Oran Berry').source, 'inventory');
});

test('production Team Lock enforces Berry Access, normal item restrictions, and no inventory grant', async () => {
  const server = await startTemporaryServer('berry-access-http');
  try {
    const { request, base, host, owner, other, read, write } = await seed(server, 'berry-access-http');
    const game = read();
    game.state = fixture().state;
    game.state.players[0].siteUserId = owner.body.user.id;
    const save = () => write(game);
    save();
    const command = { command: 'submit-team', playerId: 'a', buildId: 'draft', gymId: gymKey, requestId: 'berry-lock', expectedVersion: game.version };
    const lock = user => request(base + '/player-teams', command, user.cookie);
    assert.equal((await lock(other)).status, 403);
    game.state.players[0].trainerClass = 'Sage';
    save();
    assert.match((await lock(owner)).body.error, /Oran Berry requires current held-item permission/);
    game.state.players[0].trainerClass = 'Aroma Lady';
    game.state.modifierInstances = [{ id: 'no-items', gymKey, modifierId: 'no-held-items', status: 'active' }];
    save();
    assert.match((await lock(owner)).body.error, /No Held Items/);
    game.state.modifierInstances = [];
    save();
    const committed = await lock(owner);
    assert.equal(committed.status, 200, JSON.stringify(committed.body));
    assert.equal((await lock(owner)).body.duplicate, true);
    const saved = read();
    const [{ setSnapshot }] = saved.state.battleTeams[gymKey].a.lockedSlots;
    assert.equal(setSnapshot.item, 'Oran Berry');
    assert.equal(setSnapshot.itemInventoryItemId, 'berry-access:oran-berry');
    assert.deepEqual(saved.state.players[0].inventory, []);
    const delivered = await request(base + '/state', undefined, owner.cookie);
    assert.equal(delivered.body.state.battleTeams[gymKey].a.lockedSlots[0].setSnapshot.item, 'Oran Berry');
    assert.equal((await request(base + '/player-teams', { ...command, requestId: 'late-override', expectedVersion: read().version }, host.cookie)).status, 403);
  } finally {
    await stopTemporaryServer(server);
  }
});
