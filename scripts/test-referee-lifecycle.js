"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const lifecycle = require("../referee-lifecycle.js");
const effects = require("../token-control-effects.js");
const { fixture, passAll } = require("./referee-response-fixture.js");
function resolvedChain() {
  let game = fixture();
  for (const [promptId, playerId, command] of [["response:counter", "b", "referee-response-resolution"], ["response:brick", "a", "referee-response-resolution"], ["event:root", "a", "referee-resolution-command"]]) {
    game = passAll(game);
    const result = require(`../${command}.js`).apply(game, { requestId: promptId, activityId: "root", promptId, playerId, expectedVersion: game.version });
    assert.equal(result.ok, true, result.error); game = result.game;
  }
  return game;
}

test("managed Rage enhancement expires its composite buffs atomically without touching unrelated development", () => {
  const state = { series: "Kanto", gym: 1, currentPhase: "action", players: [{ id: "a" }], lingeringStatuses: [],
    pokemonRecords: [{ id: "one", trainerId: "a", name: "Abra", status: "Active", rosterType: "Active", buffs: ["Permanent"], effectBuffs: [{ id: "permanent", label: "Permanent", status: "active" }] }] };
  let sequence = 0;
  const options = { series: "Kanto", gym: 1, makeId: prefix => `referee-${prefix}:rage:${++sequence}` };
  const first = effects.resolveRageCandyBar(state, { targetPokemonId: "one", actorPlayerId: "a", sourceEffectId: "rage" }, options);
  assert.equal(first.status.durationGyms, 2);
  effects.resolveRageCandyBar(state, { targetPokemonId: "one", actorPlayerId: "a", sourceEffectId: "rage-again" }, options);
  assert.equal(first.status.durationGyms, 4);assert.equal(first.status.expiresAtGym, 5);assert.equal(state.pokemonRecords[0].effectBuffs.length, 3);
  state.gym = 4;assert.equal(lifecycle.hasChanges(lifecycle.settle(state)), false);
  state.gym = 5;const original = structuredClone(state), patch = lifecycle.settle(state);
  assert.equal(patch.statuses.length, 1);assert.equal(patch.pokemon.length, 1);
  assert.equal(state.pokemonRecords[0].effectBuffs.filter(buff => buff.status === "active").length, 1);
  assert.deepEqual(state.pokemonRecords[0].buffs, ["Permanent"]);
  assert.equal(effects.pokemonHasRestrictImmunity(state, state.pokemonRecords[0], { series: "Kanto", gym: 5 }), false);
  assert.equal(lifecycle.hasChanges(lifecycle.settle(state)), false);
  const local = structuredClone(original);local.pokemonRecords[0].notes = "keep";
  assert.equal(lifecycle.merge(local, patch), true);assert.equal(local.pokemonRecords[0].notes, "keep");
  assert.equal(lifecycle.merge(local, patch), true);
  const conflict = structuredClone(original);conflict.pokemonRecords[0].effectBuffs[0].label = "Changed";
  const before = structuredClone(conflict);assert.equal(lifecycle.merge(conflict, patch), false);assert.deepEqual(conflict, before);
});
test("server lifecycle expires copies at boundary, completes exact cooldown at matching phase and expires Restrict once", () => {
  const game = resolvedChain(), state = game.state;
  assert.equal(lifecycle.hasChanges(lifecycle.settle(state, "same")), false);
  state.gym = 2; state.currentPhase = "start";
  const original = structuredClone(state);
  const boundary = lifecycle.settle(state, "boundary");
  assert.equal(boundary.items.length, 1);
  assert.equal(boundary.items[0].after, null);
  assert.ok(state.players[1].inventory.find(i => i.id === "item-immunity"));
  const client = structuredClone(original);
  client.players[0].balance = 123;
  assert.equal(lifecycle.merge(client, boundary), true);
  assert.equal(client.players[0].balance, 123);
  assert.deepEqual(client.players[0].inventory, state.players[0].inventory);
  assert.equal(lifecycle.merge(client, boundary), true);
  assert.equal(lifecycle.hasChanges(lifecycle.settle(state, "retry")), false);
  state.currentPhase = "action";
  const cooldown = lifecycle.settle(state, "cooldown");
  assert.equal(cooldown.items.length, 1);
  assert.equal(cooldown.items[0].id, "item-immunity");
  assert.equal(cooldown.items[0].after.tokenRuntimeState.status, "expired");
  state.gym = 3; state.currentPhase = "start";
  const expired = lifecycle.settle(state, "restriction");
  assert.equal(expired.statuses.length, 1);
  assert.equal(expired.rules.length, 1);
  assert.equal(expired.rules[0].after.status, "Normal");
  assert.equal(lifecycle.hasChanges(lifecycle.settle(JSON.parse(JSON.stringify(state)), "reload")), false);
});
test("lifecycle merge rejects changed exact inventory atomically and pending chains never expire", () => {
  const game = resolvedChain(); game.state.gym = 2; game.state.currentPhase = "action";
  const client = structuredClone(game.state);
  const patch = lifecycle.settle(game.state, "expiry");
  client.players[1].inventory.find(i => i.id === "item-immunity").name = "Changed while saving";
  const before = structuredClone(client);
  assert.equal(lifecycle.merge(client, patch), false);
  assert.deepEqual(client, before);
  const pending = fixture(); pending.state.gym = 3;
  assert.equal(lifecycle.hasChanges(lifecycle.settle(pending.state)), false);
});
test("canonical phase records win over obsolete phase fields for Counterspell and lifecycle", () => {
  let game = fixture();
  game.state.phaseState["Kanto:G1"] = { currentPhase: "battle" };
  game = passAll(game);
  const result = require("../referee-response-resolution.js").apply(game, { requestId: "battle-anchor", activityId: "root",
    promptId: "response:counter", playerId: "b", expectedVersion: game.version });
  assert.equal(result.ok, true, result.error);
  assert.equal(result.game.state.players[1].inventory[0].tokenRuntimeState.anchorPhase, "battle");
  const state = resolvedChain().state;
  state.gym = 2; state.currentPhase = "shop";
  state.phaseState["Kanto-G2"] = { currentPhase: "shop" };
  state.phaseState["Kanto:G2"] = { currentPhase: "start" };
  const patch = lifecycle.settle(state, "start");
  assert.equal(patch.items.length, 1, "copy expires but cooldown does not complete early");
  assert.equal(state.players[1].inventory[0].tokenRuntimeState.status, "active");
});
test('Center Immunity expires on Gym change even on cooldown and boundary undo restores exact copies',()=>{
  const boundary=require('../referee-boundary-undo');
  const before=resolvedChain(),state=before.state;
  state.currentPhase='shop';
  state.phaseState={'Kanto:G1':{currentPhase:'shop',flowState:'endGym'}};
  const item={id:'center',name:'Emergency Immunity Token',type:'TOKEN',tokenType:'immunity',
    temporary:true,expiresAtSeries:'Kanto',expiresAtGym:1};
  const ordinary={id:'ordinary',name:'Immunity',type:'TOKEN',tokenDefinitionId:'immunity'};
  const cooldown=require('../token-inventory-runtime').cooldownRestoration({...item,id:'cooling'},
    {series:'Kanto',gym:1,phase:'battle',ownerPlayerId:state.players[0].id});
  state.players[0].inventory=[item,ordinary,cooldown];
  assert.equal(lifecycle.settle(state).items.length,0);
  const after=structuredClone(before);
  Object.assign(after.state,{gym:2,currentPhase:'start'});
  const patch=lifecycle.settle(after.state);
  assert.deepEqual(after.state.players[0].inventory,[ordinary]);
  assert.equal(lifecycle.hasChanges(lifecycle.settle(after.state)),false);
  const decision=boundary.capture(before,after,{id:'next',type:'phase-advance'},patch);
  assert.ok(decision);
  boundary.reverse(after,decision,'undo');
  assert.deepEqual(after.state.players[0].inventory,[item,ordinary,cooldown]);
});

