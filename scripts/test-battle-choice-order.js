"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const choices = require("../assets/battle-choice-order");
const data = require("../pokemon-build-data");
const {classify} = require("../showdown-move-usefulness");

test("Battle choices match Team Builder guidance before loading the full catalog", () => {
  for (const move of Object.values(data.moves)) {
    const [entry] = choices.ranked([move.name], "move");
    assert.equal(entry.tier === "useful", classify({move}) === "useful", move.name);
  }
  assert.deepEqual(choices.ordered(["Absorb","Hyper Beam","Protect","Earthquake","U-turn"], "move"),
    ["Earthquake","Protect","U-turn","Absorb","Hyper Beam"]);
});

test("Battle choices separate recommended, situational and low impact abilities", () => {
  assert.equal(choices.abilityTier("Pixilate"), "recommended");
  assert.equal(choices.abilityTier("Illuminate"), "low");
  assert.equal(choices.abilityTier("New Ability"), "situational");
  assert.deepEqual(choices.ordered(["Illuminate","Swift Swim","Blaze","Pixilate"], "ability"),
    ["Pixilate","Swift Swim","Blaze","Illuminate"]);
});

test("Battle choices retain original reward IDs and positions for duplicate names", () => {
  const pool = Object.freeze([
    {kind:"ability",name:"Illuminate"}, {kind:"move",name:"Ice Beam"},
    {kind:"ability",name:"Pixilate"}, {kind:"move",name:"Ice Beam"}
  ].map(Object.freeze));
  const ranked = choices.ranked(pool);
  assert.deepEqual(ranked.map(e=>e.index), [1,3,2,0]);
  for (const entry of ranked) assert.equal(entry.row, pool[entry.index]);
});

test("Battle choices use full move names and the selected set when available", t => {
  t.after(() => {
    delete globalThis.rivalSagaBuildData;
    delete globalThis.withTeambuilderMoveUsefulness;
  });
  globalThis.rivalSagaBuildData = data;
  globalThis.withTeambuilderMoveUsefulness = (moves,species,slot) => moves.map(move => ({
    ...move, usefulness: classify({move,species,...slot,moveNames:moves.map(m=>m.name)})
  }));
  const names = ["Absorb","Dynamic Punch","Ice Beam"];
  assert.deepEqual(choices.ordered(names,"move","Machamp"), ["Ice Beam","Absorb","Dynamic Punch"]);
  assert.deepEqual(choices.ordered(names,"move","Machamp",{ability:"No Guard"}), ["Dynamic Punch","Ice Beam","Absorb"]);
});
