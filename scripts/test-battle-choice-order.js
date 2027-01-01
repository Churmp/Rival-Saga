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

test("Best first ranks within tiers by power and keeps support ahead of niche damage", () => {
  const rows = [
    {name:"Absorb",power:20}, {name:"Protect",category:"Status",power:0},
    {name:"Ice Beam",power:90}, {name:"Hyper Beam",power:150}, {name:"Earthquake",power:100},
    {name:"U-turn",power:70}
  ];
  assert.deepEqual(choices.ranked(rows,"move").map(e=>e.name),
    ["Earthquake","Ice Beam","U-turn","Protect","Hyper Beam","Absorb"]);
  const pool = [{name:"Explosion",power:250},{name:"Protect",power:0},{name:"Moonblast",power:95}];
  assert.deepEqual(choices.ordered(pool,"move").map(move=>move.name),["Moonblast","Protect","Explosion"]);
  assert.equal(pool.slice().sort((a,b)=>choices.compareMoves(a,b,"power"))[0].name,"Explosion");
  const stats = [{name:"A",power:40,accuracy:true},{name:"B",power:0,accuracy:100},
    {name:"C",power:120,accuracy:80},{name:"D",power:90,accuracy:90}];
  const order = key => stats.slice().sort((a,b)=>choices.compareMoves(a,b,key)).map(x=>x.name).join("");
  assert.equal(order("power"),"CDAB");
  assert.equal(order("power-asc"),"ADCB");
  assert.equal(order("accuracy"),"BDCA");
  assert.equal(order("accuracy-asc"),"CDBA");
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
  assert.deepEqual(choices.ordered(names,"move","Machamp"), ["Ice Beam","Dynamic Punch","Absorb"]);
  const boosted = choices.ranked(names,"move","Machamp",{ability:"No Guard"});
  assert.equal(boosted.find(e=>e.name==="Dynamic Punch").tier,"useful");
  assert.equal(choices.ranked(names,"move","Machamp").find(e=>e.name==="Dynamic Punch").tier,"niche");
});
