'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const storage = require('../class-cold-storage-protection');
const now = '2026-12-12T18:00:00.000Z';
const token = (id = 'stored', gym = 2, series = 'Kanto') => ({ id, type: 'TOKEN', name: 'Reroll', catalogId: 'reroll-token',
  coldStorageProtection: { sourceId: 'release:' + id, playerId: 'b', inventoryId: id, series, gym } });
function fixture() {
  return { version: 1, members: [{ userId: 'host', role: 'owner' }], state: { series: 'Kanto', gym: 3,
    currentPhase: 'action', phaseState: {}, players: [
      { id: 'a', name: 'A', siteUserId: 'alice', inventory: [], balance: 10000 },
      { id: 'b', name: 'B', siteUserId: 'bob', inventory: [token(), { id: 'ordinary', name: 'Reroll', type: 'TOKEN', catalogId: 'reroll-token' }] }
    ], pokemonRecords: [], log: [], actionServiceSessions: [] } };
}
test('exact Token, independent deadlines, next-Gym cleanup and cross-Series expiry', () => {
  const s = fixture().state, item = token();
  assert.equal(storage.active(s, item), true);
  assert.equal(storage.active(s, { ...item, id: 'different-copy' }), false);
  assert.equal(storage.active(s, token('newer', 3)), true);
  s.phaseState['Kanto:G3'] = { currentPhase: 'shop', flowState: 'endGym' };
  assert.equal(storage.active(s, item), false);
  assert.equal(storage.active(s, token('newer', 3)), true);
  s.gym = 4; assert.equal(storage.active(s, item), false);
  s.series = 'Johto'; s.gym = 1;
  assert.equal(storage.active(s, token('cross', 9)), true);
  s.gym = 2; assert.equal(storage.active(s, token('cross', 9)), false);
  s.seriesOrder = ['Johto', 'Kanto']; s.series = 'Kanto'; s.gym = 1;
  assert.equal(storage.active(s, token('custom-order', 9, 'Johto')), true);
});
test('protection survives Class loss and does not prohibit use, sale, copy or voluntary trade', () => {
  const s = fixture().state, item = token();
  for (const operation of ['tokenSteal', 'tokenDestroy']) assert.equal(storage.blocks(s, item, operation), true);
  for (const operation of ['tokenUse', 'tokenCopy', 'tokenTrade', 'tokenSale']) assert.equal(storage.blocks(s, item, operation), false);
  assert.equal(require('../token-inventory-runtime').itemAvailability(item, { state: s }).ok, true);
  assert.equal(storage.active(s, item), true); // No currently held Class is required for a resolved grant.
});
test('snapshot saves cannot invent, alter, transfer or strip exact protection', () => {
  const g = fixture(), check = s => require('../roster-commands').snapshotConflict(g, s);
  assert.equal(check(structuredClone(g.state)), '');
  for (const mutate of [s => delete s.players[1].inventory[0].coldStorageProtection,
    s => s.players[1].inventory[0].coldStorageProtection.gym++,
    s => s.players[0].inventory.push(s.players[1].inventory.shift()),
    s => s.players[1].inventory.push(token('forged'))]) {
    const s = structuredClone(g.state); mutate(s); assert.match(check(s), /Cold Storage/);
  }
});
test('Graveyard rejects protected theft/destruction; ordinary removal still has host undo', () => {
  const commands = require('../graveyard-commands'), timing = require('../provisional-declaration-runtime');
  for (const robberyRemaining of [0, 1]) {
    let g = fixture(); timing.actionGymState(g.state, { create: true }).turnOrderPlayerIds = ['a', 'b'];
    assert.equal(timing.reserveDestination(g.state, { playerId: 'a', locationId: 'graveyard', serviceId: 'graveyard-visit', actionNumber: 1, requestId: 'reserve' }, now).ok, true);
    let r = commands.execute(g, 'alice', { command: 'start', playerId: 'a', requestId: 'start', expectedVersion: g.version }, now);
    assert.equal(r.ok, true, r.error); g = r.game;
    Object.assign(g.state.actionServiceSessions[0], { sacrificeLocked: true, destroyValue: 10000, spentValue: 0, rites: [], robberyRemaining });
    const cmd = id => ({ command: 'remove-token', playerId: 'a', ownerId: 'b', tokenId: id, requestId: id, expectedVersion: g.version });
    assert.match(commands.execute(g, 'alice', cmd('stored'), now).error, /Cold Storage/);
    assert.equal(g.state.actionServiceSessions[0].spentValue, 0);
    r = commands.execute(g, 'alice', cmd('ordinary'), now); assert.equal(r.ok, true, r.error);
    const d = r.game.undoFoundation.decisions.at(-1);
    const reverted = require('../undo-commands').execute(JSON.parse(JSON.stringify(r.game)), 'host',
      { command: 'undo', decisionId: d.id, requestId: 'undo', expectedVersion: r.game.version }, now);
    assert.equal(reverted.ok, true, reverted.error);
    assert.deepEqual(reverted.game.state.players.map(p => p.inventory), g.state.players.map(p => p.inventory));
  }
});
test('Repo Office and Asset Seizure revalidate protection before removing inventory', () => {
  const g = fixture(), repo = require('../temporary-action-options'), seizure = require('../victory-road-asset-seizure');
  assert.deepEqual(repo.repoOptions(g.state, 'a').map(r => r.inventoryId), ['ordinary']);
  assert.throws(() => require('../temporary-action-transfers').applyRepo(g, g.state.players[0],
    { ownerId: 'b', inventoryId: 'stored', requestId: 'repo' }, now), /Choose|available|eligible/);
  assert.deepEqual(seizure.candidates(g.state, 'a').map(r => r.resourceId), ['ordinary']);
  assert.throws(() => seizure.choices(g.state, 'a', [{ playerId: 'b', resourceId: 'stored' }]), /Choose/);
  const roll = { id: 'roll', playerId: 'a', gateId: 'control', sliceId: 'asset-seizure', sliceAcceptedAt: now };
  const result = seizure.apply(g, roll, [{ playerId: 'b', resourceId: 'stored' }], now, { confirmed: true });
  assert.equal(result.state.players[1].inventory.length, 2);
  assert.deepEqual(result.patch.assetSeizure.destroyedResourceIds, []);
});
test('Inventory Purge protects at destruction, keeps marks and does not spend Presence for protected Tokens', () => {
  const g = fixture(), s = g.state;
  s.currentPhase = 'shop'; s.phaseState['Kanto:G3'] = { currentPhase: 'shop', flowState: 'shopping' };
  s.players[1].trainerClass = 'Ace Trainer'; s.players[1].trainerClassInstanceId = 'ace';
  s.classStateByPlayerId = { b: { className: 'Ace Trainer', instanceId: 'ace', presence: 2, presenceGymKey: 'Kanto:G3' } };
  const modifier = { id: 'purge', modifierId: 'inventory-purge', status: 'active', gymKey: 'Kanto:G3', createdAt: now, parameters: { markedTokenIds: ['stored'] } };
  s.modifierInstances = [modifier];
  const purge = require('../modifier-inventory-purge'), incoming = structuredClone(s);
  incoming.phaseState['Kanto:G3'].flowState = 'endGym';
  assert.equal(purge.preflight(g, incoming, now), false);
  assert.deepEqual(purge.threatened(s, modifier), []);
  const previous = structuredClone(s), patch = { items: [], log: [] };
  s.phaseState['Kanto:G3'].flowState = 'endGym'; purge.settle(g, modifier, patch, now, previous);
  assert.equal(s.players[1].inventory.length, 2); assert.equal(s.classStateByPlayerId.b.presence, 2);
  assert.deepEqual(modifier.parameters.markedTokenIds, ['stored']); assert.deepEqual(patch.items, []);
  assert.equal(storage.active(s, s.players[1].inventory[0]), false);
});

