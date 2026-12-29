"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const { undeclaredFixture, passAll } = require("./referee-response-fixture.js");
const taunt = require("../taunt-runtime.js"), roots = require("../referee-resolution-command.js");
function fixture(tokenId = "rare-candy") {
  const game = undeclaredFixture(), event = game.state.interactionEvents[0], spent = game.state.tokenConsumptions[0];
  game.state.currentPhase = "shop"; game.state.phaseState = { "Kanto:G1": { currentPhase: "shop", flowState: "shopping" } };
  event.phase = "shop"; event.targetPlayerId = "b";
  Object.assign(event.payload, { tokenId: "taunt", tokenName: "Taunt", targetPlayerId: "b", inventoryRecordId: "forced", speciesName: "" });
  Object.assign(spent, { tokenDefinitionId: "taunt", tokenName: "Taunt" });
  Object.assign(spent.inventoryItem, { tokenDefinitionId: "taunt", name: "Taunt" });
  game.state.players[1].inventory.push({ id: "forced", type: "TOKEN", tokenDefinitionId: "rare-candy", name: "Rare Candy" });
  if (tokenId === "clear-smog") Object.assign(game.state.players[1].inventory.at(-1), { tokenDefinitionId: tokenId, name: "Clear Smog" });
  if (tokenId === "steal-token") { Object.assign(game.state.players[1].inventory.at(-1), {tokenDefinitionId:tokenId,name:"Steal"}); game.state.pokemonRecords.push({id:"rival",name:"Abra",trainerId:"c",status:"Active",rosterType:"Active"}); }
  for (const p of game.state.players) p.balance = 5000;
  return game;
}
const query = game => taunt.selection(game.state, "a", "b", "forced", { excludeActivityId: "root", game });
test('Delayed paired Taunt can return with only the second original Token available',()=>{
  const game=fixture(),event=game.state.interactionEvents[0];
  Object.assign(event.payload,{dirtyTricks:true,targetPlayerId:'c',targetPlayerIds:['c','b'],
    resourceSelections:[{playerId:'c',resourceId:'gone'},{playerId:'b',resourceId:'forced'}]});
  assert.equal(taunt.returnEligibility(game.state,event,game).ok,true);
  game.state.players[1].inventory.find(i=>i.id==='forced').reserved=true;
  assert.equal(taunt.returnEligibility(game.state,event,game).ok,false);
});
test('Rookie immunity matches the Taunt picker and the exact forced Token selection',()=>{
  const g=fixture(),s=g.state;
  Object.assign(s.players[0],{trainerClass:'Youngster',trainerClassInstanceId:'young'});
  s.classStateByPlayerId={a:{className:'Youngster',instanceId:'young'}};
  for(const p of s.players)p.seriesPerformance=[{label:s.series,sagaPoints:p.id==='b'?7:1}];
  assert.match(query(g).reason,/leader/);
  assert.equal(taunt.choices(s,'a','root',g).find(r=>r.inventoryRecordId==='forced').available,false);
  s.players[0].seriesPerformance[0].sagaPoints=7;
  assert.ok(query(g).ok);
});

