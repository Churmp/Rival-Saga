"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const { undeclaredFixture, passAll } = require("./referee-response-fixture.js");
const respond = require("../referee-response-command.js"), resolve = require("../referee-response-resolution.js");
const root = require("../referee-resolution-command.js"), teleport = require("../referee-teleport.js");
const lifecycle = require("../referee-lifecycle.js"), guard = require("../referee-save-guard.js");
function fixture(gym = 1) {
  const game = undeclaredFixture(); game.state.gym = gym;
  const activity = game.state.interactionEvents[0]; activity.gym = gym;
  game.state.players[1].inventory.push({ id: "teleport", name: "Teleport", type: "TOKEN", tokenDefinitionId: "teleport" });
  game.activity = [structuredClone(activity)];
  return game;
}
function declare(game, id = "teleport", playerId = "b") {
  const activity = game.state.interactionEvents[0];
  const result = respond.apply(game, { requestId: `declare-${id}`, activityId: activity.id, promptId: `event:${activity.id}`,
    playerId, inventoryRecordId: id, expectedVersion: game.version });
  assert.equal(result.ok, true, result.error); return result.game;
}
function delay(game = fixture()) {
  game = passAll(declare(game));
  const result = resolve.apply(game, { requestId: "delay", activityId: "root", promptId: "response:referee-response:declare-teleport", playerId: "b", expectedVersion: game.version });
  assert.equal(result.ok, true, result.error); return result.game;
}
function advance(game, phase = "action", gym = 2) {
  game.state.gym = gym; game.state.currentPhase = phase;
  game.state.phaseState[`${game.state.series}:G${gym}`] = { currentPhase: phase };
  const patch = lifecycle.settle(game.state, "boundary"); teleport.settle(game, patch, "return"); return patch;
}
test("C29 final pre-Gym pass delivers Action returns before the next save and survives retry", () => {
  const game=delay(),s=game.state,gymKey='Kanto:G2';
  advance(game,'start');
  s.phaseState[gymKey].flowState='preGym';
  s.players[2].siteUserId='guest';
  game.members=[{userId:'guest',role:'player',playerId:'c'}];
  s.openingFlow={id:'test',gymKey,stage:'pre-gym',currentPlayerId:'c'};
  game.openingFlowLedger={...s.openingFlow,order:['a','b','c'],cursor:2,consecutivePasses:2,
    receipts:[],history:[],generation:{instances:[]},modifierLoad:0,events:[]};
  const input={command:'pass',playerId:'c',requestId:'finish-opening',expectedVersion:game.version,gymKey};
  const before=structuredClone(game);
  const pass=g=>require('../opening-flow-commands').progress(g,'guest',input,{now:'2026-12-29T00:00:00Z'});
  const result=pass(game);
  assert.ok(result.ok,result.reason);
  assert.deepEqual(game,before);
  const saved=JSON.parse(JSON.stringify(result.game));
  assert.equal(saved.state.currentPhase,'action');
  assert.equal(saved.state.delayedEffects[0].status,'awaitingReturnResolution');
  assert.equal(saved.state.interactionEvents.filter(e=>e.payload.teleportReturn).length,1);
  assert.equal(saved.state.liveTable.currentPendingEventId,saved.state.delayedEffects[0].returnInteractionEventId);
  assert.ok(pass(saved).duplicate);
  assert.equal(advance(saved).fields,undefined);
  const timing=require('../provisional-declaration-runtime');
  const {currentPlayerId,actionNumber}=timing.actionDecisionContext(saved.state);
  assert.ok(currentPlayerId);
  const attempt=timing.reserveDestination(saved.state,{playerId:currentPlayerId,actionNumber,locationId:'pokemon-center',
    serviceId:'pokemon-center-visit',requestId:'too-early'},'2026-12-29T00:00:01Z',
    {isBlocking:require('../interaction-situation-lifecycle').isBlocking});
  assert.equal(attempt.ok,false);
  assert.match(attempt.reason,/gameplay situation/);
  assert.ok(!timing.actionGymState(saved.state).destinationCommit);
});
test("C29 resolving a return opens the next once, undo restores the waiting queue and both activity mirrors", () => {
  let game=delay();
  const second=fixture().state;
  const event=second.interactionEvents[0],spent=second.tokenConsumptions[0];
  event.id='second';
  Object.assign(event.payload,{speciesName:'Ditto',consumedTokenId:'item-second',consumptionRecordId:'spent-second'});
  event.promptResolutions={'event:second':{...event.promptResolutions['event:root'],promptId:'event:second'}};
  Object.assign(spent,{id:'spent-second',tokenId:'item-second',linkedEventId:'second'});
  spent.inventoryItem.id='item-second';
  game.state.tokenConsumptions.push(spent);
  game.state.players[1].inventory.push({...second.players[1].inventory.at(-1),id:'second-delay'});
  game.state.interactionEvents.unshift(event);
  game.state.liveTable.currentPendingEventId=event.id;
  game.activity.unshift(structuredClone(event));
  game=passAll(declare(game,'second-delay'));
  const delayed=resolve.apply(game,{requestId:'another-delay',activityId:event.id,promptId:'response:referee-response:declare-second-delay',
    playerId:'b',expectedVersion:game.version});
  assert.ok(delayed.ok,delayed.error);
  game=delayed.game;
  advance(game);
  game=passAll(game);
  const id=game.state.liveTable.currentPendingEventId;
  const command={requestId:'first-return',activityId:id,promptId:'event:'+id,playerId:'a',expectedVersion:game.version};
  const result=root.apply(game,command);
  assert.ok(result.ok,result.error);
  game=JSON.parse(JSON.stringify(result.game));
  assert.deepEqual(game.state.delayedEffects.map(r=>r.status),['resolved','awaitingReturnResolution']);
  assert.ok(root.apply(game,command).duplicate);
  const next=game.state.interactionEvents[0];
  assert.equal(next.payload.speciesName,'Ditto');
  assert.equal(game.state.liveTable.currentPendingEventId,next.id);
  assert.equal(game.state.tokenConsumptions.length,4);
  assert.deepEqual(game.activity.find(row=>row.id===next.id),next);
  const undo=require('../referee-resolution-undo'),decision=game.undoFoundation.decisions.at(-1);
  assert.equal(undo.reason(game,decision),'');
  undo.reverse(game,decision);
  assert.deepEqual(game.state.delayedEffects.map(r=>r.status),['awaitingReturnResolution','pending']);
  assert.equal(game.state.liveTable.currentPendingEventId,id);
  assert.ok(!game.activity.some(row=>row.id===next.id));
  assert.equal(game.state.log.filter(row=>row.type==='teleport-return'&&!row.undone).length,1);
  const replay=root.apply(game,{...command,requestId:'after-correction',expectedVersion:game.version});
  assert.ok(replay.ok,replay.error);
  assert.equal(replay.game.state.liveTable.currentPendingEventId,next.id);
  assert.equal(replay.game.state.tokenConsumptions.length,4);
  const logs=replay.game.state.log.filter(row=>row.type==='teleport-return');
  assert.equal(logs.filter(row=>!row.undone).length,2);
  assert.equal(new Set(logs.map(row=>row.id)).size,3);
});
test("Teleport consumes once, preserves targets, returns once and resolves with the original consumption", () => {
  let game = delay();
  assert.equal(game.state.interactionEvents[0].resolution, "delayed");
  assert.equal(game.state.lingeringStatuses.length, 0);
  assert.equal(game.state.tokenConsumptions.length, 2);
  assert.equal(advance(game, "start").fields, undefined);
  const client = structuredClone(game.state); client.currentPhase = "action"; client.phaseState["Kanto:G2"].currentPhase = "action";
  const patch = advance(game);
  assert.equal(lifecycle.merge(client, patch), true);
  assert.deepEqual(client.interactionEvents, game.state.interactionEvents);
  assert.equal(game.state.interactionEvents[0].payload.speciesName, "Abra");
  assert.equal(game.state.interactionEvents[0].responses.length, 0);
  assert.equal(guard.ownsActivity(game, game.state.interactionEvents[0].id), true);
  const forged = structuredClone(game.state); forged.delayedEffects[0].dueAt.gym = 8;
  assert.ok(guard.snapshotConflict(game, forged));
  game = JSON.parse(JSON.stringify(game));
  assert.equal(advance(game).fields, undefined);
  game = passAll(game);
  const activity = game.state.interactionEvents[0];
  const result = root.apply(game, { requestId: "returned-root", activityId: activity.id, promptId: `event:${activity.id}`, playerId: "a", expectedVersion: game.version });
  assert.equal(result.ok, true, result.error);
  assert.equal(result.game.state.delayedEffects[0].status, "resolved");
  assert.equal(result.game.state.tokenConsumptions.length, 2);
  assert.equal(result.game.state.lingeringStatuses.filter(s => s.type === "restrict").length, 1);
  assert.equal(advance(result.game).fields, undefined);
});

