"use strict";
const nodeTest = require("node:test"), assert = require("node:assert/strict");
const { undeclaredFixture, passAll } = require("./referee-response-fixture.js");
const root = require("../referee-resolution-command.js"), effects = require("../token-control-effects.js");
for (const [tokenId, tokenName, statusType, catalogId] of [["devolve-token","Devolve","curse-devolve","devolve-token"]]) {
const test = (name, fn) => nodeTest(`${tokenName}: ${name.replace(/B4.1 /g, "").replace(/Devolve/g, "Curse")}`, fn);
function fixture(t) {
  const game = undeclaredFixture(), event = game.state.interactionEvents[0], spent = game.state.tokenConsumptions[0];
  Object.assign(event.payload, { tokenId: tokenId, tokenName: tokenName, targetPokemonId: "abra", targetPlayerId: "b", speciesName: "Gabite", selectedRosterInstanceIds: ["abra"] });
  Object.assign(spent, { tokenDefinitionId: tokenId, tokenName: tokenName });
  Object.assign(spent.inventoryItem, { tokenDefinitionId: tokenId, name: tokenName });
  game.state.pokemonRecords = [
    { id: "abra", name: "Gabite", trainerId: "b", status: "Active", rosterType: "Active" },
    { id: "copy", name: "Gabite", trainerId: "a", status: "Active", rosterType: "Active" },
    { id: "other", name: "Garchomp", trainerId: "c", status: "Active", rosterType: "Active" }
  ];
  return game;
}
function resolve(game) {
  game = passAll(game);
  return root.apply(game, { requestId: "toxic", activityId: game.state.interactionEvents[0].id, promptId: `event:${game.state.interactionEvents[0].id}`, playerId: "a", expectedVersion: game.version });
}
function nature(state, pokemonId) {
  return state.pokemonRecords.find(p=>p.id===pokemonId).temporarySpeciesOverlay?.status === 'active' ? '' : 'Adamant';
}

test("B4.1 Devolve enforces species-wide temporary direct-stage overlays without inventory mutation and supports serialized undo", t => {
  const game = fixture(t), inventories = structuredClone(game.state.players.map(player => player.inventory));
  const result = resolve(game); assert.equal(result.ok, true, result.error);
  const saved = JSON.parse(JSON.stringify(result.game));
  assert.equal(saved.state.pokemonRecords[0].temporarySpeciesOverlay.speciesName,"Gible");
  assert.equal(saved.state.pokemonRecords[0].name,"Gabite");
  assert.equal(nature(saved.state, "abra"), ""); assert.equal(nature(saved.state, "copy"), "");
  assert.equal(nature(saved.state, "other"), "Adamant");
  assert.deepEqual(saved.state.players.map(player => player.inventory), inventories);
  const decision = saved.undoFoundation.decisions.at(-1), undo = require("../referee-resolution-undo.js");
  assert.equal(undo.reason(saved, decision), ""); undo.reverse(saved, decision);
  assert.equal(nature(saved.state, "abra"), "Adamant");
});
test("Dirty Tricks devolves both species one stage and reverses both after reload", t=>{
  const game=fixture(t),s=game.state,e=s.interactionEvents[0];
  Object.assign(e.payload,{dirtyTricks:true,targetPokemonIds:['abra','other'],selectedSpeciesNames:['Gabite','Garchomp']});
  effects.resolveSubstitutePlacement(s,{targetPokemonId:'abra'},{series:'Kanto',gym:1,makeId:()=>'shield'});
  const result=resolve(game);assert.ok(result.ok,result.error);
  const saved=JSON.parse(JSON.stringify(result.game));
  assert.deepEqual(saved.state.pokemonRecords.map(p=>p.temporarySpeciesOverlay?.speciesName),[undefined,'Gible','Gabite']);
  assert.equal(saved.state.lingeringStatuses.filter(r=>r.type==='curse-devolve').length,2);
  const undo=require('../referee-resolution-undo'),decision=saved.undoFoundation.decisions.at(-1);
  assert.equal(undo.reason(saved,decision),'');undo.reverse(saved,decision);
  assert.deepEqual(saved.state.pokemonRecords,s.pokemonRecords);
  assert.deepEqual(saved.state.lingeringStatuses,s.lingeringStatuses);
});
test("B4.1 Devolve consumes only the protected copy's Substitute", t => {
  const game = fixture(t);
  effects.resolveSubstitutePlacement(game.state, { targetPokemonId: "abra", targetPokemonIds:["abra"] }, { series: "Kanto", gym: 1, makeId: () => "shield" });
  const result = resolve(game); assert.equal(result.ok, true, result.error);
  assert.equal(nature(result.game.state, "abra"), "Adamant"); assert.equal(nature(result.game.state, "copy"), "");
  assert.equal(result.game.state.lingeringStatuses.find(status => status.id === "shield").status, "consumed");
});
test("B4.1 server lifecycle expires Devolve at its matching phase once and restores original species", t => {
  const result = resolve(fixture(t)); assert.equal(result.ok, true, result.error);
  const state = JSON.parse(JSON.stringify(result.game.state)), lifecycle = require("../referee-lifecycle.js");
  state.gym = 2; state.phaseState["Kanto:G2"] = { currentPhase: "gymStart" };
  assert.equal(lifecycle.settle(state, "before").statuses.length, 0);
  state.phaseState["Kanto:G2"].currentPhase = "action";
  const expired = lifecycle.settle(state, "boundary");
  assert.equal(expired.statuses.length, 1); assert.equal(expired.statuses[0].after.status, "expired");
  assert.equal(nature(state, "abra"), "Adamant");
  assert.equal(lifecycle.settle(state, "retry").statuses.length, 0);
});

test("Action entry restores all due copies before responses, without a save or inventory clock", t => {
  const result = resolve(fixture(t));
  assert.ok(result.ok, result.error);
  const original = JSON.parse(JSON.stringify(result.game.state)), lifecycle = require("../referee-lifecycle");
  for (const p of original.players) p.inventory = [];
  const next = { ...original, log: [...original.log], gym: 2 };
  lifecycle.actionEntry(next, "entry");
  for (const id of ["abra", "copy"]) {
    assert.equal(nature(original, id), "");
    assert.equal(nature(next, id), "Adamant");
  }
  assert.equal(original.lingeringStatuses.find(s => s.type === statusType).status, "active");
  assert.equal(next.lingeringStatuses.find(s => s.type === statusType).expiredAtPhase, "action");
  const saved = structuredClone(next);
  lifecycle.actionEntry(saved, "retry");
  assert.deepEqual(saved, next);
  assert.equal(saved.log.filter(row => row.type === "token-lifecycle").length, 1);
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
test("Devolve Smokescreen redirects the species as well as its exact anchor", t => {
  t.mock.method(require("node:crypto"), "randomInt", () => 0);
  let game = fixture(t); game.state.pokemonRecords.push({ id: "redirect", name: "Garchomp", trainerId: "a", status: "Active", rosterType: "Active" });
  game = response(game, "smokescreen", "redirect");
  assert.equal(game.state.interactionEvents[0].payload.speciesName, "Garchomp");
  const result = resolve(game); assert.equal(result.ok, true, result.error);
  assert.equal(nature(result.game.state, "abra"), "Adamant");
  assert.equal(nature(result.game.state, "other"), "");
  assert.equal(nature(result.game.state, "redirect"), "");
});
test("Devolve Teleport retains the anchor and resolves once after return", t => {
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
test("Devolve legacy expiry and declaration identity reject ambiguous or unavailable anchors", t => {
  const game = fixture(t), legality = require("../token-declaration-legality.js"), definition = require("../token-effect-contract.js").definitionFor(tokenId);
  const activity = game.state.interactionEvents[0];activity.payload.declaringPlayerId = "a";
  for (const mutate of [s => s.pokemonRecords.push({...s.pokemonRecords[0]}), s => s.pokemonRecords[0].status = "Released", s => s.pokemonRecords[0].rosterType = "Legacy"]) {
    const state = structuredClone(game.state); mutate(state);
    assert.equal(legality.validate(state, activity, definition, { targetPokemonId: "abra" }).ok, false);
  }
  const result = resolve(game);assert.equal(result.ok,true,result.error);
  const state = result.game.state;state.lingeringStatuses[0].id = "legacy-toxic";state.pokemonRecords.forEach(p=>{if(p.temporarySpeciesOverlay)p.temporarySpeciesOverlay.sourceStatusId="legacy-toxic"});
  state.gym = 2;state.phaseState["Kanto:G2"] = {currentPhase:"action"};
  assert.equal(require("../referee-lifecycle.js").settle(state,"legacy-expiry").statuses.length,1);
});


test("Devolve Counterspell restores only the exact spent Token on cooldown while Immunity remains", t => {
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
test("Devolve Curse Immunity precedes Substitute; wrong-seat resolution and status forgery reject", t => {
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
test("Devolve is available to Taunt in Control timing and unavailable after Team Lock", t => {
  const game=fixture(t);game.state.interactionEvents=[];
  game.state.players[0].inventory.push({id:"toxic-owned",name:tokenName,type:"TOKEN",tokenDefinitionId:catalogId});
  const available=()=>require("../taunt-runtime.js").available(game.state,"a","toxic-owned",{game});
  assert.equal(available().ok,true,available().reason);
  game.state.phaseState["Kanto:G1"]={currentPhase:"battle",battlePhase:{substep:"teamLock"}};
  assert.equal(available().ok,false);
});

}



nodeTest('Devolve Sabotage owner repair preserves identity, development and frozen team scope',()=>{
 const state={series:'Kanto',gym:1,players:[{id:'a',badgePoints:0}],pokemonRecords:[{id:'one',name:'Gabite',trainerId:'a',status:'Active',rosterType:'Active',effectBuffs:[{id:'ev',type:'evCapBonus',amount:252,status:'active'},{id:'level',type:'levelBonus',amount:3,status:'active'}]}],lingeringStatuses:[],phaseState:{'Kanto:G1':{currentPhase:'battle',battlePhase:{substep:'sabotage'}}},teambuilder:{activeBuildByPlayerId:{a:'draft'},buildsByPlayerId:{a:[{id:'draft',playerId:'a',series:'Kanto',gym:1,slots:[{pokemonRecordId:'one',moves:['Tackle'],ability:'Sand Veil',evs:{hp:252,atk:252,spe:252},ivs:{atk:31},assignedBadgePoints:0}]}]}},battleTeams:{'Kanto:G1':{a:{locked:true,lockedSlots:[{pokemonRecordId:'one',setSnapshot:{moves:['Tackle'],ability:'Sand Veil',level:103,evs:{hp:252,atk:252,spe:252},ivs:{atk:31}}}]}}}};
 const buffs=structuredClone(state.pokemonRecords[0].effectBuffs),result=effects.resolveDevolveCurse(state,{sourceEffectId:'devolve',targetPokemonId:'one'},{phase:'sabotage',preEvolutionFor:require('../devolve-authority.js').preEvolutionFor});
 require('../referee-devolve-repair.js').open(state,{id:'devolve'},result.statusIds,'2026-11-16T12:00:00Z');
 assert.deepEqual(state.pokemonRecords[0].effectBuffs,buffs);
 const window=state.phaseState['Kanto:G1'].battlePhase.revisionWindows?.[0];assert.ok(window,'Temporary species change opens owner revision');assert.equal(window.allowedScope.badgeAssignments,false);assert.equal(window.allowedScope.teamMembership,false);
 const build=state.teambuilder.buildsByPlayerId.a[0],game={id:'devolve-private',version:1,members:[{userId:'host',role:'owner'}],state};state.players[0].siteUserId='alice';
 build.slots[0].evs={hp:252,atk:252,spe:4};build.slots[0].selectedBattleSpecies='Gible';
 const command={command:'confirm-revision',playerId:'a',buildId:'draft',gymId:'Kanto:G1',windowId:window.id,requestId:'repair',expectedVersion:1};
 const commands=require('../player-team-commands.js');assert.equal(commands.execute(game,'host',command,'2026-11-16T12:00:01Z').status,403);
 build.slots[0].selectedBattleSpecies='Gabite';assert.equal(commands.execute(game,'alice',command,'2026-11-16T12:00:01Z').ok,false,'Cannot evolve out of Devolve');
 build.slots[0].selectedBattleSpecies='Gible';
 const done=commands.execute(game,'alice',command,'2026-11-16T12:00:01Z');assert.equal(done.ok,true,done.error);assert.equal(done.game.state.phaseState['Kanto:G1'].battlePhase.revisionWindows[0].status,'confirmed');assert.equal(commands.execute(done.game,'alice',command,'later').duplicate,true);
});

nodeTest('Devolve direct parent rejects unevolved or unknown species without guessing a branch',()=>{
 const parent=require('../devolve-authority.js').preEvolutionFor;
 assert.equal(parent('Gible').ok,false);assert.equal(parent('Missing Species').ok,false);
 assert.equal(parent('Sylveon').speciesName,'Eevee');assert.equal(parent('Garchomp').speciesName,'Gabite');
});

nodeTest('Devolve legacy restoration merges once and rejects concurrent overlay changes',()=>{
 const lifecycle=require('../referee-lifecycle.js');
 const state={series:'Kanto',gym:2,phaseState:{'Kanto:G2':{currentPhase:'action'}},players:[],pokemonRecords:[{id:'p',name:'Gabite',temporarySpeciesOverlay:{status:'active',speciesName:'Gible',sourceStatusId:'old'}}],lingeringStatuses:[{id:'old',type:'curse-devolve',status:'expired',payload:{restorationSnapshots:[{rosterInstanceId:'p',originalTemporarySpeciesOverlay:null}]}}]};
 const destination=structuredClone(state),patch=lifecycle.settle(state,'now');
 assert.equal(patch.overlays.length,1);assert.equal(lifecycle.merge(destination,patch),true);assert.equal(lifecycle.merge(destination,patch),true);
 assert.equal(destination.pokemonRecords[0].temporarySpeciesOverlay,null);
 destination.pokemonRecords[0].temporarySpeciesOverlay={status:'active',sourceStatusId:'different'};
 assert.equal(lifecycle.merge(destination,patch),false);
});

nodeTest('Ending a later Devolve never restores an already expired earlier overlay',()=>{
 const pokemon={id:'p',name:'Gabite',temporarySpeciesOverlay:{status:'active',sourceStatusId:'later',speciesName:'Gible'}};
 const state={pokemonRecords:[pokemon],lingeringStatuses:[
  {id:'earlier',type:'curse-devolve',status:'expired',payload:{restorationSnapshots:[{rosterInstanceId:'p',originalTemporarySpeciesOverlay:null}]}},
  {id:'later',type:'curse-devolve',status:'expired',payload:{restorationSnapshots:[{rosterInstanceId:'p',originalTemporarySpeciesOverlay:{status:'active',sourceStatusId:'earlier',speciesName:'Gible'}}]}}
 ]};
 effects.restoreExpiredDevolveOverlays(state);assert.equal(pokemon.temporarySpeciesOverlay,null);
});
