"use strict";
const test = require('node:test'), assert = require('node:assert/strict');
const { undeclaredFixture, passAll } = require('./referee-response-fixture.js');
const roots = require('../referee-resolution-command.js'), guard = require('../referee-save-guard.js');
function fixture() {
  const game = undeclaredFixture(), activity = game.state.interactionEvents[0], consumption = game.state.tokenConsumptions[0];
  Object.assign(activity.payload, { tokenId: 'incinerate', tokenName: 'Incinerate', speciesName: '',
    resourceSelections: [{ playerId: 'b', resourceId: 'b-item' }, { playerId: 'c', resourceId: 'c-tm' }] });
  Object.assign(consumption, { tokenDefinitionId: 'incinerate', tokenName: 'Incinerate' });
  Object.assign(consumption.inventoryItem, { tokenDefinitionId: 'incinerate', name: 'Incinerate' });
  game.state.players[1].inventory.push({ id: 'b-item', name: 'Leftovers', type: 'ITEM', custom: 'preserve' });
  game.state.players[2].inventory.push({ id: 'c-tm', name: 'Recover', type: 'TM', moveName: 'Recover' });
  return game;
}
function resolve(game) { const ready = passAll(structuredClone(game)); return roots.apply(ready, {
  requestId: 'burn', activityId: 'root', promptId: 'event:root', playerId: 'a', expectedVersion: ready.version }); }
function respond(game, id, playerId, promptId = 'event:root') {
  const result = require('../referee-response-command.js').apply(game, {
    requestId: `declare-${id}`, activityId: 'root', promptId, playerId,
    inventoryRecordId: `item-${id}`, expectedVersion: game.version });
  assert.equal(result.ok, true, result.error);
  return result;
}
function resolveResponse(game, promptId, playerId) {
  game = passAll(structuredClone(game));
  const body = { requestId: `resolve-${promptId}`, activityId: 'root', promptId, playerId, expectedVersion: game.version };
  const command = require('../referee-response-resolution.js');
  const result = command.apply(game, body);
  assert.equal(result.ok, true, result.error);
  assert.equal(command.apply(result.game, body).duplicate, true);
  return result.game;
}
test('Immunity cancels every Incinerate selection, persists consumption, and supports undo', () => {
  const declaration = respond(fixture(), 'immunity', 'b');
  const before = structuredClone(declaration.game);
  const game = JSON.parse(JSON.stringify(resolveResponse(before, declaration.response.promptStepId, 'b')));
  assert.ok(game.state.players[1].inventory.some(i => i.id === 'b-item'));
  assert.ok(game.state.players[2].inventory.some(i => i.id === 'c-tm'));
  assert.equal(game.state.effectOperations?.length || 0, 0);
  assert.ok(game.state.tokenConsumptions.every(c => c.status === 'consumed'));
  assert.equal(game.state.interactionEvents[0].promptResolutions['event:root'].status, 'negated');
  const undo = require('../referee-resolution-undo.js'), decision = game.undoFoundation.decisions.at(-1);
  assert.equal(undo.reason(game, decision), ''); undo.reverse(game, decision);
  assert.deepEqual(game.state.players, before.state.players);
});
test('Counterspell restores Incinerate on cooldown without destroying resources', () => {
  const initial = fixture();
  initial.state.players[0].inventory.push({id:'item-counter-root',type:'TOKEN',name:'Counterspell',tokenDefinitionId:'counterspell'});
  const immunity = respond(initial, 'immunity', 'b');
  const counter = respond(immunity.game, 'counter-root', 'a', immunity.response.promptStepId);
  let game = resolveResponse(counter.game, counter.response.promptStepId, 'a');
  game = resolveResponse(game, immunity.response.promptStepId, 'b');
  assert.equal(game.state.tokenConsumptions.find(c => c.tokenId === 'item-root').status, 'restored-cooldown');
  assert.ok(game.state.players[0].inventory.some(i => i.id === 'item-root'));
  assert.ok(game.state.players[1].inventory.some(i => i.id === 'b-item'));
  assert.ok(game.state.players[2].inventory.some(i => i.id === 'c-tm'));
  assert.equal(game.state.effectOperations?.length || 0, 0);
});
test('Brick Break negates Immunity and allows the original Incinerate to destroy selections', () => {
  const immunity = respond(fixture(), 'immunity', 'b');
  const brick = respond(immunity.game, 'brick', 'a', immunity.response.promptStepId);
  const game = resolveResponse(brick.game, brick.response.promptStepId, 'a');
  const result = resolve(game);
  assert.equal(result.ok, true, result.error);
  assert.deepEqual(result.resolution.destroyedResourceIds, ['b-item', 'c-tm']);
});
test('server Incinerate commits exact removals once, guards destroyed records and reverses atomically', () => {
  const initial = fixture(), expected = structuredClone(initial.state.players), result = resolve(initial);
  assert.equal(result.ok, true, result.error);
  const game = JSON.parse(JSON.stringify(result.game));
  assert.deepEqual(result.resolution.destroyedResourceIds, ['b-item','c-tm']);
  assert.deepEqual(result.resolution.protectedInventoryIds, ['b-item','c-tm']);
  assert.equal(game.state.effectOperations.length, 2);
  const forged = structuredClone(game.state); forged.players[1].inventory.push(expected[1].inventory.at(-1));
  assert.ok(guard.snapshotConflict(game, forged));
  const missingAudit = structuredClone(game.state); missingAudit.effectOperations = [];
  assert.ok(guard.snapshotConflict(game, missingAudit));
  const undo = require('../referee-resolution-undo.js'), decision = game.undoFoundation.decisions.at(-1);
  assert.equal(undo.reason(game, decision), ''); undo.reverse(game, decision);
  assert.deepEqual(game.state.players, expected); assert.equal(game.state.effectOperations?.length || 0, 0);
  const replay = roots.apply(game, { requestId:'burn',activityId:'root',promptId:'event:root',playerId:'a',expectedVersion:0 });
  assert.equal(replay.duplicate,true); assert.deepEqual(replay.game.state.players, expected);
});
test('Safeguard skips only protected selections; all-protected use remains consumed with no effect', () => {
  for (const players of [['b'], ['b','c']]) {
    const game = fixture();
    for (const playerId of players) require('../token-control-effects.js').resolveSafeguard(game.state, {targetPlayerId:playerId}, {series:'Kanto',gym:1});
    const result = resolve(game); assert.equal(result.ok,true,result.error);
    assert.equal(result.resolution.result,players.length===2?'noEffect':'resolved');
    assert.equal(result.game.state.tokenConsumptions[0].status,'consumed');
    assert.ok(result.game.state.players[1].inventory.some(i=>i.id==='b-item'));
    assert.equal(result.game.state.players[2].inventory.some(i=>i.id==='c-tm'),players.length===2);
  }
});
test('duplicate or moved resource identities fail without partial destruction', () => {
  for (const mutate of [game=>game.state.players[2].inventory.push({...game.state.players[1].inventory.at(-1)}),
    game=>game.state.players[2].inventory.push(game.state.players[1].inventory.pop())]) {
    const game=fixture();mutate(game);const before=structuredClone(game);
    assert.equal(resolve(game).ok,false);assert.deepEqual(game,before);
  }
});
