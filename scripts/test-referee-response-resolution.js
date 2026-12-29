"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const command = require("../referee-response-resolution.js");
const root = require("../referee-resolution-command.js");
const undo = require("../referee-resolution-undo.js");
const guard = require("../referee-save-guard.js");
const runtime = require("../token-inventory-runtime.js");
const { fixture, passAll } = require("./referee-response-fixture.js");
const input = (game, id = "counter", playerId = "b") => ({ requestId: `resolve-${id}`, activityId: "root",
  promptId: `response:${id}`, playerId, expectedVersion: game.version });

test('Legacy Center Immunity uses the exact copy only while valid and rejects conflicting IDs',()=>{
  const game=require('./referee-response-fixture').undeclaredFixture();
  const token={id:'emergency',name:'Emergency Immunity Token',type:'TOKEN',tokenType:'immunity',
    temporary:true,expiresAtSeries:game.state.series,expiresAtGym:game.state.gym};
  game.state.players.find(p=>p.id==='b').inventory.push(token);
  const respond=()=>require('../referee-response-command').apply(game,{requestId:'center',playerId:'b',
    inventoryRecordId:token.id,promptId:'event:root',activityId:'root',expectedVersion:game.version});
  token.canonicalId='counterspell';
  assert.equal(respond().ok,false);
  delete token.canonicalId;
  token.expiresAtSeries='Johto';
  assert.match(respond().error,/expired/);
  token.expiresAtSeries=game.state.series;
  const result=respond();
  assert.ok(result.ok,result.error);
  assert.equal(result.response.tokenName,'Immunity');
  assert.equal(result.response.tokenId,token.id);
});

function compatibilityFixture(rootId = 'rare-candy') {
  const game = require('./referee-response-fixture.js').undeclaredFixture();
  const name = require('../token-notion-catalog.js').entries.find(e => e.id === rootId).name;
  Object.assign(game.state.interactionEvents[0].payload, { tokenId: rootId, tokenName: name,
    targetPokemonId: rootId === 'common-candy' ? 'abra' : 'own', targetPlayerId: rootId === 'common-candy' ? 'b' : 'a', targetScope: 'rosterInstance' });
  Object.assign(game.state.tokenConsumptions[0], { tokenDefinitionId: rootId, tokenName: name });
  Object.assign(game.state.tokenConsumptions[0].inventoryItem, { tokenDefinitionId: rootId, name });
  game.state.pokemonRecords.push({ id: 'own', name: 'Abra', trainerId: 'a', status: 'Active', rosterType: 'Active' },
    { id: 'third', name: 'Abra', trainerId: 'c', status: 'Active', rosterType: 'Active' });
  return game;
}
function compatibilityDeclare(game, playerId, tokenId, targetPokemonId = '') {
  const priority = require('../referee-priority.js'), pass = require('../referee-pass-command.js');
  for (let i = 0; i < 5; i++) {
    const a = game.state.interactionEvents[0], step = priority.currentInteractionPromptStep(a);
    const p = priority.ensureInteractionPromptPriority(a, step, game.state);
    if (p.currentPriorityPlayerId === playerId) {
      const id = `compat-${game.version}-${tokenId}`;
      const name = require('../token-notion-catalog.js').entries.find(e => e.id === tokenId).name;
      game.state.players.find(p => p.id === playerId).inventory.push({ id, name, type: 'TOKEN', tokenDefinitionId: tokenId });
      const request = { requestId: id, activityId: a.id, promptId: step.id, playerId, inventoryRecordId: id, targetPokemonId, expectedVersion: game.version };
      const before = structuredClone(game), result = require('../referee-response-command.js').apply(game, request);
      assert.equal(result.ok, true, result.error);assert.deepEqual(game, before);
      assert.equal(require('../referee-response-command.js').apply(result.game, request).duplicate, true);
      return JSON.parse(JSON.stringify(result.game));
    }
    const result = pass.apply(game, { requestId: `compat-pass-${game.version}`, activityId: a.id, promptId: step.id, playerId: p.currentPriorityPlayerId, expectedVersion: game.version });
    assert.equal(result.ok, true, result.error);game = result.game;
  }
  throw Error('No compatible priority');
}
function compatibilityResolve(game) {
  game = passAll(game);
  const step = require('../referee-priority.js').currentInteractionPromptStep(game.state.interactionEvents[0]);
  const body = { requestId: `compat-resolve-${game.version}`, activityId: 'root', promptId: step.id, playerId: step.actorPlayerId, expectedVersion: game.version };
  const result = (step.kind === 'event' ? root : command).apply(game, body);
  assert.equal(result.ok, true, result.error);
  assert.equal((step.kind === 'event' ? root : command).apply(result.game, body).duplicate, true);
  return JSON.parse(JSON.stringify(result.game));
}