for (const tokenId of ["wicked-blow","surging-strikes"]) test(`Taunt hands off ${tokenId} using authoritative history without choosing the target or rolling`, () => {
  let game=fixture();Object.assign(game.state.players[1].inventory.at(-1),{tokenDefinitionId:tokenId,name:tokenId === "wicked-blow" ? "Wicked Blow" : "Surging Strikes"});
  if(tokenId === "surging-strikes")game.state.pokemonRecords.push({id:"second",name:"Charizard",trainerId:"a",status:"Active",rosterType:"Active"});
  Object.assign(game.state.pokemonRecords[0],{name:"Sylveon",currentSpecies:"Sylveon"});
  game.latestCompletedBattleTargets={series:"Kanto",gym:1,previewRequestId:"prior",pokemonIds:game.state.pokemonRecords.map(p=>p.id)};
  assert.equal(taunt.selection(game.state,"a","b","forced",{excludeActivityId:"root",game}).ok,true);
  game=passAll(game);
  const result=roots.apply(game,{requestId:"taunt-wicked",activityId:"root",promptId:"event:root",playerId:"a",expectedVersion:game.version});
  assert.equal(result.ok,true,result.error);
  const child=result.game.state.interactionEvents.find(e=>e.id===result.resolution.forcedDeclarationId);
  assert.equal(child.payload.effectContractId,tokenId);assert.equal(child.payload.declaringPlayerId,"b");
  assert.equal(child.payload.draftSelections.targetPokemonId,"");assert.equal(result.game.wickedBlowRolls,undefined);assert.equal(result.game.surgingStrikesRolls,undefined);
  assert.ok(result.game.state.players[1].inventory.some(item=>item.id==="forced"));
});
test("Taunt legal-use probing preserves state and excludes responses, missing targets, cooldown and Embargo", () => {
  const game = fixture(), before = structuredClone(game);
  assert.equal(query(game).ok, true); assert.deepEqual(game, before);
  assert.equal(taunt.selection(game.state, "a", "b", "item-immunity", { excludeActivityId: "root" }).ok, false);
  for (const mutate of [g => { g.state.pokemonRecords = []; },
    g => { g.state.players[1].inventory.at(-1).reserved = true; },
    g => { g.state.players[1].inventory.push(structuredClone(g.state.players[1].inventory.at(-1))); },
    g => { g.state.players[1].inventory.at(-1).tokenRuntimeState = { kind: "cooldown", status: "active", createdSeries: "Kanto", createdGym: 1, cooldownGyms: 2, anchorPhase: "shop" }; },
    g => { require("../token-control-effects.js").resolveEmbargo(g.state, { targetPlayerId: "b", sourceEffectId: "embargo" }); }]) {
    const blocked = fixture(); mutate(blocked); const snapshot = structuredClone(blocked);
    assert.equal(query(blocked).ok, false); assert.deepEqual(blocked, snapshot);
  }
  require("../token-control-effects.js").resolvePayday(game.state, {actorPlayerId:"a",targetPlayerId:"a",sourceEffectId:"payday"});
  game.state.players[1].balance=0;
  assert.ok(query(game).ok,'A forced Rare Candy does not affect the Payday holder.');
});
for (const tokenId of ["rare-candy", "clear-smog", "steal-token"]) test(`Taunt ${tokenId} hands exact Token to its owner without preselecting targets or consuming it; persisted retry and undo are safe`, () => {
  const game = passAll(fixture(tokenId)), input = { requestId: "taunt", activityId: "root", promptId: "event:root", playerId: "a", expectedVersion: game.version };
  const result = roots.apply(game, input); assert.equal(result.ok, true, result.error);
  const next = JSON.parse(JSON.stringify(result.game)), child = next.state.interactionEvents[0];
  assert.equal(child.payload.tauntParentId, "root"); assert.equal(child.actorPlayerId, "b");
  assert.equal(child.payload.exactInventoryRecordId, "forced"); assert.equal(child.payload.draftSelections.targetPokemonId, "");
  assert.equal(next.state.tokenConsumptions.length, 1); assert.ok(next.state.players[1].inventory.some(i => i.id === "forced"));
  assert.equal(roots.apply(next, input).duplicate, true);
  const forged = structuredClone(next.state); forged.interactionEvents.shift();
  assert.ok(require("../referee-save-guard.js").snapshotConflict(next, forged));
  const undo = require("../referee-resolution-undo.js"), decision = next.undoFoundation.decisions.at(-1);
  require("../provisional-declaration-runtime.js").updateDraft(child, { targetPokemonId: "abra" }, 1, "later");
  assert.equal(undo.reason(next, decision), ""); undo.reverse(next, decision);
  assert.equal(next.state.interactionEvents.some(a => a.payload?.tauntParentId), false);
});
test("Taunt resolves without a forced use when Safeguard protects or the exact Token became unusable", () => {
  for (const mutate of [g => { require("../token-control-effects.js").resolveSafeguard(g.state, { targetPlayerId: "b", sourceEffectId: "safe" }); },
    g => { g.state.players[1].inventory = []; }]) {
    const game = fixture(); mutate(game); const ready = passAll(game);
    const result = roots.apply(ready, { requestId: "no-effect", activityId: "root", promptId: "event:root", playerId: "a", expectedVersion: ready.version });
    assert.equal(result.ok, true, result.error); assert.equal(result.resolution.result, "noEffect");
    assert.equal(result.game.state.interactionEvents.some(a => a.payload?.tauntParentId), false);
  }
});
for (const name of ["Immunity", "Teleport", "Smokescreen"]) test(`Taunt response handling: ${name}`, t => {
  let game = fixture(); const tokenId = name.toLowerCase();
  game.state.players[1].inventory.push({ id: "reaction", name, type: "TOKEN", tokenDefinitionId: tokenId });
  if (tokenId === "smokescreen") t.mock.method(require("node:crypto"), "randomInt", () => 2);
  const declared = require("../referee-response-command.js").apply(game, { requestId: "react", activityId: "root", promptId: "event:root", playerId: "b", inventoryRecordId: "reaction", expectedVersion: game.version });
  assert.equal(declared.ok, true, declared.error); game = passAll(declared.game);
  const resolved = require("../referee-response-resolution.js").apply(game, { requestId: "resolve-react", activityId: "root", promptId: "response:referee-response:react", playerId: "b", expectedVersion: game.version });
  assert.equal(resolved.ok, true, resolved.error); game = JSON.parse(JSON.stringify(resolved.game));
  assert.equal(game.state.interactionEvents.some(a => a.payload?.tauntParentId), false);
  if (tokenId === "immunity") assert.equal(game.state.interactionEvents[0].resolution, "negated");
  if (tokenId === "smokescreen") {
    assert.equal(game.state.interactionEvents[0].payload.targetPlayerId, "b"); // Rolled Trainer does not own the selected exact Token.
  }
  if (tokenId === "teleport") {
    game.state.gym = 2; game.state.phaseState["Kanto:G2"] = { currentPhase: "shop", flowState: "shopping" };
    const patch = require("../referee-lifecycle.js").settle(game.state);
    require("../referee-teleport.js").settle(game, patch);
    assert.equal(game.state.interactionEvents[0].payload.teleportReturn, true);
  }
  if (tokenId !== "immunity") {
    game = passAll(game); const event = game.state.interactionEvents[0];
    const result = roots.apply(game, { requestId: "finish", activityId: event.id, promptId: `event:${event.id}`, playerId: "a", expectedVersion: game.version });
    assert.equal(result.ok, true, result.error); assert.ok(result.resolution.forcedDeclarationId);
    assert.equal(result.game.state.tokenConsumptions.length, 2);
  }
});
test("Counterspell restores negated Taunt without opening a forced use", () => {
  let game = fixture(); game.state.players[0].inventory.push({ id: "counter", name: "Counterspell", type: "TOKEN", tokenDefinitionId: "counterspell" });
  const respond = require("../referee-response-command.js"), resolve = require("../referee-response-resolution.js");
  let result = respond.apply(game, { requestId: "immunity", activityId: "root", promptId: "event:root", playerId: "b", inventoryRecordId: "item-immunity", expectedVersion: game.version });
  assert.equal(result.ok, true, result.error); game = result.game;
  result = respond.apply(game, { requestId: "counter", activityId: "root", promptId: "response:referee-response:immunity", playerId: "a", inventoryRecordId: "counter", expectedVersion: game.version });
  assert.equal(result.ok, true, result.error); game = passAll(result.game);
  result = resolve.apply(game, { requestId: "restore", activityId: "root", promptId: "response:referee-response:counter", playerId: "a", expectedVersion: game.version });
  assert.equal(result.ok, true, result.error); game = passAll(result.game);
  result = resolve.apply(game, { requestId: "negate", activityId: "root", promptId: "response:referee-response:immunity", playerId: "b", expectedVersion: game.version });
  assert.equal(result.ok, true, result.error);
  assert.equal(result.game.state.interactionEvents.some(a => a.payload?.tauntParentId), false);
  assert.equal(result.game.state.players[0].inventory.find(i => i.id === "item-root").tokenRuntimeState.kind, "cooldown");
});

