'use strict';
const { test } = require('node:test'), assert = require('node:assert/strict');
const { fixture, request } = require('./cold-storage-release-fixture');
const cold = require('../class-cold-storage'), teams = require('../player-team-commands'), undo = require('../undo-commands');
const now = '2026-12-13T10:00:00.000Z';
const load = g => JSON.parse(JSON.stringify(g));
const ok = result => { assert.equal(result.ok, true, result.error); return load(result.game); };
const api = source => require(source === 'quick-ball' ? '../route-encounter-commands' : '../player-team-commands');
const choose = (g, token = 'honey') => ({ command: 'cold-storage', playerId: 'a', awardId: cold.view(g, 'a')?.awardId, inventoryId: token, requestId: 'choose', expectedVersion: g.version });
function reverse(g, d) { return ok(undo.execute(g, 'host', { command: 'undo', decisionId: d.id, requestId: 'undo-' + d.id, expectedVersion: g.version }, now)); }
function undoAll(g) {
  for (const d of g.undoFoundation.decisions.slice().reverse()) if (d.status === 'available') g = reverse(g, d);
  assert.equal(cold.pending(g).length, 0); assert.equal(g.coldStorageAwards?.length || 0, 0);
  assert.ok(!g.state.interactionEvents?.some(e => e.sourceType === cold.sourceType)); return g;
}
for (const source of ['quick-ball', 'spider-web']) for (const secondary of [false, true]) {
  test(source + ' paid release earns exact protection, retry, owner auth, reload, source undo and replay; copied ' + secondary, () => {
    const initial = fixture(source, secondary), body = request(initial, source);
    let g = ok(api(source).execute(initial, 'actor', body, now));
    assert.equal(api(source).execute(g, 'actor', body, now).duplicate, true);
    assert.equal(cold.pending(g).length, 1); assert.equal(cold.view(g, 'b'), null);
    const sourceDecision = g.undoFoundation.decisions.at(-1), input = choose(g);
    assert.equal(teams.execute(g, 'host', input, now).status, 403);
    g = ok(teams.execute(g, 'actor', input, now));
    assert.equal(teams.execute(g, 'actor', input, now).duplicate, true);
    assert.match(undo.reason(g, sourceDecision), /Cold Storage/);
    assert.ok(require('../class-cold-storage-protection').active(g.state, g.state.players[0].inventory.find(i => i.id === 'honey')));
    g = undoAll(g);
    assert.deepEqual(g.state.pokemonRecords, initial.state.pokemonRecords); assert.deepEqual(g.state.players, initial.state.players);
    g = ok(api(source).execute(g, 'actor', request(g, source, 'replay'), now)); assert.equal(cold.pending(g).length, 1);
    g = reverse(g, g.undoFoundation.decisions.at(-1)); assert.equal(cold.pending(g).length, 0);
  });
}
for (const source of ['quick-ball', 'spider-web']) for (const response of ['claim', 'pass']) {
  test(source + ' Rescue Shelter ' + response + ' gates the award and source undo', () => {
    const initial = fixture(source);
    Object.assign(initial.state.players[1], { siteUserId: 'breeder', trainerClass: 'Breeder' });
    initial.members.push({ userId: 'breeder', role: 'player' });
    let g = ok(api(source).execute(initial, 'actor', request(initial, source), now));
    assert.equal(cold.pending(g).length, 0);
    const event = g.state.interactionEvents.find(e => e.sourceType === 'rescue-shelter-choice'); assert.ok(event);
    g = ok(require('../roster-commands').execute(g, 'breeder', { command: 'shelter-response', choice: response, playerId: 'b', activityId: event.id, requestId: 'shelter', expectedVersion: g.version }, now));
    assert.equal(cold.pending(g).length, response === 'pass' ? 1 : 0);
    if (response === 'pass') g = ok(teams.execute(g, 'actor', choose(g), now));
    g = undoAll(g); assert.deepEqual(g.state.pokemonRecords, initial.state.pokemonRecords); assert.deepEqual(g.state.players, initial.state.players);
  });
}
for (const protect of [true, false]) for (const recovery of ['none', 'vulture', 'backup']) {
  test('Quick Ball: Cold Storage follows ' + recovery + ' and Presence ' + protect + ', retaining paid release and ordered undo', () => {
    const initial = fixture(), s = initial.state;
    Object.assign(s.players[1], { siteUserId: 'target', trainerClass: 'Ace Trainer', trainerClassInstanceId: 'ace', balance: 3000 });
    s.classStateByPlayerId.b = { className: 'Ace Trainer', instanceId: 'ace', presence: 2, presenceGymKey: 'Kanto:G3' };
    initial.members.push({ userId: 'target' });
    if (recovery === 'vulture') s.players[1].perks = ['Vulture'];
    if (recovery === 'backup') s.players[0].perks = ['Backup Save'];
    let g = ok(api('quick-ball').execute(initial, 'actor', request(initial, 'quick-ball'), now));
    assert.equal(cold.pending(g).length, 1);
    assert.match(teams.execute(g, 'actor', choose(g), now).error, /earlier Live Referee/);
    if (recovery !== 'none') {
      const e = g.state.interactionEvents.find(e => e.sourceType === 'vulture-choice' && e.status === 'open'); assert.ok(e);
      g = ok(require('../perk-vulture').execute(g, recovery === 'vulture' ? 'target' : 'actor', {
        command: recovery === 'vulture' ? 'claim' : 'archive', playerId: recovery === 'vulture' ? 'b' : 'a', pokemonId: 'a', activityId: e.id, requestId: 'recover', expectedVersion: g.version
      }, now));
      assert.match(teams.execute(g, 'actor', choose(g), now).error, /earlier Live Referee/);
    }
    const presence = g.state.interactionEvents.find(e => e.sourceType === 'quick-ball-choice'); assert.ok(presence);
    g = ok(require('../class-presence-choice').execute(g, 'target', { playerId: 'b', activityId: presence.id, protect, requestId: 'presence', expectedVersion: g.version }, now));
    assert.equal(g.state.players[0].inventory.some(i => i.id === 'quick'), false);
    assert.equal(g.state.pokemonRecords.find(p => p.id === 'b').trainerId, protect ? 'b' : 'a');
    assert.equal(g.state.pokemonRecords.find(p => p.id === 'a').rosterType, recovery === 'backup' ? 'Legacy' : recovery === 'vulture' ? 'Active' : 'Released');
    g = ok(teams.execute(g, 'actor', choose(g), now));
    g = undoAll(g); assert.deepEqual(g.state.pokemonRecords, initial.state.pokemonRecords); assert.deepEqual(g.state.players, initial.state.players);
  });
}
test('spent Quick Ball is not offered; Token Holiday keeps it available with catalog name/value', () => {
  let g = fixture(); g.state.modifierInstances = [{ id: 'holiday', modifierId: 'token-holiday', gymKey: 'Kanto:G3', status: 'active' }];
  g = ok(api('quick-ball').execute(g, 'actor', request(g, 'quick-ball'), now));
  const option = cold.view(g, 'a').tokens.find(i => i.id === 'quick'); assert.ok(option.name); assert.ok(option.value > 0);
  g = ok(teams.execute(g, 'actor', choose(g, 'quick'), now)); g = undoAll(g);
  delete g.state.modifierInstances;
  g = ok(api('quick-ball').execute(g, 'actor', request(g, 'quick-ball', 'spent'), now));
  assert.equal(cold.view(g, 'a').tokens.some(i => i.id === 'quick'), false);
});
test('Spider Web keep grants no Cold Storage or release reward', () => {
  let g = fixture('spider-web'); g = ok(teams.execute(g, 'actor', { ...request(g, 'spider-web'), choice: 'keep' }, now));
  assert.equal(cold.pending(g).length, 0); assert.equal(g.state.pokemonRecords[0].status, 'Active');
  assert.equal(g.state.players[0].inventory.length, 2);
});
for (const recovery of ['vulture', 'backup']) test('Spider Web recovery ' + recovery + ' precedes Cold Storage and reverses in order', () => {
  const initial = fixture('spider-web');
  Object.assign(initial.state.players[1], { siteUserId: 'target', balance: 3000 }); initial.members.push({ userId: 'target' });
  initial.state.players[recovery === 'backup' ? 0 : 1].perks = [recovery === 'backup' ? 'Backup Save' : 'Vulture'];
  let g = ok(teams.execute(initial, 'actor', request(initial, 'spider-web'), now));
  assert.match(teams.execute(g, 'actor', choose(g), now).error, /earlier Live Referee/);
  const e = g.state.interactionEvents.find(e => e.sourceType === 'vulture-choice');
  g = ok(require('../perk-vulture').execute(g, recovery === 'backup' ? 'actor' : 'target', { command: recovery === 'backup' ? 'archive' : 'claim',
    playerId: recovery === 'backup' ? 'a' : 'b', pokemonId: 'a', activityId: e.id, requestId: 'recover', expectedVersion: g.version }, now));
  g = ok(teams.execute(g, 'actor', choose(g, 'spider-release:web'), now));
  g = undoAll(g); assert.deepEqual(g.state.players, initial.state.players); assert.deepEqual(g.state.pokemonRecords, initial.state.pokemonRecords);
});
test('pending Cold Storage permits same-window saves but cannot advance, erase its choice or bypass another interaction', () => {
  let g = fixture('spider-web'); g = ok(teams.execute(g, 'actor', request(g, 'spider-web'), now));
  const boundary = require('../post-payout-boundary');
  const next = structuredClone(g.state); next.activeTab = 'players';
  assert.equal(boundary.snapshotConflict(g, next), '');
  assert.match(teams.execute(g, 'actor', request(g, 'spider-web', 'another-release'), now).error, /Cold Storage choice/);
  assert.match(boundary.entryReason(g), /pending interaction/);
  assert.match(boundary.shopReason(g), /pending interaction/);
  for (const modify of [s => s.interactionEvents = [], s => s.interactionEvents.at(-1).status = 'resolved',
    s => s.phaseState['Kanto:G3'].flowState = 'shop']) {
    const changed = structuredClone(next); modify(changed);
    assert.ok(cold.snapshotConflict(g, changed));
  }
  const entering = structuredClone(g); entering.state.phaseState['Kanto:G3'].flowState = 'postPayout';
  assert.match(boundary.snapshotConflict(entering, next), /pending interaction/);
  const other = { id: 'other', sourceType: 'vulture-choice', status: 'open', payload: {} };
  g.state.interactionEvents.unshift(other); next.interactionEvents.unshift(structuredClone(other));
  assert.match(boundary.snapshotConflict(g, next), /pending interaction/);
});
for (const source of ['quick-ball', 'spider-web']) test(source + ' non-Water/Ice release grants no Cold Storage', () => {
  let g = fixture(source); Object.assign(g.state.pokemonRecords[0], { name: 'Gible', currentSpecies: 'Gible' });
  g = ok(api(source).execute(g, 'actor', request(g, source), now)); assert.equal(cold.pending(g).length, 0);
});
