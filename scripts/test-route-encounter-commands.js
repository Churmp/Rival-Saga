"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const commands = require("../route-encounter-commands.js");
const undo = require("../undo-commands.js");
const { fixture } = require('./route-encounter-test-fixture.js');
const input = kind => ({ command: kind, playerId: "a", tokenId: kind === "honey" ? "honey" : "quick", targetId: "b", releaseId: "a", requestId: "request", expectedVersion: 1 });

test("Honey rejects a saved battle-form acquisition without consuming the Token", () => {
  const game = fixture();
  game.state.pokemonRecords[1].name = "Groudon-Primal";
  game.state.v2.routeEncounterBySeriesId.Kanto.routes[0].encounterResults[1].revisions[0].displayName = "Groudon-Primal";
  const before = structuredClone(game);
  const result = commands.execute(game, "actor", input("honey"), "now");
  assert.equal(result.ok, false);
  assert.match(result.error, /Battle-only/);
  assert.deepEqual(game, before);
});
test("Quick Ball atomically releases and steals the same developed instance; host undo restores it", () => {
  const game = fixture(), result = commands.execute(game, "actor", input("quick-ball"), "now");
  assert.equal(result.ok, true, result.error);
  assert.equal(result.game.state.pokemonRecords.find(p => p.id === "a").status, "Released");
  const stolen = result.game.state.pokemonRecords.find(p => p.id === "b");
  assert.equal(stolen.trainerId, "a"); assert.deepEqual(stolen.effectBuffs, game.state.pokemonRecords[1].effectBuffs);
  assert.equal(commands.execute(result.game, "actor", input("quick-ball"), "later").duplicate, true);
  const reversed = undo.execute(result.game, "host", { command: "undo", decisionId: result.game.state.log[0].id, requestId: "reverse", expectedVersion: 2 }, "later");
  assert.equal(reversed.ok, true, reversed.error); assert.deepEqual(reversed.game.state.pokemonRecords, game.state.pokemonRecords);
  assert.deepEqual(reversed.game.state.players, game.state.players);
});
test("Honey copies only the base result with a new identity and cannot be copied recursively", () => {
  const game = fixture(), result = commands.execute(game, "actor", input("honey"), "now");
  assert.equal(result.ok, true, result.error);
  const copy = result.game.state.pokemonRecords[0];
  assert.notEqual(copy.id, "b"); assert.equal(copy.name, "Pikachu"); assert.deepEqual(copy.effectBuffs, []); assert.equal(copy.heldItem, undefined);
  assert.deepEqual(result.game.state.pokemonRecords.find(p => p.id === "b"), game.state.pokemonRecords[1]);
  assert.equal(require("../route-encounter-eligibility.js").source(result.game.state, copy), null);
});
test("Wrong actors, old encounters, phase closure, stale versions and dependent undo fail without mutation", () => {
  for (const mutate of [g => { g.state.currentPhase = "battle"; }, g => { g.state.pokemonRecords[1].routeEncounterMetadata.acquiredGym = 2; }, g => { g.version = 2; }]) {
    const game = fixture(); mutate(game); const before = structuredClone(game);
    assert.equal(commands.execute(game, "actor", input("honey"), "now").ok, false); assert.deepEqual(game, before);
  }
  assert.equal(commands.execute(fixture(), "host", input("quick-ball"), "now").status, 403);
  const result = commands.execute(fixture(), "actor", input("honey"), "now");
  result.game.state.pokemonRecords[0].name = "Changed";
  assert.equal(undo.execute(result.game, "host", { command: "undo", decisionId: result.game.state.log[0].id, requestId: "reverse", expectedVersion: 2 }, "later").status, 409);
});

test('B2.1 Embargo blocks Quick Ball and Honey atomically',()=>{
 for(const kind of ['quick-ball','honey']) {const game=fixture();require('../token-control-effects.js').resolveEmbargo(game.state,{sourceEffectId:'embargo',targetPlayerId:'a'});const before=structuredClone(game);
 const result=commands.execute(game,'actor',input(kind),'now');assert.match(result.error,/Embargo/);assert.deepEqual(game,before);}
});