test("Clear Smog delayed return removes development once with original consumption and reversible resolution", () => {
  let game = fixture();
  const activity = game.state.interactionEvents[0], spent = game.state.tokenConsumptions[0];
  Object.assign(activity.payload, { tokenId: "clear-smog", tokenName: "Clear Smog", targetPokemonId: "abra", targetPlayerId: "b" });
  Object.assign(spent, { tokenDefinitionId: "clear-smog", tokenName: "Clear Smog" });
  Object.assign(spent.inventoryItem, { tokenDefinitionId: "clear-smog", name: "Clear Smog" });
  game.state.pokemonRecords[0].effectBuffs = [{ id: "development", type: "levelBonus", amount: 3, duration: "permanent", status: "active", clearable: true }];
  game = JSON.parse(JSON.stringify(delay(game)));
  assert.equal(game.state.pokemonRecords[0].effectBuffs[0].status, "active");
  advance(game); game = passAll(game);
  const returned = game.state.interactionEvents[0];
  const body = { requestId: "returned-smog", activityId: returned.id, promptId: `event:${returned.id}`, playerId: "a", expectedVersion: game.version };
  const result = root.apply(game, body);
  assert.equal(result.ok, true, result.error);
  assert.equal(result.game.state.pokemonRecords[0].effectBuffs[0].status, "removed");
  assert.equal(result.game.state.tokenConsumptions.length, 2);
  assert.equal(root.apply(JSON.parse(JSON.stringify(result.game)), body).duplicate, true);
  const undo = require("../referee-resolution-undo.js"), decision = result.game.undoFoundation.decisions.at(-1);
  assert.equal(undo.reason(result.game, decision), ""); undo.reverse(result.game, decision);
  assert.equal(result.game.state.pokemonRecords[0].effectBuffs[0].status, "active");
});

