"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const root = require("../referee-resolution-command.js");
const effects = require("../token-control-effects.js");
const undo = require("../referee-resolution-undo.js");
const guard = require("../referee-save-guard.js");
const { undeclaredFixture, passAll } = require("./referee-response-fixture.js");
let statusSequence = 0;
const context = { series: "Kanto", gym: 1, phase: "action", makeId: prefix => `existing-${prefix}-${++statusSequence}` };
function fixture(id) {
  const game = undeclaredFixture();
  const activity = game.state.interactionEvents[0];
  Object.assign(activity.payload, { tokenId: id, tokenName: root.supportedRoots[id], targetPokemonId: "abra", selectedRosterInstanceId: "abra" });
  const consumption = game.state.tokenConsumptions[0];
  consumption.tokenDefinitionId = id;
  consumption.inventoryItem.tokenDefinitionId = id;
  consumption.inventoryItem.name = root.supportedRoots[id];
  game.state.pokemonRecords.push({ ...game.state.pokemonRecords[0], id: "other-abra", trainerId: "c" });
  return game;
}
function resolve(game) {
  game = passAll(game);
  const before = structuredClone(game);
  const input = { requestId: "species-resolution", activityId: "root", promptId: "event:root", playerId: "a", expectedVersion: game.version };
  const result = root.apply(game, input);
  assert.equal(result.ok, true, result.error);
  assert.deepEqual(game, before, "input remains unchanged");
  const saved = JSON.parse(JSON.stringify(result.game));
  assert.equal(root.apply(saved, input).duplicate, true);
  const decision = saved.undoFoundation.decisions.at(-1);
  assert.equal(undo.reason(saved, decision), "");
  const reversed = structuredClone(saved);
  undo.reverse(reversed, decision);
  assert.deepEqual(reversed.state.lingeringStatuses, before.state.lingeringStatuses);
  return saved;
}
for(const id of ['restrict-token','toxic-curse'])test('Old Reliable excludes one copy from '+id+' and restores its charge on undo',()=>{
  const game=fixture(id),s=game.state;
  s.players[1].perks=['Old Reliable'];
  s.battleTeams=Object.fromEntries([1,2,3].map(n=>['Kanto:G'+n,{b:{locked:true,lockedSlots:[{pokemonRecordId:'abra'}]}}]));
  s.gym=3;
  require('../perk-party-history').award(s,null,'payment','2026-10-27T12:00:00Z');
  s.gym=4;
  s.interactionEvents[0].gym=4;
  game.activity[0].gym=4;
  s.phaseState={'Kanto:G4':{currentPhase:'action'}};
  const result=resolve(game).state;
  assert.equal(result.lingeringStatuses.find(r=>r.type==='old-reliable').status,'consumed');
  const applied=result.lingeringStatuses.find(r=>r.type!=='old-reliable');
  assert.ok(applied.excludedRosterInstanceIds.includes('abra'));
  assert.ok(!applied.excludedRosterInstanceIds.includes('other-abra'));
  if(id==='toxic-curse'){
    assert.deepEqual(applied.appliedRoster,[{id:'other-abra',playerId:'c'}]);
    assert.equal(applied.actorPlayerId,'a');
    const win={series:'Kanto',gym:4,player1Id:'b',player2Id:'c',createdAt:new Date(Date.parse(applied.createdAt)+1000).toISOString()};
    result.battleTeams['Kanto:G4']={};
    for(const player of result.players.slice(1)){
      player.perks=['Cursed Blessing'];
      const pokemonRecordId=result.pokemonRecords.find(p=>p.trainerId===player.id).id;
      result.battleTeams['Kanto:G4'][player.id]={locked:true,lockedSlots:[{pokemonRecordId}]};
      const awards=require('../perk-runtime').gymResultPerks(result,player.id,[{...win,winnerId:player.id}]).awards;
      assert.equal(awards.length,player.id==='b'?0:1);
    }
  }
});
test("species-only Extra Ban needs no roster anchor and does not consume another copy's Substitute", () => {
  const game = fixture("extra-ban-token");
  Object.assign(game.state.interactionEvents[0].payload, { targetPokemonId: "", selectedRosterInstanceId: "", selectedRosterInstanceIds: [] });
  effects.resolveSubstitutePlacement(game.state, { targetPokemonId: "abra" }, context);
  const saved = resolve(game);
  assert.equal(saved.state.lingeringStatuses.find(status => status.type === "ban").selectedTargetType, "species");
  assert.equal(saved.state.lingeringStatuses.find(status => status.type === "substitute-attached").status, "active");
  const absent = fixture("extra-ban-token");
  Object.assign(absent.state.interactionEvents[0].payload, { targetPokemonId: "", selectedRosterInstanceId: "", selectedRosterInstanceIds: [], speciesName: "Gible" });
  assert.equal(resolve(absent).state.lingeringStatuses.find(status => status.type === "ban").targetPokemonName, "Gible");
});
test("legacy Ban selection removes only the actual old Ban and rejects a stale or forged choice", () => {
  const game = fixture("unban-token");
  game.state.globalPokemonRules = { abra: { status: "Banned", speciesName: "Abra" } };
  game.state.interactionEvents[0].payload.selectedStatusId = "legacy-ban:abra";
  effects.resolveRestrict(game.state, { speciesName: "Abra" }, context);
  const saved = resolve(game);
  assert.equal(saved.state.globalPokemonRules.abra.status, "Unbanned");
  assert.equal(saved.state.lingeringStatuses.find(status => status.type === "restrict").status, "active");
  assert.equal(saved.state.lingeringStatuses.find(status => status.type === "unban-protection").durationGyms, 6);
  assert.deepEqual(effects.legacyBanChoices(saved.state, context), []);
  game.state.interactionEvents[0].payload.selectedStatusId = "legacy-ban:gible";
  const stale = passAll(game), before = structuredClone(stale);
  const rejected = root.apply(stale, { requestId: "stale-legacy", activityId: "root", promptId: "event:root", playerId: "a", expectedVersion: stale.version });
  assert.equal(rejected.resolution.result, "noEffect");
  assert.equal(rejected.game.state.globalPokemonRules.abra.status, "Banned");
  assert.equal(rejected.game.state.lingeringStatuses.some(status => status.type === "unban-protection"), false);
  assert.deepEqual(stale, before);
});
test("Extra Ban is global, while only the exact anchor's Substitute negates it", () => {
  for (const target of ["", "abra", "other-abra"]) {
    const game = fixture("extra-ban-token");
    if (target) effects.resolveSubstitutePlacement(game.state, { targetPokemonId: target }, context);
    const saved = resolve(game);
    const statuses = saved.state.lingeringStatuses;
    const ban = statuses.find(s => s.type === "ban");
    if (target === "abra") {
      assert.equal(ban, undefined);
      assert.equal(statuses.find(s => s.type === "substitute-attached").status, "consumed");
      assert.equal(effects.speciesHasBanPhaseProtection(saved.state, "Abra", context), true);
      assert.equal(effects.speciesHasBanPhaseProtection(saved.state, "Abra", { ...context, phase: "shopping" }), false);
      const forged = structuredClone(saved.state);
      forged.lingeringStatuses.find(s => s.type === "substitute-attached").status = "active";
      assert.ok(guard.snapshotConflict(saved, forged));
    } else {
      assert.equal(ban.applicationScope, "globalSpecies");
      for (const pokemon of saved.state.pokemonRecords) assert.equal(effects.battleLegality(saved.state, pokemon, "Abra", context).legal, false);
      if (target) assert.equal(statuses.find(s => s.type === "substitute-attached").status, "active");
    }
  }
});
test("Unban preserves Restrict, grants six-Gym Ban-only protection, and protects removed records from saves", () => {
  const game = fixture("unban-token");
  effects.resolveExtraBan(game.state, { targetPokemonId: "abra" }, context);
  effects.resolveRestrict(game.state, { speciesName: "Abra" }, context);
  effects.resolveSubstitutePlacement(game.state, { targetPokemonId: "abra" }, context);
  const saved = resolve(game);
  const ban = saved.state.lingeringStatuses.find(s => s.type === "ban");
  assert.equal(ban.status, "removed");
  assert.equal(saved.state.lingeringStatuses.find(s => s.type === "restrict").status, "active");
  assert.equal(saved.state.lingeringStatuses.find(s => s.type === "substitute-attached").status, "active");
  const protection = saved.state.lingeringStatuses.find(s => s.type === "unban-protection");
  assert.equal(protection.durationGyms, 6);
  assert.equal(protection.expiresAtGym, 7);
  assert.equal(protection.payload.blocksRestrict, false);
  assert.equal(effects.resolveExtraBan(structuredClone(saved.state), { targetPokemonId: "abra" }, context).result, "noEffect");
  const forged = structuredClone(saved.state);
  forged.lingeringStatuses.find(s => s.id === ban.id).status = "active";
  assert.ok(guard.snapshotConflict(saved, forged));
  const fresh = fixture("unban-token");
  effects.resolveExtraBan(fresh.state, { targetPokemonId: "abra" }, context);
  const unbanned = resolve(fresh);
  assert.equal(effects.resolveRestrict(unbanned.state, { speciesName: "Abra" }, context).result, "resolved");
});
test("protected Ban and missing Unban resolve without spending attached Substitute; changed anchors reject atomically", () => {
  const game = fixture("extra-ban-token");
  effects.resolveUnban(game.state, { speciesName: "Abra", hasLegacyRestriction: true, expiresAtSeries: "Kanto", expiresAtGym: 7 }, context);
  effects.resolveSubstitutePlacement(game.state, { targetPokemonId: "abra" }, context);
  const saved = resolve(game);
  assert.equal(saved.state.interactionEvents[0].resolution, "noEffect");
  assert.equal(saved.state.lingeringStatuses.find(s => s.type === "substitute-attached").status, "active");
  assert.equal(resolve(fixture("unban-token")).state.interactionEvents[0].resolution, "noEffect");
  const changed = passAll(fixture("extra-ban-token"));
  changed.state.pokemonRecords[0].name = "Kadabra";
  const before = structuredClone(changed);
  assert.equal(root.apply(changed, { requestId: "changed", activityId: "root", promptId: "event:root", playerId: "a", expectedVersion: changed.version }).ok, false);
  assert.deepEqual(changed, before);
});
test("Immunity negates either new species root and Counterspell restores its exact Token without applying the effect", () => {
  const declarations = require("../referee-response-command.js");
  const responses = require("../referee-response-resolution.js");
  const priority = require("../referee-priority.js");
  for (const id of ["extra-ban-token", "unban-token"]) {
    let game = fixture(id);
    if (id === "unban-token") effects.resolveExtraBan(game.state, { targetPokemonId: "abra" }, context);
    const initialStatuses = structuredClone(game.state.lingeringStatuses);
    const counter = game.state.players[1].inventory.find(item => item.id === "item-counter");
    game.state.players[1].inventory = game.state.players[1].inventory.filter(item => item.id !== counter.id);
    game.state.players[0].inventory.push(counter);
    for (const [playerId, inventoryRecordId] of [["b", "item-immunity"], ["a", "item-counter"]]) {
      const result = declarations.apply(game, { requestId: inventoryRecordId, activityId: "root", promptId: priority.currentInteractionPromptStep(game.state.interactionEvents[0]).id,
        playerId, inventoryRecordId, expectedVersion: game.version });
      assert.equal(result.ok, true, result.error); game = result.game;
    }
    for (let i = 0; i < 2; i++) {
      game = passAll(game);
      const step = priority.currentInteractionPromptStep(game.state.interactionEvents[0]);
      const result = responses.apply(game, { requestId: `resolve-${i}`, activityId: "root", promptId: step.id, playerId: step.actorPlayerId, expectedVersion: game.version });
      assert.equal(result.ok, true, result.error); game = result.game;
    }
    assert.equal(game.state.interactionEvents[0].resolution, "negated");
    assert.deepEqual(game.state.lingeringStatuses, initialStatuses);
    assert.equal(game.state.players[0].inventory.find(item => item.id === "item-root").tokenRuntimeState.cooldownGyms, 1);
    const decision = game.undoFoundation.decisions.at(-1);
    assert.equal(undo.wholeUseReason(game, decision), "");
    undo.reverse(game, decision, { wholeUse: true });
    assert.equal(game.state.players[0].inventory.filter(item => item.id === "item-root").length, 1);
    assert.equal(game.state.players[0].inventory.find(item => item.id === "item-root").tokenRuntimeState, undefined);
  }
});
