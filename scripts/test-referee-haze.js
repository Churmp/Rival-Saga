"use strict";
const nodeTest = require("node:test"), assert = require("node:assert/strict");
const { undeclaredFixture, passAll } = require("./referee-response-fixture.js");
const root = require("../referee-resolution-command.js"), effects = require("../token-control-effects.js");
for (const [tokenId, tokenName, statusType, catalogId] of [["haze-curse","Haze","curse-haze","haze"]]) {
const test = (name, fn) => nodeTest(`${tokenName}: ${name.replace(/B4.1 /g, "").replace(/Haze/g, "Curse")}`, fn);
function fixture(t) {
  const game = undeclaredFixture(), event = game.state.interactionEvents[0], spent = game.state.tokenConsumptions[0];
  Object.assign(event.payload, { tokenId: tokenId, tokenName: tokenName, targetPokemonId: "abra", targetPlayerId: "b", speciesName: "Gible", selectedRosterInstanceIds: ["abra"] });
  Object.assign(spent, { tokenDefinitionId: tokenId, tokenName: tokenName });
  Object.assign(spent.inventoryItem, { tokenDefinitionId: tokenId, name: tokenName });
  game.state.pokemonRecords = [
    { id: "abra", name: "Gible", trainerId: "b", status: "Active", rosterType: "Active" },
    { id: "copy", name: "Gible", trainerId: "a", status: "Active", rosterType: "Active" },
    { id: "other", name: "Pikachu", trainerId: "c", status: "Active", rosterType: "Active" }
  ];
  return game;
}
function resolve(game) {
  game = passAll(game);
  return root.apply(game, { requestId: "toxic", activityId: game.state.interactionEvents[0].id, promptId: `event:${game.state.interactionEvents[0].id}`, playerId: "a", expectedVersion: game.version });
}
function nature(state, pokemonId) {
  const pokemon = state.pokemonRecords.find(record => record.id === pokemonId);
  return effects.activeStatuses(state, {series:state.series,gym:state.gym,phase:"action"}, s=>s.type==="curse-haze" && effects.statusAffectsPokemon(s,pokemon)).length ? "" : "Adamant";
}
test('Unshaken excludes only the opposing Blackbelt copy, preserving Substitute and exact undo',t=>{
 const game=fixture(t),p=game.state.players.find(p=>p.id==='b');
 Object.assign(p,{trainerClass:'Blackbelt',trainerClassInstanceId:'blackbelt'});
 game.state.classStateByPlayerId={b:{className:'Blackbelt',instanceId:'blackbelt'}};
 effects.resolveSubstitutePlacement(game.state,{targetPokemonId:'abra'},{series:'Kanto',gym:1,makeId:()=> 'sub'});
 const result=resolve(game);assert.equal(result.ok,true,result.error);
 const saved=JSON.parse(JSON.stringify(result.game));
 assert.equal(nature(saved.state,'abra'),'Adamant');assert.equal(nature(saved.state,'copy'),'');
 assert.equal(saved.state.lingeringStatuses.find(s=>s.id==='sub').status,'active');
 const undo=require('../referee-resolution-undo'),d=saved.undoFoundation.decisions.at(-1);assert.equal(undo.reason(saved,d),'');undo.reverse(saved,d);
 assert.deepEqual(saved.state.pokemonRecords,game.state.pokemonRecords);
 assert.equal(saved.state.lingeringStatuses.some(s=>s.type==='curse-haze'),false);
});

test("B4.1 Haze enforces species-wide buff suppression without inventory mutation and supports serialized undo", t => {
  const game = fixture(t), inventories = structuredClone(game.state.players.map(player => player.inventory));
  const result = resolve(game); assert.equal(result.ok, true, result.error);
  const saved = JSON.parse(JSON.stringify(result.game));
  assert.equal(nature(saved.state, "abra"), ""); assert.equal(nature(saved.state, "copy"), "");
  assert.equal(nature(saved.state, "other"), "Adamant");
  assert.deepEqual(saved.state.players.map(player => player.inventory), inventories);
  const decision = saved.undoFoundation.decisions.at(-1), undo = require("../referee-resolution-undo.js");
  assert.equal(undo.reason(saved, decision), ""); undo.reverse(saved, decision);
  assert.equal(nature(saved.state, "abra"), "Adamant");
});
test("B4.1 Haze consumes only the protected copy's Substitute", t => {
  const game = fixture(t);
  effects.resolveSubstitutePlacement(game.state, { targetPokemonId: "abra", targetPokemonIds:["abra"] }, { series: "Kanto", gym: 1, makeId: () => "shield" });
  const result = resolve(game); assert.equal(result.ok, true, result.error);
  assert.equal(nature(result.game.state, "abra"), "Adamant"); assert.equal(nature(result.game.state, "copy"), "");
  assert.equal(result.game.state.lingeringStatuses.find(status => status.id === "shield").status, "consumed");
});
test("B4.1 server lifecycle expires Haze at its matching phase once and restores buff availability", t => {
  const result = resolve(fixture(t)); assert.equal(result.ok, true, result.error);
  const state = JSON.parse(JSON.stringify(result.game.state)), lifecycle = require("../referee-lifecycle.js");
  state.gym = 3; state.phaseState["Kanto:G3"] = { currentPhase: "gymStart" };
  assert.equal(lifecycle.settle(state, "before").statuses.length, 0);
  state.phaseState["Kanto:G3"].currentPhase = "action";
  const expired = lifecycle.settle(state, "boundary");
  assert.equal(expired.statuses.length, 1); assert.equal(expired.statuses[0].after.status, "expired");
  assert.equal(nature(state, "abra"), "Adamant");
  assert.equal(lifecycle.settle(state, "retry").statuses.length, 0);
});

function response(game, tokenId, targetPokemonId = "") {
  game.state.players[1].inventory.push({ id: "response", name: tokenId[0].toUpperCase() + tokenId.slice(1), type: "TOKEN", tokenDefinitionId: tokenId });
  const declared = require("../referee-response-command.js").apply(game, { requestId: "respond", activityId: "root", promptId: "event:root", playerId: "b", inventoryRecordId: "response", expectedVersion: game.version });
  assert.equal(declared.ok, true, declared.error);
  const ready = passAll(JSON.parse(JSON.stringify(declared.game)));
  const result = require("../referee-response-resolution.js").apply(ready, { requestId: "response-resolve", activityId: "root", promptId: declared.response.promptStepId, playerId: "b", targetPokemonId, expectedVersion: ready.version });
  assert.equal(result.ok, true, result.error);
  return result.game;
}
test("Immunity negates the whole species Curse", t => {
  const game = response(fixture(t), "immunity");
  assert.equal(game.state.interactionEvents[0].resolution, "negated");
  assert.equal(nature(game.state, "abra"), "Adamant");
  assert.equal(nature(game.state, "copy"), "Adamant");
});
test("Haze Smokescreen redirects the species as well as its exact anchor", t => {
  t.mock.method(require("node:crypto"), "randomInt", () => 0);
  let game = fixture(t); game.state.pokemonRecords.push({ id: "redirect", name: "Pikachu", trainerId: "a", status: "Active", rosterType: "Active" });
  game = response(game, "smokescreen", "redirect");
  assert.equal(game.state.interactionEvents[0].payload.speciesName, "Pikachu");
  const result = resolve(game); assert.equal(result.ok, true, result.error);
  assert.equal(nature(result.game.state, "abra"), "Adamant");
  assert.equal(nature(result.game.state, "other"), "");
  assert.equal(nature(result.game.state, "redirect"), "");
});
test("Haze Teleport retains the anchor and resolves once after return", t => {
  let game = response(fixture(t), "teleport");
  assert.equal(game.state.interactionEvents[0].resolution, "delayed");
  game.state.gym = 2; game.state.phaseState["Kanto:G2"] = { currentPhase: "action" };
  const patch = require("../referee-lifecycle.js").settle(game.state, "boundary");
  require("../referee-teleport.js").settle(game, patch, "return");
  const result = resolve(game); assert.equal(result.ok, true, result.error);
  assert.equal(nature(result.game.state, "abra"), "");
  assert.equal(result.game.state.tokenConsumptions.length, 2);
  const saved = JSON.parse(JSON.stringify(result.game));
  assert.equal(root.apply(saved, { requestId: "toxic", activityId: game.state.interactionEvents[0].id, promptId: `event:${game.state.interactionEvents[0].id}`, playerId: "a", expectedVersion: game.version }).duplicate, true);
});
test("Haze legacy expiry and declaration identity reject ambiguous or unavailable anchors", t => {
  const game = fixture(t), legality = require("../token-declaration-legality.js"), definition = require("../token-effect-contract.js").definitionFor(tokenId);
  const activity = game.state.interactionEvents[0];activity.payload.declaringPlayerId = "a";
  for (const mutate of [s => s.pokemonRecords.push({...s.pokemonRecords[0]}), s => s.pokemonRecords[0].status = "Released", s => s.pokemonRecords[0].rosterType = "Legacy"]) {
    const state = structuredClone(game.state); mutate(state);
    assert.equal(legality.validate(state, activity, definition, { targetPokemonId: "abra" }).ok, false);
  }
  const result = resolve(game);assert.equal(result.ok,true,result.error);
  const state = result.game.state;state.lingeringStatuses[0].id = "legacy-toxic";
  state.gym = 3;state.phaseState["Kanto:G3"] = {currentPhase:"action"};
  assert.equal(require("../referee-lifecycle.js").settle(state,"legacy-expiry").statuses.length,1);
});


test("Haze Counterspell restores only the exact spent Token on cooldown while Immunity remains", t => {
  let game = fixture(t);
  game.state.players[0].inventory.push({id:"counter-a",name:"Counterspell",type:"TOKEN",tokenDefinitionId:"counterspell"});
  const declare = require("../referee-response-command.js"), responses = require("../referee-response-resolution.js"), priority = require("../referee-priority.js");
  let result = declare.apply(game,{requestId:"immune",activityId:"root",promptId:"event:root",playerId:"b",inventoryRecordId:"item-immunity",expectedVersion:game.version});
  assert.equal(result.ok,true,result.error);game=result.game;
  result=declare.apply(game,{requestId:"counter",activityId:"root",promptId:result.response.promptStepId,playerId:"a",inventoryRecordId:"counter-a",expectedVersion:game.version});
  assert.equal(result.ok,true,result.error);game=passAll(result.game);
  for(let i=0;i<2;i++) {
    const step=priority.currentInteractionPromptStep(game.state.interactionEvents[0]);
    result=responses.apply(game,{requestId:`counter-resolve-${i}`,activityId:"root",promptId:step.id,playerId:step.actorPlayerId,expectedVersion:game.version});
    assert.equal(result.ok,true,result.error);game=result.game;if(game.state.interactionEvents[0].status === "open") game=passAll(game);
  }
  assert.equal(nature(game.state,"abra"),"Adamant");
  const restored=game.state.players[0].inventory.find(i=>i.id==="item-root");assert.ok(restored);assert.equal(restored.tokenRuntimeState.kind,"cooldown");
});
test("Haze Curse Immunity precedes Substitute; wrong-seat resolution and status forgery reject", t => {
  let game=fixture(t);effects.resolveSubstitutePlacement(game.state,{targetPokemonId:"abra"},{series:"Kanto",gym:1,makeId:()=>"shield"});
  game.state.lingeringStatuses.push({id:"immune",type:"curse-immunity",status:"active",series:"Kanto",gym:1,targetPokemonId:"abra",applicationScope:"rosterInstance",payload:{curseImmune:true}});
  game=passAll(game);const before=structuredClone(game);
  assert.equal(root.apply(game,{requestId:"wrong",activityId:"root",promptId:"event:root",playerId:"b",expectedVersion:game.version}).status,403);assert.deepEqual(game,before);
  const result=resolve(game);assert.equal(result.ok,true,result.error);
  assert.equal(nature(result.game.state,"abra"),"Adamant");assert.equal(nature(result.game.state,"copy"),"");
  assert.equal(result.game.state.lingeringStatuses.find(s=>s.id==="shield").status,"active");
  const forged=structuredClone(result.game.state);forged.lingeringStatuses.find(s=>s.type===statusType).status="expired";
  assert.ok(require("../referee-save-guard.js").snapshotConflict(result.game,forged));
});
test("Haze is available to Taunt in Control timing and unavailable after Team Lock", t => {
  const game=fixture(t);game.state.interactionEvents=[];
  game.state.players[0].inventory.push({id:"toxic-owned",name:tokenName,type:"TOKEN",tokenDefinitionId:catalogId});
  const available=()=>require("../taunt-runtime.js").available(game.state,"a","toxic-owned",{game});
  assert.equal(available().ok,true,available().reason);
  game.state.phaseState["Kanto:G1"]={currentPhase:"battle",battlePhase:{substep:"teamLock"}};
  assert.equal(available().ok,false);
});

}



