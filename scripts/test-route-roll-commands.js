"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const commands = require("../route-roll-commands.js");
const undo = require("../undo-commands.js");
function fixture() {
  const residents = ["Pikachu", "Eevee", "Abra"].map(name => ({ residentId: name, speciesId: name.toLowerCase(), displayName: name, permanent: true, encounterWeight: 1, battleTier: { id: "lc" }, routeId: "route-1" }));
  const result = { resultId: "result", playerId: "a", opportunityId: "opportunity", routeId: "route-1", routeNumber: 1, status: "unresolved", currentRevision: 1,
    revisions: [{ ...residents[0], revisionNumber: 1 }], publicDiscoveryEvents: [], finalizedAcquisitionId: "" };
  return { version: 1, members: [{ userId: "host", role: "owner" }, { userId: "actor" }], state: { series: "Kanto", gym: 3, currentPhase: "action", phaseState: {}, log: [],
    players: [{ id: "a", name: "A", siteUserId: "actor", inventory: [{ id: "token", canonicalId: "reroll-token" }] }],
    pokemonRecords: [{ id: "owned", trainerId: "a", name: "Pikachu", status: "Active" }],
    v2: { actionPhaseBySeriesId: { Kanto: { actions: [{ actionId: "action", playerId: "a", gym: 3, resultId: "result" }] } },
      routeEffectOperationsBySeriesId: { Kanto: [] }, routeEncounterBySeriesId: { Kanto: { seriesId: "Kanto", revision: 1, counters: {}, routes: [{ routeId: "route-1", routeNumber: 1, residents,
        suppressions: [], publicDiscoveryResidentIds: ["Pikachu"], pendingEncounterOpportunities: [{ opportunityId: "opportunity", playerId: "a", status: "consumed", temporaryResidents: [] }], encounterResults: [result] }] } } } } };
}
const input = (command = "token-reroll") => ({ command, playerId: "a", actionId: "action", tokenId: command === "token-reroll" ? "token" : "", requestId: "request", expectedVersion: 1 });
const resultOf = game => game.state.v2.routeEncounterBySeriesId.Kanto.routes[0].encounterResults[0];
function settle(game) {
  game=require('./referee-response-fixture').passAll(game);
  const event=game.state.interactionEvents[0];
  const result=require('../referee-resolution-command').apply(game,{requestId:'resolve-'+game.version,expectedVersion:game.version,activityId:event.id,promptId:'event:'+event.id,playerId:'a'},'now');
  assert.equal(result.ok,true,result.error);return result.game;
}
test('paid reroll opens responses, replaces only at resolution, survives reload and whole-use undo',()=>{
 const game=fixture(),declared=commands.execute(game,'actor',input(),'now');assert.equal(declared.ok,true,declared.error);
 assert.equal(resultOf(declared.game).currentRevision,1);assert.equal(declared.game.state.players[0].inventory.length,0);
 assert.equal(commands.execute(declared.game,'actor',input(),'later').duplicate,true);
 assert.equal(commands.execute(declared.game,'actor',{...input('duplicate-reroll'),requestId:'overlap',expectedVersion:declared.game.version},'now').ok,false);
 const resolved=settle(JSON.parse(JSON.stringify(declared.game)));assert.equal(resultOf(resolved).currentRevision,2);
 const decision=resolved.undoFoundation.decisions.at(-1);
 const reversed=undo.execute(resolved,'host',{command:'undo-referee-use',decisionId:decision.id,requestId:'undo',expectedVersion:resolved.version},'later');
 assert.equal(reversed.ok,true,reversed.error);
 assert.equal(resultOf(reversed.game).currentRevision,1);assert.equal(reversed.game.state.players[0].inventory.length,1);
 const replay=commands.execute(JSON.parse(JSON.stringify(reversed.game)),'actor',{...input(),requestId:'replay',expectedVersion:reversed.game.version},'later');assert.equal(replay.ok,true,replay.error);
 assert.equal(resultOf(settle(replay.game)).revisions.at(-1).residentId,resultOf(resolved).revisions.at(-1).residentId);
});

test("retired free duplicate reroll rejects without mutation", () => {
  const game = fixture(), next = commands.execute(game, "actor", input("duplicate-reroll"), "now");
  assert.equal(next.ok, false); assert.match(next.error,/Free duplicate/);
  game.state.pokemonRecords = [];
  assert.equal(commands.execute(game, "actor", input("duplicate-reroll"), "now").ok, false);
});
test("reject wrong actor, closed phase, stale version, forged RNG and invalid token without mutation", () => {
  assert.equal(commands.execute(fixture(), "host", input(), "now").status, 403);
  const rolled = commands.execute(fixture(), "actor", input(), "now");
  assert.equal(commands.execute(rolled.game, "actor", { ...input(), command: "duplicate-reroll" }, "later").status, 409);
  for (const mutate of [g => { g.state.currentPhase = "battle"; }, g => { g.version++; }, g => { g.state.players[0].inventory = []; }, g => { resultOf(g).status = "acquired"; }]) {
    const game = fixture(); mutate(game); const before = structuredClone(game);
    assert.equal(commands.execute(game, "actor", input(), "now").ok, false); assert.deepEqual(game, before);
  }
  for (const field of ["seed", "residentId", "result", "ownedPokemon"]) assert.equal(commands.execute(fixture(), "actor", { ...input(), [field]: "forged" }, "now").status, 400);
});
test("snapshot guard protects roll history and acquisition settlement", () => {
  const game = fixture(), incoming = structuredClone(game.state);
  const result = incoming.v2.routeEncounterBySeriesId.Kanto.routes[0].encounterResults[0];
  result.status = "acquired"; result.finalizedAcquisitionId = "acquisition";
  assert.match(commands.snapshotConflict(game, incoming), /server-owned/);
  result.revisions[0].displayName = "Mew";
  assert.match(commands.snapshotConflict(game, incoming), /server-owned/);
});

