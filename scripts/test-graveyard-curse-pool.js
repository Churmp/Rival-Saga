"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const source = fs.readFileSync(path.join(__dirname, "..", "action-draft-services.js"), "utf8");
const context = vm.createContext({});
vm.runInContext(source.slice(source.indexOf("function rollGraveyardCurseOptions("), source.indexOf("function chooseGraveyardRite(")), context);
const roll = context.rollGraveyardCurseOptions;
const catalog = [{id:"toxic-curse",name:"Toxic",tokenType:"curse"},{id:"purge-curse",name:"Purge",tokenType:"curse"},
  {id:"foresight-curse",name:"Foresight",category:"Curses"},{id:"control",name:"Not a Curse",tokenType:"control"}];
test("Purge has precisely half each ordinary Curse's first-draw weight", () => {
  const counts = {};
  for (let i = 0; i < 500; i++) {
    const id = roll(catalog,1,()=>(i+0.5)/500)[0].id;
    counts[id] = (counts[id] || 0) + 1;
  }
  assert.deepEqual(counts,{"toxic-curse":200,"purge-curse":100,"foresight-curse":200});
});
test("full Curse pool remains eligible, with no duplicate offers or catalog mutation", () => {
  const before = structuredClone(catalog);
  const offers = roll([...catalog,catalog[0]],10,()=>0.99);
  assert.deepEqual(Array.from(offers,entry=>entry.id),["foresight-curse","purge-curse","toxic-curse"]);
  assert.deepEqual(catalog,before);
  assert.equal(roll(catalog,2,()=>0).length,2);
  assert.equal(roll(catalog,3,()=>0).length,3);
});
