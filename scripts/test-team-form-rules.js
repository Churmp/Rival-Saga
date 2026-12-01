"use strict";
const assert = require("node:assert/strict");
const {test} = require("node:test");
const rules = require("../team-form-rules.js");
const data = require("../pokemon-build-data.js");
const key = value => String(value || "").replace(/\bGalarian\b/gi,"Galar").replace(/\bAlolan\b/gi,"Alola").toLowerCase().trim().replace(/[^a-z0-9]+/g,"-").replace(/(^-|-$)/g,"");
const catalog = rules.createCatalog(data, {key,displayName:value=>String(value),apiName:key});
test("real imported evolution catalog preserves stage, lineage and reachable descendants", () => {
  assert.deepEqual(catalog.teambuilderReachableEvolutionOptions("Gible").map(entry=>entry.species),["Gible","Gabite","Garchomp"]);
  assert.deepEqual(catalog.teambuilderReachableEvolutionOptions("Gabite").map(entry=>entry.species),["Gabite","Garchomp"]);
  assert.equal(catalog.teambuilderEvolutionStageIndex("Garchomp"),2);
  assert.equal(catalog.teambuilderEvolutionLineId("Garchomp"),catalog.teambuilderEvolutionLineId("Gible"));
  assert.deepEqual(catalog.teambuilderEvolutionPathEntries("Gabite","Gible"),[]);
});
test("branched evolution paths exclude sibling forms and retain branch-lock detection", () => {
  const path=catalog.teambuilderEvolutionPathEntries("Eevee","Vaporeon");
  assert.deepEqual(path.map(entry=>entry.species),["Eevee","Vaporeon"]);
  assert.equal(catalog.teambuilderEvolutionLineHasBranchOnPath(path),true);
  assert.deepEqual(catalog.teambuilderEvolutionPathEntries("Vaporeon","Jolteon"),[]);
  assert.equal(catalog.teambuilderEvolutionLineHasBranchOnPath(catalog.teambuilderEvolutionPathEntries("Gible","Garchomp")),false);
});
test("Badge math keeps Elite steps, aliases, natural Gym caps and maximum tier", () => {
  assert.equal(rules.requiredBadges("Great Elite",1),7);
  assert.equal(rules.requiredBadges("LC",9),0);
  assert.equal(rules.requiredBadges("Unknown",1),0);
  assert.equal(rules.tierIndex("Pokeball Elite"),rules.tierIndex("Poke Elite"));
  assert.equal(rules.slotTier(1,1),"LC Elite");
  assert.equal(rules.slotTier(9,100),"Master Elite");
  assert.equal(rules.naturalTier(9),"Ultra");
  assert.equal(rules.atOrBelow("Great Elite","Great"),false);
  assert.equal(rules.atOrBelow("Unknown","Master Elite"),false);
});
test("catalog dependency gaps fail explicitly and unresolved species keep the existing fallback", () => {
  assert.throws(()=>rules.createCatalog(null,{}),/trusted species/);
  assert.throws(()=>rules.createCatalog(data,{}),/trusted species/);
  assert.deepEqual(catalog.teambuilderReachableEvolutionOptions("Uncatalogued"),[{species:"Uncatalogued",pokeapiKey:"uncatalogued",speciesId:"",stage:0,lineId:""}]);
});
