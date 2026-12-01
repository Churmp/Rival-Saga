"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createScenarioController } = require("../token-control-controller.js");
const { controlStateFixture } = require("./token-controller-test-fixture.js");
const rules = require("../server-team-rules.js");
const validation = require("../team-build-validation.js");
const sets = require("../team-set-rules.js");
function level(pokemon) {
  return sets.create({ teambuilderRuleContextForPokemon: () => validation.ruleContext({ activeEffectBuffs: pokemon.effectBuffs || [] }) }).teambuilderEffectiveLevelForPokemon(pokemon);
}

test("Candy retries bind exact target and source and reject conflicting buffs without mutation", () => {
  const effects = require("../token-control-effects.js");
  const input = { targetPokemonId: "one", sourceDefinitionId: "rare-candy", sourceEventId: "candy-event", sourceTokenId: "candy-token", sourcePlayerId: "a" };
  const state = { pokemonRecords: [{ id: "one", name: "Abra", trainerId: "a" }, { id: "two", name: "Mew", trainerId: "a" }] };
  assert.equal(effects.resolveLevelCandy(state, input).result, "resolved");
  const saved = JSON.parse(JSON.stringify(state));
  assert.equal(effects.resolveLevelCandy(state, input).result, "resolved");
  assert.deepEqual(state, saved);
  for (const change of [{ targetPokemonId: "two" }, { sourceTokenId: "other-token" }, { sourceDefinitionId: "common-candy" }]) {
    assert.equal(effects.resolveLevelCandy(state, { ...input, ...change }).result, "systemFailure");
    assert.deepEqual(state, saved);
  }
  for (const corrupt of [
    value => value.pokemonRecords[0].effectBuffs.push(structuredClone(value.pokemonRecords[0].effectBuffs[0])),
    value => { value.pokemonRecords[0].effectBuffs[0].amount = 99; },
    value => value.pokemonRecords.push(structuredClone(value.pokemonRecords[0]))
  ]) {
    const invalid = structuredClone(saved);corrupt(invalid);
    const before = structuredClone(invalid);
    assert.notEqual(effects.resolveLevelCandy(invalid, input).result, "resolved");
    assert.deepEqual(invalid, before);
  }
});
test("Candies consume once, change exact-instance levels, survive reload, and undo", () => {
  for (const [tokenId, name, expected] of [["rare-candy", "Rare Candy", 101], ["common-candy", "Common Candy", 99]]) {
    const state = controlStateFixture(), actor = state.players[0];
    const target = state.pokemonRecords.find(p => tokenId === "rare-candy" ? p.trainerId === actor.id : p.trainerId !== actor.id);
    const controller = createScenarioController(state, { seriesOrder: ["Kanto", "Johto"], idPrefix: "candy" });
    actor.inventory.push({ id: tokenId, name, type: "TOKEN" });
    const declaration = controller.declare({ tokenId, actorPlayerId: actor.id, tokenInventoryId: tokenId, targetPokemonId: target.id, targetPlayerId: target.trainerId });
    assert.equal(declaration.ok, true, declaration.reason);
    const result = controller.resolve(declaration.event.id);
    assert.equal(result.ok, true, result.reason);
    assert.equal(level(target), expected);
    assert.equal(actor.inventory.some(item => item.id === tokenId), false);
    controller.resolve(declaration.event.id);
    assert.equal(level(target), expected);
    assert.equal(level(JSON.parse(JSON.stringify(target))), expected);
    assert.equal(controller.undo(declaration.activation.id).ok, true);
    assert.equal(level(controller.getState().pokemonRecords.find(p => p.id === target.id)), 100);
  }
});
test("signed levels are bounded below, ignore malformed numbers, and Haze does not remove penalties", () => {
  assert.equal(level({ effectBuffs: [{ type: "levelBonus", amount: -500 }] }), 1);
  assert.equal(level({ effectBuffs: [{ type: "levelBonus", amount: "invalid" }] }), 100);
  const context = validation.ruleContext({ statuses: [{ payload: { negateBuffs: true } }], activeEffectBuffs: [{type:"levelBonus",amount:3},{type:"levelBonus",amount:-1}] });
  assert.deepEqual(context.levelBonuses.map(entry => entry.amount), [-1]);
  assert.deepEqual(validation.ruleContext({rawBuffs:["-2 Levels", "+1 Level"]}).levelBonuses.map(entry=>entry.amount), [-2,1]);
});
test("Rare Candy rejects rival targets without consumption; Common Candy can be negated", () => {
  const state = controlStateFixture();
  const actor = state.players.find(p=>p.id==='gold');
  actor.inventory.push({id:'rare',name:'Rare Candy',type:'TOKEN'},{id:'common',name:'Common Candy',type:'TOKEN'});
  const controller = createScenarioController(state,{seriesOrder:['Kanto','Johto']});
  assert.equal(controller.declare({tokenId:'rare-candy',actorPlayerId:'gold',tokenInventoryId:'rare',targetPokemonId:'red-garchomp'}).ok,false);
  assert.ok(actor.inventory.some(item=>item.id==='rare'));
  const declared=controller.declare({tokenId:'common-candy',actorPlayerId:'gold',tokenInventoryId:'common',targetPokemonId:'red-garchomp',targetPlayerId:'red'});
  assert.equal(declared.ok,true,declared.reason);
  const response=controller.respondImmunity(declared.event.id,{playerId:'red',tokenInventoryId:'red-immunity-1'});
  assert.equal(response.ok,true,response.reason);
  assert.equal(level(controller.getState().pokemonRecords.find(p=>p.id==='red-garchomp')),100);
});
test("server submission derives level from effects, not editable draft level", () => {
  const state = {series:"Kanto",gym:1,players:[{id:"a",inventory:[]}],pokemonRecords:[{id:"one",trainerId:"a",name:"Gible",effectBuffs:[{type:"levelBonus",amount:3,duration:"permanent"},{type:"levelBonus",amount:-1,duration:"permanent"}]}],lingeringStatuses:[]};
  const result = rules.buildLockedTeam(state,"a",{id:"build",slots:[{pokemonRecordId:"one",moves:["Tackle"],ability:"Sand Veil",level:999}]},new Date().toISOString());
  assert.equal(result.ok,true,result.error);
  assert.equal(result.team.lockedSlots[0].setSnapshot.level,102);
});
