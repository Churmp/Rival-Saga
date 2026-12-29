"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const root = require("../referee-resolution-command.js");
const { undeclaredFixture, passAll } = require("./referee-response-fixture.js");
function fixture(t, protect = false, complete = true) {
  assert.equal(root.supportedRoots["wicked-blow"], "Wicked Blow");
  const game = undeclaredFixture(), activity = game.state.interactionEvents[0], spent = game.state.tokenConsumptions[0];
  Object.assign(activity.payload,{tokenId:"wicked-blow",tokenName:"Wicked Blow",targetPokemonId:"abra",targetPlayerId:"b"});
  Object.assign(spent,{tokenDefinitionId:"wicked-blow",tokenName:"Wicked Blow"});
  Object.assign(spent.inventoryItem,{tokenDefinitionId:"wicked-blow",name:"Wicked Blow"});
  Object.assign(game.state.pokemonRecords[0],{name:"Charizard",currentSpecies:"Charizard",effectBuffs:[{id:"dev",type:"levelBonus",amount:3,duration:"permanent"}]});
  game.latestCompletedBattleTargets={series:"Kanto",gym:1,previewRequestId:"prior",pokemonIds:["abra"]};
  require("../wicked-blow-runtime.js").bind(game,activity);
  if(protect)require("../token-control-effects.js").resolveSubstitutePlacement(game.state,{targetPokemonId:"abra"},{series:"Kanto",gym:1,makeId:()=>"sub"});
  return complete ? passAll(game) : game;
}
test('Rookie Token redirect uses the saved Battle, never the latest roster',t=>{
 const g=fixture(t,false,false),s=g.state;
 for(const id of ['prior','new'])s.pokemonRecords.push({id,trainerId:'c',status:'Active',rosterType:'Active',name:'Blastoise',currentSpecies:'Blastoise'});
 g.wickedBlowSources.root.pokemonIds.push('prior');
 g.latestCompletedBattleTargets={series:'Kanto',gym:2,previewRequestId:'new',pokemonIds:['new']};
 const ready=require('./rookie-reward-fixture')(g,'','prior',['new','abra']);
 const result=root.apply(ready,input(ready));
 assert.ok(result.ok,result.error);
 const done=result.game;
 assert.equal(done.state.pokemonRecords.find(p=>p.id==='abra').currentSpecies,'Charizard');
 assert.notEqual(done.state.pokemonRecords.find(p=>p.id==='prior').currentSpecies,'Blastoise');
 const undo=require('../referee-resolution-undo'),d=done.undoFoundation.decisions.at(-1);
 assert.equal(undo.reason(done,d),'');undo.reverse(done,d);
 assert.deepEqual(done.state.pokemonRecords,s.pokemonRecords);
});