for (const id of ['move-deleter', 'substitute', 'safeguard', 'rare-candy', 'rage-candy-bar']) {
  test(`B1.2 Immunity negates pending ${id} and Counterspell restores only its exact Token`, () => {
    let game = compatibilityDeclare(compatibilityFixture(id), 'b', 'immunity');
    game = compatibilityDeclare(game, 'a', 'counterspell');
    game = compatibilityResolve(game);game = compatibilityResolve(game);
    assert.equal(game.state.interactionEvents[0].resolution, 'negated');
    assert.equal(game.state.players[0].inventory.find(i => i.id === 'item-root').tokenRuntimeState.cooldownGyms, 1);
    assert.equal(game.state.pokemonRecords.some(p => p.effectBuffs?.length), false);
    assert.equal(game.state.lingeringStatuses.length, 0);
  });
}
for (const id of ['immunity', 'brick-break', 'counterspell', 'teleport', 'smokescreen', 'snatch']) {
  test(`B1.2 Immunity can negate pending ${id} response`, () => {
    let game = compatibilityFixture(id === 'smokescreen' ? 'common-candy' : 'rare-candy');
    if (['brick-break', 'counterspell'].includes(id)) game = compatibilityDeclare(game, 'b', 'immunity');
    if (id === 'counterspell') game = compatibilityDeclare(game, 'a', 'brick-break');
    game = compatibilityDeclare(game, id === 'brick-break' ? 'a' : 'b', id, id === 'snatch' ? 'abra' : '');
    const target = game.state.interactionEvents[0].responses.at(-1);
    game = compatibilityDeclare(game, 'c', 'immunity');
    const before = structuredClone(game);
    game = compatibilityResolve(game);
    assert.equal(game.state.interactionEvents[0].responses.find(r => r.id === target.id).resolutionStatus, 'negated');
    assert.equal(game.state.pokemonRecords.some(p => p.effectBuffs?.length), false);
    const decision = game.undoFoundation.decisions.at(-1);assert.equal(undo.reason(game, decision), '');
    undo.reverse(game, decision);
    assert.deepEqual(game.state.tokenConsumptions, before.state.tokenConsumptions);
    assert.equal(game.state.interactionEvents[0].responses.find(r => r.id === target.id).resolutionStatus, target.resolutionStatus);
  });
}
for (const interrupted of [false, true]) test(`B1.2 nested Snatch ${interrupted ? 'negated by Immunity restores previous recipient' : 'steals back to original actor'} without duplicate benefit`, () => {
  let game = compatibilityFixture();
  const tax=require('../perk-tax-collector');
  game.state.players.find(p=>p.id==='c').perks=['Tax Collector'];
  game.state.players.forEach(p=>p.balance=1000);tax.open(game.state);
  tax.current(game.state).marks.push({id:'candy-mark',playerId:'c',targetId:'a',status:'active'});
  game = compatibilityDeclare(game, 'b', 'snatch', 'abra');
  game = compatibilityDeclare(game, 'a', 'snatch', 'own');
  if (interrupted) { game = compatibilityDeclare(game, 'c', 'immunity');game = compatibilityResolve(game); }
  game = compatibilityResolve(game);
  const before = structuredClone(game);
  game = compatibilityResolve(game);
  const target = interrupted ? 'abra' : 'own';
  assert.equal(game.state.pokemonRecords.find(p => p.id === target).effectBuffs[0].sourcePlayerId, 'a');
  assert.equal(game.state.pokemonRecords.filter(p => p.effectBuffs?.length).length, 1);
  assert.equal(game.state.tokenConsumptions.length, interrupted ? 4 : 3);
  assert.equal(tax.current(game.state).charges.length,interrupted?0:1);
  assert.equal(game.state.players.find(p=>p.id==='a').balance,interrupted?1000:250);
  const decision = game.undoFoundation.decisions.at(-1);assert.equal(undo.reason(game, decision), '');undo.reverse(game, decision);
  assert.deepEqual(game.state.pokemonRecords, before.state.pokemonRecords);
  assert.deepEqual(tax.current(game.state),tax.current(before.state));
});

