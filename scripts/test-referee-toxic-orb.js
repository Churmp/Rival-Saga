"use strict";
const nodeTest = require("node:test"), assert = require("node:assert/strict");
const { undeclaredFixture, passAll } = require("./referee-response-fixture.js");
const root = require("../referee-resolution-command.js"), effects = require("../token-control-effects.js");
for (const [tokenId, tokenName, statusType, catalogId] of [["toxic-curse","Toxic Orb","curse-toxic-orb","toxic-orb"],["iron-ball-curse","Iron Ball","curse-iron-ball","iron-ball"],["flame-curse","Flame Orb","curse-flame-orb","flame-orb"]]) {
const test = (name, fn) => nodeTest(`${tokenName}: ${name.replace(/B4.1 /g, "").replace(/Toxic Orb/g, "item Curse")}`, fn);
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
function resolve(game, requestId="toxic") {
  game = passAll(game);
  return root.apply(game, { requestId, activityId: game.state.interactionEvents[0].id, promptId: `event:${game.state.interactionEvents[0].id}`, playerId: "a", expectedVersion: game.version });
}
test('Insurance Fraud pays for the applied Curse and includes the seventh registered Pokémon and excludes Battle Box', t => {
  const game=fixture(t);
  for(const player of game.state.players)Object.assign(player,{balance:1000,perks:['Insurance Fraud']});
  Object.assign(game.state.pokemonRecords[2],{name:'Gible',rosterType:'Legacy',status:'Legacy',legacyPool:'battle-box'});
  const six=Array.from({length:6},(_,i)=>({id:'team'+i,trainerId:'b',name:'Abra',status:'Active',rosterType:'Active'}));
  game.state.pokemonRecords.push(...six);
  const currentIds=six.map(p=>p.id);
  game.state.battleTeams={'Kanto:G1':{b:{locked:true,lockedSlots:[...currentIds,'abra'].map(pokemonRecordId=>({pokemonRecordId})),rangerReserve:{currentIds,reserveId:'abra'}}}};
  const result=resolve(game);
  assert.ok(result.ok,result.error);
  const saved=JSON.parse(JSON.stringify(result.game));
  assert.deepEqual(saved.state.players.map(p=>p.balance),[1000,4000,1000]);
  assert.deepEqual(saved.state.moneyLedger.filter(row=>row.sourceType==='insurance-fraud').map(row=>row.playerId),['b']);
  const undo=require('../referee-resolution-undo'),decision=saved.undoFoundation.decisions.at(-1);
  assert.equal(undo.reason(saved,decision),'');
  undo.reverse(saved,decision);
  assert.deepEqual(saved.state.players.map(p=>p.balance),[1000,1000,1000]);
});
test('declaration recognizes canonical and legacy Curse Tokens without held Items', t => {
  const game=fixture(t), actor=game.state.players[0], controller=require('../token-control-controller');
  actor.inventory=[{id:'curse-token',type:'TOKEN',name:'Custom display label',tokenDefinitionId:tokenId}];
  const input={tokenId,actorPlayerId:'a',targetPokemonId:'abra',tokenInventoryId:'curse-token'};
  assert.equal(controller.validateDeclaration(game.state,input).ok,true);
  const definition=require('../token-effect-contract').definitionFor(tokenId);
  actor.inventory=[{id:'curse-token',type:'TOKEN',name:definition.aliases[0]}];
  assert.equal(controller.validateDeclaration(game.state,input).ok,true);
  actor.inventory=[{id:'curse-token',type:'ITEM',name:tokenName}];
  const rejected=controller.validateDeclaration(game.state,input);
  assert.equal(rejected.ok,false);
  assert.match(rejected.reason,/No held Item is required/);
});
function item(state, pokemonId) {
  const pokemon = state.pokemonRecords.find(record => record.id === pokemonId);
  return require("../server-team-rules.js").createValidationContext(state, Date.now()).teambuilderEffectiveSlot({ pokemonRecordId: pokemonId, item: "Leftovers" }, pokemon).item;
}
test("B4.1 Toxic Orb enforces species-wide items without inventory mutation and supports serialized undo", t => {
  const game = fixture(t), inventories = structuredClone(game.state.players.map(player => player.inventory));
  const result = resolve(game); assert.equal(result.ok, true, result.error);
  const saved = JSON.parse(JSON.stringify(result.game));
  assert.equal(item(saved.state, "abra"), tokenName); assert.equal(item(saved.state, "copy"), tokenName);
  assert.equal(item(saved.state, "other"), "Leftovers");
  assert.deepEqual(saved.state.players.map(player => player.inventory), inventories);
  const decision = saved.undoFoundation.decisions.at(-1), undo = require("../referee-resolution-undo.js");
  assert.equal(undo.reason(saved, decision), ""); undo.reverse(saved, decision);
  assert.equal(item(saved.state, "abra"), "Leftovers");
});
if(tokenId==='toxic-curse')for(const carried of [false,true])test((carried?'Rule Echo':'M4.3')+' Curse Insurance pays every actually cursed Trainer once and reverses with the Curse',()=>{
  const game=fixture();game.state.gym=2;game.state.interactionEvents[0].gym=2;game.activity[0].gym=2;game.state.players.forEach(player=>player.balance=1000);
  let instance={id:'modifier:Kanto:G2:curse-insurance',instanceId:'modifier:Kanto:G2:curse-insurance',modifierId:'curse-insurance',gymKey:'Kanto:G2',status:'active',source:'controlled-qa',activationOrder:1,contributesToLoad:true,awardedPlayerIds:[],awards:[]};
  if(carried){
    const adapters=require('../opening-modifier-adapters');
    const prior={...instance,instanceId:'previous-insurance',gymKey:'Kanto:G1',status:'resolved',parameters:{},awardedPlayerIds:['a','b'],awards:[{playerId:'a'}]};
    instance=require('../modifier-rule-echo').carry(game.state,{gymKey:prior.gymKey,instances:[prior,
      {modifierId:'rule-echo',status:'active',parameters:{targetInstanceId:prior.instanceId}}]},adapters.openingInputs(game.state),adapters.providers);
    assert.equal(instance.source,'rule-echo');assert.deepEqual(instance.awardedPlayerIds,[]);assert.equal(instance.awards,undefined);
  }
  game.modifierEffectLedger={schemaVersion:1,instances:[structuredClone(instance)],receipts:[],events:[]};game.state.modifierInstances=[structuredClone(instance)];
  const result=resolve(game);assert.equal(result.ok,true,result.error);const saved=JSON.parse(JSON.stringify(result.game));
  assert.equal(saved.state.players.find(p=>p.id==='a').balance,3000);assert.equal(saved.state.players.find(p=>p.id==='b').balance,3000);assert.equal(saved.state.players.find(p=>p.id==='c').balance,1000);
  assert.deepEqual(new Set(saved.modifierEffectLedger.instances[0].awardedPlayerIds),new Set(['a','b']));assert.equal(saved.state.moneyLedger.filter(row=>row.sourceLabel==='Curse Insurance').length,2);
  const decision=saved.undoFoundation.decisions.at(-1),undo=require('../referee-resolution-undo');assert.equal(undo.reason(saved,decision),'');undo.reverse(saved,decision);
  assert.ok(saved.state.players.every(player=>player.balance===1000));assert.deepEqual(saved.modifierEffectLedger.instances[0].awardedPlayerIds,[]);
});
if(tokenId==='toxic-curse')test('M15.2 Roulette Curse Insurance pays a new recipient after reactivation and restores the correct source on undo',()=>{
  const effects=require('../modifier-roulette-effects'),undo=require('../referee-resolution-undo');
  const now='2026-12-06T12:00:00Z';
  let game=fixture();
  game.state.gym=2;game.state.interactionEvents[0].gym=2;game.activity[0].gym=2;
  game.state.players.forEach(player=>player.balance=1000);
  game.state.pokemonRecords.push(
    {id:'pikachu-copy',name:'Pikachu',trainerId:'b',status:'Active',rosterType:'Active'},
    {id:'separate',name:'Charmander',trainerId:'c',status:'Active',rosterType:'Active'});
  function addCurse(id,targetPokemonId,speciesName,targetPlayerId){
    const fresh=fixture(),activity=fresh.state.interactionEvents[0],consumption=fresh.state.tokenConsumptions[0];
    Object.assign(activity,{id,gym:2});
    Object.assign(activity.payload,{targetPokemonId,speciesName,targetPlayerId,consumedTokenId:'item-'+id,consumptionRecordId:'spent-'+id});
    activity.promptResolutions={['event:'+id]:{...activity.promptResolutions['event:root'],promptId:'event:'+id}};
    Object.assign(consumption,{id:'spent-'+id,tokenId:'item-'+id,linkedEventId:id});
    consumption.inventoryItem.id=consumption.tokenId;
    game.state.interactionEvents.unshift(activity);game.activity.unshift(structuredClone(activity));
    game.state.tokenConsumptions.unshift(consumption);game.state.liveTable.currentPendingEventId=id;
  }
  const applyCurse=requestId=>{
    const result=resolve(game,requestId);assert.equal(result.ok,true,result.error);
    game=JSON.parse(JSON.stringify(result.game));
  };
  const awards=()=>game.state.moneyLedger.filter(row=>row.sourceLabel==='Curse Insurance'&&!row.undone);
  effects.apply(game,{addModifierId:'curse-insurance',instanceId:'insurance-first'},now);
  applyCurse('first-curse');
  assert.deepEqual(new Set(awards().map(row=>row.playerId)),new Set(['a','b']));
  effects.apply(game,{removeId:'insurance-first'},now);
  addCurse('curse-without-policy','separate','Charmander','c');
  applyCurse('no-policy');
  assert.equal(awards().length,2);
  effects.apply(game,{addModifierId:'curse-insurance',instanceId:'insurance-second'},now);
  addCurse('curse-with-policy','other','Pikachu','c');
  applyCurse('second-curse');
  assert.deepEqual(game.state.players.map(player=>player.balance),[3000,3000,3000]);
  assert.deepEqual(awards().filter(row=>row.modifierInstanceId==='insurance-second').map(row=>row.playerId),['c']);
  const decision=game.undoFoundation.decisions.at(-1);
  assert.equal(decision.modifierInsurance.instanceId,'insurance-second');
  assert.equal(undo.reason(game,decision),'');undo.reverse(game,decision);
  assert.deepEqual(game.state.players.map(player=>player.balance),[3000,3000,1000]);
  assert.deepEqual(new Set(game.modifierEffectLedger.instances[0].awardedPlayerIds),new Set(['a','b']));
  assert.deepEqual(game.modifierEffectLedger.instances[1].awardedPlayerIds,[]);
});
test("B4.1 Toxic Orb consumes only the protected copy's Substitute", t => {
  const game = fixture(t);
  effects.resolveSubstitutePlacement(game.state, { targetPokemonId: "abra" }, { series: "Kanto", gym: 1, makeId: () => "shield" });
  const result = resolve(game); assert.equal(result.ok, true, result.error);
  assert.equal(item(result.game.state, "abra"), "Leftovers"); assert.equal(item(result.game.state, "copy"), tokenName);
  assert.equal(result.game.state.lingeringStatuses.find(status => status.id === "shield").status, "consumed");
});
test("B4.1 server lifecycle expires Toxic Orb at its matching phase once and restores normal item choice", t => {
  const result = resolve(fixture(t)); assert.equal(result.ok, true, result.error);
  const state = JSON.parse(JSON.stringify(result.game.state)), lifecycle = require("../referee-lifecycle.js");
  state.gym = 3; state.phaseState["Kanto:G3"] = { currentPhase: "gymStart" };
  assert.equal(lifecycle.settle(state, "before").statuses.length, 0);
  state.phaseState["Kanto:G3"].currentPhase = "action";
  const expired = lifecycle.settle(state, "boundary");
  assert.equal(expired.statuses.length, 1); assert.equal(expired.statuses[0].after.status, "expired");
  assert.equal(item(state, "abra"), "Leftovers");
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
  assert.equal(item(game.state, "abra"), "Leftovers");
  assert.equal(item(game.state, "copy"), "Leftovers");
});
test("Toxic Orb Smokescreen redirects the species as well as its exact anchor", t => {
  t.mock.method(require("node:crypto"), "randomInt", () => 0);
  let game = fixture(t); game.state.pokemonRecords.push({ id: "redirect", name: "Pikachu", trainerId: "a", status: "Active", rosterType: "Active" });
  game = response(game, "smokescreen", "redirect");
  assert.equal(game.state.interactionEvents[0].payload.speciesName, "Pikachu");
  const result = resolve(game); assert.equal(result.ok, true, result.error);
  assert.equal(item(result.game.state, "abra"), "Leftovers");
  assert.equal(item(result.game.state, "other"), tokenName);
  assert.equal(item(result.game.state, "redirect"), tokenName);
});
test("Toxic Orb Teleport retains the anchor and resolves once after return", t => {
  let game = response(fixture(t), "teleport");
  assert.equal(game.state.interactionEvents[0].resolution, "delayed");
  game.state.gym = 2; game.state.phaseState["Kanto:G2"] = { currentPhase: "action" };
  const patch = require("../referee-lifecycle.js").settle(game.state, "boundary");
  require("../referee-teleport.js").settle(game, patch, "return");
  const result = resolve(game); assert.equal(result.ok, true, result.error);
  assert.equal(item(result.game.state, "abra"), tokenName);
  assert.equal(result.game.state.tokenConsumptions.length, 2);
  const saved = JSON.parse(JSON.stringify(result.game));
  assert.equal(root.apply(saved, { requestId: "toxic", activityId: game.state.interactionEvents[0].id, promptId: `event:${game.state.interactionEvents[0].id}`, playerId: "a", expectedVersion: game.version }).duplicate, true);
});
test("Toxic Orb legacy expiry and declaration identity reject ambiguous or unavailable anchors", t => {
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


test("Toxic Orb Counterspell restores only the exact spent Token on cooldown while Immunity remains", t => {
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
  assert.equal(item(game.state,"abra"),"Leftovers");
  const restored=game.state.players[0].inventory.find(i=>i.id==="item-root");assert.ok(restored);assert.equal(restored.tokenRuntimeState.kind,"cooldown");
});
test("Toxic Orb Curse Immunity precedes Substitute; wrong-seat resolution and status forgery reject", t => {
  let game=fixture(t);effects.resolveSubstitutePlacement(game.state,{targetPokemonId:"abra"},{series:"Kanto",gym:1,makeId:()=>"shield"});
  game.state.lingeringStatuses.push({id:"immune",type:"curse-immunity",status:"active",series:"Kanto",gym:1,targetPokemonId:"abra",applicationScope:"rosterInstance",payload:{curseImmune:true}});
  game=passAll(game);const before=structuredClone(game);
  assert.equal(root.apply(game,{requestId:"wrong",activityId:"root",promptId:"event:root",playerId:"b",expectedVersion:game.version}).status,403);assert.deepEqual(game,before);
  const result=resolve(game);assert.equal(result.ok,true,result.error);
  assert.equal(item(result.game.state,"abra"),"Leftovers");assert.equal(item(result.game.state,"copy"),tokenName);
  assert.equal(result.game.state.lingeringStatuses.find(s=>s.id==="shield").status,"active");
  const forged=structuredClone(result.game.state);forged.lingeringStatuses.find(s=>s.type===statusType).status="expired";
  assert.ok(require("../referee-save-guard.js").snapshotConflict(result.game,forged));
});
test("Toxic Orb is available to Taunt in Control timing and unavailable after Team Lock", t => {
  const game=fixture(t);game.state.interactionEvents=[];
  game.state.players[0].inventory.push({id:"toxic-owned",name:tokenName,type:"TOKEN",tokenDefinitionId:catalogId});
  const available=()=>require("../taunt-runtime.js").available(game.state,"a","toxic-owned",{game});
  assert.equal(available().ok,true,available().reason);
  game.state.phaseState["Kanto:G1"]={currentPhase:"battle",battlePhase:{substep:"teamLock"}};
  assert.equal(available().ok,false);
});

}

for (const existing of ['toxic-curse','iron-ball-curse','flame-curse']) for (const incoming of ['toxic-curse','iron-ball-curse','flame-curse']) nodeTest(`item Curse conflict: ${existing} blocks ${incoming} species-wide until expiry`,()=>{
 const state={series:'Kanto',gym:1,players:[{id:'a'}],pokemonRecords:[{id:'a',name:'Gible',trainerId:'a',status:'Active',rosterType:'Active'},{id:'b',name:'Gible',trainerId:'a',status:'Active',rosterType:'Active'}],lingeringStatuses:[],log:[]};
 const context={series:'Kanto',gym:1,phase:'action',makeId:()=> 'prior'};
 assert.equal(effects.resolveStandardCurse(state,{tokenId:existing,targetPokemonId:'a',sourceEffectId:'prior',excludedRosterInstanceIds:['b']},context).result,'resolved');
 const before=structuredClone(state);
 assert.equal(effects.forcedItemCurseTarget(state,state.pokemonRecords[1],context).ok,false,'Protection exclusions do not allow another Curse on the species');
 assert.equal(effects.resolveStandardCurse(state,{tokenId:incoming,targetPokemonId:'b',sourceEffectId:'new'},context).result,'systemFailure');
 assert.deepEqual(state,before);
 assert.equal(effects.forcedItemCurseTarget(state,state.pokemonRecords[0],{...context,gym:3}).ok,true);
});

nodeTest('item Curse Smokescreen excludes already-cursed destination species',()=>{
 const game=undeclaredFixture(),activity=game.state.interactionEvents[0];
 Object.assign(activity.payload,{tokenId:'iron-ball-curse',targetPokemonId:'abra',targetPlayerId:'b',speciesName:'Abra'});
 game.state.pokemonRecords.push({id:'destination',name:'Gible',trainerId:'a',status:'Active',rosterType:'Active'});
 effects.resolveStandardCurse(game.state,{tokenId:'flame-curse',targetPokemonId:'destination',sourceEffectId:'prior'},{series:'Kanto',gym:1,phase:'action',makeId:()=> 'prior'});
 const result=require('../referee-smokescreen.js').plan(game,activity,{playerId:'b',respondingToPromptId:'event:root',smokescreenWheelResultPlayerId:'a'},'destination',true);
 assert.notEqual(result.result,'redirected');assert.equal(result.candidates?.length||0,0);
});
