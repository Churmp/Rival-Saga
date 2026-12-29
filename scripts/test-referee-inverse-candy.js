"use strict";
const nodeTest = require("node:test"), assert = require("node:assert/strict");
const { undeclaredFixture, passAll } = require("./referee-response-fixture.js");
const root = require("../referee-resolution-command.js"), effects = require("../token-control-effects.js");
function invertedState() {
 const state={series:'Kanto',gym:1,players:[{id:'a',balance:10000,inventory:[]}],pokemonRecords:[{id:'p',name:'Gible',trainerId:'a',status:'Active',rosterType:'Active',effectBuffs:[],buffs:[]}],phaseState:{'Kanto:G1':{currentPhase:'action'}},lingeringStatuses:[]};
 effects.resolveStandardCurse(state,{tokenId:'inverse-candy',targetPokemonId:'p',sourceEffectId:'inverse'},{series:'Kanto',gym:1,phase:'action',seriesOrder:['Kanto'],makeId:()=> 'inverse-status'});
 return state;
}
function effectiveLevel(state) {
 return require('../team-set-rules.js').create(require('../server-team-rules.js').createValidationContext(state)).teambuilderEffectiveLevelForPokemon(state.pokemonRecords[0]);
}
nodeTest('Inverse reverses old and new Candy modifiers, preserves grants and restores them on expiry',()=>{
 const state=invertedState(),p=state.pokemonRecords[0];
 p.effectBuffs.push({id:'old',type:'levelBonus',amount:3,status:'active',label:'+3 Levels'});p.buffs=['+3 Levels','-2 Levels'];
 assert.equal(effectiveLevel(state),99,'Structured/string duplicate counted once');
 for(const [id,expected] of [['rare-candy',98],['common-candy',99]]){
  const input={sourceDefinitionId:id,sourceEventId:id,sourcePlayerId:'a',targetPokemonId:'p'};
  assert.equal(effects.resolveLevelCandy(state,input).result,'resolved');assert.equal(effectiveLevel(state),expected);
  effects.resolveLevelCandy(state,input);assert.equal(effectiveLevel(state),expected,'Retry does not duplicate reward');
 }
 const before=structuredClone(p);
 state.gym=3;state.phaseState['Kanto:G3']={currentPhase:'action'};require('../referee-lifecycle.js').settle(state,'2026-11-16T12:00:00Z');
 assert.equal(effectiveLevel(state),101);assert.deepEqual(p,before);
});
nodeTest('Rage extensions and expiry retain their own lifecycle under Inverse',()=>{
 const state=invertedState(),p=state.pokemonRecords[0];
 const options={series:'Kanto',gym:1,phase:'action',seriesOrder:['Kanto'],makeId:()=> 'rage'};
 effects.resolveRageCandyBar(state,{targetPokemonId:'p',actorPlayerId:'a',sourceEffectId:'rage'},options);
 assert.equal(effectiveLevel(state),97);
 effects.resolveRageCandyBar(state,{targetPokemonId:'p',actorPlayerId:'a',sourceEffectId:'extend'},options);
 assert.equal(effectiveLevel(state),97,'Extension does not stack levels');
 state.gym=3;state.phaseState['Kanto:G3']={currentPhase:'action'};require('../referee-lifecycle.js').settle(state,'2026-11-16T12:00:00Z');
 assert.equal(effectiveLevel(state),103,'Extended Rage remains after Inverse');
 state.gym=5;state.phaseState['Kanto:G5']={currentPhase:'action'};require('../referee-lifecycle.js').settle(state,'2026-11-16T12:00:01Z');assert.equal(effectiveLevel(state),100);
});
nodeTest('Vending and delayed rewards use the shared inverted view without rewriting development',()=>{
 const state=invertedState(),player=state.players[0],p=state.pokemonRecords[0];
 const session={id:'machine',series:'Kanto',gym:1,offers:['redline'],actionVisitId:'visit',replayKey:'machine'};
 require('../temporary-vending-effects.js').apply({state},player,session,{offerId:'redline',pokemonId:'p'},'2026-11-16T12:00:00Z',()=>0);
 assert.equal(effectiveLevel(state),95);assert.equal(p.effectBuffs.find(b=>b.type==='levelBonus').amount,5);
 state.temporaryDelayedRewards=[{id:'reward',status:'pending',playerId:'a',pokemonId:'p',startsAtSeries:'Kanto',startsAtGym:1,buffs:[{id:'delayed',type:'levelBonus',amount:3,status:'active'}]}];
 state.gym=3;state.phaseState['Kanto:G3']={currentPhase:'gymStart'};
 require('../temporary-delayed-rewards.js').applyDue(state);assert.equal(effectiveLevel(state),92,'Arrival before matching expiry is inverted');
 require('../temporary-delayed-rewards.js').applyDue(state);assert.equal(p.effectBuffs.filter(b=>b.id==='delayed').length,1);
});
nodeTest('Inverse expiry updates only affected current locked levels and merges safely',()=>{
 const state=invertedState();state.pokemonRecords[0].effectBuffs=[{id:'bonus',type:'levelBonus',amount:3,status:'active'}];
 state.lingeringStatuses[0].expiresAtPhase='battle';state.gym=3;state.phaseState['Kanto:G3']={currentPhase:'battle',battlePhase:{substep:'sabotage'}};
 state.battleTeams={'Kanto:G3':{a:{locked:true,lockedSlots:[{pokemonRecordId:'p',setSnapshot:{level:97,moves:['Tackle']}}]}},'Kanto:G1':{a:{locked:true,lockedSlots:[{pokemonRecordId:'p',setSnapshot:{level:97}}]}}};
 const destination=structuredClone(state),lifecycle=require('../referee-lifecycle.js'),patch=lifecycle.settle(state,'2026-11-16T12:00:00Z');
 assert.equal(state.battleTeams['Kanto:G3'].a.lockedSlots[0].setSnapshot.level,103);assert.equal(state.battleTeams['Kanto:G1'].a.lockedSlots[0].setSnapshot.level,97);
 assert.equal(lifecycle.merge(destination,patch),true);assert.equal(lifecycle.merge(destination,patch),true);
 destination.battleTeams['Kanto:G3'].a.lockedSlots[0].setSnapshot.level=77;assert.equal(lifecycle.merge(destination,patch),false);
});
nodeTest('Simultaneous Rage and Inverse expiry removes the timed grant before refreshing locked levels',()=>{
 const state=invertedState();
 effects.resolveRageCandyBar(state,{targetPokemonId:'p',actorPlayerId:'a',sourceEffectId:'rage'},{series:'Kanto',gym:1,phase:'action',seriesOrder:['Kanto'],makeId:()=> 'rage'});
 state.gym=3;state.phaseState['Kanto:G3']={currentPhase:'action'};
 state.battleTeams={'Kanto:G3':{a:{locked:true,lockedSlots:[{pokemonRecordId:'p',setSnapshot:{level:97}}]}}};
 require('../referee-lifecycle.js').settle(state,'2026-11-16T12:00:00Z');
 assert.equal(effectiveLevel(state),100);assert.equal(state.battleTeams['Kanto:G3'].a.lockedSlots[0].setSnapshot.level,100);
});
nodeTest('Haze suppresses positive grants before inversion; its expiry refreshes an active Inverse set',()=>{
 const state=invertedState(),p=state.pokemonRecords[0];p.effectBuffs=[{id:'plus',type:'levelBonus',amount:3,status:'active'},{id:'minus',type:'levelBonus',amount:-1,status:'active'}];
 state.lingeringStatuses[0].durationGyms=4;state.lingeringStatuses[0].expiresAtGym=5;
 effects.resolveHazeCurse(state,{targetPokemonIds:['p'],sourceEffectId:'haze'},{series:'Kanto',gym:1,phase:'action',seriesOrder:['Kanto'],makeId:()=> 'haze'});
 assert.equal(effectiveLevel(state),101);
 state.gym=3;state.phaseState['Kanto:G3']={currentPhase:'action'};state.battleTeams={'Kanto:G3':{a:{locked:true,lockedSlots:[{pokemonRecordId:'p',setSnapshot:{level:101}}]}}};
 require('../referee-lifecycle.js').settle(state,'2026-11-16T12:00:00Z');
 assert.equal(effectiveLevel(state),98);assert.equal(state.battleTeams['Kanto:G3'].a.lockedSlots[0].setSnapshot.level,98);
});
nodeTest('Inverse follows existing outgoing-Series temporary Curse cleanup',()=>{
 const state=invertedState();state.gym=9;state.seriesOrder=['Kanto','Johto'];
 const p=state.pokemonRecords[0];p.effectBuffs=[{type:'levelBonus',amount:3,status:'active'}];
 require('../series-transition-cleanup.js').apply(state,'Johto','2026-11-16T12:00:00Z');
 assert.equal(state.lingeringStatuses[0].status,'expired');assert.equal(effectiveLevel(state),103);assert.equal(p.effectBuffs[0].amount,3);
});
for (const [tokenId, tokenName, statusType, catalogId] of [["inverse-candy","Inverse Candy","curse-inverse-candy","inverse-candy"]]) {
const test = (name, fn) => nodeTest(`${tokenName}: ${name.replace(/B4.1 /g, "").replace(/Inverse Candy/g, "Curse")}`, fn);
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
  game.state.pokemonRecords.forEach(p=>p.effectBuffs=[{id:p.id+"-levels",type:"levelBonus",amount:3,status:"active"}]);
  return game;
}
function resolve(game) {
  game = passAll(game);
  return root.apply(game, { requestId: "toxic", activityId: game.state.interactionEvents[0].id, promptId: `event:${game.state.interactionEvents[0].id}`, playerId: "a", expectedVersion: game.version });
}
function level(state, pokemonId) {
 const context=require('../server-team-rules.js').createValidationContext(state,Date.now());
 return require('../team-set-rules.js').create(context).teambuilderEffectiveLevelForPokemon(state.pokemonRecords.find(p=>p.id===pokemonId));
}

