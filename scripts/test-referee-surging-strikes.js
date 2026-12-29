"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const { passAll } = require("./referee-response-fixture.js");
const root = require("../referee-resolution-command.js");
const fixture = require("./surging-strikes-test-fixture");
const input = game => ({ requestId: "strikes", activityId: "root", promptId: "event:root", playerId: "a", expectedVersion: game.version });
test("Surging Strikes command resolves both targets, reloads, retries, guards snapshots and undoes as one decision", () => {
  const game=fixture();
  for(const player of game.state.players)Object.assign(player,{balance:700,perks:['Insurance Fraud']});
  const before=structuredClone(game);
  const result = root.apply(game, input(game)); assert.equal(result.ok, true, result.error);
  assert.deepEqual(game, before); assert.equal(result.resolution.outcomes.length, 2);
  assert.ok(result.resolution.outcomes.every(row => row.result === "resolved"));
  const saved = JSON.parse(JSON.stringify(result.game));
  assert.deepEqual(saved.state.players.map(p=>p.balance),[700,3700,700]);
  assert.equal(root.apply(saved, input(game)).duplicate, true);
  assert.equal(saved.state.interactionEvents[0].status, "resolved");
  const forged = structuredClone(saved.state); forged.pokemonRecords[1].buffs = [];
  assert.ok(require("../referee-save-guard.js").snapshotConflict(saved, forged));
  const undo = require("../referee-resolution-undo.js"), decision = saved.undoFoundation.decisions.at(-1);
  assert.equal(undo.reason(saved, decision), ""); undo.reverse(saved, decision);
  assert.deepEqual(saved.state.players.map(p=>p.balance),[700,700,700]);
  assert.deepEqual(saved.state.pokemonRecords, before.state.pokemonRecords);
  assert.equal(Object.keys(saved.surgingStrikesRolls).length, 2);
  for(const row of Object.values(saved.surgingStrikesRolls))delete row.plan.originalEvolution;
  const repeated = root.apply(saved, { ...input(saved), requestId: "replay" });
  assert.equal(repeated.ok, true, repeated.error);
  assert.deepEqual(repeated.game.state.players.map(p=>p.balance),[700,3700,700]);
  assert.deepEqual(repeated.resolution.outcomes, result.resolution.outcomes);
});
test("Surging Strikes revalidates its exact pair and blocks pending responses", () => {
  const game = fixture(false); assert.equal(root.apply(game, input(game)).ok, false);
  const ready = passAll(game); ready.state.interactionEvents[0].payload.targetPokemonIds = ["second", "abra"];
  const before = structuredClone(ready);
  assert.equal(root.apply(ready, input(ready)).ok, false); assert.deepEqual(ready, before);
});
for (const token of ["immunity", "teleport"]) test(`Surging Strikes ${token} response does not roll or partially apply`, () => {
  let game = fixture(false);
  game.state.players[1].inventory.push({ id: "response", type: "TOKEN", tokenDefinitionId: token, name: token });
  const declared = require("../referee-response-command.js").apply(game, { requestId: "respond", activityId: "root", promptId: "event:root", playerId: "b", inventoryRecordId: "response", expectedVersion: game.version });
  assert.equal(declared.ok, true, declared.error); game = passAll(declared.game);
  const step = require("../referee-priority.js").currentInteractionPromptStep(game.state.interactionEvents[0]);
  const resolved = require("../referee-response-resolution.js").apply(game, { requestId: "response-result", activityId: "root", promptId: step.id, playerId: "b", expectedVersion: game.version });
  assert.equal(resolved.ok, true, resolved.error);
  assert.equal(resolved.game.surgingStrikesRolls, undefined);
  assert.deepEqual(resolved.game.state.pokemonRecords, game.state.pokemonRecords);
  if (token === "teleport") {
    game = resolved.game;
    game.state.gym = 2; game.state.currentPhase = "action"; game.state.phaseState["Kanto:G2"] = { currentPhase: "action" };
    game.latestCompletedBattleTargets = { series: "Kanto", gym: 2, previewRequestId: "newer", pokemonIds: [] };
    const patch = require("../referee-lifecycle.js").settle(game.state, "boundary");
    require("../referee-teleport.js").settle(game, patch, "return");
    assert.equal(game.state.interactionEvents[0].payload.teleportReturn, true);
    game = passAll(game); const event = game.state.interactionEvents[0];
    const returned = root.apply(game, { ...input(game), activityId: event.id, promptId: `event:${event.id}` });
    assert.equal(returned.ok, true, returned.error);
    assert.equal(returned.resolution.outcomes.filter(row => row.result === "resolved").length, 2);
  }
});