test('Tax Collector charges the final Snatch recipient and keeps the original Candy source',()=>{
  let game=compatibilityFixture(),tax=require('../perk-tax-collector');
  game.state.players.forEach(p=>p.balance=200);
  game.state.players.find(p=>p.id==='c').perks=['Tax Collector'];tax.open(game.state);
  tax.current(game.state).marks.push({id:'mark',playerId:'c',targetId:'b',status:'active'});
  game=compatibilityDeclare(game,'b','snatch','abra');game=compatibilityResolve(game);
  assert.deepEqual(tax.current(game.state).charges,[]);
  game=JSON.parse(JSON.stringify(compatibilityResolve(game)));
  const buff=game.state.pokemonRecords.find(p=>p.id==='abra').effectBuffs[0];
  assert.equal(buff.sourcePlayerId,'a');assert.equal(tax.current(game.state).charges[0].applicationId,buff.id);
  assert.deepEqual(game.state.players.map(p=>p.balance),[200,-550,950]);
  const decision=game.undoFoundation.decisions.at(-1);assert.equal(undo.reason(game,decision),'');undo.reverse(game,decision);
  assert.deepEqual(tax.current(game.state).charges,[]);assert.deepEqual(game.state.players.map(p=>p.balance),[200,200,200]);
});
test('Immunity prevents a gifted Rare Candy before the designated rival receives the Level or owes tax',()=>{
  let game=compatibilityFixture(),tax=require('../perk-tax-collector');
  const activity=game.state.interactionEvents[0];activity.targetPlayerId='b';
  Object.assign(activity.payload,{targetPlayerId:'b',targetPokemonId:'abra'});
  game.state.players.find(p=>p.id==='a').perks=['Tax Collector'];game.state.players.forEach(p=>p.balance=200);
  tax.open(game.state);tax.current(game.state).marks.push({id:'gift-mark',playerId:'a',targetId:'b',status:'active'});
  game=compatibilityDeclare(game,'b','immunity');game=compatibilityResolve(game);
  if(game.state.interactionEvents[0].status==='open')game=compatibilityResolve(game);
  assert.equal(game.state.pokemonRecords.find(p=>p.id==='abra').effectBuffs?.length||0,0);
  assert.deepEqual(tax.current(game.state).charges,[]);assert.deepEqual(game.state.players.map(p=>p.balance),[200,200,200]);
});
test('B1.2 newest of three Snatches wins without intermediate buffs or Counterspell trigger', () => {
  let game = compatibilityDeclare(compatibilityFixture(), 'b', 'snatch', 'abra');
  game = compatibilityDeclare(game, 'c', 'snatch', 'third');
  game = compatibilityDeclare(game, 'a', 'snatch', 'own');
  game = compatibilityResolve(game);
  assert.equal(game.state.pokemonRecords.some(p => p.effectBuffs?.length), false);
  const superseded = game.state.interactionEvents[0].responses.filter(r => r.resolutionOutcome === 'redirected');
  assert.equal(superseded.length, 2);assert.equal(superseded.every(r => r.resolutionStatus === 'resolved'), true);
  const forged = structuredClone(game);
  const winning = forged.state.interactionEvents[0].responses.find(r => r.snatchInput);
  winning.snatchInput.validationParent.actorPlayerId = 'forged';
  const ready = passAll(forged);
  assert.equal(root.apply(ready, { requestId: 'forged', activityId: 'root', promptId: 'event:root', playerId: 'a', expectedVersion: ready.version }).ok, false);
  game = compatibilityResolve(game);
  assert.equal(game.state.pokemonRecords.filter(p => p.effectBuffs?.length).length, 1);
  assert.equal(game.state.pokemonRecords.find(p => p.id === 'own').effectBuffs[0].amount, 1);
});

test('B1.2 a legally declared Snatch losing its recipient lets the earlier Snatch resolve', () => {
  let game = compatibilityDeclare(compatibilityFixture(), 'b', 'snatch', 'abra');
  game = compatibilityDeclare(game, 'c', 'snatch', 'third');
  game.state.pokemonRecords.find(p => p.id === 'third').status = 'Released';
  game = compatibilityResolve(game);
  assert.equal(game.state.interactionEvents[0].responses.find(r => r.playerId === 'c' && r.tokenName === 'Snatch').snatchNoEffect, true);
  game = compatibilityResolve(game);game = compatibilityResolve(game);
  assert.equal(game.state.pokemonRecords.find(p => p.id === 'abra').effectBuffs[0].amount, 1);
  assert.equal(game.state.tokenConsumptions.length, 3);
});

