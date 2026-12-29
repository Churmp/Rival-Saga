'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const { fixture, lock, choose, run, now } = require('./school-of-fish-fixture');
const fish = require('../class-school-of-fish'), teams = require('../player-team-commands'), undo = require('../undo-commands');
const reload = g => JSON.parse(JSON.stringify(g));
const decision = g => g.undoFoundation.decisions.findLast(d => d.type === 'undoSchoolOfFish' && d.status === 'available');
function reverse(g, user = 'host', command = 'undo') {
  return undo.execute(g, user, { command, decisionId: decision(g).id, requestId: command + g.version, expectedVersion: g.version }, now);
}
for (const secondary of [false, true]) for (const count of [0, 1, 2, 3, 4, 5, 6]) test(`School of Fish ${secondary}/${count}: real lock, exact pairs, private delivery and once-only rewards`, () => {
  const g = fixture(count, secondary), before = structuredClone(g), command = lock(g);
  const saved = reload(run(g, command));
  assert.deepEqual(g, before);
  const earned = Math.floor(count / 2), award = saved.schoolOfFishAwards[0];
  assert.equal(award.count, earned); assert.equal(award.classSourceKind, secondary ? 'secondary' : 'primary');
  if (earned) {
    const waiting = require('../referee-auto-resolution').advance(saved, award.id, now);
    assert.equal(waiting.waiting, 'owner-choice');
    assert.deepEqual(waiting.steps, []);
    assert.deepEqual(waiting.game, saved);
  }
  assert.equal(saved.state.players[0].inventory.length, earned * 2);
  for (const id of ['extra-encounter-token', 'reroll-token']) assert.equal(saved.state.players[0].inventory.filter(i => i.catalogId === id && i.tokenDefinitionId === id).length, earned);
  assert.equal(teams.execute(saved, 'alice', command, now).duplicate, true);
  assert.equal(fish.grant(saved, 'a', now), null);
  const projection = require('../player-delivery');
  assert.equal(projection.project(saved, 'host').private.schoolOfFishOptions.length, 0);
  assert.equal(projection.project(saved, 'spectator').private.schoolOfFishOptions.length, 0);
  assert.equal(projection.project(saved, 'alice').private.schoolOfFishOptions.length, earned ? 1 : 0);
  assert.equal(projection.project(saved, 'host').public.trainers[0].team, null);
  if (earned) {
    const beforeChoice = structuredClone(saved), command = choose(saved, Array(earned).fill('mon0'));
    const applied = reload(run(saved, command)); assert.deepEqual(saved, beforeChoice);
    assert.equal(applied.state.pokemonRecords[0].effectBuffs[0].amount, earned);
    assert.equal(applied.state.battleTeams['Kanto:G3'].a.lockedSlots[0].setSnapshot.level, 100 + earned);
    assert.equal(applied.state.players[0].balance, 10000);
    assert.equal(fish.pending(applied).length, 0);
    assert.equal(teams.execute(applied, 'alice', command, now).duplicate, true);
    assert.doesNotMatch(JSON.stringify(applied.state.log.filter(r => r.type === fish.sourceType)), /mon0|Squirtle/);
    assert.equal(reverse(applied, 'alice').status, 403);
    assert.equal(reverse(applied, 'alice', 'request').ok, true);
    const result = reverse(applied); assert.equal(result.ok, true, result.error);
    const undone = reload(result.game);
    assert.deepEqual(undone.state.pokemonRecords, beforeChoice.state.pokemonRecords);
    assert.deepEqual(undone.state.battleTeams, beforeChoice.state.battleTeams);
    assert.deepEqual(undone.state.players[0].inventory, beforeChoice.state.players[0].inventory);
    assert.equal(fish.pending(undone).length, 1);
    assert.equal(teams.execute(undone, 'alice', command, now).duplicate, true, 'retry of undone choice does not reapply');
    const replay = run(undone, choose(undone, Array(earned).fill('mon1'), 'reassign'));
    assert.equal(replay.state.players[0].inventory.length, earned * 2);
    assert.equal(replay.state.pokemonRecords[1].effectBuffs[0].amount, earned);
  }
});