for(const kind of ['quick-ball','honey'])test('Payday '+kind+' costs persist and reverse exactly once',()=>require('./payday-test-helper.js').verify(fixture(),commands,input(kind)));

for(const kind of ['quick-ball','honey'])test('B6.5 '+kind+' refuses unavailable Tokens, duplicate identities and pending interactions without mutation',()=>{
 for(const modify of [g=>g.state.players[0].inventory.find(t=>t.id===input(kind).tokenId).reserved=true,
  g=>g.state.players[0].inventory.find(t=>t.id===input(kind).tokenId).consumed=true,
  g=>g.state.players[0].inventory.find(t=>t.id===input(kind).tokenId).quantity=0,
  g=>g.state.players[0].inventory.find(t=>t.id===input(kind).tokenId).status='unavailable',
  g=>g.state.players[1].inventory.push({...g.state.players[0].inventory.find(t=>t.id===input(kind).tokenId)}),
  g=>g.state.interactionEvents=[{id:'pending',status:'open',sourceType:'token-use',payload:{tokenId:'rare-candy',declarationStage:'confirmed'}}]]){
  const game=fixture();modify(game);const before=structuredClone(game),result=commands.execute(game,'actor',input(kind),'now');
  assert.equal(result.ok,false);assert.deepEqual(game,before);
 }
});

for(const name of ['Gardevoir','Ralts','Raichu-Alola'])test('B6.5 Honey keeps '+name+' without development or earlier evolution identity',()=>{
 const game=fixture(),target=game.state.pokemonRecords[1];
 Object.assign(target,{name,currentSpecies:name,baseSpecies:'Ralts',acquiredSpeciesId:'ralts',rosterSpeciesId:'ralts',currentEvolutionStage:name==='Ralts'?0:2,evolutionLineId:'ralts',evolutionHistory:[{name:'Ralts'}]});
 target.routeEncounterMetadata.baseSnapshot={name:'Ralts',currentSpecies:'Ralts'};
 const before=structuredClone(target),result=commands.execute(game,'actor',input('honey'),'now');assert.equal(result.ok,true,result.error);
 const copy=result.game.state.pokemonRecords[0];for(const key of ['name','baseSpecies','currentSpecies','seriesStartSpecies','resetsToSpecies'])assert.equal(copy[key],name);
 assert.equal(copy.acquiredSpeciesId,require('../pokemon-identity').normalizePokemonApiName(name));assert.deepEqual(copy.effectBuffs,[]);assert.deepEqual(copy.evolutionHistory,[]);assert.equal(copy.seriesEvolutionLockSpeciesId,'');
 assert.deepEqual(result.game.state.pokemonRecords.find(p=>p.id==='b'),before);
});

for(const kind of ['quick-ball','honey'])test('B6.5 '+kind+' rejects non-Active or ambiguous encounters',()=>{
 for(const mutate of [g=>g.state.pokemonRecords[1].rosterType='Legacy',g=>g.state.pokemonRecords[1].rosterType='Released',g=>g.state.pokemonRecords.push({...g.state.pokemonRecords[1]})]){
  const game=fixture();mutate(game);const before=structuredClone(game);assert.equal(commands.execute(game,'actor',input(kind),'now').ok,false);assert.deepEqual(game,before);
 }
});
test('B6.5 Quick Ball respects current owner protection and team commitments',()=>{
 const game=fixture();game.state.perkSystem={assignments:[{id:'sticky',playerId:'b',perkId:'sticky-hold',perkName:'Sticky Hold',status:'active'}]};
 const before=structuredClone(game),blocked=commands.execute(game,'actor',input('quick-ball'),'now');assert.equal(blocked.ok,false);assert.match(blocked.error,/Sticky Hold/);assert.deepEqual(game,before);
 const team=fixture();team.state.teambuilder={selection:{pokemonRecordId:'b'}};assert.equal(commands.execute(team,'actor',input('quick-ball'),'now').ok,false);
});