const input = game => ({requestId:"wicked",activityId:"root",promptId:"event:root",playerId:"a",expectedVersion:game.version});
test("current-tier read model never asks either player for an evolution choice", t => {
  const game=fixture(t);Object.assign(game.state.pokemonRecords[0],{name:"Eevee",currentSpecies:"Eevee"});
  game.members=[{userId:"actor"},{userId:"owner"}];game.state.players[0].siteUserId="actor";game.state.players[1].siteUserId="owner";
  const { view }=require("../wicked-blow-choice.js"), before=structuredClone(game);
  const owner=view(game,"owner"), actor=view(game,"actor");
  assert.deepEqual(owner.pending,[]);
  assert.deepEqual(actor.pending,[]);assert.deepEqual(game,before);
  assert.equal(owner.targets[0].preview.requiresOwnerChoice,false);
  assert.equal(owner.targets[0].preview.ok,true);
  assert.equal(owner.targets[0].preview.tierCalculation.replacementTier,'LC');
});
test('Dirty Tricks retains both historical rolls after reload and resolution undo',t=>{
  const game=fixture(t),event=game.state.interactionEvents[0];
  game.state.pokemonRecords.push({...game.state.pokemonRecords[0],id:'second',name:'Blastoise',currentSpecies:'Blastoise',effectBuffs:[]});
  Object.assign(event.payload,{dirtyTricks:true,targetPokemonIds:['abra','second'],targetPlayerIds:['b','b']});
  game.wickedBlowSources[event.id].pokemonIds.push('second');
  game.latestCompletedBattleTargets={series:'Kanto',gym:2,previewRequestId:'new',pokemonIds:[]};
  const result=root.apply(game,input(game));
  assert.ok(result.ok,result.error);
  const saved=JSON.parse(JSON.stringify(result.game)),undo=require('../referee-resolution-undo');
  const d=saved.undoFoundation.decisions.at(-1);
  assert.equal(undo.reason(saved,d),'');
  undo.reverse(saved,d);
  assert.deepEqual(saved.state.pokemonRecords,game.state.pokemonRecords);
  assert.equal(Object.keys(saved.wickedBlowRolls).length,2);
  const replay=root.apply(saved,{...input(saved),requestId:'pair-replay'});
  assert.ok(replay.ok,replay.error);
  assert.deepEqual(replay.game.state.pokemonRecords.map(p=>p.name),result.game.state.pokemonRecords.map(p=>p.name));
  const changed=structuredClone(saved);
  changed.wickedBlowRolls[Object.keys(changed.wickedBlowRolls)[1]].beforePokemon.name='changed';
  const before=structuredClone(changed);
  assert.equal(root.apply(changed,{...input(changed),requestId:'stale-replay'}).ok,false);
  assert.deepEqual(changed,before);
});
test("staged Wicked Blow resolves from historical identity, persists its roll and undoes development safely", t => {
  const game=fixture(t);
  for(const player of game.state.players)Object.assign(player,{balance:700,perks:['Insurance Fraud']});
  const before=structuredClone(game);
  const result=root.apply(game,input(game));assert.equal(result.ok,true,result.error);
  assert.equal(result.resolution.result,"resolved");assert.deepEqual(game,before);
  assert.deepEqual(result.game.state.pokemonRecords[0].effectBuffs,before.state.pokemonRecords[0].effectBuffs);
  assert.equal(Object.keys(result.game.wickedBlowRolls).length,1);
  const ceilings=result.game.state.lingeringStatuses.filter(s=>s.type==='evolutionary-ceiling');
  assert.equal(ceilings.length,1);assert.equal(ceilings[0].targetPokemonId,'abra');
  assert.equal(ceilings[0].maximumEvolutionTier,result.resolution.tierCalculation.currentTier);
  const saved=JSON.parse(JSON.stringify(result.game));
  assert.deepEqual(saved.state.players.map(p=>p.balance),[700,3700,700]);
  assert.equal(root.apply(saved,input(game)).duplicate,true);
  for (const mutate of [s=>{s.pokemonRecords[0].name="Charizard";s.pokemonRecords[0].baseSpecies="FORGED";},
    s=>{s.pokemonRecords[0].effectBuffs=[];},s=>{s.pokemonRecords=[];}]) {
    const incoming=structuredClone(saved.state);mutate(incoming);
    assert.ok(require("../referee-save-guard.js").snapshotConflict(saved,incoming));
  }
  const decision=saved.undoFoundation.decisions.at(-1), undo=require("../referee-resolution-undo.js");
  assert.equal(undo.reason(saved,decision),"");undo.reverse(saved,decision);
  assert.deepEqual(saved.state.players.map(p=>p.balance),[700,700,700]);
  assert.deepEqual(saved.state.pokemonRecords,before.state.pokemonRecords);
  assert.equal(saved.state.lingeringStatuses.filter(s=>s.type==='evolutionary-ceiling').length,0);
  assert.equal(Object.keys(saved.wickedBlowRolls).length,1,"undo retains the revealed outcome");
  for(const row of Object.values(saved.wickedBlowRolls))delete row.plan.originalEvolution;
  const replay=root.apply(saved,{...input(saved),requestId:"wicked-replay"});
  assert.equal(replay.ok,true,replay.error);
  assert.deepEqual(replay.game.state.players.map(p=>p.balance),[700,3700,700]);
  assert.equal(replay.resolution.replacementPokemon.name,result.resolution.replacementPokemon.name);
  assert.equal(replay.game.state.lingeringStatuses.filter(s=>s.type==='evolutionary-ceiling').length,1);
});
test("Substitute stops Wicked Blow without generating a replacement roll", t => {
  const game=fixture(t,true), before=structuredClone(game.state.pokemonRecords);
  const result=root.apply(game,input(game));assert.equal(result.ok,true,result.error);
  assert.equal(result.resolution.result,"negated");assert.deepEqual(result.game.state.pokemonRecords,before);
  assert.equal(result.game.wickedBlowRolls,undefined);
  assert.equal(result.game.state.lingeringStatuses.some(s=>s.type==='evolutionary-ceiling'),false);
});

