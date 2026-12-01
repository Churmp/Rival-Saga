"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const { undeclaredFixture, passAll } = require("./referee-response-fixture.js");
const roots = require("../referee-resolution-command.js"), effects = require("../token-control-effects.js");
function placed() {
  let game = undeclaredFixture(); const activity = game.state.interactionEvents[0], consumption = game.state.tokenConsumptions[0];
  Object.assign(activity.payload, { tokenId: "safeguard", tokenName: "Safeguard", speciesName: "" });
  activity.targetPlayerId = "a";
  Object.assign(consumption, { tokenDefinitionId: "safeguard", tokenName: "Safeguard" });
  Object.assign(consumption.inventoryItem, { tokenDefinitionId: "safeguard", name: "Safeguard" });
  game = passAll(game);
  const result = roots.apply(game, { requestId: "safeguard", activityId: "root", promptId: "event:root", playerId: "a", expectedVersion: game.version });
  assert.equal(result.ok, true, result.error); return result.game;
}
test("server Safeguard protects canonical resources and expires at the accepted Gym-end checkpoint", () => {
  const game = placed(), state = game.state, options = { series: "Kanto", gym: 1, phase: "action" };
  assert.equal(state.lingeringStatuses.length, 1);
  for (const category of effects.SAFEGUARD_PROTECTED_CATEGORIES) {
    assert.equal(effects.playerHasActiveSafeguard(state, 'a', category, options), true, category);
    assert.equal(effects.playerHasActiveSafeguard(state, 'b', category, options), false, category);
  }
  state.currentPhase = 'shop'; state.phaseState['Kanto:G1'] = { currentPhase: 'shop', flowState: 'shopping' };
  assert.equal(require('../referee-lifecycle.js').settle(state, 'shopping').statuses.length, 0);
  state.phaseState['Kanto:G1'].flowState = 'endGym';
  assert.equal(require('../referee-lifecycle.js').settle(state, 'end').statuses.length, 1);
  assert.equal(effects.playerHasActiveSafeguard(state, 'a', 'itemSteal', options), false);
});
test("Repo Office excludes protected Tokens, Items and TMs but not another Trainer's resources", () => {
  const game = placed(), state = game.state;
  state.players[0].inventory = [{ id: 'item', name: 'Leftovers', type: 'ITEM', price: 1000 },
    { id: 'tm', name: 'Recover', type: 'TM', price: 1000 }, { id: 'token', name: 'Restrict', type: 'TOKEN', price: 1000 }];
  state.players[2].inventory = [{ id: 'unprotected', name: 'Leftovers', type: 'ITEM', price: 1000 }];
  const options = require('../temporary-action-options.js').repoOptions(state, 'b');
  assert.equal(options.filter(o => o.ownerId === 'a').length, 0);
  assert.ok(options.some(o => o.ownerId === 'c'));
});
test("Incinerate preserves protected Items/TMs while destroying other legal targets; old saved scopes use current rules", () => {
  for (const type of ['ITEM', 'TM']) {
    const game = placed(), state = game.state;
    state.lingeringStatuses[0].payload.protectionScope = ['tokenCopy'];
    state.players[0].inventory = [{ id: 'protected', name: type === 'TM' ? 'Recover' : 'Leftovers', type }];
    state.players[2].inventory = [{ id: 'unprotected', name: 'Leftovers', type: 'ITEM' }];
    const result = effects.resolveIncinerate(state, { actorPlayerId: 'b', resourceSelections: [
      { playerId: 'a', resourceId: 'protected' }, { playerId: 'c', resourceId: 'unprotected' }
    ] }, { series: 'Kanto', gym: 1, phase: 'action', makeId: () => 'destroy' });
    assert.equal(result.result, 'resolved');
    assert.deepEqual(result.destroyedResourceIds, ['unprotected']);
    assert.equal(state.players[0].inventory[0].id, 'protected');
    assert.ok(result.skippedPlayerIds.includes('a'));
  }
});
test("Safeguard undo removes protection without inventing or refunding another resource", () => {
  const game = placed(), undo = require('../referee-resolution-undo.js');
  const decision = game.undoFoundation.decisions.at(-1);
  assert.equal(undo.reason(game, decision), ''); undo.reverse(game, decision);
  assert.equal(game.state.lingeringStatuses.length, 0);
  assert.equal(game.state.tokenConsumptions[0].status, 'consumed');
});
