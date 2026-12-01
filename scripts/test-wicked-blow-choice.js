"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const { execute } = require("../wicked-blow-choice.js");
function fixture() {
  return { version: 1, members: [{userId:"actor"},{userId:"owner"}],
    wickedBlowSources: { effect: {series:"Kanto",gym:4,previewRequestId:"preview",pokemonIds:["target"]} },
    latestCompletedBattleTargets: {series:"Kanto",gym:4,previewRequestId:"preview",pokemonIds:["target"]},
    state: {series:"Kanto",gym:5,players:[{id:"a",siteUserId:"actor"},{id:"b",siteUserId:"owner"}],
      pokemonRecords:[{id:"target",name:"Charizard",trainerId:"b",status:"Active",rosterType:"Active"}],
      tokenConsumptions:[{id:"consumption",tokenDefinitionId:"wicked-blow",status:"consumed",source:"provisional-declaration-confirmation",linkedEventId:"effect",playerId:"a",tokenId:"token"}],
      interactionEvents:[{id:"effect",status:"open",sourceType:"token-use",actorPlayerId:"a",payload:{tokenId:"wicked-blow",declarationStage:"confirmed",targetPokemonId:"target",consumptionRecordId:"consumption",consumedTokenId:"token",historicalBattleSourceId:"Kanto:G4:preview"}}] } };
}
const input = {requestId:"choice",activityId:"effect",playerId:"b",speciesId:"197",expectedVersion:1};

test("reroll preparation uses current tier immediately and retains exactly one serializable draw", () => {
  const runtime = require("../wicked-blow-runtime.js"), game = fixture();
  const event = game.state.interactionEvents[0];
  assert.equal(runtime.preview(game,event).ok,true);
  const chosen = game;
  const before = structuredClone(chosen.state);let draws=0;
  const result = runtime.prepare(chosen,event,{randomInt:()=>{draws++;return 0;},now:"now"});
  assert.equal(result.ok,true,result.reason);assert.equal(draws,2);
  assert.deepEqual(chosen.state,before);
  const saved=JSON.parse(JSON.stringify(chosen));
  const retried=runtime.prepare(saved,event,{randomInt:()=>{throw Error("Retry rerolled");}});
  assert.deepEqual(retried.pokemonPatch,result.pokemonPatch);
  assert.deepEqual(retried.teambuilderSlotPatch({},0),result.teambuilderSlotPatch({},0));
  const changedTier=JSON.parse(JSON.stringify(chosen));
  const indexKey=require('../pokemon-identity.js').getPokemonIndexKey(result.rolledSpecies);
  changedTier.state.pokemonTierOverrides={[indexKey]:{balanceTier:"master-elite",displayName:result.rolledSpecies}};
  assert.equal(runtime.prepare(changedTier,event,{randomInt:()=>{throw Error('Must not reroll invalidated outcome');}}).ok,false);
  saved.state.pokemonRecords[0].effectBuffs=[{type:"levelBonus",amount:1}];
  assert.equal(runtime.prepare(saved,event).ok,false,"do not overwrite development added after the saved roll");
  const advanced=structuredClone(chosen);advanced.latestCompletedBattleTargets.gym++;
  assert.equal(runtime.prepare(advanced,event).ok,true,"newer completion does not replace a declaration's bound source");
  delete advanced.wickedBlowSources.effect;
  assert.throws(()=>runtime.prepare(advanced,event),/source/);
});
test("legacy final-evolution retained rolls fail without rerolling or modifying the save", () => {
  const game = fixture(), event = game.state.interactionEvents[0], runtime = require("../wicked-blow-runtime.js");
  assert.equal(runtime.prepare(game, event, { randomInt: () => 0 }).ok, true);
  const entry = Object.values(game.wickedBlowRolls)[0];
  entry.tierCalculation.finalEvolutionTier = entry.tierCalculation.currentTier;
  delete entry.tierCalculation.currentTier;
  const before = structuredClone(game);
  const result = runtime.prepare(game, event, { randomInt: () => { throw Error("Legacy outcome was rerolled"); } });
  assert.equal(result.ok, false); assert.match(result.reason, /dependencies/);
  assert.deepEqual(game, before);
});