function compensationVictim(g){const p=g.state.players.find(p=>p.id==='b');p.balance=2000;p.trainerClass='Rich Kid';p.trainerClassInstanceId='rich-b';(g.state.classStateByPlayerId||={}).b={className:'Rich Kid',instanceId:'rich-b'};return g;}
test('Compensation for successful owned Pokémon reroll follows source undo',()=>{const g=compensationVictim(fixture());const r=root.apply(g,input(g));assert.equal(r.ok,true,r.error);assert.equal(r.resolution.result,'resolved');assert.equal(r.game.state.players.find(p=>p.id==='b').balance,3000);assert.equal(r.game.state.classCompensationPayouts.length,1);const saved=JSON.parse(JSON.stringify(r.game)),u=require('../referee-resolution-undo'),d=saved.undoFoundation.decisions.at(-1);assert.equal(u.reason(saved,d),'');u.reverse(saved,d);assert.equal(saved.state.players.find(p=>p.id==='b').balance,2000);assert.equal(saved.state.classCompensationPayouts?.length||0,0);});

test('Compensation Surging Strikes excludes a protected rival when another target resolves',()=>{const g=compensationVictim(fixture());require('../token-control-effects').resolveSubstitutePlacement(g.state,{targetPokemonId:'abra'},{series:'Kanto',gym:1,makeId:()=> 'comp-shield'});const r=root.apply(g,input(g));assert.equal(r.ok,true,r.error);assert.equal(r.game.state.players.find(p=>p.id==='b').balance,2000);assert.equal(r.game.state.classCompensationPayouts?.length||0,0);});

for(const secondary of [false,true])for(const protect of [false,true])test('Presence protects exact target before loss, reload retry undo '+secondary+' '+protect,()=>{
 const g=fixture(),owner=g.state.players.find(p=>p.id==='b'),target='abra';g.members=[{userId:'host',role:'owner'},{userId:'bob',role:'player'}];Object.assign(owner,{siteUserId:'bob',trainerClass:'Ace Trainer',trainerClassInstanceId:'ace'});g.state.classStateByPlayerId={b:{className:'Ace Trainer',instanceId:'ace',presence:2,presenceGymKey:'Kanto:G1'}};
 if(secondary){Object.assign(owner,{trainerClass:'Sage',trainerClassInstanceId:'sage'});g.state.classStateByPlayerId.b={className:'Sage',instanceId:'sage'};Object.assign(require('../scripts/double-major-test-fixture')(g.state,'b','Ace Trainer'),{presence:2,presenceGymKey:'Kanto:G1'});}
 const staged=root.apply(g,input(g));assert.equal(staged.ok,true,staged.error);assert.equal(staged.resolution.result,'presenceChoice');assert.deepEqual(staged.game.state.pokemonRecords,g.state.pokemonRecords);assert.deepEqual(staged.game.state.players,g.state.players);assert.equal(Object.keys(staged.game.surgingStrikesRolls||{}).length,0);
 const choice=require('../class-presence-choice'),body={activityId:'root',playerId:'b',protect,pokemonIds:protect?[target]:[],requestId:'presence',expectedVersion:staged.game.version};assert.equal(choice.execute(staged.game,'host',body).status,403);const result=choice.execute(JSON.parse(JSON.stringify(staged.game)),'bob',body);assert.equal(result.ok,true,result.error);assert.equal(choice.execute(result.game,'bob',body).duplicate,true);
 const record=s=>secondary?s.doubleMajor.byPlayerId.b:s.classStateByPlayerId.b;assert.equal(record(result.game.state).presence,protect?1:2);
 assert.equal(Object.keys(result.game.surgingStrikesRolls||{}).length,protect?1:2);if(protect)assert.deepEqual(result.game.state.pokemonRecords.find(p=>p.id===target),g.state.pokemonRecords.find(p=>p.id===target));
 const undo=require('../referee-resolution-undo'),d=result.game.undoFoundation.decisions.at(-1);assert.equal(undo.reason(result.game,d),'');undo.reverse(result.game,d);assert.deepEqual(result.game.state.pokemonRecords,g.state.pokemonRecords);assert.equal(record(result.game.state).presence,2);
});