test('Authority, malformed/stale choices, eligibility, no double application and snapshot guards', () => {
  let g = fixture(); g = run(g, lock(g));
  const before = structuredClone(g), c = choose(g);
  for (const [user, status] of [['', 401], ['host', 403], ['stranger', 403]]) assert.equal(teams.execute(g, user, c, now).status, status);
  for (const patch of [{ pokemonIds: ['mon0'] }, { pokemonIds: ['mon0', 'rival'] }, { pokemonIds: [2, 2] }, { expectedVersion: 0 }]) assert.equal(teams.execute(g, 'alice', { ...c, ...patch }, now).ok, false);
  assert.deepEqual(g, before);
  const reveal = require('../battle-preparation-commands').reveal(g, { userId: 'host' }, { command: 'reveal-preview', gymId: 'Kanto:G3', requestId: 'preview', expectedVersion: g.version }, now);
  assert.equal(reveal.ok, false); assert.match(reveal.error, /pending/);
  for (const mutate of [s => s.interactionEvents = [], s => s.phaseState['Kanto:G3'].battlePhase.substep = 'rivalBattles']) {
    const incoming = structuredClone(g.state); mutate(incoming); assert.ok(teams.snapshotConflict(g, incoming));
  }
  g = run(g, c); assert.equal(teams.execute(g, 'alice', choose(g, ['mon1', 'mon1'], 'again'), now).ok, false);
  const forged = structuredClone(g.state); forged.pokemonRecords[0].effectBuffs = [];
  assert.ok(teams.snapshotConflict(g, forged));
  assert.equal(teams.snapshotConflict(g, structuredClone(g.state)), '');
});

test('Exact Class history, suppression and copied expiry at earning; resolved rewards survive source loss', () => {
  for (const mode of ['missing', 'suppressed', 'expired']) {
    const g = fixture(4, mode === 'expired');
    if (mode === 'missing') delete g.state.classStateByPlayerId.a;
    if (mode === 'expired') g.state.modifierInstances[0].status = 'expired';
    if (mode === 'suppressed') g.state.modifierInstances = [{ id: 'classless', modifierId: 'classless-gym', gymKey: 'Kanto:G3', status: 'active' }];
    const result = run(g, lock(g)); assert.equal(result.state.players[0].inventory.length, 0, mode);
  }
  let g = fixture(); g = run(g, lock(g));
  g.state.players[0].trainerClass = 'Sage';
  g = run(g, choose(g));
  assert.equal(g.state.pokemonRecords[0].effectBuffs[0].duration, 'permanent');
  assert.equal(g.state.pokemonRecords[0].effectBuffs[0].amount, 2);
});

test('Multiple trainers can finish locking while owner choices remain private and pending', () => {
  const g = fixture(2), p = { id: 'b', name: 'Bob', siteUserId: 'bob', badgePoints: 20, inventory: [] };
  g.state.players.push(p); g.members.push({ userId: 'bob', role: 'player' });
  g.state.pokemonRecords.push({ id: 'bmon', trainerId: 'b', name: 'Bulbasaur', status: 'Active', rosterType: 'Active' });
  g.state.teambuilder.buildsByPlayerId.b = [{ id: 'b-draft', playerId: 'b', series: 'Kanto', gym: 3, slots: [{ pokemonRecordId: 'bmon', moves: [] }] }];
  g.state.teambuilder.activeBuildByPlayerId.b = 'b-draft';
  const first = run(g, lock(g));
  const second = run(first, { ...lock(first), playerId: 'b', buildId: 'b-draft', requestId: 'b-lock' }, 'bob');
  assert.equal(second.state.battleTeams['Kanto:G3'].b.locked, true);
  assert.equal(fish.pending(second).length, 1);
});

test('Split assignment and adaptive snapshots share effective Level rules; later team changes and Preview block undo', () => {
  let g = fixture(); g = run(g, lock(g));
  const slot = g.state.battleTeams['Kanto:G3'].a.lockedSlots[0]; slot.adaptiveSets = [structuredClone(slot.setSnapshot), structuredClone(slot.setSnapshot)];
  g = run(g, choose(g, ['mon0', 'mon1']));
  assert.equal(g.state.battleTeams['Kanto:G3'].a.lockedSlots[0].adaptiveSets[1].level, 101);
  assert.equal(g.state.pokemonRecords[1].effectBuffs[0].amount, 1);
  for (const mutate of [s => s.battleTeams['Kanto:G3'].a.lockedSlots[0].setSnapshot.moves.push('Surf'),
    s => s.phaseState['Kanto:G3'].battlePhase.teamPreviewRevealedAt = now,
    s => s.phaseState['Kanto:G3'].battlePhase.substep = 'rivalBattles', s => s.pokemonRecords[0].effectBuffs[0].amount = 99]) {
    const changed = structuredClone(g); mutate(changed.state); assert.ok(fish.reason(changed, decision(changed)));
  }
});

