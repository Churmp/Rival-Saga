"use strict";
const test = require("node:test"), assert = require("node:assert/strict"), fs = require("node:fs"), vm = require("node:vm");
const rules = require("../pokemon-acquisition-rules.js");
const engine = require("../versions/next-action-phase/implementation/route-encounter-engine.js");
test("Route and Hunt pools exclude battle forms and retain regional acquisitions", () => {
  const { catalog } = require("../versions/next-action-phase/implementation/route-pokemon-catalog.js").buildV2RoutePokemonCatalog();
  assert.equal(catalog.filter(row => rules.isBattleOnly(row.displayName)).length, 0);
  assert.ok(catalog.some(row => row.displayName === "Grimer-Alola"));
  const hunt = require("../token-roulette-commands.js").huntCandidates({series:"Kanto",gym:9});
  assert.ok(hunt.length);
  assert.equal(hunt.filter(row => rules.isBattleOnly(row.name)).length, 0);
});
test("saved Route residents are filtered without rewriting their stored records", () => {
  const residents = ["Charizard-Mega-X", "Kyogre-Primal", "Grimer-Alola"].map(name => ({residentId:name,speciesId:name,displayName:name}));
  const state = {routes:[{routeId:"route-1",routeNumber:1,residents,suppressions:[]}]}, before = structuredClone(state);
  assert.deepEqual(engine.getEligibleRouteResidents(state,{routeId:"route-1"}).map(row=>row.displayName),["Grimer-Alola"]);
  assert.deepEqual(state,before);
});
test("stale Route acquisition rejects before mutating roster or ownership", () => {
  const create = require("../versions/next-action-phase/implementation/route-pokemon-acquisition.js").createCanonicalRoutePokemonRecord;
  const state={players:[{id:"a",pokemonIds:[]}],pokemonRecords:[]}, before=structuredClone(state);
  assert.throws(()=>create(state,{playerId:"a",acquisitionId:"x",revision:{displayName:"Groudon-Primal",speciesId:"groudon"}}),/Battle-only/);
  assert.deepEqual(state,before);
});
test("browser shared pools and direct acquisition use the same restriction", () => {
  const context = {globalThis:{}, Map, randomSample:items=>items.slice(0,1),pokemonRollGroupKey:entry=>entry.key};
  vm.createContext(context);
  vm.runInContext(fs.readFileSync(require.resolve("../pokemon-acquisition-rules.js"),"utf8"),context);
  const app=fs.readFileSync(require.resolve("../app.js"),"utf8");
  for(const name of ["groupedRandomPokemonPool","resolvePokemonAcquisitionSpecies"]){
    const start=app.indexOf(`function ${name}(`),end=app.indexOf("\nfunction ",start+1);
    vm.runInContext(app.slice(start,end),context);
  }
  const result=context.groupedRandomPokemonPool([{key:"mega",displayName:"Charizard-Mega-X"},{key:"regional",displayName:"Grimer-Alola"}]);
  assert.equal(result.length,1);assert.equal(result[0].displayName,"Grimer-Alola");
  assert.throws(()=>context.resolvePokemonAcquisitionSpecies("Groudon-Primal"),/Battle-only/);
});