test("delayed Candies with released or moved targets finish once without opening an unresolvable return", () => {
  for (const tokenId of ["steal-token", "clear-smog", "common-candy", "rare-candy", "rage-candy-bar"]) for (const change of ["released", "moved"]) {
    let game = fixture();
    const activity = game.state.interactionEvents[0], spent = game.state.tokenConsumptions[0];
    const owner = ["steal-token", "common-candy"].includes(tokenId) ? "b" : "a";
    game.state.pokemonRecords[0].trainerId = owner;
    Object.assign(activity.payload, { tokenId, targetPokemonId: "abra", targetPlayerId: owner });
    spent.tokenDefinitionId = tokenId;spent.inventoryItem.tokenDefinitionId = tokenId;
    const priority = require("../referee-priority.js");
    for (let turn = 0; turn < 3; turn++) {
      const pending = game.state.interactionEvents[0], step = priority.currentInteractionPromptStep(pending);
      const current = priority.ensureInteractionPromptPriority(pending, step, game.state);
      if (current.currentPriorityPlayerId === "b") break;
      const passed = require("../referee-pass-command.js").apply(game, { requestId: `candy-pass-${turn}`, activityId: "root", promptId: step.id,
        playerId: current.currentPriorityPlayerId, expectedVersion: game.version });
      assert.equal(passed.ok, true, passed.error);game = passed.game;
    }
    game = delay(game);
    if (change === "released") game.state.pokemonRecords[0].status = "Released";
    else game.state.pokemonRecords[0].trainerId = "c";
    advance(game);
    assert.equal(game.state.delayedEffects[0].status, "resolvedNoEffect", `${tokenId}/${change}`);
    assert.equal(game.state.interactionEvents.some(entry => entry.payload?.teleportReturn), false);
    assert.equal(game.state.tokenConsumptions.length, 2);
    assert.equal(game.state.pokemonRecords.some(pokemon => pokemon.effectBuffs?.length), false);
    game = JSON.parse(JSON.stringify(game));
    assert.equal(advance(game).fields, undefined);
    assert.equal(game.state.delayedEffects[0].status, "resolvedNoEffect");
  }
});
test("Teleport rejects response targets without consumption; Brick Break can negate it atomically", () => {
  let game = declare(fixture());
  const before = structuredClone(game);
  const invalid = respond.apply(game, { requestId: "wrong-target", activityId: "root", promptId: "response:referee-response:declare-teleport", playerId: "a", inventoryRecordId: "item-brick", expectedVersion: game.version });
  assert.equal(invalid.ok, true, invalid.error);
  game = passAll(invalid.game);
  const result = resolve.apply(game, { requestId: "break-teleport", activityId: "root", promptId: "response:referee-response:wrong-target", playerId: "a", expectedVersion: game.version });
  assert.equal(result.ok, true, result.error);
  assert.equal(result.game.state.delayedEffects?.length || 0, 0);
  assert.equal(result.game.state.players[0].inventory[0].tokenDefinitionId, "teleport");
  const bad = structuredClone(before); bad.state.players[0].inventory.push({ id: "second-teleport", type: "TOKEN", name: "Teleport", tokenDefinitionId: "teleport" });
  const snapshot = structuredClone(bad);
  const rejected = respond.apply(bad, { requestId: "bad-teleport", activityId: "root", promptId: "response:referee-response:declare-teleport", playerId: "a", inventoryRecordId: "second-teleport", expectedVersion: bad.version });
  assert.equal(rejected.ok, false); assert.deepEqual(bad, snapshot);
});
test("Gym 9 waits for the actual next Series and binds once", () => {
  const game = delay(fixture(9));
  assert.equal(game.state.delayedEffects[0].dueAt.series, "");
  game.state.series = "Hoenn"; game.state.seriesOrder = ["Kanto", "Hoenn"];
  teleport.bindNextSeries(game, "Kanto", "Hoenn");
  teleport.bindNextSeries(game, "Kanto", "Johto");
  assert.equal(game.state.delayedEffects[0].dueAt.series, "Hoenn");
  advance(game, "start", 1); assert.equal(game.state.delayedEffects[0].status, "pending");
  advance(game, "action", 1); assert.equal(game.state.delayedEffects[0].status, "awaitingReturnResolution");
});
test("Changed Ban anchor ends without retargeting or refunding either confirmed Token", () => {
  const initial = fixture(); const activity = initial.state.interactionEvents[0];
  Object.assign(activity.payload, { tokenId: "extra-ban-token", tokenName: "Extra Ban", targetPokemonId: "abra", selectedRosterInstanceId: "abra" });
  Object.assign(initial.state.tokenConsumptions[0], { tokenDefinitionId: "extra-ban-token", tokenName: "Extra Ban" });
  initial.state.tokenConsumptions[0].inventoryItem.tokenDefinitionId = "extra-ban-token";
  const game = delay(initial); game.state.pokemonRecords[0].name = "Kadabra";
  advance(game);
  assert.equal(game.state.delayedEffects[0].status, "resolvedNoEffect");
  assert.equal(game.state.interactionEvents.length, 1);
  assert.ok(game.state.tokenConsumptions.every(c => c.status === "consumed"));
  assert.equal(advance(game).fields, undefined);
});
test("returned roots accept Immunity and exact Counterspell restoration without reviving the original effect", () => {
  let game = delay(); advance(game);
  const id = game.state.interactionEvents[0].id;
  game = declare(game, "item-immunity");
  game.state.players[0].inventory.push({ id: "root-counter", type: "TOKEN", name: "Counterspell", tokenDefinitionId: "counterspell" });
  const counter = respond.apply(game, { requestId: "counter-return", activityId: id,
    promptId: "response:referee-response:declare-item-immunity", playerId: "a", inventoryRecordId: "root-counter", expectedVersion: game.version });
  assert.equal(counter.ok, true, counter.error); game = passAll(counter.game);
  const restored = resolve.apply(game, { requestId: "restore-return", activityId: id,
    promptId: "response:referee-response:counter-return", playerId: "a", expectedVersion: game.version });
  assert.equal(restored.ok, true, restored.error); game = passAll(restored.game);
  const negated = resolve.apply(game, { requestId: "negate-return", activityId: id,
    promptId: "response:referee-response:declare-item-immunity", playerId: "b", expectedVersion: game.version });
  assert.equal(negated.ok, true, negated.error);
  assert.equal(negated.game.state.delayedEffects[0].status, "resolved");
  assert.equal(negated.game.state.interactionEvents[0].resolution, "negated");
  assert.equal(negated.game.state.players[0].inventory.filter(i => i.id === "item-root").length, 1);
  assert.equal(negated.game.state.players[0].inventory.find(i => i.id === "item-root").tokenRuntimeState.createdGym, 2);
  assert.equal(negated.game.state.lingeringStatuses.length, 0);
});
test("delay resolution undo and retry do not duplicate records; returned whole-use refund fails closed", () => {
  const undo = require("../referee-resolution-undo.js");
  const game = delay(); const decision = game.undoFoundation.decisions.at(-1);
  const before = JSON.parse(JSON.stringify(game));
  assert.equal(undo.reason(before, decision), "");
  undo.reverse(before, decision);
  assert.equal(before.state.delayedEffects?.length || 0, 0);
  assert.equal(before.state.interactionEvents[0].status, "open");
  const duplicate = resolve.apply(before, { requestId: "delay", activityId: "root", promptId: "response:referee-response:declare-teleport", playerId: "b", expectedVersion: 0 });
  assert.equal(duplicate.duplicate, true);
  assert.equal(duplicate.game.state.delayedEffects?.length || 0, 0);
  advance(game); const passed = passAll(game), activity = passed.state.interactionEvents[0];
  const result = root.apply(passed, { requestId: "resolve-for-undo", activityId: activity.id, promptId: `event:${activity.id}`, playerId: "a", expectedVersion: passed.version });
  assert.equal(result.ok, true, result.error);
  const last = result.game.undoFoundation.decisions.at(-1);
  assert.ok(undo.wholeUseReason(result.game, last));
  undo.reverse(result.game, last);
  assert.equal(result.game.state.delayedEffects[0].status, "awaitingReturnResolution");
  assert.equal(result.game.state.lingeringStatuses.length, 0);
});
test("actual Series finalizer preserves the delayed declaration and binds the selected incoming region", () => {
  const game = delay(fixture(9));
  const series = require("./series-transition-fixture.js")();
  Object.assign(game, { members: series.members, victoryRoad: series.victoryRoad });
  Object.assign(game.state, { currentPhase: "shop", phaseState: series.state.phaseState,
    seriesOrder: ["Kanto"], seriesSettlements: series.state.seriesSettlements, gymResults: series.state.gymResults,
    seriesCarryoverChoices: { Kanto: Object.fromEntries(game.state.players.map(p => [p.id, {pokemonIds:require('../series-carryover-rules').candidates(game.state,p.id).slice(0,6).map(mon=>mon.id)}])) } });
  for (const p of game.state.players.filter(p => p.id !== 'a')) game.victoryRoad.rolls.push({ ...game.victoryRoad.rolls[0], playerId: p.id });
  const result = require("../series-transition-commands.js").execute(game, "host", {
    command: "finalize-series", nextSeries: "Hoenn", requestId: "teleport-series", expectedVersion: game.version }, "transition");
  assert.equal(result.ok, true, result.error);
  assert.equal(result.game.state.delayedEffects[0].dueAt.series, "Hoenn");
  advance(result.game, "action", 1);
  assert.equal(result.game.state.delayedEffects[0].status, "awaitingReturnResolution");
});