test('Late Registration/Open Roster/Free Agent count final selections and never duplicate grants', () => {
  const f = require('./format-team-test-fixture'); let g = f.fixture();
  for (const p of g.state.players) {
    p.trainerClass = 'Fisherman'; p.trainerClassInstanceId = p.id + '-fish';
    (g.state.classStateByPlayerId ||= {})[p.id] = { className: 'Fisherman', instanceId: p.trainerClassInstanceId };
  }
  // Four qualifying pool members, only two in the selected final party.
  for (const p of g.state.pokemonRecords) if (['0', '1', '2', '3'].includes(p.id.slice(-1))) p.name = ['Squirtle', 'Seel', 'Spheal', 'Swinub'][Number(p.id.slice(-1))];
  g = run(g, f.command(g, 'a'), 'a'); assert.equal(g.schoolOfFishAwards, undefined);
  const r = require('../battle-preparation-commands').reveal(g, { userId: 'host' }, { command: 'reveal-preview', gymId: 'Kanto:G2', requestId: 'preview', expectedVersion: g.version }, now);
  assert.equal(r.ok, true, r.error); g = r.game;
  for (const id of ['a', 'b', 'c']) g = run(g, f.command(g, id, 'format-party', id === 'a' ? { pokemonIds: ['a0', 'a1', 'a4', 'a5', 'a6', 'a7'] } : {}), id);
  assert.equal(g.schoolOfFishAwards, undefined, 'wait for optional Free Agent choice');
  g = run(g, f.command(g, 'b', 'format-keep-party'), 'b');
  assert.deepEqual(g.schoolOfFishAwards.map(r => r.count), [1, 2, 2]);
  for (const id of ['a', 'b', 'c']) assert.equal(fish.grant(g, id, now, true), null);
  assert.equal(g.state.phaseState['Kanto:G2'].battlePhase.substep, 'teamPreview');
  for (const id of ['a', 'b', 'c']) {
    const a = g.schoolOfFishAwards.find(a => a.playerId === id);
    g = run(g, { ...choose(g, Array(a.count).fill(a.pokemonIds[0]), id + '-choose'), playerId: id }, id);
  }
  assert.equal(fish.pending(g).length, 0);
});

for (const protect of [false, true]) test(`School of Fish development uses existing Clear Smog/protection and source undo: ${protect}`, () => {
  let source = fixture(); source = run(source, lock(source)); source = run(source, choose(source));
  const F = require('./referee-response-fixture'); let g = F.undeclaredFixture();
  g.state.pokemonRecords[0].effectBuffs = structuredClone(source.state.pokemonRecords[0].effectBuffs);
  Object.assign(g.state.interactionEvents[0].payload, { tokenId: 'clear-smog', tokenName: 'Clear Smog', targetPokemonId: 'abra', targetPlayerId: 'b' });
  Object.assign(g.state.tokenConsumptions[0], { tokenDefinitionId: 'clear-smog', tokenName: 'Clear Smog' });
  Object.assign(g.state.tokenConsumptions[0].inventoryItem, { tokenDefinitionId: 'clear-smog', name: 'Clear Smog' });
  if (protect) require('../token-control-effects').resolveSubstitutePlacement(g.state, { targetPokemonId: 'abra' }, { series: 'Kanto', gym: 1, makeId: () => 'sub' });
  g = F.passAll(g); const before = structuredClone(g.state.pokemonRecords);
  const r = require('../referee-resolution-command').apply(g, { requestId: 'smog', activityId: 'root', promptId: 'event:root', playerId: 'a', expectedVersion: g.version }, now);
  assert.equal(r.ok, true, r.error);
  assert.equal((r.game.state.pokemonRecords[0].effectBuffs || []).filter(b => b.status === 'active').length, protect ? 1 : 0);
  const u = require('../referee-resolution-undo'), d = r.game.undoFoundation.decisions.at(-1);
  assert.equal(u.reason(r.game, d), ''); u.reverse(r.game, d); assert.deepEqual(r.game.state.pokemonRecords, before);
});

