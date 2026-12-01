"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const effects = require("../token-control-effects.js");
test("legacy activation entry points stop before touching inventory or opening wheels", async () => {
  const fs=require("node:fs"),path=require("node:path"),vm=require("node:vm");
  const source=fs.readFileSync(path.join(__dirname,"..","app.js"),"utf8");
  const player={id:"a",inventory:[{id:"token"}]},state={series:"Kanto",gym:1,players:[player],lingeringStatuses:[]};
  effects.resolveEmbargo(state,{sourceEffectId:"embargo",targetPlayerId:"a"});
  const context=vm.createContext({state,backendSync:{enabled:false},controlTokenEffects:effects,alert:()=>{}});
  for(const name of ["applyStatusTokenActivation","applyUtilityTokenActivation","startTrainerClassWheelActivation","useImmunityOnActivity"]){
    const pattern=new RegExp("(?:async )?function "+name+"\\(");
    const start=source.search(pattern);
    const rest=source.slice(start+1);
    const next=rest.search(/\n(?:async )?function /);
    assert.ok(start>=0&&next>=0);
    vm.runInContext(source.slice(start,start+1+next),context);
    if(name==="useImmunityOnActivity")await context[name]("activity","a");
    else context[name](player,{},{});
  }
  assert.deepEqual(player.inventory,[{id:"token"}]);
});
test("Embargo blocks server Token responses before any mutation", () => {
  const state={series:"Kanto",gym:1,players:[{id:"a",inventory:[]}],lingeringStatuses:[]};
  effects.resolveEmbargo(state,{sourceEffectId:"embargo",targetPlayerId:"a"});
  const game={version:1,state},before=structuredClone(game);
  const result=require("../referee-response-command.js").apply(game,{requestId:"response",activityId:"root",promptId:"prompt",playerId:"a",inventoryRecordId:"token",expectedVersion:1});
  assert.equal(result.ok,false);assert.match(result.error,/Embargo/);assert.deepEqual(game,before);
});
test("production trade entry points block either embargoed participant", () => {
  const fs=require("node:fs"),path=require("node:path"),vm=require("node:vm");
  const source=fs.readFileSync(path.join(__dirname,"..","app.js"),"utf8");
  for(const playerId of ["a","b"]){
    const state={series:"Kanto",gym:1,players:[{id:"a"},{id:"b"}],lingeringStatuses:[]};
    effects.resolveEmbargo(state,{sourceEffectId:"embargo",targetPlayerId:playerId});
    let message="";
    const context=vm.createContext({state,controlTokenEffects:effects,alert:value=>{message=value;}});
    for(const [startName,endName] of [["function recordTransactionDraft(","function updateTransactionCopies("],["function buildTransactionTransferPlan(","function applyAcceptedTransaction("]]){
      const start=source.indexOf(startName),end=source.indexOf(endName,start);
      assert.ok(start>=0&&end>start);
      vm.runInContext(source.slice(start,end),context);
    }
    assert.equal(context.recordTransactionDraft(null,{fromPlayerId:"a",toPlayerId:"b"}),null);
    assert.match(message,/Embargo/);
    assert.equal(context.buildTransactionTransferPlan({fromPlayerId:"a",toPlayerId:"b"}).ok,false);
  }
});
test("Embargo is exact-player, idempotent and ends at Gym End", () => {
  const state = {series:"Kanto",gym:1,players:[{id:"a"},{id:"b"}],lingeringStatuses:[]};
  const input = {sourceEffectId:"embargo",targetPlayerId:"b"};
  assert.equal(effects.resolveEmbargo(state,input).result,"resolved");
  assert.equal(effects.resolveEmbargo(state,input).duplicateResolution,true);
  assert.equal(effects.playerHasEmbargo(state,"b"),true);
  assert.equal(effects.playerHasEmbargo(state,"a"),false);
  assert.equal(effects.playerHasEmbargo(JSON.parse(JSON.stringify(state)),"b"),true);
  assert.equal(effects.playerHasEmbargo(state,"b",{gym:2}),false);
  state.phaseState={"Kanto:G1":{flowState:"endGym"}};
  assert.equal(effects.playerHasEmbargo(state,"b"),false);
});
test("Safeguard prevents Embargo without changing inventory or money", () => {
  const state={series:"Kanto",gym:1,players:[{id:"a",balance:100,inventory:[]}],lingeringStatuses:[]};
  effects.resolveSafeguard(state,{sourceEffectId:"guard",targetPlayerId:"a"});
  const players=structuredClone(state.players);
  assert.equal(effects.resolveEmbargo(state,{sourceEffectId:"embargo",targetPlayerId:"a"}).result,"noEffect");
  assert.equal(effects.playerHasEmbargo(state,"a"),false);
  assert.deepEqual(state.players,players);
});

test("saved exact-player Embargo uses current rules without obsolete payload flags", () => {
  const state = { series: "Kanto", gym: 1, players: [{ id: "a" }], lingeringStatuses: [
    { id: "legacy", type: "embargo", targetPlayerId: "a", series: "Kanto", gym: 1, status: "active", payload: { tokensRemaining: 1 } }
  ] };
  assert.equal(effects.playerHasEmbargo(state, "a"), true);
  assert.equal(effects.playerHasEmbargo(state, "b"), false);
  state.gym = 2; assert.equal(effects.playerHasEmbargo(state, "a"), false);
});