test('Surging Strikes collects both owners without drawing and all-protected resolution spends no replacement RNG',()=>{
 const g=fixture();g.members=[{userId:'alice',role:'player'},{userId:'bob',role:'player'}];g.state.classStateByPlayerId={};for(const [id,user] of [['a','alice'],['b','bob']]){Object.assign(g.state.players.find(p=>p.id===id),{siteUserId:user,trainerClass:'Ace Trainer',trainerClassInstanceId:id});g.state.classStateByPlayerId[id]={className:'Ace Trainer',instanceId:id,presence:2,presenceGymKey:'Kanto:G1'};}
 const choice=require('../class-presence-choice');let r=root.apply(g,input(g));assert.equal(r.resolution.result,'presenceChoice');r=choice.execute(r.game,'bob',{activityId:'root',playerId:'b',protect:true,pokemonIds:['abra'],requestId:'b',expectedVersion:r.game.version});assert.equal(r.ok,true,r.error);assert.equal(r.game.state.classStateByPlayerId.b.presence,2);assert.equal(Object.keys(r.game.surgingStrikesRolls||{}).length,0);
 r=choice.execute(r.game,'alice',{activityId:'root',playerId:'a',protect:true,pokemonIds:['second'],requestId:'a',expectedVersion:r.game.version});assert.equal(r.ok,true,r.error);assert.equal(Object.keys(r.game.surgingStrikesRolls||{}).length,0);assert.deepEqual(r.game.state.pokemonRecords,g.state.pokemonRecords);assert.equal(r.game.state.classStateByPlayerId.a.presence,1);assert.equal(r.game.state.classStateByPlayerId.b.presence,1);
});
test('Rookie redirect uses the captured Battle roster and draws only for the surviving Strikes targets',()=>{
 const g=fixture(false,true),s=g.state,e=s.interactionEvents[0];
 Object.assign(s.players[1],{trainerClass:'Youngster',trainerClassInstanceId:'young'});
 s.classStateByPlayerId={b:{className:'Youngster',instanceId:'young'}};
 for(const p of s.players)p.seriesPerformance=[{label:s.series,sagaPoints:p.id==='a'?9:0}];
 const o=require('../class-rookie-response').offer(g,e,'b');assert.deepEqual(o.options.map(t=>t.id),['alternate']);
 assert.equal(g.surgingStrikesRolls,undefined);
 const d=require('../referee-response-command').apply(g,{playerId:'b',activityId:e.id,promptId:o.promptId,requestId:'rookie',classAbility:'rookie-interference',originalId:'abra',replacementId:'alternate',expectedVersion:g.version});
 assert.ok(d.ok,d.error);const passed=passAll(d.game),r=require('../referee-response-resolution').apply(passed,{requestId:'redirect',activityId:e.id,promptId:d.response.promptStepId,playerId:'b',expectedVersion:passed.version});
 assert.ok(r.ok,r.error);const ready=passAll(JSON.parse(JSON.stringify(r.game)));
 const done=root.apply(ready,input(ready));assert.ok(done.ok,done.error);
 assert.deepEqual(Object.keys(done.game.surgingStrikesRolls).sort(),['alternate','second'].map(id=>JSON.stringify([e.id,id])).sort());
 const undo=require('../referee-resolution-undo'),decision=done.game.undoFoundation.decisions.at(-1);assert.equal(undo.reason(done.game,decision),'');
 undo.reverse(done.game,decision);assert.deepEqual(done.game.state.pokemonRecords,ready.state.pokemonRecords);
});