test('browser helper agrees with the server and loads before Action inventory pickers', () => {
  const fs = require('node:fs'), vm = require('node:vm'), path = require('node:path');
  const root = path.join(__dirname, '..'), context = vm.createContext({});
  vm.runInContext(fs.readFileSync(path.join(root, 'class-cold-storage-protection.js'), 'utf8'), context);
  assert.equal(context.SagaColdStorageProtection.blocks(fixture().state, token(), 'tokenDestroy'), true);
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  assert.ok(html.indexOf('class-cold-storage-protection.js') < html.indexOf('temporary-action-options.js'));
  assert.ok(html.indexOf('class-cold-storage-protection.js') < html.indexOf('action-draft-services.js'));
});

test('HTTP save/reload retains protection and rejects a forged deadline', async () => {
  const F = require('./token-controller-test-fixture'), server = await F.startTemporaryServer('cold-storage-protection');
  try {
    const { owner, request, read, write } = await require('./school-of-fish-fixture').seed(server, 'cold-storage-protection');
    const g = read(), item = token(); item.coldStorageProtection.playerId = 'a';
    g.state.players[0].inventory = [item]; write(g);
    const base = '/api/games/cold-storage-protection/state';
    let r = await request(base, undefined, owner.cookie); assert.equal(r.status, 200);
    assert.deepEqual(r.body.state.players[0].inventory[0].coldStorageProtection, item.coldStorageProtection);
    r = await request(base, { state: r.body.state, expectedVersion: read().version }, owner.cookie, 'PUT');
    assert.equal(r.status, 200, JSON.stringify(r.body));
    const before = read(), incoming = (await request(base, undefined, owner.cookie)).body.state;
    incoming.players[0].inventory[0].coldStorageProtection.gym = 9;
    r = await request(base, { state: incoming, expectedVersion: before.version }, owner.cookie, 'PUT');
    assert.equal(r.status, 409, JSON.stringify(r.body));
    assert.deepEqual(read().state.players[0].inventory[0], before.state.players[0].inventory[0]);
    assert.equal((await fetch(server.baseUrl + '/class-cold-storage-protection.js')).status, 200);
  } finally { await F.stopTemporaryServer(server); }
});