test("retired evolution-choice command rejects old clients without mutation", () => {
  const game=fixture(), before=structuredClone(game);
  game.wickedBlowChoiceReceipts={choice:{identity:JSON.stringify(["owner","effect","b","197"]),choice:{speciesId:"197"}}};
  const saved=structuredClone(game);
  assert.equal(execute(game,"owner",input).ok,false);
  assert.deepEqual(game,saved);
});

test("attacker, stale history, invalid branches, missing consumption and moved targets cannot choose", () => {
  for (const [user,change,command] of [
    ["actor",()=>{},input], ["owner",()=>{},{...input,speciesId:"6"}],
    ["owner",g=>{g.wickedBlowSources.effect.gym=5;},input],
    ["owner",g=>{g.state.tokenConsumptions=[];},input],
    ["owner",g=>{g.state.pokemonRecords[0].trainerId="a";},input],
    ["owner",g=>{g.state.pokemonRecords[0].status="Released";},input],
    ["owner",g=>{g.state.interactionEvents[0].status="resolved";},input],
    ["owner",()=>{},{...input,expectedVersion:0}]
  ]) {
    const game=fixture();change(game);const before=structuredClone(game);
    assert.equal(execute(game,user,command).ok,false);assert.deepEqual(game,before);
  }
});

test("HTTP retired owner choice rejects both accounts without state changes", async () => {
  const { startTemporaryServer, stopTemporaryServer } = require("./token-controller-test-fixture.js");
  const fs = require("node:fs"), path = require("node:path");
  const server = await startTemporaryServer("wicked-choice");
  try {
    async function request(url, body, cookie = "") {
      const response = await fetch(server.baseUrl + url, {method:body ? "POST" : "GET",
        headers:{"content-type":"application/json",cookie},body:body ? JSON.stringify(body) : undefined});
      return {status:response.status,body:await response.json(),cookie:response.headers.get("set-cookie")?.split(";")[0] || ""};
    }
    const actor=await request("/api/users",{loginId:"wicked-actor",displayName:"Actor",password:"wicked-password",createOnly:true});
    const owner=await request("/api/users",{loginId:"wicked-owner",displayName:"Owner",password:"wicked-password",createOnly:true});
    assert.equal((await request("/api/games",{id:"wicked-choice"},actor.cookie)).status,201);
    assert.equal((await request("/api/games",{id:"owner-identity"},owner.cookie)).status,201);
    const file=path.join(server.dataDir,"games","wicked-choice.json"), read=()=>JSON.parse(fs.readFileSync(file,"utf8"));
    const stored=read(), other=JSON.parse(fs.readFileSync(path.join(server.dataDir,"games","owner-identity.json"),"utf8"));
    const actorId=stored.members[0].userId, ownerId=other.members[0].userId, setup=fixture();
    stored.state=setup.state;stored.version=1;stored.latestCompletedBattleTargets=setup.latestCompletedBattleTargets;stored.wickedBlowSources=setup.wickedBlowSources;
    stored.members=[{userId:actorId,role:"owner"},{userId:ownerId,role:"player"}];
    stored.state.players[0].siteUserId=actorId;stored.state.players[1].siteUserId=ownerId;
    fs.writeFileSync(file,JSON.stringify(stored));
    const url="/api/games/wicked-choice/wicked-blow-choice";
    assert.equal((await request(url,input,actor.cookie)).status,409);assert.deepEqual(read(),stored);
    assert.equal((await request(url,input,owner.cookie)).status,409);
    assert.deepEqual(read(),stored);
    const delivered=await request("/api/games/wicked-choice",null,actor.cookie);
    assert.equal(delivered.status,200);
    assert.equal(JSON.stringify(delivered.body).includes('wickedBlowOwnerChoices'),false);
    assert.equal(JSON.stringify(delivered.body).includes('wickedBlowChoiceReceipts'),false);
  } finally { await stopTemporaryServer(server); }
});
