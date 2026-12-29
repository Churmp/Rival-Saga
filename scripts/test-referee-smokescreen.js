"use strict";
const test = require("node:test"), assert = require("node:assert/strict"), crypto = require("node:crypto");
const { undeclaredFixture, passAll } = require("./referee-response-fixture.js");
const declare = require("../referee-response-command.js"), resolve = require("../referee-response-resolution.js"), root = require("../referee-resolution-command.js");
const undo = require("../referee-resolution-undo.js"), guard = require("../referee-save-guard.js");
function fixture(tokenId = "common-candy") {
  const game = undeclaredFixture(), activity = game.state.interactionEvents[0], spent = game.state.tokenConsumptions[0];
  Object.assign(activity.payload, { tokenId: "common-candy", tokenName: "Common Candy", targetPokemonId: "abra", targetPlayerId: "b" });
  Object.assign(spent, { tokenDefinitionId: "common-candy", tokenName: "Common Candy" });
  Object.assign(spent.inventoryItem, { tokenDefinitionId: "common-candy", name: "Common Candy" });
  game.state.players[1].inventory.push({ id: "smoke", name: "Smokescreen", type: "TOKEN", tokenDefinitionId: "smokescreen" });
  game.state.pokemonRecords.push({ id: "other", name: "Mew", trainerId: "a", status: "Active", rosterType: "Active" });
  if (tokenId === "clear-smog") {
    Object.assign(activity.payload, { tokenId, tokenName: "Clear Smog" });
    Object.assign(spent, { tokenDefinitionId: tokenId, tokenName: "Clear Smog" });
    Object.assign(spent.inventoryItem, { tokenDefinitionId: tokenId, name: "Clear Smog" });
    for (const pokemon of game.state.pokemonRecords) pokemon.effectBuffs = [{ id: `buff-${pokemon.id}`, type: "levelBonus", amount: 3, clearable: true, status: "active" }];
  }
  return game;
}
const body = game => ({ requestId: "smoke-declare", activityId: "root", promptId: "event:root", playerId: "b", inventoryRecordId: "smoke", expectedVersion: game.version });
test('Smokescreen target choice resumes resolution with no new response window, including after reload',t=>{
 t.mock.method(crypto,'randomInt',()=>0);
 let game=fixture();const declared=declare.apply(game,body(game));assert.equal(declared.ok,true,declared.error);
 game=passAll(declared.game);const response=declared.response;
 const resolved=resolve.apply(game,{requestId:'smoke-resolve-once',activityId:'root',promptId:response.promptStepId,playerId:'b',targetPokemonId:'other',expectedVersion:game.version});assert.equal(resolved.ok,true,resolved.error);
 game=JSON.parse(JSON.stringify(resolved.game));const priority=require('../referee-priority.js'),activity=game.state.interactionEvents[0];
 assert.equal(priority.ensureInteractionPromptPriority(activity,priority.currentInteractionPromptStep(activity),game.state).complete,true);
 const before=structuredClone(game);
 assert.equal(declare.apply(game,{requestId:'new-window-denied',activityId:'root',promptId:'event:root',playerId:'b',inventoryRecordId:'item-immunity',expectedVersion:game.version}).ok,false);
 assert.deepEqual(game,before);
 const applied=root.apply(game,{requestId:'redirected-root',activityId:'root',promptId:'event:root',playerId:'a',expectedVersion:game.version});assert.equal(applied.ok,true,applied.error);assert.equal(applied.game.state.interactionEvents[0].status,'resolved');
});
function respondAs(game, playerId, inventoryRecordId, requestId) {
  const priority = require("../referee-priority.js");
  for (let i = 0; i < 6; i++) {
    const activity = game.state.interactionEvents[0], step = priority.currentInteractionPromptStep(activity);
    const current = priority.ensureInteractionPromptPriority(activity, step, game.state);
    if (current.currentPriorityPlayerId === playerId) {
      const result = declare.apply(game, { requestId, activityId: "root", promptId: step.id, playerId, inventoryRecordId, expectedVersion: game.version });
      assert.equal(result.ok, true, result.error);return result.game;
    }
    const passed = require("../referee-pass-command.js").apply(game, { requestId: `pass-${game.version}`, activityId: "root", promptId: step.id, playerId: current.currentPriorityPlayerId, expectedVersion: game.version });
    assert.equal(passed.ok, true, passed.error);game = passed.game;
  }
  assert.fail("No response priority");
}
for (const restore of [false, true]) test(`Brick Break defeats Smokescreen${restore ? " with exact Counterspell restoration" : ""}`, t => {
  t.mock.method(crypto, "randomInt", () => 0);
  let game = fixture();game = declare.apply(game, body(game)).game;
  game = respondAs(game, "a", "item-brick", "break");
  if (restore) game = respondAs(game, "b", "item-counter", "restore");
  for (let i = 0; i < (restore ? 2 : 1); i++) {
    game = passAll(game);
    const step = require("../referee-priority.js").currentInteractionPromptStep(game.state.interactionEvents[0]);
    const result = resolve.apply(game, { requestId: `resolve-${i}`, activityId: "root", promptId: step.id, playerId: step.actorPlayerId, expectedVersion: game.version });
    assert.equal(result.ok, true, result.error);game = result.game;
  }
  game = passAll(game);
  const result = root.apply(game, { requestId: "original", activityId: "root", promptId: "event:root", playerId: "a", expectedVersion: game.version });
  assert.equal(result.ok, true, result.error);
  assert.equal(result.game.state.pokemonRecords.find(p => p.id === "abra").effectBuffs[0].amount, -1);
  assert.equal(result.game.state.pokemonRecords.find(p => p.id === "other").effectBuffs?.length || 0, 0);
  const returned = result.game.state.players[1].inventory.find(item => item.id === "smoke");
  assert.equal(Boolean(returned), restore);
  if (restore) assert.equal(returned.tokenRuntimeState.cooldownGyms, 1);
  assert.equal(result.game.state.players[0].inventory.filter(item => item.source === "Brick Break temporary copy").length, 1);
});
test("Smokescreen rejects unsupported scopes and receipt tampering without mutation", t => {
  t.mock.method(crypto, "randomInt", () => 0);
  const unsupported = fixture();unsupported.state.interactionEvents[0].payload.tokenId = "restrict-token";
  const before = structuredClone(unsupported);assert.equal(declare.apply(unsupported, body(unsupported)).ok, false);assert.deepEqual(unsupported, before);
  let game = fixture();game = passAll(declare.apply(game, body(game)).game);
  game.state.interactionEvents[0].responses[0].smokescreenWheelResultPlayerId = "c";
  const snapshot = structuredClone(game);
  assert.equal(resolve.apply(game, { requestId: "forged", activityId: "root", promptId: "response:referee-response:smoke-declare", playerId: "b", expectedVersion: game.version }).ok, false);
  assert.deepEqual(game, snapshot);
});
for (const tokenId of ["common-candy", "clear-smog"]) for (const landed of [0, 1, 2]) test(`Smokescreen ${tokenId} server roll ${landed}: exact redirect/fallback, reload, retries and undo`, t => {
  let rolls = 0;t.mock.method(crypto, "randomInt", () => { rolls++;return landed; });
  const game = fixture(tokenId), request = body(game), declared = declare.apply(game, request);
  assert.equal(declared.ok, true, declared.error);assert.equal(rolls, 1);
  assert.equal(declared.response.smokescreenWheelResultPlayerId, ["a", "b", "c"][landed]);
  assert.equal(declare.apply(declared.game, request).duplicate, true);assert.equal(rolls, 1);
  const forged = structuredClone(declared.game.state);forged.interactionEvents[0].responses[0].smokescreenWheelResultPlayerId = "forged";
  assert.ok(guard.snapshotConflict(declared.game, forged));
  let ready = passAll(JSON.parse(JSON.stringify(declared.game)));
  const input = { requestId: "smoke-resolve", activityId: "root", promptId: declared.response.promptStepId, playerId: "b", expectedVersion: ready.version, targetPokemonId: landed === 0 ? "other" : "" };
  if (landed === 0) {
    const before = structuredClone(ready);
    assert.equal(resolve.apply(ready, { ...input, targetPokemonId: "abra" }).ok, false);assert.deepEqual(ready, before);
  }
  const resolved = resolve.apply(ready, input);assert.equal(resolved.ok, true, resolved.error);
  assert.equal(resolve.apply(resolved.game, input).duplicate, true);
  assert.equal(resolve.apply(resolved.game, { ...input, targetPokemonId: "different" }).ok, false);
  const reversible = structuredClone(resolved.game), decision = reversible.undoFoundation.decisions.at(-1);
  assert.equal(undo.reason(reversible, decision), "");undo.reverse(reversible, decision);
  assert.deepEqual(reversible.state.interactionEvents[0].payload, ready.state.interactionEvents[0].payload);
  ready = passAll(resolved.game);
  const result = root.apply(ready, { requestId: "root-resolve", activityId: "root", promptId: "event:root", playerId: "a", expectedVersion: ready.version });
  assert.equal(result.ok, true, result.error);
  const target = landed === 0 ? "other" : "abra";
  if (tokenId === "clear-smog") {
    assert.equal(result.game.state.pokemonRecords.find(p => p.id === target).effectBuffs[0].status, "removed");
    assert.equal(result.game.state.pokemonRecords.filter(p => p.effectBuffs[0].status === "removed").length, 1);
  } else {
    assert.equal(result.game.state.pokemonRecords.find(p => p.id === target).effectBuffs[0].amount, -1);
    assert.equal(result.game.state.pokemonRecords.filter(p => p.effectBuffs?.length).length, 1);
  }
  assert.equal(result.game.state.tokenConsumptions.length, 2);
});
for(const scenario of ['direct','redirect-to-source','redirect-to-third-trainer'])test('Insurance Fraud attribution for Clear Smog: '+scenario,t=>{
  const game=fixture('clear-smog');
  for(const player of game.state.players)Object.assign(player,{perks:['Insurance Fraud'],balance:500});
  let pending=game;
  const self=scenario==='redirect-to-source',redirect=scenario!=='direct';
  const owner=self?'a':redirect?'c':'b';
  if(redirect){
    game.state.pokemonRecords.find(p=>p.id==='other').trainerId=owner;
    t.mock.method(crypto,'randomInt',()=>self?0:2);
    const declared=declare.apply(game,body(game));
    assert.ok(declared.ok,declared.error);
    pending=passAll(declared.game);
    const input={requestId:'redirect',activityId:'root',promptId:declared.response.promptStepId,playerId:'b',targetPokemonId:'other',expectedVersion:pending.version};
    const redirected=resolve.apply(pending,input);
    assert.ok(redirected.ok,redirected.error);
    assert.equal(resolve.apply(redirected.game,input).duplicate,true);
    pending=redirected.game;
  }
  pending=passAll(pending);
  const input={requestId:'settle',activityId:'root',promptId:'event:root',playerId:'a',expectedVersion:pending.version};
  const applied=root.apply(pending,input);
  assert.ok(applied.ok,applied.error);
  const saved=JSON.parse(JSON.stringify(applied.game));
  assert.equal(root.apply(saved,input).duplicate,true);
  assert.equal(saved.state.interactionEvents.find(e=>e.id==='root').actorPlayerId,'a');
  assert.equal(saved.state.pokemonRecords.find(p=>p.id===(redirect?'other':'abra')).effectBuffs[0].status,'removed');
  const payments=(saved.state.moneyLedger||[]).filter(r=>r.sourceType==='insurance-fraud');
  assert.deepEqual(payments.map(r=>[r.sourceEffectId,r.playerId]),self?[]:[['root',owner]]);
  for(const p of saved.state.players)assert.equal(p.balance,p.id===owner&&!self?3500:500);
  assert.equal(saved.state.tokenConsumptions.filter(r=>r.status==='consumed').length,redirect?2:1);
  const decision=saved.undoFoundation.decisions.at(-1);
  assert.equal(undo.reason(saved,decision),'');undo.reverse(saved,decision);
  assert.deepEqual(saved.state.pokemonRecords,pending.state.pokemonRecords);
  assert.ok(saved.state.players.every(p=>p.balance===500));
  assert.ok(!(saved.state.moneyLedger||[]).some(r=>r.sourceType==='insurance-fraud'));
});