test('B2.1 Embargo blocks Token rerolls; retired free rerolls remain unavailable',()=>{
 const game=fixture();require('../token-control-effects.js').resolveEmbargo(game.state,{sourceEffectId:'embargo',targetPlayerId:'a'});
 const before=structuredClone(game),blocked=commands.execute(game,'actor',input(),'now');assert.match(blocked.error,/Embargo/);assert.deepEqual(game,before);
 const free=commands.execute(game,'actor',input('duplicate-reroll'),'now');assert.equal(free.ok,false);assert.match(free.error,/Free duplicate/);
});

test('Payday charges at declaration only, including after reload and resolution',()=>{
 const game=require('./payday-test-helper').attach(fixture());const result=commands.execute(game,'actor',input(),'now');assert.equal(result.ok,true,result.error);
 assert.equal(result.game.state.players[0].balance,4000);const resolved=settle(JSON.parse(JSON.stringify(result.game)));
 assert.equal(resolved.state.players[0].balance,4000);assert.equal(resolved.paydayPaymentReceipts.length,1);
 const command={command:'undo-referee-use',decisionId:resolved.undoFoundation.decisions.at(-1).id,requestId:'refund-payday',expectedVersion:resolved.version};
 const refunded=undo.execute(resolved,'host',command,'later');assert.equal(refunded.ok,true,refunded.error);
 assert.equal(refunded.game.state.players[0].balance,5000);assert.equal(refunded.game.state.players.find(p=>p.id==='payee').balance,5000);
 assert.equal(undo.execute(refunded.game,'host',command,'later').duplicate,true);
 const poor=fixture();require('./payday-test-helper').attach(poor);poor.state.players[0].balance=999;
 const before=structuredClone(poor);assert.equal(commands.execute(poor,'actor',input(),'now').ok,false);assert.deepEqual(poor,before);
});

test('Rejected free reroll does not charge Payday',()=>{const game=require('./payday-test-helper.js').attach(fixture()),before=structuredClone(game);const result=commands.execute(game,'actor',input('duplicate-reroll'),'now');assert.equal(result.ok,false);assert.deepEqual(game,before);});

for(const tokenId of ['immunity','teleport'])test('Reroll '+tokenId+' resumes the unchanged Route decision',()=>{
 const game=fixture();game.state.players.push({id:'b',name:'B',inventory:[{id:'response',name:tokenId==='immunity'?'Immunity':'Teleport',type:'TOKEN',tokenDefinitionId:tokenId}]});
 let next=commands.execute(game,'actor',input(),'now').game;const event=next.state.interactionEvents[0],priority=require('../referee-priority');
 const turn=priority.ensureInteractionPromptPriority(event,priority.currentInteractionPromptStep(event),next.state);
 if(turn.currentPriorityPlayerId!=='b')next=require('../referee-pass-command').apply(next,{requestId:'first',expectedVersion:next.version,activityId:event.id,promptId:'event:'+event.id,playerId:turn.currentPriorityPlayerId}).game;
 const response=require('../referee-response-command').apply(next,{requestId:'respond',expectedVersion:next.version,activityId:event.id,promptId:'event:'+event.id,playerId:'b',inventoryRecordId:'response'});assert.equal(response.ok,true,response.error);
 next=require('./referee-response-fixture').passAll(response.game);
 const finished=require('../referee-response-resolution').apply(next,{requestId:'respond-resolve',expectedVersion:next.version,activityId:event.id,promptId:response.response.promptStepId,playerId:'b'});assert.equal(finished.ok,true,finished.error);
 assert.equal(resultOf(finished.game).currentRevision,1);assert.equal(finished.game.postRollWindows[0].status,'decision');
 if(tokenId==='teleport'){finished.game.state.gym++;require('../referee-teleport').settle(finished.game,{log:[]},'later');assert.equal(finished.game.state.delayedEffects[0].status,'resolvedNoEffect');}
});

test('successive declarations spend separate Tokens and each reopen responses',()=>{
 const game=fixture();game.state.players[0].inventory.push({id:'second',canonicalId:'reroll-token'});
 let next=settle(commands.execute(game,'actor',input(),'now').game);
 const second=commands.execute(next,'actor',{...input(),tokenId:'second',requestId:'second',expectedVersion:next.version},'later');assert.equal(second.ok,true,second.error);
 assert.equal(resultOf(second.game).currentRevision,2);next=settle(second.game);assert.equal(resultOf(next).currentRevision,3);assert.equal(next.state.players[0].inventory.length,0);
});
test('Reroll declaration is protected before the first response and rejects duplicate resources',()=>{
 const game=fixture(),next=commands.execute(game,'actor',input(),'now').game;
 assert.equal(require('../referee-legacy-authority').hasAuthoritativeDeclaration(next,next.state.interactionEvents[0].id),true);
 const forged=structuredClone(next.state);forged.interactionEvents=[];assert.match(require('../referee-save-guard').snapshotConflict(next,forged),/Referee/);
 for(const mutate of [g=>g.state.players[0].inventory.push({...g.state.players[0].inventory[0]}),g=>g.state.players[0].inventory[0].reserved=true,g=>g.state.players[0].inventory[0].quantity=0]){
  const g=fixture();mutate(g);const before=structuredClone(g);assert.equal(commands.execute(g,'actor',input(),'now').ok,false);assert.deepEqual(g,before);
 }
});