test('B1.2 Snatch redirects only the new Rage activation, preserving prior donor development', () => {
  let game = compatibilityFixture('rage-candy-bar');
  let sequence = 0;
  require('../token-control-effects.js').resolveRageCandyBar(game.state, { targetPokemonId: 'own', actorPlayerId: 'a' },
    { series: 'Kanto', gym: 1, seriesOrder: ['Kanto'], makeId: p => `prior-${p}-${++sequence}` });
  const old = structuredClone(game.state.pokemonRecords.find(p => p.id === 'own'));
  const statuses = structuredClone(game.state.lingeringStatuses);
  game = compatibilityDeclare(game, 'b', 'snatch', 'abra');game = compatibilityDeclare(game, 'c', 'snatch', 'third');
  game = compatibilityResolve(game);game = compatibilityResolve(game);
  assert.deepEqual(game.state.pokemonRecords.find(p => p.id === 'own'), old);
  assert.deepEqual(game.state.lingeringStatuses.filter(s => statuses.some(old => old.id === s.id)), statuses);
  assert.equal(game.state.pokemonRecords.find(p => p.id === 'third').effectBuffs.length, 2);
});

test('B1.2 Purge rejects Immunity even when a legacy snapshot claims responses are allowed', () => {
  const game = compatibilityFixture();game.state.interactionEvents[0].payload.tokenId = 'purge-curse';
  const before = structuredClone(game);
  const result = require('../referee-response-command.js').apply(game, { requestId: 'purge-immunity', activityId: 'root', promptId: 'event:root', playerId: 'b', inventoryRecordId: 'item-immunity', expectedVersion: game.version });
  assert.equal(result.ok, false);assert.deepEqual(game, before);
});

test("root Restrict consumes Substitute only for the protected copy, persists and undoes atomically", () => {
  const effects = require("../token-control-effects.js");
  let game = require("./referee-response-fixture.js").undeclaredFixture();
  game.state.pokemonRecords.push({ ...game.state.pokemonRecords[0], id: "abra-other", trainerId: "c" });
  effects.resolveSubstitutePlacement(game.state, { targetPokemonId: "abra" }, {
    series: "Kanto", gym: 1, phase: "action", makeId: () => "attached-substitute"
  });
  game = passAll(game);
  const before = structuredClone(game);
  const body = { requestId: "substitute-root", activityId: "root", promptId: "event:root", playerId: "a", expectedVersion: game.version };
  const result = root.apply(game, body);
  assert.equal(result.ok, true, result.error);
  assert.deepEqual(game, before);
  const saved = JSON.parse(JSON.stringify(result.game));
  const substitute = saved.state.lingeringStatuses.find(s => s.id === "attached-substitute");
  assert.equal(substitute.status, "consumed");
  const restriction = saved.state.lingeringStatuses.find(s => s.type === "restrict");
  assert.deepEqual(restriction.excludedRosterInstanceIds, ["abra"]);
  assert.ok(restriction.affectedRosterInstanceIds.includes("abra-other"));
  assert.equal(root.apply(saved, body).duplicate, true);
  const forged = structuredClone(saved.state);
  forged.lingeringStatuses.find(s => s.id === substitute.id).status = "active";
  assert.ok(guard.snapshotConflict(saved, forged));
  const decision = saved.undoFoundation.decisions.at(-1);
  assert.equal(undo.reason(saved, decision), "");
  undo.reverse(saved, decision);
  assert.deepEqual(saved.state.lingeringStatuses, before.state.lingeringStatuses);
});

test("already Restricted species does not spend Substitute; duplicate consumption is rejected", () => {
  const effects = require("../token-control-effects.js");
  let game = require("./referee-response-fixture.js").undeclaredFixture();
  const options = { series: "Kanto", gym: 1, phase: "action", makeId: prefix => `existing-${prefix}` };
  effects.resolveRestrict(game.state, { speciesName: "Abra" }, options);
  effects.resolveSubstitutePlacement(game.state, { targetPokemonId: "abra" }, options);
  game = passAll(game);
  const body = { requestId: "already-restricted", activityId: "root", promptId: "event:root", playerId: "a", expectedVersion: game.version };
  const result = root.apply(game, body);
  assert.equal(result.ok, true, result.error);
  assert.equal(result.resolution.result, "noEffect");
  assert.equal(result.game.state.lingeringStatuses.find(s => s.type === "substitute-attached").status, "active");
  game.state.tokenConsumptions.push(structuredClone(game.state.tokenConsumptions[0]));
  assert.equal(root.apply(game, body).ok, false);
});

