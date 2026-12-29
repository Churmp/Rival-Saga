"use strict";
const test = require('node:test'), assert = require('node:assert/strict');
const { undeclaredFixture, passAll } = require('./referee-response-fixture.js');
const roots = require('../referee-resolution-command.js'), effects = require('../token-control-effects.js');
function fixture(move = 'Recover') {
  const game = undeclaredFixture(), activity = game.state.interactionEvents[0], consumption = game.state.tokenConsumptions[0];
  Object.assign(activity.payload, {tokenId:'move-deleter',tokenName:'Move Deleter',speciesName:'',resourceName:move});
  Object.assign(consumption, {tokenDefinitionId:'move-deleter',tokenName:'Move Deleter'});
  Object.assign(consumption.inventoryItem, {tokenDefinitionId:'move-deleter',name:'Move Deleter'});
  return passAll(game);
}
test('Move Deleter applies this Gym, persists, guards against forgery, and undoes exactly', () => {
  const game = fixture(), body = {requestId:'move',activityId:'root',promptId:'event:root',playerId:'a',expectedVersion:game.version};
  const result = roots.apply(game, body); assert.equal(result.ok,true,result.error);
  const saved = JSON.parse(JSON.stringify(result.game));
  assert.ok(effects.moveRestrictionForName(saved.state,'recover',{series:'Kanto',gym:1}));
  assert.equal(effects.moveRestrictionForName(saved.state,'Recover',{series:'Kanto',gym:2}),null);
  assert.equal(roots.apply(saved, body).duplicate,true);
  const forged = structuredClone(saved.state); forged.lingeringStatuses=[];
  assert.ok(require('../referee-save-guard.js').snapshotConflict(saved,forged));
  const undo = require('../referee-resolution-undo.js'), decision = saved.undoFoundation.decisions.at(-1);
  assert.equal(undo.reason(saved,decision),''); undo.reverse(saved,decision);
  assert.equal(effects.moveRestrictionForName(saved.state,'Recover',{series:'Kanto',gym:1}),null);
});
test('Move Deleter rejects noncanonical moves without mutation and expires once at Gym End', () => {
  const invalid = fixture('not-a-real-move'), before = structuredClone(invalid);
  assert.equal(roots.apply(invalid,{requestId:'bad',activityId:'root',promptId:'event:root',playerId:'a',expectedVersion:invalid.version}).ok,false);
  assert.deepEqual(invalid,before);
  const game = fixture(), result = roots.apply(game,{requestId:'move',activityId:'root',promptId:'event:root',playerId:'a',expectedVersion:game.version});
  assert.equal(result.ok,true,result.error);
  const state = result.game.state;
  state.phaseState = {'Kanto:G1':{currentPhase:'shop',flowState:'endGym'}};
  const lifecycle = require('../referee-lifecycle.js');
  assert.equal(lifecycle.settle(state).statuses.length,1);
  assert.equal(lifecycle.settle(state).statuses.length,0);
  assert.equal(effects.moveRestrictionForName(state,'Recover',{series:'Kanto',gym:1}),null);
});