test('Taunt rejects circular forced choices after the declaring Token is consumed',()=>{
 const game=fixture();game.state.players.forEach(p=>p.inventory=[]);
 game.state.players[0].inventory.push({id:'parent-token',type:'TOKEN',name:'Taunt',tokenDefinitionId:'taunt'});
 game.state.players[1].inventory.push({id:'nested-token',type:'TOKEN',name:'Taunt',tokenDefinitionId:'taunt'});
 const parent=game.state.interactionEvents[0];Object.assign(parent.payload,{effectContractId:'taunt',declarationStage:'provisional',exactInventoryRecordId:'parent-token'});
 const before=structuredClone(game);
 assert.equal(taunt.available(game.state,'b','nested-token',{excludeActivityId:parent.id}).ok,false);
 assert.deepEqual(game,before);
 game.state.players[0].inventory.push({id:'final-token',type:'TOKEN',name:'Payday',tokenDefinitionId:'payday'});
 assert.equal(taunt.available(game.state,'b','nested-token',{excludeActivityId:parent.id}).ok,true);
});

test('Taunt can force Youngster Incinerate with an immune leader and another eligible rival',()=>{
 const game=fixture(),s=game.state;
 Object.assign(s.players[1],{trainerClass:'Youngster',trainerClassInstanceId:'young'});
 s.classStateByPlayerId={b:{className:'Youngster',instanceId:'young'}};
 for(const p of s.players)p.seriesPerformance=[{label:s.series,sagaPoints:p.id==='a'?5:1}];
 Object.assign(s.players[1].inventory.find(i=>i.id==='forced'),{tokenDefinitionId:'incinerate',name:'Incinerate'});
 s.players[0].inventory.push({id:'immune',name:'Leftovers',type:'ITEM'});
 s.players[2].inventory.push({id:'eligible',name:'Leftovers',type:'ITEM'});
 const before=structuredClone(game),result=query(game);
 assert.ok(result.ok,result.reason);
 assert.deepEqual(game,before);
});