test("server declarations consume exact inventory, reject illegal choices atomically, and open nested response windows", () => {
  const declarations = require("../referee-response-command.js");
  let game = require("./referee-response-fixture.js").undeclaredFixture();
  let promptId = "event:root";
  for (const [id, playerId] of [["immunity", "b"], ["brick", "a"], ["counter", "b"]]) {
    const body = { requestId: `declare-${id}`, activityId: "root", promptId, playerId, inventoryRecordId: `item-${id}`, expectedVersion: game.version };
    const before = structuredClone(game);
    assert.equal(declarations.apply(game, { ...body, inventoryRecordId: "item-root" }).ok, false);
    assert.deepEqual(game, before);
    const result = declarations.apply(game, body);
    assert.equal(result.ok, true, result.error);
    assert.deepEqual(game, before, "command never mutates its input");
    game = JSON.parse(JSON.stringify(result.game));
    assert.equal(game.state.players.find(p => p.id === playerId).inventory.some(i => i.id === `item-${id}`), false);
    assert.equal(game.state.tokenConsumptions.filter(r => r.tokenId === `item-${id}`).length, 1);
    assert.equal(declarations.apply(game, body).duplicate, true);
    const decision = game.undoFoundation.decisions.at(-1);
    assert.equal(undo.reason(game, decision), "");
    const reversed = structuredClone(game); undo.reverse(reversed, decision);
    assert.deepEqual(reversed.state.players, before.state.players);
    assert.deepEqual(reversed.state.tokenConsumptions, before.state.tokenConsumptions);
    promptId = result.response.promptStepId;
  }
  game = passAll(game);
  const resolved = command.apply(game, { requestId: "counter-result", activityId: "root", promptId, playerId: "b", expectedVersion: game.version });
  assert.equal(resolved.ok, true, resolved.error);
  assert.equal(resolved.game.state.players[1].inventory[0].id, "item-immunity");
});

test("declaration rejects cooldown, expired copies, duplicate inventory, unaffordable costs and unsupported hooks without consuming", () => {
  const declarations = require("../referee-response-command.js");
  for (const change of [
    g => { g.state.players[1].inventory[0] = runtime.cooldownRestoration(g.state.players[1].inventory[0], { series: "Kanto", gym: 1, phase: "action" }); },
    g => { g.state.players[1].inventory[0] = runtime.temporaryCopy(g.state.players[1].inventory[0], { id: "item-immunity", series: "Johto", gym: 1 }); },
    g => { g.state.players[2].inventory.push(structuredClone(g.state.players[1].inventory[0])); },
    g => { g.state.lingeringStatuses.push({ id: "payday", type: "payday", status: "active", targetPlayerId: "a", series: "Kanto", gym: 1 }); },
    g => { g.state.lingeringStatuses.push({ type: "ongoing-effect-text-replacement", status: "active" }); },
    g => { g.state.players[1].inventory[0].canonicalId = "safeguard"; }
  ]) {
    const game = require("./referee-response-fixture.js").undeclaredFixture(); change(game);
    const before = structuredClone(game);
    const result = declarations.apply(game, { requestId: "declare", activityId: "root", promptId: "event:root", playerId: "b", inventoryRecordId: "item-immunity", expectedVersion: game.version });
    assert.equal(result.ok, false);
    assert.deepEqual(game, before);
  }
});