for (const token of ["immunity","smokescreen","teleport"]) test(`Wicked Blow ${token} uses authoritative responses and retained historical source`, t => {
  let game=fixture(t,false,false);
  game.state.players[1].inventory.push({id:"response-token",name:token,type:"TOKEN",tokenDefinitionId:token});
  if(token==="smokescreen"){
    t.mock.method(require("node:crypto"),"randomInt",()=>0);
    game.state.pokemonRecords.push({id:"redirect",trainerId:"a",name:"Charizard",rosterType:"Active",status:"Active"});
    game.wickedBlowSources.root.pokemonIds.push("redirect");
  }
  const declared=require("../referee-response-command.js").apply(game,{requestId:"response",activityId:"root",promptId:"event:root",playerId:"b",inventoryRecordId:"response-token",expectedVersion:game.version});
  assert.equal(declared.ok,true,declared.error);game=passAll(declared.game);
  const step=require("../referee-priority.js").currentInteractionPromptStep(game.state.interactionEvents[0]);
  const response=require("../referee-response-resolution.js").apply(game,{requestId:"response-resolution",activityId:"root",promptId:step.id,playerId:"b",targetPokemonId:token==="smokescreen"?"redirect":"",expectedVersion:game.version});
  assert.equal(response.ok,true,response.error);game=response.game;
  assert.equal(game.wickedBlowRolls,undefined);
  if(token==="immunity"){assert.equal(game.state.interactionEvents[0].resolution,"negated");return;}
  if(token==="teleport"){
    game.state.gym=2;game.state.currentPhase="action";game.state.phaseState["Kanto:G2"]={currentPhase:"action"};
    game.latestCompletedBattleTargets={series:"Kanto",gym:2,previewRequestId:"newer",pokemonIds:[]};
    const patch=require("../referee-lifecycle.js").settle(game.state,"boundary");require("../referee-teleport.js").settle(game,patch,"return");
    assert.equal(game.state.interactionEvents[0].payload.teleportReturn,true);
  }
  game=passAll(game);const event=game.state.interactionEvents[0];
  const result=root.apply(game,{...input(game),activityId:event.id,promptId:`event:${event.id}`});
  assert.equal(result.ok,true,result.error);assert.equal(result.resolution.result,"resolved");
  assert.equal(result.resolution.pokemon.id,token==="smokescreen"?"redirect":"abra");
});

function compensationVictim(g){const p=g.state.players.find(p=>p.id==='b');p.balance=2000;p.trainerClass='Rich Kid';p.trainerClassInstanceId='rich-b';(g.state.classStateByPlayerId||={}).b={className:'Rich Kid',instanceId:'rich-b'};return g;}
test('Compensation for successful owned Pokémon reroll follows source undo',()=>{const g=compensationVictim(fixture());const r=root.apply(g,input(g));assert.equal(r.ok,true,r.error);assert.equal(r.resolution.result,'resolved');assert.equal(r.game.state.players.find(p=>p.id==='b').balance,3000);assert.equal(r.game.state.classCompensationPayouts.length,1);const saved=JSON.parse(JSON.stringify(r.game)),u=require('../referee-resolution-undo'),d=saved.undoFoundation.decisions.at(-1);assert.equal(u.reason(saved,d),'');u.reverse(saved,d);assert.equal(saved.state.players.find(p=>p.id==='b').balance,2000);assert.equal(saved.state.classCompensationPayouts?.length||0,0);});

test('Compensation blocked Wicked Blow does not pay',()=>{const g=compensationVictim(fixture(undefined,true)),r=root.apply(g,input(g));assert.equal(r.ok,true,r.error);assert.equal(r.game.state.players.find(p=>p.id==='b').balance,2000);assert.equal(r.game.state.classCompensationPayouts?.length||0,0);});
for(const protect of [true,false])test('Wicked Blow Presence connects before replacement and restores counter on undo '+protect,t=>{
 const g=fixture(t);g.members=[{userId:'host',role:'owner'},{userId:'bob',role:'player'}];Object.assign(g.state.players[1],{siteUserId:'bob',trainerClass:'Ace Trainer',trainerClassInstanceId:'ace'});g.state.classStateByPlayerId={b:{className:'Ace Trainer',instanceId:'ace',presence:2,presenceGymKey:'Kanto:G1'}};
 const staged=root.apply(g,input(g),'now');assert.ok(staged.ok,staged.error);assert.equal(staged.resolution.result,'presenceChoice');assert.deepEqual(staged.game.state.pokemonRecords,g.state.pokemonRecords);assert.equal(Object.keys(staged.game.wickedBlowRolls||{}).length,0);
 const api=require('../class-presence-choice'),c={activityId:'root',playerId:'b',protect,requestId:'presence',expectedVersion:staged.game.version};assert.equal(api.execute(staged.game,'host',c).status,403);
 const r=api.execute(JSON.parse(JSON.stringify(staged.game)),'bob',c,'later');assert.ok(r.ok,r.error);assert.equal(api.execute(r.game,'bob',c).duplicate,true);assert.equal(r.game.state.classStateByPlayerId.b.presence,protect?1:2);assert.equal(r.resolution.result,protect?'negated':'resolved');if(protect)assert.deepEqual(r.game.state.pokemonRecords,g.state.pokemonRecords);
 const undo=require('../referee-resolution-undo'),d=r.game.undoFoundation.decisions.at(-1);assert.equal(undo.reason(r.game,d),'');undo.reverse(r.game,d);assert.equal(r.game.state.classStateByPlayerId.b.presence,2);
});
