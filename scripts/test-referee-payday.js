"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const { undeclaredFixture, passAll } = require("./referee-response-fixture.js");
const roots = require("../referee-resolution-command.js"), effects = require("../token-control-effects.js");
function fixture() {
  const game = undeclaredFixture(), event = game.state.interactionEvents[0], consumed = game.state.tokenConsumptions[0];
  Object.assign(event.payload, { tokenId: "payday", tokenName: "Payday", speciesName: "", targetPlayerId: "a", targetType: "player", targetScope: "singlePlayer" });
  event.targetPlayerId = "a";
  Object.assign(consumed, { tokenDefinitionId: "payday", tokenName: "Payday" });
  Object.assign(consumed.inventoryItem, { tokenDefinitionId: "payday", name: "Payday" });
  for (const player of game.state.players) player.balance = 5000;
  return game;
}
test("Payday root persists an exact-owner status, retries once, guards saves and reverses", () => {
  const game = passAll(fixture()), body = { requestId: "payday-root", activityId: "root", promptId: "event:root", playerId: "a", expectedVersion: game.version };
  const result = roots.apply(game, body); assert.equal(result.ok, true, result.error);
  const next = JSON.parse(JSON.stringify(result.game)), status = next.state.lingeringStatuses[0];
  assert.equal(status.type, "payday"); assert.equal(status.targetPlayerId, "a"); assert.equal(status.sourceEffectId, "root");
  assert.equal(roots.apply(next, body).duplicate, true); assert.equal(next.state.lingeringStatuses.length, 1);
  const forged = structuredClone(next.state); forged.lingeringStatuses = [];
  assert.ok(require("../referee-legacy-authority.js").snapshotConflict(next, forged));
  assert.deepEqual(require("../payday-costs.js").quote(next.state, { payerId: "b", affectedPlayerId: "a" }).map(row => row.amount), [1000]);
  const undo = require("../referee-resolution-undo.js"), decision = next.undoFoundation.decisions.at(-1);
  assert.equal(undo.reason(next, decision), ""); undo.reverse(next, decision); assert.equal(next.state.lingeringStatuses.length, 0);
});
test("distinct Payday activations stack; the same source cannot create another fee", () => {
  const game = fixture(), input = { actorPlayerId: "a", targetPlayerId: "a", sourceEffectId: "one" };
  assert.equal(effects.resolvePayday(game.state, input).result, "resolved");
  assert.equal(effects.resolvePayday(game.state, input).result, "noEffect");
  assert.equal(effects.resolvePayday(game.state, { ...input, sourceEffectId: "two" }).result, "resolved");
  assert.equal(require("../payday-costs.js").quote(game.state, { payerId: "b", affectedPlayerId: "a" })[0].amount, 2000);
  game.state.phaseState["Kanto:G1"] = { currentPhase: "shop", flowState: "endGym" };
  game.state.interactionEvents = [];
  assert.equal(require("../referee-lifecycle.js").settle(game.state).statuses.length, 2);
  assert.deepEqual(require("../payday-costs.js").quote(game.state, { payerId: "b", affectedPlayerId: "a" }), []);
});
test("Payday rejects ambiguous or mismatched owner and wrong resolver without state changes", () => {
  for (const mutate of [g => { g.state.players.push(structuredClone(g.state.players[0])); }, g => { g.state.interactionEvents[0].targetPlayerId = "b"; }]) {
    const game = passAll(fixture()); mutate(game); const before = structuredClone(game);
    assert.equal(roots.apply(game, { requestId: "bad", activityId: "root", promptId: "event:root", playerId: "a", expectedVersion: game.version }).ok, false);
    assert.deepEqual(game, before);
  }
  const game = passAll(fixture());
  assert.equal(roots.apply(game, { requestId: "wrong", activityId: "root", promptId: "event:root", playerId: "b", expectedVersion: game.version }).ok, false);
});
for (const token of ["immunity", "teleport"]) test(`Payday supports ${token} without prematurely creating its status`, () => {
  let game = fixture();
  const passed = require("../referee-pass-command.js").apply(game, { requestId: "owner-pass", activityId: "root", promptId: "event:root", playerId: "a", expectedVersion: game.version });
  assert.equal(passed.ok, true, passed.error); game = passed.game;
  if (token === "teleport") game.state.players[1].inventory.push({ id: "item-teleport", name: "Teleport", type: "TOKEN", tokenDefinitionId: "teleport" });
  const declared = require("../referee-response-command.js").apply(game, { requestId: token, activityId: "root", promptId: "event:root", playerId: "b", inventoryRecordId: `item-${token}`, expectedVersion: game.version });
  assert.equal(declared.ok, true, declared.error); game = passAll(declared.game);
  const step = require("../referee-priority.js").currentInteractionPromptStep(game.state.interactionEvents[0]);
  const resolved = require("../referee-response-resolution.js").apply(game, { requestId: `resolve-${token}`, activityId: "root", promptId: step.id, playerId: "b", expectedVersion: game.version });
  assert.equal(resolved.ok, true, resolved.error); assert.equal(resolved.game.state.lingeringStatuses.length, 0);
  if (token === "teleport") {
    game = JSON.parse(JSON.stringify(resolved.game));
    assert.equal(game.state.delayedEffects.length, 1);
    game.state.gym = 2; game.state.phaseState["Kanto:G2"] = { currentPhase: "action" };
    const patch = require("../referee-lifecycle.js").settle(game.state);
    require("../referee-teleport.js").settle(game, patch);
    game = passAll(game);
    const event = game.state.interactionEvents[0];
    const returned = roots.apply(game, { requestId: "returned-payday", activityId: event.id, promptId: `event:${event.id}`, playerId: "a", expectedVersion: game.version });
    assert.equal(returned.ok, true, returned.error);
    assert.equal(returned.game.state.lingeringStatuses.filter(row => row.type === "payday").length, 1);
    assert.equal(returned.game.state.lingeringStatuses[0].gym, 2);
    assert.equal(returned.game.state.tokenConsumptions.length, 2);
    assert.deepEqual(returned.game.state.players.map(player => player.balance), [5000, 5000, 5000]);
  }
  else assert.equal(resolved.game.state.interactionEvents[0].resolution, "negated");
});
test("Payday is an available self-owned ordinary root, without a completion overclaim", () => {
  const contract = require("../token-effect-contract.js"), definition = contract.definitionFor("payday");
  assert.equal(definition.selfOnly, true); assert.equal(definition.isResponse, false);
  assert.equal(contract.activationUsabilityFor(definition).ok, true);
  assert.notEqual(definition.runtimeImplementationStatus, "verifiedComplete");
});