test("six-response counter chain has no artificial depth limit and resolves newest-first", () => {
  const declarations = require("../referee-response-command.js");
  const priority = require("../referee-priority.js");
  let game = require("./referee-response-fixture.js").undeclaredFixture();
  const plays = [["item-immunity", "b"], ["item-brick", "a"]];
  for (let i = 2; i <= 5; i++) {
    const owner = i % 2 ? "a" : "b";
    const id = `extra-brick-${i}`;
    game.state.players.find(p => p.id === owner).inventory.push({ id, type: "TOKEN", name: "Brick Break", tokenDefinitionId: "brick-break" });
    plays.push([id, owner]);
  }
  for (const [inventoryRecordId, playerId] of plays) {
    const promptId = priority.currentInteractionPromptStep(game.state.interactionEvents[0]).id;
    const result = declarations.apply(game, { requestId: inventoryRecordId, activityId: "root", promptId, playerId, inventoryRecordId, expectedVersion: game.version });
    assert.equal(result.ok, true, result.error); game = result.game;
  }
  for (const expected of ["extra-brick-5", "extra-brick-3", "item-brick"]) {
    game = passAll(game);
    const step = priority.currentInteractionPromptStep(game.state.interactionEvents[0]);
    assert.equal(step.response.id, `referee-response:${expected}`);
    const result = command.apply(game, { requestId: `result-${expected}`, activityId: "root", promptId: step.id, playerId: "a", expectedVersion: game.version });
    assert.equal(result.ok, true, result.error); game = result.game;
  }
  assert.equal(priority.currentInteractionPromptStep(game.state.interactionEvents[0]).kind, "event");
  game = passAll(game);
  const result = root.apply(game, { requestId: "deep-root", activityId: "root", promptId: "event:root", playerId: "a", expectedVersion: game.version });
  assert.equal(result.ok, true, result.error);
});

test('Counterspell resolution and undo preserve the lifetime of a Painted Immunity',()=>{
  const game=passAll(fixture()),s=game.state;
  const source={id:'original-immunity',name:'Immunity',type:'TOKEN'};
  s.players[0].inventory.push(source);
  const spent=s.tokenConsumptions.find(row=>row.id==='spent-immunity');
  spent.inventoryItem=require('../class-paint-token').snapshot(s,{playerId:'b',targetPlayerId:'a',inventoryId:source.id,
    copyId:spent.tokenId,sourceId:'paint'},'now');
  const result=command.apply(game,input(game));assert.ok(result.ok,result.error);
  const loaded=JSON.parse(JSON.stringify(result.game)),item=loaded.state.players[1].inventory.find(row=>row.id===spent.tokenId);
  assert.equal(item.tokenRuntimeState.copySource,'paint');assert.equal(runtime.itemAvailability(item,s).status,'cooldown');
  const decision=loaded.undoFoundation.decisions.at(-1);
  assert.equal(undo.reason(loaded,decision),'');undo.reverse(loaded,decision);
  assert.deepEqual(loaded.state.players,s.players);assert.deepEqual(loaded.state.tokenConsumptions,s.tokenConsumptions);
});

test("Counterspell then Brick Break resolves newest-first, restores exact identity, copies canonical definition, then resumes Restrict", () => {
  const before = passAll(fixture());
  const result = command.apply(before, input(before));
  assert.equal(result.ok, true, result.error);
  let game = JSON.parse(JSON.stringify(result.game));
  const restored = game.state.players[1].inventory[0];
  assert.equal(restored.id, "item-immunity");
  assert.equal(restored.customMetadata, "must not copy");
  assert.equal(restored.tokenRuntimeState.cooldownGyms, 1);
  assert.equal(game.state.interactionEvents[0].promptResolutions["response:brick"].status, "open");
  const replay = command.apply(game, input(before));
  assert.equal(replay.duplicate, true);
  assert.deepEqual(replay.game, game);
  assert.equal(command.apply(game, { ...input(before), playerId: "a" }).status, 409);
  const decision = game.undoFoundation.decisions.find(entry => entry.id === "referee-response-log:resolve-counter");
  assert.equal(decision.wholeUse, null);
  assert.equal(undo.reason(game, decision), "");
  const undone = structuredClone(game);
  undo.reverse(undone, decision);
  assert.deepEqual(undone.state.players, before.state.players);
  assert.deepEqual(undone.state.tokenConsumptions, before.state.tokenConsumptions);
  assert.equal(undone.state.interactionEvents[0].promptResolutions["response:counter"].status, "open");
  for (const mutate of [s => { s.players[1].inventory = []; }, s => { s.players[1].inventory[0].tokenRuntimeState.cooldownGyms = 0; }]) {
    const changed = structuredClone(game.state); mutate(changed);
    assert.match(guard.snapshotConflict(game, changed), /Server-managed/);
  }
  game = passAll(game);
  const brick = command.apply(game, input(game, "brick", "a"));
  assert.equal(brick.ok, true, brick.error);
  game = JSON.parse(JSON.stringify(brick.game));
  const copy = game.state.players[0].inventory[0];
  assert.equal(copy.canonicalId, "immunity");
  assert.equal(copy.customMetadata, undefined);
  assert.equal(copy.tokenRuntimeState.kind, "temporaryCopy");
  assert.equal(runtime.itemAvailability(copy, { series: "Kanto", gym: 2 }).ok, false);
  assert.equal(game.state.interactionEvents[0].promptResolutions["response:immunity"].status, "negated");
  const changed = structuredClone(game.state); changed.players[0].inventory = [];
  assert.match(guard.snapshotConflict(game, changed), /Server-managed/);
  game = passAll(game);
  const completed = root.apply(game, { ...input(game, "root", "a"), promptId: "event:root" });
  assert.equal(completed.ok, true, completed.error);
  assert.equal(completed.game.state.interactionEvents[0].status, "resolved");
  assert.ok(completed.resolution.statusIds.length);
  assert.equal(completed.game.undoFoundation.decisions.at(-1).wholeUse, null);
});