nodeTest('Haze suppresses both selected species, preserves development and Badge reductions, and keeps operation snapshots private',()=>{
 const game=undeclaredFixture(),event=game.state.interactionEvents[0],spent=game.state.tokenConsumptions[0];
 Object.assign(event.payload,{tokenId:'haze-curse',tokenName:'Haze',targetPokemonId:'one',selectedRosterInstanceIds:['one','two']});
 Object.assign(spent,{tokenDefinitionId:'haze-curse',tokenName:'Haze'});Object.assign(spent.inventoryItem,{tokenDefinitionId:'haze-curse',name:'Haze'});
 game.state.pokemonRecords=[['one','Gible','b'],['copy','Gible','a'],['two','Pikachu','c']].map(([id,name,trainerId])=>({id,name,trainerId,status:'Active',rosterType:'Active',effectBuffs:[{id:id+'-level',type:'levelBonus',amount:3,status:'active'},{id:id+'-badge',type:'badgeReduction',amount:1,status:'active'}]}));
 const before=structuredClone(game.state.pokemonRecords);const ready=passAll(game),result=root.apply(ready,{requestId:'multi',activityId:'root',promptId:'event:root',playerId:'a',expectedVersion:ready.version});assert.equal(result.ok,true,result.error);
 assert.deepEqual(result.game.state.pokemonRecords,before);assert.equal(result.resolution.statusIds.length,2);assert.equal(result.resolution.operation.undoData,undefined);
 const context=require('../server-team-rules.js').createValidationContext(result.game.state,Date.now());
 for(const p of result.game.state.pokemonRecords){const rules=context.teambuilderRuleContextForPokemon(p);assert.equal(rules.buffsNegated,true);assert.equal(rules.levelBonuses.length,0);assert.equal(rules.effectBuffs[0].type,'badgeReduction');}
});
nodeTest('Haze Sabotage repairs only invalid affected private sets and updates suppressed levels',()=>{
 const state={series:'Kanto',gym:1,players:[{id:'a',badgePoints:0}],pokemonRecords:[{id:'one',name:'Gible',trainerId:'a',status:'Active',rosterType:'Active',effectBuffs:[{id:'ev',type:'evCapBonus',amount:252,status:'active'},{id:'level',type:'levelBonus',amount:3,status:'active'}]}],lingeringStatuses:[],phaseState:{'Kanto:G1':{currentPhase:'battle',battlePhase:{substep:'sabotage'}}},teambuilder:{activeBuildByPlayerId:{a:'draft'},buildsByPlayerId:{a:[{id:'draft',playerId:'a',series:'Kanto',gym:1,slots:[{pokemonRecordId:'one',moves:['Tackle'],ability:'Sand Veil',evs:{hp:252,atk:252,spe:252},ivs:{atk:31},assignedBadgePoints:0}]}]}},battleTeams:{'Kanto:G1':{a:{locked:true,lockedSlots:[{pokemonRecordId:'one',setSnapshot:{moves:['Tackle'],ability:'Sand Veil',level:103,evs:{hp:252,atk:252,spe:252},ivs:{atk:31}}}]}}}};
 const buffs=structuredClone(state.pokemonRecords[0].effectBuffs),result=effects.resolveHazeCurse(state,{sourceEffectId:'haze',targetPokemonIds:['one']},{phase:'sabotage'});
 require('../referee-haze-repair.js').open(state,{id:'haze'},result.statusIds,'2026-11-16T12:00:00Z');
 assert.equal(state.battleTeams['Kanto:G1'].a.lockedSlots[0].setSnapshot.level,100);assert.deepEqual(state.pokemonRecords[0].effectBuffs,buffs);
 const window=state.phaseState['Kanto:G1'].battlePhase.revisionWindows?.[0];assert.ok(window,'Invalid EV investment opens owner revision');assert.equal(window.allowedScope.badgeAssignments,false);assert.equal(window.allowedScope.teamMembership,false);
 const build=state.teambuilder.buildsByPlayerId.a[0],game={id:'haze-private',version:1,members:[{userId:'host',role:'owner'}],state};state.players[0].siteUserId='alice';
 build.slots[0].evs={hp:252,atk:252,spe:4};
 const command={command:'confirm-revision',playerId:'a',buildId:'draft',gymId:'Kanto:G1',windowId:window.id,requestId:'repair',expectedVersion:1};
 const commands=require('../player-team-commands.js');assert.equal(commands.execute(game,'host',command,'2026-11-16T12:00:01Z').status,403);
 const done=commands.execute(game,'alice',command,'2026-11-16T12:00:01Z');assert.equal(done.ok,true,done.error);assert.equal(done.game.state.phaseState['Kanto:G1'].battlePhase.revisionWindows[0].status,'confirmed');assert.equal(commands.execute(done.game,'alice',command,'later').duplicate,true);
});
