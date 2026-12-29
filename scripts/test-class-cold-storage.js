'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const cold = require('../class-cold-storage'), teams = require('../player-team-commands'), graveyard = require('../graveyard-commands');
const timing = require('../provisional-declaration-runtime'), undo = require('../undo-commands');
const now = '2026-12-13T10:00:00.000Z';
function fixture(secondary = false) {
  const g = require('./school-of-fish-fixture').fixture(3, secondary);
  g.state.currentPhase = 'action'; g.state.phaseState = {}; g.state.teambuilder = { buildsByPlayerId: {} }; g.state.battleTeams = {};
  g.state.players[0].inventory = [
    { id: 'cheap', type: 'TOKEN', name: 'Extra Encounter Token', catalogId: 'extra-encounter-token' },
    { id: 'costly', type: 'TOKEN', name: 'Immunity', catalogId: 'immunity-token' }
  ];
  g.state.pokemonRecords = [
    { id: 'water', name: 'Rotom-Wash', trainerId: 'a', status: 'Active', rosterType: 'Active' },
    { id: 'ice', name: 'Weavile', trainerId: 'a', status: 'Active', rosterType: 'Active' },
    { id: 'fire', name: 'Charizard', trainerId: 'a', status: 'Active', rosterType: 'Active' }
  ];
  if (secondary) g.state.phaseState['Kanto:G3'] = { currentPhase: 'action' };
  timing.actionGymState(g.state, { create: true }).turnOrderPlayerIds = ['a'];
  return g;
}
function sacrifice(g, pokemonIds = ['water', 'ice', 'fire']) {
  assert.equal(timing.reserveDestination(g.state, { playerId: 'a', locationId: 'graveyard', serviceId: 'graveyard-visit', actionNumber: 1, requestId: 'reserve' }, now).ok, true);
  let r = graveyard.execute(g, 'alice', { command: 'start', playerId: 'a', requestId: 'start', expectedVersion: g.version }, now);
  assert.equal(r.ok, true, r.error); g = r.game;
  r = graveyard.execute(g, 'alice', { command: 'sacrifice', playerId: 'a', pokemonIds, requestId: 'sac', expectedVersion: g.version }, now);
  assert.equal(r.ok, true, r.error); return r.game;
}
const choose = (g, inventoryId = 'costly', requestId = 'choose') => ({ command: 'cold-storage', playerId: 'a', awardId: cold.view(g, 'a')?.awardId, inventoryId, requestId, expectedVersion: g.version });
function reverse(g, d, requestId = 'undo') {
  const r = undo.execute(g, 'host', { command: 'undo', decisionId: d.id, requestId, expectedVersion: g.version }, now);
  assert.equal(r.ok, true, r.error); return r.game;
}
for (const secondary of [false, true]) test('Graveyard awards once per Water/Ice release; owner choice, retry, reload and grouped undo ' + secondary, () => {
  let g = sacrifice(fixture(secondary));
  assert.equal(cold.pending(g).length, 2); assert.equal(cold.view(g, 'a').tokens[0].id, 'costly');
  assert.equal(cold.view(g, 'b'), null);
  const source = g.undoFoundation.decisions.at(-1), input = choose(g);
  assert.equal(teams.execute(g, 'host', input, now).status, 403);
  let r = teams.execute(g, 'alice', input, now); assert.equal(r.ok, true, r.error);
  g = JSON.parse(JSON.stringify(r.game));
  assert.equal(teams.execute(g, 'alice', input, now).duplicate, true);
  assert.match(undo.reason(g, source), /Cold Storage/);
  const first = g.undoFoundation.decisions.at(-1);
  r = teams.execute(g, 'alice', choose(g, 'cheap', 'choose2'), now); assert.equal(r.ok, true, r.error); g = r.game;
  assert.equal(cold.pending(g).length, 0);
  assert.ok(g.state.players[0].inventory.every(i => require('../class-cold-storage-protection').active(g.state, i)));
  const group = require('../action-undo-groups').groups(g)[0];
  assert.ok(group.decisionIds.includes(first.id));
  r = undo.execute(g, 'host', { command: 'undo-action', decisionId: group.id, requestId: 'whole', expectedVersion: g.version }, now);
  assert.equal(r.ok, true, r.error);
  assert.equal(r.game.coldStorageAwards.length, 0); assert.ok(r.game.state.pokemonRecords.every(p => p.status === 'Active'));
  assert.ok(r.game.state.players[0].inventory.every(i => !i.coldStorageProtection));
});
test('source undo removes pending choices; choice undo reopens them before restoring release', () => {
  let g = sacrifice(fixture(), ['water']), source = g.undoFoundation.decisions.at(-1);
  g = reverse(g, source); assert.equal(cold.pending(g).length, 0); assert.equal(g.state.interactionEvents.filter(e => e.sourceType === cold.sourceType).length, 0);
  let r = graveyard.execute(g, 'alice', { command: 'sacrifice', playerId: 'a', pokemonIds: ['water'], requestId: 'again', expectedVersion: g.version }, now);
  assert.equal(r.ok, true, r.error); g = r.game; source = g.undoFoundation.decisions.at(-1);
  r = teams.execute(g, 'alice', choose(g), now); assert.equal(r.ok, true, r.error); g = r.game;
  g = reverse(g, g.undoFoundation.decisions.at(-1), 'choice-undo');
  assert.equal(cold.pending(g).length, 1); assert.equal(cold.view(g, 'a').tokens.length, 2);
  g = reverse(g, source, 'source-undo'); assert.equal(cold.pending(g).length, 0);
});
test('normal gameplay saves cannot rewrite the required choice or skip its Gym', () => {
  const g = sacrifice(fixture(), ['water']);
  assert.equal(cold.snapshotConflict(g, structuredClone(g.state)), '');
  for (const edit of [s => s.gym++, s => s.interactionEvents = [], s => s.interactionEvents[0].status = 'resolved']) {
    const s = structuredClone(g.state); edit(s); assert.match(cold.snapshotConflict(g, s), /Cold Storage/);
  }
  const r = graveyard.execute(g, 'alice', { command: 'remove-token', playerId: 'a', ownerId: 'a', tokenId: 'cheap', requestId: 'bypass', expectedVersion: g.version }, now);
  assert.match(r.error, /Cold Storage/);
});
test('suppressed Class, non-Water/Ice and no Tokens do not create a stuck choice', () => {
  const noTokens = fixture(); noTokens.state.players[0].inventory = [];
  assert.equal(cold.pending(sacrifice(noTokens)).length, 0);
  assert.equal(cold.pending(sacrifice(fixture(), ['fire'])).length, 0);
  const suppressed = fixture(); suppressed.state.modifierInstances = [{ id: 'classless', modifierId: 'classless-gym', status: 'active', gymKey: 'Kanto:G3' }];
  assert.equal(cold.pending(sacrifice(suppressed)).length, 0);
});
test('exact offered inventory only; later acquisitions and rival Tokens cannot be selected', () => {
  const g = sacrifice(fixture(), ['water']);
  g.state.players[0].inventory.push({ id: 'later', type: 'TOKEN', name: 'Reroll' });
  assert.equal(teams.execute(g, 'alice', choose(g, 'later'), now).ok, false);
  const input = choose(g); input.expectedVersion--;
  assert.equal(teams.execute(g, 'alice', input, now).status, 409);
  const applied = teams.execute(g, 'alice', choose(g), now); assert.equal(applied.ok, true, applied.error);
  const d = applied.game.undoFoundation.decisions.at(-1); applied.game.state.players[0].inventory = [];
  assert.match(cold.reason(applied.game, d), /later use/);
});
for (const command of ['buyback', 'catch-release']) for (const rescue of ['none', 'claim', 'pass']) test(command + ' awards only after actual release; Shelter ' + rescue, () => {
  let g = fixture(), s = g.state;
  s.pokemonRecords = [{ id: 'water', name: 'Vaporeon', currentSpecies: 'Vaporeon', trainerId: 'a', status: 'Active', rosterType: 'Active' }];
  s.modifierInstances = [{ id: 'sale', modifierId: command === 'buyback' ? 'buyback-program' : 'catch-release', gymKey: 'Kanto:G3', status: 'active' }];
  s.pokemonRecords[0].catchReleaseOffer = { playerId: 'a', species: 'Vaporeon', phase: 'action', acquisitionId: 'caught', modifierId: 'sale', acquiredAt: '2026-12-01T00:00:00Z' };
  if (rescue !== 'none') s.players.push({ id: 'b', siteUserId: 'bob', name: 'Breeder', trainerClass: 'Breeder', inventory: [] });
  const beforeBalance = s.players[0].balance;
  const api = require('../roster-commands'), input = { command, playerId: 'a', pokemonId: 'water', requestId: command, expectedVersion: g.version };
  let r = api.execute(g, 'alice', input, now); assert.equal(r.ok, true, r.error); g = JSON.parse(JSON.stringify(r.game));
  if (rescue !== 'none') {
    assert.equal(cold.pending(g).length, 0);
    const event = g.state.interactionEvents.find(e => e.sourceType === 'rescue-shelter-choice'); assert.ok(event);
    r = api.execute(g, 'bob', { command: 'shelter-response', choice: rescue, activityId: event.id, playerId: 'b', requestId: 'rescue', expectedVersion: g.version }, now);
    assert.equal(r.ok, true, r.error); g = JSON.parse(JSON.stringify(r.game));
  }
  if (rescue === 'claim') { assert.equal(cold.pending(g).length, 0); assert.equal(g.state.players[0].balance, beforeBalance); return; }
  assert.equal(cold.pending(g).length, 1); assert.ok(g.state.players[0].balance > beforeBalance);
  const source = g.undoFoundation.decisions.at(-1);
  r = teams.execute(g, 'alice', choose(g), now); assert.equal(r.ok, true, r.error); g = r.game;
  assert.match(undo.reason(g, source), /Cold Storage/);
  g = reverse(g, g.undoFoundation.decisions.at(-1), 'undo-choice');
  g = reverse(g, source, 'undo-sale');
  assert.equal(cold.pending(g).length, 0); assert.equal(g.state.pokemonRecords[0].status, 'Active');
  assert.equal(g.state.players[0].balance, beforeBalance);
});