test("response resolution rejects stale priority, wrong owner, broken consumption and unsupported negation without writes", () => {
  const unpassed = fixture();
  assert.equal(command.apply(unpassed, input(unpassed)).status, 409);
  for (const change of [
    g => { g.state.tokenConsumptions[2].tokenDefinitionId = "immunity"; },
    g => { g.state.tokenConsumptions[1].playerId = "a"; },
    g => { g.state.tokenConsumptions[1].linkedResponseId = "missing"; },
    g => { g.state.tokenConsumptions[1].status = "refunded"; },
    g => { g.state.players[2].inventory.push({ id: "item-immunity" }); },
    g => { g.state.tokenConsumptions.push(structuredClone(g.state.tokenConsumptions[1])); },
    g => { g.version++; }
  ]) {
    const game = passAll(fixture()); const request = input(game); change(game);
    const snapshot = structuredClone(game);
    assert.equal(command.apply(game, request).ok, false);
    assert.deepEqual(game, snapshot);
  }
  const game = passAll(fixture());
  assert.equal(command.apply(game, { ...input(game), playerId: "c" }).status, 403);
});

test("Safeguard blocks the entire Brick Break resolution without a copy or negation", () => {
  const game = passAll(fixture({ counterspell: false }));
  require("../token-control-effects.js").resolveSafeguard(game.state, { targetPlayerId: "b" }, { series: "Kanto", gym: 1 });
  const before = structuredClone(game);
  const result = command.apply(game, input(game, "brick", "a"));
  assert.equal(result.ok, false);
  assert.match(result.error, /Safeguard/);
  assert.deepEqual(game, before);
});

for (const rootToken of ["restrict-token", "common-candy", "wicked-blow", "surging-strikes"]) test(`Immunity negates ${rootToken} and Counterspell restores only its exact Token, not its effect`, () => {
  const starting = fixture({ counterspell: false });
  const activity = starting.state.interactionEvents[0];
  if (rootToken !== "restrict-token") {
    const name = rootToken === "surging-strikes" ? "Surging Strikes" : rootToken === "wicked-blow" ? "Wicked Blow" : "Common Candy";
    Object.assign(activity.payload, { tokenId: rootToken, tokenName: name, targetPokemonId: "abra", targetPlayerId: "b" });
    const spent = starting.state.tokenConsumptions.find(record => record.id === "spent-root");
    Object.assign(spent, { tokenDefinitionId: rootToken, tokenName: name });
    Object.assign(spent.inventoryItem, { tokenDefinitionId: rootToken, name });
  }
  activity.responses = activity.responses.filter(r => r.id !== "brick");
  delete activity.promptResolutions["response:brick"];
  starting.state.tokenConsumptions = starting.state.tokenConsumptions.filter(r => r.id !== "spent-brick");
  const plain = passAll(structuredClone(starting));
  const negated = command.apply(plain, input(plain, "immunity", "b"));
  assert.equal(negated.ok, true, negated.error);
  assert.equal(negated.game.state.interactionEvents[0].resolution, "negated");
  assert.equal(negated.game.state.liveTable.currentPendingEventId, "");
  assert.equal(negated.game.state.lingeringStatuses.length, 0);
  assert.equal(negated.game.state.pokemonRecords.some(pokemon => pokemon.effectBuffs?.length), false);
  assert.equal(negated.game.state.tokenConsumptions[0].status, "consumed");
  const withCounter = fixture();
  const counter = withCounter.state.interactionEvents[0].responses.find(r => r.id === "counter");
  counter.playerId = "a";
  counter.respondingToPromptId = "response:immunity";
  counter.eventOrder = 2;
  activity.responses.push(counter);
  activity.promptResolutions["response:counter"] = { status: "open" };
  const record = withCounter.state.tokenConsumptions.find(r => r.id === "spent-counter");
  record.playerId = "a";
  starting.state.tokenConsumptions.push(record);
  let game = passAll(starting);
  let result = command.apply(game, input(game, "counter", "a"));
  assert.equal(result.ok, true, result.error);
  assert.equal(result.game.state.players[0].inventory[0].id, "item-root");
  game = passAll(result.game);
  result = command.apply(game, input(game, "immunity", "b"));
  assert.equal(result.ok, true, result.error);
  assert.equal(result.game.state.interactionEvents[0].resolution, "negated");
  assert.equal(result.game.state.lingeringStatuses.length, 0);
  assert.equal(result.game.state.players[0].inventory[0].tokenRuntimeState.cooldownGyms, 1);
});

