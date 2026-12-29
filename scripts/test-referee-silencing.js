"use strict";
const nodeTest = require("node:test"), assert = require("node:assert/strict");
const { undeclaredFixture, passAll } = require("./referee-response-fixture.js");
const root = require("../referee-resolution-command.js"), effects = require("../token-control-effects.js");
for (const [tokenId, tokenName, statusType, catalogId] of [["silencing-curse","Silencing","curse-silencing","silencing"]]) {
const test = (name, fn) => nodeTest(`${tokenName}: ${name.replace(/B4.1 /g, "").replace(/Silencing/g, "Curse")}`, fn);
function fixture(t) {
  const game = undeclaredFixture(), event = game.state.interactionEvents[0], spent = game.state.tokenConsumptions[0];
  Object.assign(event.payload, { tokenId: tokenId, tokenName: tokenName, targetPokemonId: "abra", targetPlayerId: "b", speciesName: "Gible" });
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
function moveCount(state, pokemonId) {
  const pokemon = state.pokemonRecords.find(record => record.id === pokemonId);
  return require("../server-team-rules.js").createValidationContext(state, Date.now()).teambuilderEffectiveSlot({ pokemonRecordId: pokemonId, moves: ["Tackle","Growl","Tail Whip","Protect"] }, pokemon).moves.filter(Boolean).length;
}
test("B4.1 Silencing enforces species-wide two-move limit without inventory mutation and supports serialized undo", t => {
  const game = fixture(t), inventories = structuredClone(game.state.players.map(player => player.inventory));
  const result = resolve(game); assert.equal(result.ok, true, result.error);
  const saved = JSON.parse(JSON.stringify(result.game));
  assert.equal(moveCount(saved.state, "abra"), 2); assert.equal(moveCount(saved.state, "copy"), 2);
  assert.equal(moveCount(saved.state, "other"), 4);
  assert.deepEqual(saved.state.players.map(player => player.inventory), inventories);
  const decision = saved.undoFoundation.decisions.at(-1), undo = require("../referee-resolution-undo.js");
  assert.equal(undo.reason(saved, decision), ""); undo.reverse(saved, decision);
  assert.equal(moveCount(saved.state, "abra"), 4);
});
test("Dirty Tricks and Trash Talk respect Substitute on the second species and undo both species together", t => {
  const game = fixture(t);
  game.state.pokemonRecords.push({ id: "other-copy", name: "Pikachu", trainerId: "b", status: "Active", rosterType: "Active" });
  Object.assign(game.state.interactionEvents[0].payload, {
    dirtyTricks: true, trashTalk: true, targetPokemonIds: ["abra", "other"],
    selectedRosterInstanceIds: ["abra", "other"], selectedSpeciesNames: ["Gible", "Pikachu"]
  });
  effects.resolveSubstitutePlacement(game.state, { targetPokemonId: "other" }, { series: "Kanto", gym: 1, makeId: () => "shield" });
  const result = resolve(game);
  assert.equal(result.ok, true, result.error);
  const saved = JSON.parse(JSON.stringify(result.game));
  const shield = () => saved.state.lingeringStatuses.find(row => row.id === "shield");
  assert.equal(shield().status, "consumed");
  assert.equal(saved.state.lingeringStatuses.filter(row => row.type === statusType && row.duration === "Until Removed").length, 2);
  for (const id of ["abra", "copy", "other-copy"]) assert.equal(moveCount(saved.state, id), 2);
  assert.equal(moveCount(saved.state, "other"), 4);
  const decision = saved.undoFoundation.decisions.at(-1), undo = require("../referee-resolution-undo.js");
  assert.equal(undo.reason(saved, decision), "");
  undo.reverse(saved, decision);
  assert.equal(shield().status, "active");
  for (const pokemon of saved.state.pokemonRecords) assert.equal(moveCount(saved.state, pokemon.id), 4);
});
test("B4.1 Silencing consumes only the protected copy's Substitute", t => {
  const game = fixture(t);
  effects.resolveSubstitutePlacement(game.state, { targetPokemonId: "abra" }, { series: "Kanto", gym: 1, makeId: () => "shield" });
  const result = resolve(game); assert.equal(result.ok, true, result.error);
  assert.equal(moveCount(result.game.state, "abra"), 4); assert.equal(moveCount(result.game.state, "copy"), 2);
  assert.equal(result.game.state.lingeringStatuses.find(status => status.id === "shield").status, "consumed");
});
test("B4.1 server lifecycle expires Silencing at its matching phase once and restores move capacity", t => {
  const result = resolve(fixture(t)); assert.equal(result.ok, true, result.error);
  const state = JSON.parse(JSON.stringify(result.game.state)), lifecycle = require("../referee-lifecycle.js");
  state.gym = 3; state.phaseState["Kanto:G3"] = { currentPhase: "gymStart" };
  assert.equal(lifecycle.settle(state, "before").statuses.length, 0);
  state.phaseState["Kanto:G3"].currentPhase = "action";
  const expired = lifecycle.settle(state, "boundary");
  assert.equal(expired.statuses.length, 1); assert.equal(expired.statuses[0].after.status, "expired");
  assert.equal(moveCount(state, "abra"), 4);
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
  assert.equal(moveCount(game.state, "abra"), 4);
  assert.equal(moveCount(game.state, "copy"), 4);
});
test("Silencing Smokescreen redirects the species as well as its exact anchor", t => {
  t.mock.method(require("node:crypto"), "randomInt", () => 0);
  let game = fixture(t); game.state.pokemonRecords.push({ id: "redirect", name: "Pikachu", trainerId: "a", status: "Active", rosterType: "Active" });
  game = response(game, "smokescreen", "redirect");
  assert.equal(game.state.interactionEvents[0].payload.speciesName, "Pikachu");
  const result = resolve(game); assert.equal(result.ok, true, result.error);
  assert.equal(moveCount(result.game.state, "abra"), 4);
  assert.equal(moveCount(result.game.state, "other"), 2);
  assert.equal(moveCount(result.game.state, "redirect"), 2);
});
test("Silencing Teleport retains the anchor and resolves once after return", t => {
  let game = response(fixture(t), "teleport");
  assert.equal(game.state.interactionEvents[0].resolution, "delayed");
  game.state.gym = 2; game.state.phaseState["Kanto:G2"] = { currentPhase: "action" };
  const patch = require("../referee-lifecycle.js").settle(game.state, "boundary");
  require("../referee-teleport.js").settle(game, patch, "return");
  const result = resolve(game); assert.equal(result.ok, true, result.error);
  assert.equal(moveCount(result.game.state, "abra"), 2);
  assert.equal(result.game.state.tokenConsumptions.length, 2);
  const saved = JSON.parse(JSON.stringify(result.game));
  assert.equal(root.apply(saved, { requestId: "toxic", activityId: game.state.interactionEvents[0].id, promptId: `event:${game.state.interactionEvents[0].id}`, playerId: "a", expectedVersion: game.version }).duplicate, true);
});
test("Silencing legacy expiry and declaration identity reject ambiguous or unavailable anchors", t => {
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


test("Silencing Counterspell restores only the exact spent Token on cooldown while Immunity remains", t => {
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
  assert.equal(moveCount(game.state,"abra"),4);
  const restored=game.state.players[0].inventory.find(i=>i.id==="item-root");assert.ok(restored);assert.equal(restored.tokenRuntimeState.kind,"cooldown");
});
test("Silencing Curse Immunity precedes Substitute; wrong-seat resolution and status forgery reject", t => {
  let game=fixture(t);effects.resolveSubstitutePlacement(game.state,{targetPokemonId:"abra"},{series:"Kanto",gym:1,makeId:()=>"shield"});
  game.state.lingeringStatuses.push({id:"immune",type:"curse-immunity",status:"active",series:"Kanto",gym:1,targetPokemonId:"abra",applicationScope:"rosterInstance",payload:{curseImmune:true}});
  game=passAll(game);const before=structuredClone(game);
  assert.equal(root.apply(game,{requestId:"wrong",activityId:"root",promptId:"event:root",playerId:"b",expectedVersion:game.version}).status,403);assert.deepEqual(game,before);
  const result=resolve(game);assert.equal(result.ok,true,result.error);
  assert.equal(moveCount(result.game.state,"abra"),4);assert.equal(moveCount(result.game.state,"copy"),2);
  assert.equal(result.game.state.lingeringStatuses.find(s=>s.id==="shield").status,"active");
  const forged=structuredClone(result.game.state);forged.lingeringStatuses.find(s=>s.type===statusType).status="expired";
  assert.ok(require("../referee-save-guard.js").snapshotConflict(result.game,forged));
});
test("Silencing is available to Taunt in Control timing and unavailable after Team Lock", t => {
  const game=fixture(t);game.state.interactionEvents=[];
  game.state.players[0].inventory.push({id:"toxic-owned",name:tokenName,type:"TOKEN",tokenDefinitionId:catalogId});
  const available=()=>require("../taunt-runtime.js").available(game.state,"a","toxic-owned",{game});
  assert.equal(available().ok,true,available().reason);
  game.state.phaseState["Kanto:G1"]={currentPhase:"battle",battlePhase:{substep:"teamLock"}};
  assert.equal(available().ok,false);
});

}



function repairFixture(tokenId='silencing-curse',tokenName='Silencing'){
 let game=undeclaredFixture();game.members=[{userId:'host',role:'owner'}];game.state.players.forEach(p=>p.siteUserId=p.id+'-user');
 Object.assign(game.state.interactionEvents[0].payload,{tokenId,tokenName,targetPokemonId:'one',targetPlayerId:'b',speciesName:'Gible'});
 Object.assign(game.state.tokenConsumptions[0],{tokenDefinitionId:tokenId,tokenName});Object.assign(game.state.tokenConsumptions[0].inventoryItem,{tokenDefinitionId:tokenId,name:tokenName});
 game.state.pokemonRecords=['a','b'].map(p=>({id:p==='b'?'one':'copy',name:'Gible',trainerId:p,status:'Active',rosterType:'Active'}));
 game.state.teambuilder={buildsByPlayerId:{},activeBuildByPlayerId:{}};game.state.battleTeams={'Kanto:G1':{}};
 for(const p of ['a','b']){const id=p==='b'?'one':'copy',moves=['Tackle','Sand Attack',p==='a'?'SECRET_A':'SECRET_B','Protect'];
  game.state.teambuilder.activeBuildByPlayerId[p]='build-'+p;game.state.teambuilder.buildsByPlayerId[p]=[{id:'build-'+p,playerId:p,series:'Kanto',gym:1,slots:[{pokemonRecordId:id,moves}]}];
  game.state.battleTeams['Kanto:G1'][p]={locked:true,lockedSlots:[{pokemonRecordId:id,setSnapshot:{moves:structuredClone(moves),nature:'Adamant',item:'Leftovers'}}]};}
 game.state.phaseState={'Kanto:G1':{currentPhase:'battle',battlePhase:{substep:'sabotage'}}};game.state.currentPhase='battle';game=passAll(game);
 const result=root.apply(game,{requestId:'silence',activityId:'root',promptId:'event:root',playerId:'a',expectedVersion:game.version});assert.equal(result.ok,true,result.error);
 assert.doesNotMatch(JSON.stringify(result.resolution),/SECRET_/);
 return result.game;
}
const choice=game=>({command:'silencing-choice',requestId:'choose',playerId:'b',sourceStatusId:game.state.lingeringStatuses.find(s=>s.type==='curse-silencing').id,buildId:'build-b',slotIndex:0,rosterInstanceId:'one',moveNames:['Tackle','Sand Attack'],expectedVersion:game.version});
for(const [id,name] of [['silencing-curse','Silencing'],['imprison-curse','Imprison'],['iron-ball-curse','Iron Ball'],['flame-curse','Flame Orb'],['toxic-curse','Toxic Orb']]){
 nodeTest(name+' opens private set revisions immediately during Sabotage',()=>{
  const game=repairFixture(id,name),windows=game.state.phaseState['Kanto:G1'].battlePhase.revisionWindows;
  assert.deepEqual(windows.map(w=>w.affectedPokemonRecordId).sort(),['copy','one']);
  assert.ok(windows.every(w=>w.status==='open'&&w.sourceActivityId==='root'&&!w.allowedScope.teamMembership));
  const advanced=structuredClone(game.state);
  advanced.phaseState['Kanto:G1'].battlePhase.substep='rivalBattles';
  assert.match(require('../player-team-commands').snapshotConflict(game,advanced),/Confirm each affected set/);
  const undo=require('../referee-resolution-undo'),decision=game.undoFoundation.decisions.at(-1);
  assert.equal(undo.reason(game,decision),'');undo.reverse(game,decision);
  assert.ok(!game.state.phaseState['Kanto:G1'].battlePhase.revisionWindows?.length);
 });
}
nodeTest('Silencing private owner choices persist, authorize retries, protect locked sets and support dependent undo',()=>{
 const commands=require('../silencing-repair-commands.js'),undo=require('../referee-resolution-undo.js');let game=repairFixture();const body=choice(game),before=structuredClone(game),parent=game.undoFoundation.decisions.at(-1);
 const projection=require('../private-draft-snapshots.js');for(const user of ['host','c-user',''])assert.doesNotMatch(JSON.stringify(projection.project(game.state,game,user)),/SECRET_/);
 assert.doesNotMatch(JSON.stringify(projection.project(game.state,game,'b-user')),/SECRET_A/);assert.match(JSON.stringify(projection.project(game.state,game,'b-user')),/SECRET_B/);
 assert.equal(commands.execute(game,'host',body,'now').status,403);assert.equal(commands.execute(game,'a-user',body,'now').status,403);assert.deepEqual(game,before);
 assert.equal(commands.execute(game,'b-user',{...body,moveNames:['Tackle','Tackle']},'now').ok,false);
 const result=commands.execute(game,'b-user',body,'now');assert.equal(result.ok,true,result.error);game=JSON.parse(JSON.stringify(result.game));
 assert.deepEqual(game.state.battleTeams['Kanto:G1'].b.lockedSlots[0].setSnapshot.moves,['Tackle','Sand Attack','','']);assert.deepEqual(game.state.battleTeams['Kanto:G1'].a,before.state.battleTeams['Kanto:G1'].a);
 assert.doesNotMatch(JSON.stringify(game.state.log),/SECRET_|Sand Attack/);assert.equal(commands.execute(game,'b-user',body,'later').duplicate,true);
 assert.equal(commands.execute(game,'b-user',{...body,moveNames:['Tackle','Protect']},'later').status,409);
 const reassigned=structuredClone(game);reassigned.state.players.find(p=>p.id==='b').siteUserId='replacement';assert.equal(commands.execute(reassigned,'b-user',body,'later').status,403);
 const forged=structuredClone(game.state);Object.values(forged.teambuilder.setRepairByStatusId).find(r=>r.playerId==='b').affectedBuilds=[];assert.ok(commands.snapshotConflict(game,forged));
 assert.notEqual(undo.reason(game,parent),'');const decision=game.undoFoundation.decisions.at(-1);assert.equal(undo.reason(game,decision),'');undo.reverse(game,decision);assert.equal(undo.reason(game,parent),'');undo.reverse(game,parent);assert.equal(game.state.lingeringStatuses.some(s=>s.type==='curse-silencing'),false);
});
nodeTest('Silencing recovers a missing owner draft from the locked set without revealing another owner',()=>{
 let game=repairFixture();const commands=require('../silencing-repair-commands.js'),body=choice(game);game.state.teambuilder.buildsByPlayerId.b=[];delete game.state.teambuilder.setRepairByStatusId[body.sourceStatusId+':b'];
 const result=commands.execute(game,'b-user',{...body,command:'silencing-recover'},'now');assert.equal(result.ok,true,result.error);game=JSON.parse(JSON.stringify(result.game));
 const buildId=game.state.teambuilder.activeBuildByPlayerId.b;assert.match(buildId,/silencing-recovery/);
 const finished=commands.execute(game,'b-user',{...body,buildId,requestId:'after-recovery',expectedVersion:game.version},'later');assert.equal(finished.ok,true,finished.error);
 assert.deepEqual(finished.game.state.battleTeams['Kanto:G1'].b.lockedSlots[0].setSnapshot.moves,['Tackle','Sand Attack','','']);
});

nodeTest('Silencing blocks submitted four-move sets until the owner makes a legal choice',()=>{
 const game=repairFixture(),rules=require('../server-team-rules.js'),commands=require('../silencing-repair-commands.js');
 const build=game.state.teambuilder.buildsByPlayerId.b[0];
 build.slots[0].moves=['Tackle','Sand Attack','Protect','Dragon Claw'];
 game.state.battleTeams['Kanto:G1'].b.lockedSlots[0].setSnapshot.moves=structuredClone(build.slots[0].moves);
 commands.open(game.state,[choice(game).sourceStatusId],'now','b');
 assert.ok(rules.accessIssues(game.state,'b',build).some(i=>/unavailable move selection/.test(i.message)));
 const result=commands.execute(game,'b-user',choice(game),'now');assert.equal(result.ok,true,result.error);
 assert.equal(rules.accessIssues(result.game.state,'b',result.game.state.teambuilder.buildsByPlayerId.b[0]).some(i=>/unavailable move selection/.test(i.message)),false);
});