test('Unshaken preserves the opposing Blackbelt copy’s level buffs without spending Substitute',t=>{
 const game=fixture(t),p=game.state.players.find(p=>p.id==='b');Object.assign(p,{trainerClass:'Blackbelt',trainerClassInstanceId:'belt'});
 game.state.classStateByPlayerId={b:{className:'Blackbelt',instanceId:'belt'}};
 effects.resolveSubstitutePlacement(game.state,{targetPokemonId:'abra'},{series:'Kanto',gym:1,makeId:()=> 'sub'});
 const result=resolve(game);assert.equal(result.ok,true,result.error);const saved=JSON.parse(JSON.stringify(result.game));
 assert.equal(level(saved.state,'abra'),103);assert.equal(level(saved.state,'copy'),97);assert.equal(saved.state.lingeringStatuses.find(s=>s.id==='sub').status,'active');
 const u=require('../referee-resolution-undo'),d=saved.undoFoundation.decisions.at(-1);assert.equal(u.reason(saved,d),'');u.reverse(saved,d);assert.equal(level(saved.state,'copy'),103);
});

test("B4.1 Inverse Candy enforces species-wide inverted levels without inventory mutation and supports serialized undo", t => {
  const game = fixture(t), inventories = structuredClone(game.state.players.map(player => player.inventory));
  const result = resolve(game); assert.equal(result.ok, true, result.error);
  const saved = JSON.parse(JSON.stringify(result.game));
  assert.equal(level(saved.state, "abra"),97); assert.equal(level(saved.state, "copy"),97);
  assert.equal(level(saved.state, "other"),103);
  assert.deepEqual(saved.state.players.map(player => player.inventory), inventories);
  const decision = saved.undoFoundation.decisions.at(-1), undo = require("../referee-resolution-undo.js");
  assert.equal(undo.reason(saved, decision), ""); undo.reverse(saved, decision);
  assert.equal(level(saved.state, "abra"),103);
});
test("B4.1 Inverse Candy consumes only the protected copy's Substitute", t => {
  const game = fixture(t);
  effects.resolveSubstitutePlacement(game.state, { targetPokemonId: "abra" }, { series: "Kanto", gym: 1, makeId: () => "shield" });
  const result = resolve(game); assert.equal(result.ok, true, result.error);
  assert.equal(level(result.game.state, "abra"),103); assert.equal(level(result.game.state, "copy"),97);
  assert.equal(result.game.state.lingeringStatuses.find(status => status.id === "shield").status, "consumed");
});
test("B4.1 server lifecycle expires Inverse Candy at its matching phase once and restores normal levels", t => {
  const result = resolve(fixture(t)); assert.equal(result.ok, true, result.error);
  const state = JSON.parse(JSON.stringify(result.game.state)), lifecycle = require("../referee-lifecycle.js");
  state.gym = 3; state.phaseState["Kanto:G3"] = { currentPhase: "gymStart" };
  assert.equal(lifecycle.settle(state, "before").statuses.length, 0);
  state.phaseState["Kanto:G3"].currentPhase = "action";
  const expired = lifecycle.settle(state, "boundary");
  assert.equal(expired.statuses.length, 1); assert.equal(expired.statuses[0].after.status, "expired");
  assert.equal(level(state, "abra"),103);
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
  assert.equal(level(game.state, "abra"),103);
  assert.equal(level(game.state, "copy"),103);
});
test("Inverse Candy Smokescreen redirects the species as well as its exact anchor", t => {
  t.mock.method(require("node:crypto"), "randomInt", () => 0);
  let game = fixture(t); game.state.pokemonRecords.push({ id: "redirect", effectBuffs:[{type:"levelBonus",amount:3,status:"active"}], name: "Pikachu", trainerId: "a", status: "Active", rosterType: "Active" });
  game = response(game, "smokescreen", "redirect");
  assert.equal(game.state.interactionEvents[0].payload.speciesName, "Pikachu");
  const result = resolve(game); assert.equal(result.ok, true, result.error);
  assert.equal(level(result.game.state, "abra"),103);
  assert.equal(level(result.game.state, "other"),97);
  assert.equal(level(result.game.state, "redirect"),97);
});
test("Inverse Candy Teleport retains the anchor and resolves once after return", t => {
  let game = response(fixture(t), "teleport");
  assert.equal(game.state.interactionEvents[0].resolution, "delayed");
  game.state.gym = 2; game.state.phaseState["Kanto:G2"] = { currentPhase: "action" };
  const patch = require("../referee-lifecycle.js").settle(game.state, "boundary");
  require("../referee-teleport.js").settle(game, patch, "return");
  const result = resolve(game); assert.equal(result.ok, true, result.error);
  assert.equal(level(result.game.state, "abra"),97);
  assert.equal(result.game.state.tokenConsumptions.length, 2);
  const saved = JSON.parse(JSON.stringify(result.game));
  assert.equal(root.apply(saved, { requestId: "toxic", activityId: game.state.interactionEvents[0].id, promptId: `event:${game.state.interactionEvents[0].id}`, playerId: "a", expectedVersion: game.version }).duplicate, true);
});
test("Inverse Candy legacy expiry and declaration identity reject ambiguous or unavailable anchors", t => {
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


test("Inverse Candy Counterspell restores only the exact spent Token on cooldown while Immunity remains", t => {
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
  assert.equal(level(game.state,"abra"),103);
  const restored=game.state.players[0].inventory.find(i=>i.id==="item-root");assert.ok(restored);assert.equal(restored.tokenRuntimeState.kind,"cooldown");
});
test("Inverse Candy Curse Immunity precedes Substitute; wrong-seat resolution and status forgery reject", t => {
  let game=fixture(t);effects.resolveSubstitutePlacement(game.state,{targetPokemonId:"abra"},{series:"Kanto",gym:1,makeId:()=>"shield"});
  game.state.lingeringStatuses.push({id:"immune",type:"curse-immunity",status:"active",series:"Kanto",gym:1,targetPokemonId:"abra",applicationScope:"rosterInstance",payload:{curseImmune:true}});
  game=passAll(game);const before=structuredClone(game);
  assert.equal(root.apply(game,{requestId:"wrong",activityId:"root",promptId:"event:root",playerId:"b",expectedVersion:game.version}).status,403);assert.deepEqual(game,before);
  const result=resolve(game);assert.equal(result.ok,true,result.error);
  assert.equal(level(result.game.state,"abra"),103);assert.equal(level(result.game.state,"copy"),97);
  assert.equal(result.game.state.lingeringStatuses.find(s=>s.id==="shield").status,"active");
  const forged=structuredClone(result.game.state);forged.lingeringStatuses.find(s=>s.type===statusType).status="expired";
  assert.ok(require("../referee-save-guard.js").snapshotConflict(result.game,forged));
});
test("Inverse Candy is available to Taunt in Control timing and unavailable after Team Lock", t => {
  const game=fixture(t);game.state.interactionEvents=[];
  game.state.players[0].inventory.push({id:"toxic-owned",name:tokenName,type:"TOKEN",tokenDefinitionId:catalogId});
  const available=()=>require("../taunt-runtime.js").available(game.state,"a","toxic-owned",{game});
  assert.equal(available().ok,true,available().reason);
  game.state.phaseState["Kanto:G1"]={currentPhase:"battle",battlePhase:{substep:"teamLock"}};
  assert.equal(available().ok,false);
});

}