test('Taunt current-scope audit: authoritative roots obey normal timing and legal-use requirements',()=>{
 const contract=require('../token-effect-contract.js');
 for(const id of [...Object.keys(roots.supportedRoots),'ditto-token']){
  const game=fixture(),definition=contract.definitionFor(id);
  const classAbility=Object.keys(require('../class-copy-registry')).some(key=>key.endsWith('.'+id));
  if((!definition&&classAbility)||['birthright','champion-s-tribute','forced-retirement',...Object.keys(require('../perk-inventory-control').names),...Object.keys(require('../perk-development-rules').names),...Object.keys(require('../perk-class-change').names),'drag-under','venom-seal','fully-paralyzed','encore-training',
    'liberation-tactics','mass-liberation','sound-ko-silence','permafrost','seasonal','scientist-lab','screech','ruin-workshop','artifact-find','scrap-metal',
    'catch-juggle','roster-juggle','prop-juggle','ability-hex-curse','dragons-presence','stance-swap','downhill-target','cold-tax','dark-sage'].includes(id)){
   // Sharing the Referee window does not make a Class or Perk an inventory Token.
   assert.equal(definition,null);
   Object.assign(game.state.players[1].inventory.find(i=>i.id==='forced'),{tokenDefinitionId:id,name:id});
   assert.equal(query(game).ok,false,id);
   continue;
  }
  const item=game.state.players[1].inventory.find(i=>i.id==='forced');Object.assign(item,{tokenDefinitionId:id,name:definition.name});
  // Source-bound responses and phase-exclusive roots cannot be forced by Control Taunt.
  if(!definition.usesControlTiming||definition.isResponse||['purge-curse','parting-shot'].includes(id)){
   const before=structuredClone(game);assert.equal(query(game).ok,false,id);assert.deepEqual(game,before);continue;
  }
  if(id==='foresight-curse')for(let i=0;i<5;i++)game.state.pokemonRecords.push({id:'audit-foresight-'+i,name:'Abra',trainerId:'c',status:'Active',rosterType:'Active'});
  game.state.players[0].inventory.push({id:'final',name:'Payday',type:'TOKEN',tokenDefinitionId:'payday'}, {id:'resource',name:'Leftovers',type:'ITEM'});
  game.state.players[2].inventory.push({id:'other-resource',name:'Leftovers',type:'ITEM'});
  if(id==='unban-token')require('../token-control-effects.js').resolveExtraBan(game.state,{actorPlayerId:'a',speciesName:'Abra',sourceEffectId:'ban'});
  if(id==='devolve-token')Object.assign(game.state.pokemonRecords[0],{name:'Kadabra',currentSpecies:'Kadabra'});
  if(id==='steal-token')game.state.pokemonRecords.push({id:'audit-rival',name:'Abra',trainerId:'c',status:'Active',rosterType:'Active'});
  if(id==='revenge')require('./revenge-test-fixture').prepare(game,'b','c');
  if(id==='arena-trap'){
   game.state.pokemonRecords.push({id:'audit-rival',name:'Gible',trainerId:'c',status:'Active',rosterType:'Active'});
   assert.equal(query(game).ok,false,'Arena Trap cannot be forced in Shopping');
   game.state.currentPhase='action';
   game.state.phaseState['Kanto:G1']={currentPhase:'action'};
   game.state.interactionEvents[0].phase='action';
  }
  if(id==='surging-strikes')game.state.pokemonRecords.push({id:'second',name:'Charizard',trainerId:'c',status:'Active',rosterType:'Active'});
  if(['wicked-blow','surging-strikes'].includes(id))Object.assign(game.state.pokemonRecords[0],{name:'Sylveon',currentSpecies:'Sylveon'});
  if(['wicked-blow','surging-strikes'].includes(id))game.latestCompletedBattleTargets={series:'Kanto',gym:1,previewRequestId:'audit',pokemonIds:game.state.pokemonRecords.map(p=>p.id)};
  const before=structuredClone(game),result=query(game);
  assert.equal(result.ok,true,id+': '+result.reason);assert.deepEqual(game,before);
 }
});