test('Private roster development stays hidden until exact identities reveal; ordinary host save restores hidden fields', () => {
  let g = fixture(); g = run(g, lock(g)); g = run(g, choose(g));
  const delivery = require('../private-draft-snapshots');
  for (const viewer of ['host', 'spectator']) {
    const projected = delivery.project({ state: g.state }, g, viewer).state;
    assert.equal(projected.pokemonRecords[0].effectBuffs.length, 0);
    const restored = delivery.restore(g, projected, viewer); assert.equal(restored.ok, true, restored.error);
    assert.deepEqual(restored.state.pokemonRecords, g.state.pokemonRecords);
    assert.equal(fish.snapshotConflict(g, restored.state), '');
  }
  assert.equal(delivery.project({ state: g.state }, g, 'alice').state.pokemonRecords[0].effectBuffs.length, 1);
  g.state.phaseState['Kanto:G3'].battlePhase.substep = 'teamPreview';
  g.state.phaseState['Kanto:G3'].battlePhase.teamPreviewRevealedAt = now;
  assert.equal(delivery.project({ state: g.state }, g, 'host').state.pokemonRecords[0].effectBuffs.length, 1);
});

for (const storage of ['secret', 'ranger', 'loaner']) test(`School of Fish ${storage} rental development persists and reverses with exact locked levels`, () => {
  let g = fixture(2); g = run(g, lock(g));
  const p = g.state.pokemonRecords.shift(); p.rosterType = 'Rental'; p.rental = true;
  if (storage === 'secret') g.state.secretRentals = { a: { series: 'Kanto', gym: 3, pokemon: p } };
  if (storage === 'ranger') g.state.actionServiceSessions = [{ id: 'ranger', locationId: 'ranger-base', series: 'Kanto', gym: 3, rental: { pokemon: p } }];
  if (storage === 'loaner') { g.state.modifierInstances = [{ id: 'loaner', modifierId: 'loaner-program', gymKey: 'Kanto:G3', status: 'active' }]; g.state.loanerAssignments = { a: { instanceId: 'loaner', pokemon: p } }; }
  const before = structuredClone(g); g = reload(run(g, choose(g, ['mon0'])));
  assert.equal(require('../team-rule-context').findPokemon(g.state, 'mon0').effectBuffs[0].amount, 1);
  const result = reverse(g); assert.equal(result.ok, true, result.error);
  assert.deepEqual(require('../team-rule-context').findPokemon(result.game.state, 'mon0'), require('../team-rule-context').findPokemon(before.state, 'mon0'));
});

test('Presence can preserve earned School of Fish development from an opposing Clear Smog', () => {
  let source = fixture(); source = run(source, lock(source)); source = run(source, choose(source));
  const F = require('./referee-response-fixture'); let g = F.undeclaredFixture();
  g.members = [{ userId: 'host', role: 'owner' }, { userId: 'bob', role: 'player' }];
  Object.assign(g.state.players[1], { siteUserId: 'bob', trainerClass: 'Ace Trainer', trainerClassInstanceId: 'ace' });
  g.state.classStateByPlayerId = { b: { className: 'Ace Trainer', instanceId: 'ace', presence: 2, presenceGymKey: 'Kanto:G1' } };
  g.state.pokemonRecords[0].effectBuffs = structuredClone(source.state.pokemonRecords[0].effectBuffs);
  Object.assign(g.state.interactionEvents[0].payload, { tokenId: 'clear-smog', tokenName: 'Clear Smog', targetPokemonId: 'abra', targetPlayerId: 'b' });
  Object.assign(g.state.tokenConsumptions[0], { tokenDefinitionId: 'clear-smog', tokenName: 'Clear Smog' });
  Object.assign(g.state.tokenConsumptions[0].inventoryItem, { tokenDefinitionId: 'clear-smog', name: 'Clear Smog' });
  g = F.passAll(g);
  const r = require('../referee-resolution-command').apply(g, { requestId: 'smog-presence', activityId: 'root', promptId: 'event:root', playerId: 'a', expectedVersion: g.version }, now);
  assert.equal(r.ok, true, r.error); assert.equal(r.resolution.result, 'presenceChoice');
  const protectedResult = require('../class-presence-choice').execute(reload(r.game), 'bob', { activityId: 'root', playerId: 'b', protect: true, requestId: 'protect', expectedVersion: r.game.version }, now);
  assert.equal(protectedResult.ok, true, protectedResult.error);
  assert.equal(protectedResult.game.state.pokemonRecords[0].effectBuffs[0].status, 'active');
  assert.equal(protectedResult.game.state.classStateByPlayerId.b.presence, 1);
  const u = require('../referee-resolution-undo'), d = protectedResult.game.undoFoundation.decisions.findLast(d => d.type === 'undoRefereeResolution');
  assert.equal(u.reason(protectedResult.game, d), ''); u.reverse(protectedResult.game, d);
  assert.equal(protectedResult.game.state.classStateByPlayerId.b.presence, 2);
});