test("resolution cannot open a later counter window or resurrect a Counterspell-restored effect", () => {
  const declarations = require("../referee-response-command.js");
  const priority = require("../referee-priority.js");
  for (const restoreRoot of [true, false]) {
    let game = require("./referee-response-fixture.js").undeclaredFixture();
    game.state.players[2].inventory.push({ id: "late-brick", name: "Brick Break", type: "TOKEN", tokenDefinitionId: "brick-break" });
    if (restoreRoot) {
      const token = game.state.players[1].inventory.find(item => item.id === "item-counter");
      game.state.players[1].inventory = game.state.players[1].inventory.filter(item => item.id !== token.id);
      game.state.players[0].inventory.push(token);
    }
    let sequence = 0;
    const declare = (playerId, inventoryRecordId) => {
      const step = priority.currentInteractionPromptStep(game.state.interactionEvents[0]);
      const result = declarations.apply(game, { requestId: `late-declare-${++sequence}`, activityId: "root", promptId: step.id, playerId, inventoryRecordId, expectedVersion: game.version });
      assert.equal(result.ok, true, result.error); game = result.game;
    };
    const resolve = () => {
      game = passAll(game);
      const step = priority.currentInteractionPromptStep(game.state.interactionEvents[0]);
      const result = (step.kind === "event" ? root : command).apply(game, { requestId: `late-resolve-${++sequence}`, activityId: "root", promptId: step.id, playerId: step.actorPlayerId, expectedVersion: game.version });
      assert.equal(result.ok, true, result.error); game = result.game;
      return result.resolution;
    };
    declare("b", "item-immunity");
    if (!restoreRoot) declare("a", "item-brick");
    declare(restoreRoot ? "a" : "b", "item-counter");
    resolve();
    const before=structuredClone(game),step=priority.currentInteractionPromptStep(game.state.interactionEvents[0]);
    const late=declarations.apply(game,{requestId:'late-rejected',activityId:'root',promptId:step.id,playerId:'c',inventoryRecordId:'late-brick',expectedVersion:game.version});
    assert.equal(late.ok,false);assert.deepEqual(game,before);
    let final;
    for(let i=0;i<4 && game.state.interactionEvents[0].status==='open';i++)final=resolve();
    assert.equal(game.state.interactionEvents[0].resolution, restoreRoot ? "negated" : "resolved");
    assert.equal(game.state.lingeringStatuses.some(s => s.type === "restrict"), !restoreRoot);
    assert.equal(game.state.interactionEvents[0].status, "resolved");
  }
});

test('Tax Collector charges for permanent Rare Candy, excludes temporary Rage Candy Bar and reverses with its source',()=>{
 const tax=require('../perk-tax-collector'),reversal=require('../referee-resolution-undo');
 for(const token of ['rare-candy','rage-candy-bar']){
   let game=compatibilityFixture(token);game.state.players.find(p=>p.id==='b').perks=['Tax Collector'];
   for(const p of game.state.players)p.balance=1000;
   tax.open(game.state);tax.current(game.state).marks.push({id:'mark',playerId:'b',targetId:'a',status:'active'});
   game=compatibilityResolve(game);const d=game.undoFoundation.decisions.at(-1);
   assert.equal(tax.current(game.state).charges.length,token==='rare-candy'?1:0);
   assert.equal(game.state.players.find(p=>p.id==='a').balance,token==='rare-candy'?250:1000);
   assert.equal(reversal.reason(game,d),'');reversal.reverse(game,d);
   assert.equal(tax.current(game.state).charges.length,0);assert.equal(game.state.players.find(p=>p.id==='a').balance,1000);
 }
});