test('Taunt recognizes Rebrand and keeps the forced Token owner in control', () => {
 const game=fixture(),item=game.state.players[1].inventory.find(i=>i.id==='forced');
 Object.assign(item,{tokenDefinitionId:'rebrand',name:'Rebrand'});
 assert.equal(query(game).ok,true);
 const ready=passAll(game),result=roots.apply(ready,{requestId:'force-rebrand',activityId:'root',promptId:'event:root',playerId:'a',expectedVersion:ready.version});
 assert.equal(result.ok,true,result.error);
 const child=result.game.state.interactionEvents.find(e=>e.payload?.tauntParentId==='root');
 assert.equal(child.payload.effectContractId,'rebrand');assert.equal(child.actorPlayerId,'b');
});

test('Taunt hands off Infestation without selecting its Trainer or establishing a hazard',()=>{
 const game=fixture();Object.assign(game.state.players[1].inventory.at(-1),{tokenDefinitionId:'infestation',name:'Infestation'});
 assert.equal(query(game).ok,true);
 const ready=passAll(game),result=roots.apply(ready,{requestId:'taunt-infestation',activityId:'root',promptId:'event:root',playerId:'a',expectedVersion:ready.version});
 assert.equal(result.ok,true,result.error);
 const child=result.game.state.interactionEvents.find(e=>e.id===result.resolution.forcedDeclarationId);
 assert.equal(child.payload.effectContractId,'infestation');assert.equal(child.payload.declaringPlayerId,'b');
 assert.ok(!child.payload.draftSelections.targetPlayerId);
 assert.equal(result.game.state.lingeringStatuses.filter(s=>s.type==='infestation').length,0);
 assert.ok(result.game.state.players[1].inventory.some(i=>i.id==='forced'));
});

test('Taunt hands Class Change to its owner without starting or choosing the Class wheel',()=>{
 const game=fixture();Object.assign(game.state.players[1].inventory.at(-1),{tokenDefinitionId:'class-change',name:'Class Change'});
 assert.equal(query(game).ok,true);const ready=passAll(game),result=roots.apply(ready,{requestId:'force-class',activityId:'root',promptId:'event:root',playerId:'a',expectedVersion:ready.version});assert.equal(result.ok,true,result.error);
 const child=result.game.state.interactionEvents.find(e=>e.payload?.tauntParentId==='root');assert.equal(child.payload.effectContractId,'class-change');assert.equal(child.actorPlayerId,'b');assert.equal(result.game.state.classAcquisitions?.length||0,0);assert.ok(result.game.state.players[1].inventory.some(i=>i.id==='forced'));
});
test('Insurance Fraud pays on applied taunt and follows resolution undo',()=>{
  let game=fixture();
  const owner=game.state.players.find(p=>p.id==='b');
  owner.perks=['Insurance Fraud'];
  const balance=Number(owner.balance||0);
  game=passAll(game);
  const body={requestId:'insured',activityId:'root',promptId:'event:root',playerId:'a',expectedVersion:game.version};
  const result=roots.apply(game,body);
  assert.equal(result.ok,true,result.error);
  const saved=JSON.parse(JSON.stringify(result.game));
  assert.equal(saved.state.players.find(p=>p.id==='b').balance,balance+3000);
  assert.equal(roots.apply(saved,body).duplicate,true);
  const undo=require('../referee-resolution-undo'),decision=saved.undoFoundation.decisions.at(-1);
  assert.equal(undo.reason(saved,decision),'');
  undo.reverse(saved,decision);
  assert.equal(Number(saved.state.players.find(p=>p.id==='b').balance||0),balance);
});