test('renewal restores the earlier exact protection on undo; no per-Gym limit', () => {
  let g = sacrifice(fixture(), ['water', 'ice']);
  let r = teams.execute(g, 'alice', choose(g), now); assert.equal(r.ok, true, r.error); g = r.game;
  const original = structuredClone(g.state.players[0].inventory.find(i => i.id === 'costly').coldStorageProtection);
  r = teams.execute(g, 'alice', choose(g, 'costly', 'second'), now); assert.equal(r.ok, true, r.error); g = r.game;
  assert.notEqual(g.state.players[0].inventory.find(i => i.id === 'costly').coldStorageProtection.sourceId, original.sourceId);
  g = reverse(g, g.undoFoundation.decisions.at(-1));
  assert.deepEqual(g.state.players[0].inventory.find(i => i.id === 'costly').coldStorageProtection, original);
});

test('an earned choice survives Class loss; returned Token use must be undone before protection', () => {
  const g = sacrifice(fixture(), ['water']); g.state.players[0].trainerClass = 'Youngster';
  const r = teams.execute(g, 'alice', choose(g), now); assert.equal(r.ok, true, r.error);
  const d = r.game.undoFoundation.decisions.at(-1);
  r.game.state.tokenConsumptions = [{ id: 'holiday-use', tokenId: 'costly', status: 'holiday-retained' }];
  assert.match(cold.reason(r.game, d), /later use/);
  r.game.state.tokenConsumptions[0].status = 'refunded'; assert.equal(cold.reason(r.game, d), '');
});

