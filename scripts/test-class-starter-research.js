"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const rewards = require("../class-acquisition-pokemon.js");
const options = { classInstanceId: "instance", sourceEventId: "acquire", now: "now" };
function fixture() { return { series: "Kanto", gym: 2, players: [{ id: "a", trainerClass: "Professor", trainerClassInstanceId: "instance" }],
  classStateByPlayerId: { a: { instanceId: "instance", className: "Professor" } }, pokemonRecords: [] }; }
test('M7.6 Starter Research pays three separate bounties and the Class resource inverse restores all three',()=>{
 const state=fixture(),player=state.players[0];
 player.balance=500;
 state.modifierInstances=[{id:'bounty',modifierId:'type-bounty',gymKey:'Kanto:G2',status:'active',parameters:{types:['Grass','Water','Fire']}}];
 const before=structuredClone(state);
 rewards.starterResearch(state,'a',{...options,random:()=>0});
 assert.equal(player.balance,3500);assert.equal(new Set(state.moneyLedger.map(row=>row.acquisitionId)).size,3);
 rewards.starterResearch(state,'a',options);assert.equal(player.balance,3500);
 const resources=require('../class-acquisition-resources'),inverse=resources.capture(before,state,'a');
 const undone=resources.reverse(state,inverse);assert.equal(undone.players[0].balance,500);assert.deepEqual(undone.moneyLedger,[]);
});

test("All nine regions yield three base-form starters with effective Level 101", () => {
  const { Dex } = require("pokemon-showdown"), sets = require("../team-set-rules.js"), validation = require("../team-build-validation.js");
  assert.deepEqual(Object.values(rewards.starterPools).map(p => p.length), [9, 9, 9]);
  for (let region = 0; region < 9; region++) {
    const state = fixture();
    rewards.starterResearch(state, "a", { ...options, random: () => (region + .1) / 9 });
    assert.deepEqual(state.pokemonRecords.map(p => p.name), Object.values(rewards.starterPools).map(p => p[region]));
    state.pokemonRecords.forEach((p, i) => {
      const species = Dex.species.get(p.name);
      assert.equal(species.exists, true); assert.equal(Boolean(species.prevo), false);
      assert.ok(species.types.includes(Object.keys(rewards.starterPools)[i]));
      assert.equal(sets.create({ teambuilderRuleContextForPokemon: () => validation.ruleContext({ activeEffectBuffs: p.effectBuffs }) }).teambuilderEffectiveLevelForPokemon(p), 101);
      assert.equal(p.effectBuffs[0].duration, "permanent"); assert.equal(p.routeEncounterMetadata, null);
      assert.equal(p.gameCornerMetadata.displayName, p.name);
      assert.equal(p.gameCornerMetadata.battleTier, 'lc');
      assert.equal(p.currentEvolutionStage, 0);
    });
    const before = JSON.parse(JSON.stringify(state));
    rewards.starterResearch(state, "a", { ...options, random: () => { throw Error("Must not redraw"); } });
    assert.deepEqual(state, before);
  }
});
test("Random acquisition excludes exact owned Active species and fails atomically if a required pool is empty", () => {
  const state = fixture();
  state.pokemonRecords.push({ id: "old", name: "Bulbasaur", trainerId: "a", status: "Active", rosterType: "Active" });
  rewards.starterResearch(state, "a", { ...options, random: () => 0 });
  assert.equal(state.pokemonRecords[1].name, "Chikorita");
  const blocked = fixture();
  blocked.pokemonRecords = rewards.starterPools.Fire.map(name => ({ id: name, name, trainerId: "a", status: "Active", rosterType: "Active" }));
  const before = structuredClone(blocked);
  assert.throws(() => rewards.starterResearch(blocked, "a", options), /No unowned/);
  assert.deepEqual(blocked, before);
});
test("Saved starter trio is reused without RNG; invalid selection and late collision cannot partly grant", () => {
  const state = fixture(), savedSelection = ["Rowlet", "Litten", "Popplio"];
  rewards.starterResearch(state, "a", { ...options, savedSelection, random: () => { throw Error("Must not redraw"); } });
  assert.deepEqual(state.pokemonRecords.map(p => p.name), savedSelection);
  for (const invalid of [["Decidueye", "Litten", "Popplio"], ["Rowlet"], ["Rowlet", "Popplio", "Litten"]]) {
    const untouched = fixture(); const before = structuredClone(untouched);
    assert.throws(() => rewards.starterResearch(untouched, "a", { ...options, savedSelection: invalid }), /selection/);
    assert.deepEqual(untouched, before);
  }
  const collision = fixture(); collision.pokemonRecords.push({ id: "route-pokemon-a-class-starter-research-instance-2" });
  const before = structuredClone(collision);
  assert.throws(() => rewards.starterResearch(collision, "a", { ...options, savedSelection }), /unreceipted/);
  assert.deepEqual(collision, before);
});
test("Fisherman no longer queues a Rod reward", () => {
  assert.deepEqual(require("../class-acquisition-obligations.js").tasks("Fisherman", "a"), []);
});