test('Move Deleter opens private moves-only repairs for locked teams, persists and confirms through team commands', () => {
  const teams = require('../player-team-commands.js'), scope = require('../player-revision-scope.js');
  const now = '2026-11-08T12:00:00Z';
  let game = fixture('Tackle');
  const events = game.state.interactionEvents;
  game.state.interactionEvents = [];
  game.state.players[0].siteUserId = 'alice';
  game.state.players[0].badgePoints = 0;
  game.state.pokemonRecords = [{ id: 'one', trainerId: 'a', name: 'Gible' }, { id: 'two', trainerId: 'a', name: 'Gible' }];
  game.state.phaseState = { 'Kanto:G1': { currentPhase: 'battle', battlePhase: { substep: 'teamPreparation' } } };
  game.state.teambuilder = { activeBuildByPlayerId: { a: 'draft' }, buildsByPlayerId: { a: [{ id: 'draft', playerId: 'a', series: 'Kanto', gym: 1,
    slots: game.state.pokemonRecords.map(pokemon => ({ pokemonRecordId: pokemon.id, moves: ['Tackle'], ability: 'Sand Veil' })) }] } };
  const locked = teams.execute(game, 'alice', { command: 'submit-team', playerId: 'a', buildId: 'draft', gymId: 'Kanto:G1', requestId: 'lock', expectedVersion: game.version }, now);
  assert.equal(locked.ok, true, locked.error);
  game = locked.game;
  game.state.interactionEvents = events;
  const body = { requestId: 'repair-root', activityId: 'root', promptId: 'event:root', playerId: 'a', expectedVersion: game.version };
  const result = roots.apply(game, body);
  assert.equal(result.ok, true, result.error);
  const saved = JSON.parse(JSON.stringify(result.game));
  const windows = saved.state.phaseState['Kanto:G1'].battlePhase.revisionWindows;
  assert.equal(windows.length, 2);
  assert.equal(roots.apply(saved, body).duplicate, true);
  const undo = require('../referee-resolution-undo.js'), reversed = structuredClone(saved);
  undo.reverse(reversed, reversed.undoFoundation.decisions.at(-1));
  assert.deepEqual(reversed.state.phaseState, game.state.phaseState);
  const forged = structuredClone(saved.state); forged.phaseState['Kanto:G1'].battlePhase.revisionWindows = [];
  assert.ok(require('../referee-save-guard.js').snapshotConflict(saved, forged));
  assert.doesNotMatch(JSON.stringify(require('../player-delivery.js').project(saved, 'outsider')), /Sand Veil/);
  const build = saved.state.teambuilder.buildsByPlayerId.a[0];
  const request = { command: 'confirm-revision', playerId: 'a', buildId: 'draft', gymId: 'Kanto:G1', windowId: windows[0].id, requestId: 'repair', expectedVersion: saved.version };
  assert.equal(teams.execute(saved, 'outsider', request, now).status, 403);
  assert.equal(teams.execute(saved, 'alice', request, now).ok, false, 'banned move cannot be reconfirmed');
  build.slots.forEach(slot => { slot.moves = ['Sand Attack']; });
  build.slots[0].ability = 'Rough Skin';
  assert.match(scope.draftErrors(saved.state, 'a', build).join(' '), /moves only/);
  build.slots[0].ability = 'Sand Veil';
  const confirmed = teams.execute(saved, 'alice', request, now);
  assert.equal(confirmed.ok, true, confirmed.error);
  assert.equal(teams.execute(confirmed.game, 'alice', request, now).duplicate, true);
  const final = teams.execute(confirmed.game, 'alice', { ...request, windowId: windows[1].id, requestId: 'repair-two', expectedVersion: confirmed.game.version }, now);
  assert.equal(final.ok, true, final.error);
  assert.ok(final.game.state.phaseState['Kanto:G1'].battlePhase.revisionWindows.every(window => window.status === 'confirmed'));
  assert.ok(final.game.state.battleTeams['Kanto:G1'].a.lockedSlots.filter(slot => slot.pokemonRecordId).every(slot => slot.setSnapshot.moves.includes('Sand Attack')));
});

test('Move Deleter does not offer or spend Presence',()=>{
 const game=fixture();game.state.classStateByPlayerId||={};
 for(const player of game.state.players){player.trainerClass='Ace Trainer';player.trainerClassInstanceId='ace-'+player.id;game.state.classStateByPlayerId[player.id]={className:'Ace Trainer',instanceId:player.trainerClassInstanceId,presence:2,presenceGymKey:'Kanto:G1'};}
 const result=roots.apply(game,{requestId:'presence-legality',activityId:'root',promptId:'event:root',playerId:'a',expectedVersion:game.version});assert.equal(result.ok,true,result.error);assert.equal(result.resolution.result,'resolved');
 assert.ok(effects.moveRestrictionForName(result.game.state,'Recover',{series:'Kanto',gym:1}));
 for(const value of Object.values(result.game.state.classStateByPlayerId))assert.equal(value.presence,2);
});