test('automatic Referee does not resolve Cold Storage or treat it as a Token response', () => {
  const g = sacrifice(fixture(), ['water']), event = g.state.interactionEvents.find(e => e.sourceType === cold.sourceType);
  const result = require('../referee-auto-resolution').advance(g, event.id, now);
  assert.equal(result.game, g); assert.equal(result.waiting, 'owner-choice'); assert.deepEqual(result.steps, []);
  assert.equal(require('../referee-save-guard').ownsActivity(g, event.id), true);
});

test('Shelter Catch & Release validation still rejects a later unrelated seller decision', () => {
  let g = fixture(); g.state.players.push({ id: 'b', siteUserId: 'bob', name: 'Breeder', trainerClass: 'Breeder' });
  const p = g.state.pokemonRecords[0];
  g.state.modifierInstances = [{ id: 'sale', modifierId: 'catch-release', gymKey: 'Kanto:G3', status: 'active' }];
  p.catchReleaseOffer = { playerId: 'a', species: p.name, phase: 'action', acquisitionId: 'caught', modifierId: 'sale', acquiredAt: '2026-12-01T00:00:00Z' };
  const api = require('../roster-commands');
  let r = api.execute(g, 'alice', { command: 'catch-release', playerId: 'a', pokemonId: p.id, requestId: 'offer', expectedVersion: g.version }, now);
  assert.equal(r.ok, true, r.error); g = r.game;
  g.state.log.unshift({ id: 'other-action', playerId: 'a', type: 'action', timestamp: now });
  const event = g.state.interactionEvents[0];
  r = api.execute(g, 'bob', { command: 'shelter-response', choice: 'pass', activityId: event.id, playerId: 'b', requestId: 'pass', expectedVersion: g.version }, now);
  assert.equal(r.ok, false); assert.match(r.error, /Catch & Release offer/);
  assert.equal(cold.pending(g).length, 0);
});