test("phase-boundary undo uses real server snapshots, restores expiry atomically and refuses unrelated changes", () => {
  const boundary = require("../referee-boundary-undo.js");
  const before = resolvedChain(); before.state.gym = 2; before.state.currentPhase = "start";
  lifecycle.settle(before.state, "start");
  const after = structuredClone(before); after.state.currentPhase = "action";
  // Enter through the same turn-order initialization as a connected room.
  after.state = require("../class-window-commands").gymEntry(before, after.state, "action");
  const patch = lifecycle.settle(after.state, "action");
  const entry = { id: "advance", type: "phase-advance", undoData: { actionType: "undoPhaseAdvance", previousState: { players: "untrusted" } } };
  const decision = boundary.capture(before, after, entry, patch);
  assert.ok(decision);
  assert.equal(boundary.reason(after, decision), "");
  const changed = structuredClone(after); changed.state.players[0].balance = 500;
  assert.ok(boundary.reason(changed, decision));
  assert.equal(boundary.capture(before, changed, entry, patch), null);
  boundary.reverse(after, decision, "undo");
  assert.equal(after.state.currentPhase, "start");
  assert.deepEqual(after.state.actionPhaseState, before.state.actionPhaseState);
  assert.equal(after.state.players[1].inventory[0].tokenRuntimeState.status, "active");
  after.state.currentPhase = "action";
  const again = lifecycle.settle(after.state, "redo");
  assert.equal(again.log.length, 1);
  assert.notEqual(again.log[0].id, patch.log[0].id);
});
test("Gym change expires transferred Frontier trials once, merges on reload and reverses with the boundary", () => {
  const boundary = require("../referee-boundary-undo");
  const before = resolvedChain();
  before.state.currentPhase = "shop";
  before.state.phaseState["Kanto:G1"] = {currentPhase:"shop"};
  const trial = {sourceType:"location",sourceName:"Battle Frontier",series:"Kanto",gym:1,duration:"gym",status:"active"};
  before.state.pokemonRecords = [{id:"trained",trainerId:"b",buffs:[],effectBuffs:[
    {...trial,type:"badgeReduction"}, {...trial,type:"moveGrant"}, {...trial,type:"abilityGrant",duration:"permanent"},
    {...trial,type:"moveGrant",duration:"permanent"}, {...trial,type:"moveGrant",gym:2}
  ]}];
  const after = structuredClone(before);
  assert.equal(lifecycle.settle(after.state,"shopping",before.state).pokemon?.length || 0,0);
  Object.assign(after.state,{gym:2,currentPhase:"start"});
  const browser = structuredClone(after.state);
  const patch = lifecycle.settle(after.state,"next-gym",before.state);
  assert.deepEqual(patch.pokemon.map(c=>c.id),["trained"]);
  assert.deepEqual(after.state.pokemonRecords[0].effectBuffs.map(b=>b.status),["expired","expired","active","active","active"]);
  assert.ok(lifecycle.merge(browser,patch));
  assert.deepEqual(browser.pokemonRecords,after.state.pokemonRecords);
  assert.equal(lifecycle.hasChanges(lifecycle.settle(after.state,"retry",before.state)),false);
  const decision = boundary.capture(before,after,{id:"advance",type:"phase-advance"},patch);
  assert.ok(decision);
  boundary.reverse(after,decision,"undo");
  assert.deepEqual(after.state.pokemonRecords,before.state.pokemonRecords);
});