test('HTTP boundary persists rewards once, refuses forged grants and restores hidden development on host save', async () => {
  const F = require('./token-controller-test-fixture'), server = await F.startTemporaryServer('school-fish-http');
  try {
    const { host, owner, request, read } = await require('./school-of-fish-fixture').seed(server, 'school-fish-http', true);
    const base = '/api/games/school-fish-http';
    const c = lock(read());
    assert.equal((await request(base + '/player-teams', c, host.cookie)).status, 403);
    let r = await request(base + '/player-teams', c, owner.cookie); assert.equal(r.status, 200, JSON.stringify(r.body));
    const choice = choose(read());
    r = await request(base + '/player-teams', choice, owner.cookie); assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal((await request(base + '/player-teams', choice, owner.cookie)).body.duplicate, true);
    assert.equal((await request(base + '/player-teams', choice, host.cookie)).status, 403);
    const record = read(); assert.equal(record.state.players[0].inventory.length, 4);
    const delivery = await request(base + '/state', undefined, host.cookie);
    assert.equal(delivery.body.schoolOfFishAwards, undefined); assert.equal(delivery.body.schoolOfFishReceipts, undefined);
    assert.equal((delivery.body.state.pokemonRecords[0].effectBuffs || []).length, 0);
    const normal = await request(base + '/state', { state: delivery.body.state, expectedVersion: read().version }, host.cookie, 'PUT');
    assert.equal(normal.status, 200, JSON.stringify(normal.body));
    assert.equal(read().state.pokemonRecords[0].effectBuffs[0].amount, 2);
    const ownerView = (await request(base + '/state', undefined, owner.cookie)).body.state;
    ownerView.pokemonRecords[0].effectBuffs = [];
    r = await request(base + '/state', { state: ownerView, expectedVersion: read().version }, owner.cookie, 'PUT');
    assert.equal(r.status, 409); assert.equal(read().state.pokemonRecords[0].effectBuffs[0].amount, 2);
  } finally { await F.stopTemporaryServer(server); }
});

test('Tax Collector groups both School of Fish recipients without revealing the assigned Pokémon',()=>{
 const g=fixture(4),tax=require('../perk-tax-collector');
 g.state.players.push({id:'b',name:'B',balance:0,perks:['Tax Collector']});tax.open(g.state);
 tax.current(g.state).marks.push({id:'mark',playerId:'b',targetId:'a',status:'active'});
 const locked=run(g,lock(g)),applied=reload(run(locked,choose(locked,['mon0','mon1'])));
 assert.deepEqual(applied.state.pokemonRecords.slice(0,2).map(p=>p.effectBuffs.at(-1).amount),[1,1]);
 assert.deepEqual(applied.state.players.map(p=>p.balance),[9250,750]);
 assert.equal(tax.current(applied.state).charges.length,1);
 assert.doesNotMatch(JSON.stringify([tax.current(applied.state),applied.state.moneyLedger]),/mon[01]/);
 const result=reverse(applied);assert.ok(result.ok,result.error||result.reason);
 assert.deepEqual(tax.current(result.game.state).charges,[]);assert.deepEqual(result.game.state.players.map(p=>p.balance),[10000,0]);
});