test("Referee navigation leaves phase undo available, while a changed inventory still blocks it", () => {
  const boundary = require("../referee-boundary-undo");
  const before = resolvedChain();
  Object.assign(before.state,{currentPhase:"shop",liveRefereeScreen:"play"});
  before.state.phaseState["Kanto:G1"] = {currentPhase:"shop"};
  const after = structuredClone(before);
  Object.assign(after.state,{gym:2,currentPhase:"start",liveRefereeScreen:"host"});
  const patch = lifecycle.settle(after.state,"next-gym");
  const entry = {id:"next-gym",type:"phase-advance"};
  const decision = boundary.capture(before,after,entry,patch);
  assert.ok(decision);
  after.state.liveRefereeScreen = "history";
  assert.equal(boundary.reason(after,decision),"");
  const legacy = {...decision,expected:{...decision.expected,liveRefereeScreen:"host"}};
  assert.equal(boundary.reason(after,legacy),"");
  const edited = structuredClone(after);
  edited.state.players[0].inventory.push({id:"extra"});
  assert.ok(boundary.reason(edited,legacy));
  assert.equal(boundary.capture(before,edited,entry,patch),null);
  boundary.reverse(after,decision,"undo");
  assert.equal(after.state.liveRefereeScreen,"history");
  assert.deepEqual(after.state.players,before.state.players);
});
test("Gym-boundary undo restores the exact temporary copy and rejects skipped or cross-Series boundaries", () => {
  const boundary = require("../referee-boundary-undo.js");
  const before = resolvedChain(); before.state.currentPhase = "shop";
  before.state.phaseState["Kanto:G1"] = { currentPhase: "shop" };
  const after = structuredClone(before); after.state.gym = 2; after.state.currentPhase = "start";
  const patch = lifecycle.settle(after.state, "next-gym");
  const entry = { id: "next-gym", type: "phase-advance" };
  const decision = boundary.capture(before, after, entry, patch);
  assert.ok(decision);
  assert.equal(patch.items.length, 1);
  assert.equal(patch.items[0].after, null);
  const serialized = JSON.parse(JSON.stringify(after));
  const receipt = JSON.parse(JSON.stringify(decision));
  assert.equal(boundary.reason(serialized, receipt), "");
  boundary.reverse(serialized, receipt, "undo-next-gym");
  assert.equal(serialized.state.gym, 1);
  assert.equal(serialized.state.currentPhase, "shop");
  assert.deepEqual(serialized.state.players, before.state.players);
  const skipped = structuredClone(after); skipped.state.gym = 3;
  assert.equal(boundary.capture(before, skipped, entry, patch), null);
  const nextSeries = structuredClone(after); nextSeries.state.series = "Johto";
  assert.equal(boundary.capture(before, nextSeries, entry, patch), null);
});
test("Substitute survives Gym changes, including old timer metadata, and consumed attachments stay consumed", () => {
  const state = fixture().state;
  const result = effects.resolveSubstitutePlacement(state, { targetPokemonId: "abra", durationGyms: 1 }, { series: "Kanto", gym: 1, phase: "action", makeId: () => "substitute" });
  assert.equal(result.status.durationGyms, null);
  Object.assign(result.status, { durationGyms: 1, expiresAtPhase: "action" });
  for (const phase of ["start", "action", "shop"]) {
    const context = { series: "Kanto", gym: 5, phase };
    effects.expireAtStartOfGym(state, context); effects.expireAtPhaseBoundary(state, context);
    assert.equal(effects.statusIsActive(result.status, context), true);
  }
  const interception = effects.interceptEffectWithSubstitute(state, { effectType: "restrict", applicationScope: "globalSpecies", speciesName: "Abra" }, { series: "Kanto", gym: 5, phase: "action" });
  assert.deepEqual(interception.consumedStatusIds, ["substitute"]);
  assert.equal(effects.statusIsActive(result.status, { series: "Johto", gym: 1 }), false);
});

module.exports = { resolvedChain };
