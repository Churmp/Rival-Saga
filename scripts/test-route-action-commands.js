"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const commands = require("../route-action-commands.js");
const timing = require("../provisional-declaration-runtime.js");
function fixture() {
  const state = { series: "Kanto", gym: 3, currentPhase: "action", phaseState: {}, log: [], pokemonRecords: [],
    players: [{ id: "a", name: "A", siteUserId: "actor", inventory: [] }, { id: "b", name: "B", siteUserId: "rival", inventory: [] }],
    v2: { routeEncounterBySeriesId: { Kanto: { seriesId: "Kanto", revision: 0, counters: {}, routes: [{ routeId: "route-1", routeNumber: 1,
      residents: ["Pikachu", "Eevee", "Abra"].map(name => ({ residentId: name, speciesId: name.toLowerCase(), displayName: name, permanent: true, encounterWeight: 1, battleTier: { id: "lc" }, routeId: "route-1" })),
      pendingEncounterOpportunities: [], encounterResults: [], publicDiscoveryResidentIds: [], privateKnowledgeByPlayerId: {}, suppressions: [] }] } } } };
  timing.actionGymState(state, { create: true }).turnOrderPlayerIds = ["a", "b"];
  return { version: 1, members: [{ userId: "host", role: "owner" }, { userId: "actor" }, { userId: "rival" }], state };
}
const input = () => ({ command: "explore", playerId: "a", routeNumber: 1, requestId: "explore", expectedVersion: 1 });
const routeOf = game => game.state.v2.routeEncounterBySeriesId.Kanto.routes[0];

test('Embargo rejects Route Token activation without consumption but allows ordinary exploration',()=>{
 const game=fixture();
 require('../token-control-effects.js').resolveEmbargo(game.state,{sourceEffectId:'embargo',targetPlayerId:'a'});
 for(const command of ['extra-encounter','master-ball','repel','encounter-ball']){
  const fields=command==='master-ball'?{residentId:'Pikachu',opportunityId:'pending'}:command==='repel'?{battleTierId:'lc'}:command==='encounter-ball'?{kind:'move',name:'Tackle',opportunityId:'pending'}:{};
  const before=structuredClone(game);
  const result=commands.execute(game,'actor',{...input(),command,tokenId:'token',...fields},'now');
  assert.equal(result.ok,false);assert.match(result.error,/Embargo/);assert.deepEqual(game,before);
 }
 assert.equal(commands.execute(game,'actor',input(),'now').ok,true);
});

test('Route Pass grants two sequential encounters for one Action, persists and undoes the whole visit',()=>{
 let game=fixture(),seq=0;
 game.state.temporaryVendingEffects=[{type:'upgrade',playerId:'a',locationId:'routes',series:'Kanto',gym:3,status:'active'}];
 const run=body=>{const r=commands.execute(game,'actor',{playerId:'a',requestId:'pass-'+(++seq),expectedVersion:game.version,...body},'now');assert.equal(r.ok,true,r.error);game=JSON.parse(JSON.stringify(r.game));return r.outcome;};
 const start=run({command:'explore',routeNumber:1}),actions=game.state.v2.actionPhaseBySeriesId.Kanto.actions;
 assert.equal(actions.length,2);assert.equal(timing.actionUsed(timing.actionGymState(game.state),'a',game.state),1);
 assert.equal(game.state.players[0].inventory.length,0);
 const child=actions.find(a=>a.routePassParentId);
 assert.equal(commands.execute(game,'actor',{command:'draw',playerId:'a',opportunityId:child.opportunityId,requestId:'early',expectedVersion:game.version},'now').ok,false);
 const first=run({command:'acquire',actionId:start.actionId});assert.equal(first.nextActionId,child.actionId);
 assert.equal(timing.actionDecisionContext(game.state).currentPlayerId,'a');
 const second=run({command:'draw',opportunityId:child.opportunityId});run({command:'acquire',actionId:second.actionId});
 assert.equal(game.state.pokemonRecords.length,2);assert.equal(timing.actionDecisionContext(game.state).currentPlayerId,'b');
 assert.equal(timing.actionUsed(timing.actionGymState(game.state),'a',game.state),1);
 const forged=structuredClone(game.state);delete forged.v2.actionPhaseBySeriesId.Kanto.actions[1].routePassParentId;assert.ok(commands.snapshotConflict(game,forged));
 const groups=require('../action-undo-groups.js').groups(game);assert.equal(groups.length,1);
 const r=require('../undo-commands.js').execute(game,'host',{command:'undo-action',decisionId:groups[0].id,requestId:'undo-pass',expectedVersion:game.version},'later');
 assert.equal(r.ok,true,r.error);game=JSON.parse(JSON.stringify(r.game));assert.equal(game.state.pokemonRecords.length,0);
 assert.equal(timing.actionUsed(timing.actionGymState(game.state),'a',game.state),0);
 const replay=run({command:'explore',routeNumber:1});run({command:'acquire',actionId:replay.actionId});
 const next=game.state.v2.actionPhaseBySeriesId.Kanto.actions.find(a=>a.routePassParentId);run({command:'draw',opportunityId:next.opportunityId});
 game.state.gym=4;assert.match(commands.execute(game,'actor',{...input(),expectedVersion:game.version,requestId:'blocked'},'later').error,/unavailable this Gym/);
});
for(const ball of ['beast','dream','master'])test(`Route Pass QA: ${ball} on the second encounter and whole-Action undo`,()=>{
 let game=fixture(),seq=0;
 game.state.temporaryVendingEffects=[{type:'upgrade',playerId:'a',locationId:'routes',series:'Kanto',gym:3,status:'active'}];
 routeOf(game).publicDiscoveryResidentIds=['Pikachu','Eevee','Abra'];
 game.state.players[0].inventory=[{id:ball,name:ball==='beast'?'Beast Ball':ball==='dream'?'Dream Ball':'Master Ball'}];
 const run=body=>{const r=commands.execute(game,'actor',{playerId:'a',requestId:'ball-qa-'+(++seq),expectedVersion:game.version,...body},'now');assert.equal(r.ok,true,r.error);game=JSON.parse(JSON.stringify(r.game));return r.outcome;};
 const first=run({command:'explore',routeNumber:1});run({command:'draw',opportunityId:first.opportunityId});
 const acquired=run({command:'acquire',actionId:first.actionId}),childId=acquired.nextActionId,opportunityId=acquired.nextOpportunityId;
 assert.ok(childId);assert.equal(game.state.players[0].inventory.length,1);
 if(ball==='master')run({command:'master-ball',opportunityId,tokenId:ball,residentId:'Pikachu'});
 else {run({command:'encounter-ball',opportunityId,tokenId:ball,kind:ball==='beast'?'move':'ability',name:ball==='beast'?'Ice Beam':'Levitate'});run({command:'draw',opportunityId});}
 const result=run({command:'acquire',actionId:childId});
 const pokemon=game.state.pokemonRecords.find(p=>p.id===result.pokemonRecordId);
 if(ball==='master')assert.equal(pokemon.routeEncounterMetadata.displayName,'Pikachu');
 else assert.equal(pokemon.routeEncounterMetadata.ballOutcomes[0].status,'granted');
 assert.equal(game.state.players[0].inventory.length,0);assert.equal(timing.actionUsed(timing.actionGymState(game.state),'a',game.state),1);
 const groups=require('../action-undo-groups.js').groups(game);assert.equal(groups.length,1);
 const undo=require('../undo-commands.js').execute(game,'host',{command:'undo-action',decisionId:groups[0].id,requestId:'undo-pair-ball',expectedVersion:game.version},'later');
 assert.equal(undo.ok,true,undo.error);assert.equal(undo.game.state.pokemonRecords.length,0);assert.equal(undo.game.state.players[0].inventory[0].id,ball);
});

test("combined Ball undo refunds declarations; only explicit host approval permits changed choices", () => {
  for (const approve of [false, true]) {
    let game = fixture(); game.state.players[0].inventory = [{ id: "dream", name: "Dream Ball" }];
    let seq = 0;
    const run = body => { const r = commands.execute(game, "actor", { playerId: "a", requestId: `ball-${++seq}`, expectedVersion: game.version, ...body }, "now"); assert.equal(r.ok, true, r.error); game = r.game; return r.outcome; };
    const start = run({ command: "explore", routeNumber: 1 });
    run({ command: "encounter-ball", opportunityId: start.opportunityId, tokenId: "dream", kind: "ability", name: "Levitate" });
    const draw = run({ command: "draw", opportunityId: start.opportunityId });
    const original = routeOf(game).encounterResults.find(r => r.resultId === draw.resultId).revisions[0].residentId;
    const decision = game.undoFoundation.decisions.find(d => d.type === "undoRouteStart");
    const command = { command: approve ? "undo-change-balls" : "undo", decisionId: decision.id, requestId: "undo-ball", expectedVersion: game.version };
    const undo = require("../undo-commands.js");
    assert.equal(undo.execute(game, "actor", command, "later").ok, false);
    const reversed = undo.execute(game, "host", command, "later"); assert.equal(reversed.ok, true, reversed.error);
    game = JSON.parse(JSON.stringify(reversed.game)); assert.equal(game.state.players[0].inventory[0].id, "dream");
    const replay = run({ command: "explore", routeNumber: 1 });
    run({ command: "encounter-ball", opportunityId: replay.opportunityId, tokenId: "dream", kind: "ability", name: "Intimidate" });
    const result = commands.execute(game, "actor", { command: "draw", playerId: "a", opportunityId: replay.opportunityId, requestId: "replay-draw", expectedVersion: game.version }, "later");
    assert.equal(result.ok, approve, result.error);
    if (approve) assert.equal(routeOf(result.game).encounterResults[0].revisions[0].residentId, original);
    else assert.match(result.error, /original Ball choices/);
  }
});
test("revealed Action undo permits another Route and retains each Route outcome after reload", () => {
  const game = fixture(), second = structuredClone(routeOf(game));
  second.routeId = "route-2"; second.routeNumber = 2; second.residents.forEach(r => { r.routeId = "route-2"; r.residentId += "-2"; });
  game.state.v2.routeEncounterBySeriesId.Kanto.routes.push(second);
  let current = game; const seen = new Map();
  for (const [index, routeNumber] of [1, 2, 1, 2].entries()) {
    const started = commands.execute(current, "actor", { ...input(), routeNumber, requestId: `start-${index}`, expectedVersion: current.version }, "now");
    assert.equal(started.ok, true, started.error);
    const route = started.game.state.v2.routeEncounterBySeriesId.Kanto.routes.find(r => r.routeNumber === routeNumber);
    const resident = route.encounterResults.at(-1).revisions[0].residentId;
    if (seen.has(routeNumber)) assert.equal(resident, seen.get(routeNumber)); else seen.set(routeNumber, resident);
    const reversed = require("../undo-commands.js").execute(started.game, "host", { command: "undo", decisionId: started.game.state.log[0].id, requestId: `undo-${index}`, expectedVersion: started.game.version }, "later");
    assert.equal(reversed.ok, true, reversed.error);
    current = JSON.parse(JSON.stringify(reversed.game));
    assert.ok(current.state.v2.routeEncounterBySeriesId.Kanto.routes.find(r => r.routeNumber === routeNumber).publicDiscoveryResidentIds.includes(resident));
  }
});
test("Master Ball selection undo refunds the exact Token and reopens its source without refunding the Action", () => {
  const game = fixture(); routeOf(game).publicDiscoveryResidentIds = ["Pikachu"];
  game.state.players[0].inventory = [{ id: "master", canonicalId: "master-ball-token" }];
  const started = commands.execute(game, "actor", input(), "now");
  const selected = commands.execute(started.game, "actor", { command: "master-ball", playerId: "a", opportunityId: started.outcome.opportunityId,
    tokenId: "master", residentId: "Pikachu", requestId: "select", expectedVersion: started.game.version }, "later");
  assert.equal(selected.ok, true, selected.error);
  const undo = require("../undo-commands.js"), saved = JSON.parse(JSON.stringify(selected.game));
  const restored = undo.execute(saved, "host", { command: "undo", decisionId: saved.state.log[0].id, requestId: "undo-selection", expectedVersion: saved.version }, "later");
  assert.equal(restored.ok, true, restored.error);
  assert.deepEqual(restored.game.state.players[0].inventory, game.state.players[0].inventory);
  assert.equal(routeOf(restored.game).pendingEncounterOpportunities[0].status, "pending");
  assert.equal(routeOf(restored.game).encounterResults.length, 0);
  assert.deepEqual(routeOf(restored.game).publicDiscoveryResidentIds, ["Pikachu"]);
  assert.equal(restored.game.state.v2.actionPhaseBySeriesId.Kanto.spends.length, 1);
  const acquired = commands.execute(saved, "actor", { command: "acquire", playerId: "a", actionId: selected.outcome.actionId, requestId: "acquire", expectedVersion: saved.version }, "later");
  assert.equal(acquired.ok, true, acquired.error);
  assert.equal(undo.execute(acquired.game, "host", { command: "undo", decisionId: saved.state.log[0].id, requestId: "blocked", expectedVersion: acquired.game.version }, "later").ok, false);
});
test("host can undo pending and subsequently drawn Route starts while preserving replay state", () => {
  const undo = require("../undo-commands.js");
  for (const kind of ["explore", "extra-encounter"]) {
    const game = fixture();
    game.state.players[0].inventory = [{ id: "dream", name: "Dream Ball" }, { id: "extra", canonicalId: "extra-encounter-token" }];
    const command = { ...input(), command: kind, ...(kind === "extra-encounter" ? { tokenId: "extra" } : {}) };
    const started = commands.execute(game, "actor", command, "now");
    assert.equal(started.ok, true, started.error); assert.equal(started.outcome.resultId, "");
    const saved = JSON.parse(JSON.stringify(started.game));
    const decision = saved.state.log[0].id;
    const undoCommand = { command: "undo", decisionId: decision, requestId: "undo-start", expectedVersion: saved.version };
    assert.equal(undo.execute(saved, "actor", undoCommand, "later").ok, false);
    const restored = undo.execute(saved, "host", undoCommand, "later");
    assert.equal(restored.ok, true, restored.error);
    assert.equal(routeOf(restored.game).pendingEncounterOpportunities.length, 0);
    assert.deepEqual(restored.game.state.players[0].inventory, game.state.players[0].inventory);
    assert.equal((restored.game.state.v2.actionPhaseBySeriesId?.Kanto?.spends || []).length, 0);
    assert.equal(undo.execute(restored.game, "host", undoCommand, "again").duplicate, true);
    const drawn = commands.execute(saved, "actor", { command: "draw", playerId: "a", opportunityId: started.outcome.opportunityId, requestId: "draw-start", expectedVersion: saved.version }, "later");
    assert.equal(drawn.ok, true, drawn.error);
    assert.equal(undo.execute(drawn.game, "host", { ...undoCommand, expectedVersion: drawn.game.version }, "later").ok, true);
  }
});

test("Extra Encounter purchase charges once, persists and uses shared host undo", () => {
  const game = fixture(); game.state.players[0].balance = 5000;
  const command = { command: "purchase-extra", playerId: "a", requestId: "purchase", expectedVersion: 1 };
  const purchased = commands.execute(game, "actor", command, "now");
  assert.equal(purchased.ok, true, purchased.error);
  assert.equal(purchased.game.state.players[0].balance, 2500);
  assert.equal(purchased.game.state.players[0].inventory.length, 1);
  assert.equal(purchased.game.state.moneyLedger[0].amount, -2500);
  assert.equal(purchased.game.state.v2.actionPhaseBySeriesId, undefined);
  const saved = JSON.parse(JSON.stringify(purchased.game));
  assert.equal(commands.execute(saved, "actor", command, "later").duplicate, true);
  assert.match(commands.snapshotConflict(game, saved.state), /purchases/);
  const undo = require("../undo-commands.js");
  const undoCommand = { command: "undo", decisionId: saved.state.log[0].id, requestId: "undo-purchase", expectedVersion: saved.version };
  assert.equal(undo.execute(saved, "actor", undoCommand, "later").ok, false);
  const restored = undo.execute(saved, "host", undoCommand, "later");
  assert.equal(restored.ok, true, restored.error);
  assert.equal(restored.game.state.players[0].balance, 5000);
  assert.equal(restored.game.state.players[0].inventory.length, 0);
  const poor = fixture(); poor.state.players[0].balance = 2499;
  assert.equal(commands.execute(poor, "actor", command, "now").ok, false);
  assert.equal(poor.state.players[0].balance, 2499);
});

test("browser saves cannot grant knowledge or inject temporary encounter residents", () => {
  const game = fixture();
  routeOf(game).pendingEncounterOpportunities.push({ opportunityId: "pending", temporaryResidents: [] });
  for (const mutate of [s => { s.v2.routeEncounterBySeriesId.Kanto.routes[0].publicDiscoveryResidentIds.push("Pikachu"); },
    s => { s.v2.routeEncounterBySeriesId.Kanto.routes[0].privateKnowledgeByPlayerId.a = ["Pikachu"]; },
    s => { s.v2.routeEncounterBySeriesId.Kanto.routes[0].pendingEncounterOpportunities[0].temporaryResidents.push({ residentId: "forged", speciesId: "mew" }); },
    s => { s.v2.routeEffectOperationsBySeriesId = { Kanto: [{ type: "reveal-to-player", targetPlayerId: "a", residentIds: ["Pikachu"] }] }; }]) {
    const incoming = structuredClone(game.state); mutate(incoming);
    assert.match(commands.snapshotConflict(game, incoming), /knowledge|Temporary/);
  }
  assert.equal(commands.snapshotConflict(game, structuredClone(game.state)), "");
});

test("loading a linked legacy room initializes once without changing saved populations", () => {
  const game = fixture(); delete game.state.v2.routeEncounterBySeriesId.Kanto;
  assert.equal(commands.initializeMissing(game, "now"), true);
  assert.equal(game.version, 2);
  assert.equal(game.state.v2.routeEncounterBySeriesId.Kanto.routes.length, 9);
  const saved = JSON.parse(JSON.stringify(game));
  assert.equal(commands.initializeMissing(game, "later"), false);
  assert.deepEqual(game, saved);
  const demo = { version: 1, state: { series: "Kanto", players: [] } };
  assert.equal(commands.initializeMissing(demo, "now"), false);
  assert.equal(demo.state.v2, undefined);
});

test("initial saves replace client population seeds, preserve saved Series and reject prebuilt activity", () => {
  const game = fixture(), incoming = structuredClone(game.state);
  game.state.v2.routeEncounterBySeriesId = {};
  assert.equal(commands.initializeSnapshot(game, incoming), true);
  assert.equal(incoming.v2.routeEncounterBySeriesId.Kanto.routes.length, 9);
  assert.notDeepEqual(incoming.v2.routeEncounterBySeriesId.Kanto, fixture().state.v2.routeEncounterBySeriesId.Kanto);
  const saved = { ...game, state: structuredClone(incoming) }, unchanged = structuredClone(incoming);
  assert.equal(commands.initializeSnapshot(saved, incoming), false);
  assert.deepEqual(incoming, unchanged);
  const forged = fixture().state;
  forged.v2.routeEncounterBySeriesId.Kanto.routes[0].encounterResults.push({ resultId: "chosen" });
  assert.throws(() => commands.initializeSnapshot(game, forged), /Initialize Routes/);
});

test("duplicate preferences use owned known species, persist, retry and filter server draws", () => {
  const game = fixture();
  routeOf(game).publicDiscoveryResidentIds = ["Pikachu"];
  game.state.pokemonRecords.push({ id: "owned", trainerId: "a", status: "Active", rosterType: "Active", name: "Pikachu", currentSpecies: "pikachu" });
  const command = { command: "duplicate-preference", playerId: "a", routeNumber: 1, residentId: "Pikachu", enabled: false, requestId: "preference", expectedVersion: 1 };
  const before = structuredClone(game);
  assert.equal(commands.execute(game, "host", command, "now").status, 403);
  for (const mutate of [g => { g.state.pokemonRecords = []; }, g => { routeOf(g).publicDiscoveryResidentIds = []; }, g => { g.state.pokemonRecords[0].status = "Released"; }]) {
    const invalid = structuredClone(game); mutate(invalid);
    assert.equal(commands.execute(invalid, "actor", command, "now").ok, false);
  }
  const changed = commands.execute(game, "actor", command, "now");
  assert.equal(changed.ok, true, changed.error); assert.deepEqual(game, before);
  const saved = JSON.parse(JSON.stringify(changed.game));
  assert.equal(commands.execute(saved, "actor", command, "later").duplicate, true);
  assert.equal(commands.execute(saved, "actor", { ...command, enabled: true }, "later").status, 409);
  assert.match(commands.snapshotConflict(game, saved.state), /duplicate preferences/);
  const engine = require("../versions/next-action-phase/implementation/route-encounter-engine.js");
  const eligible = engine.getEligibleRouteResidents(saved.state.v2.routeEncounterBySeriesId.Kanto, { routeNumber: 1, playerId: "a", ownedPokemon: saved.state.pokemonRecords });
  assert.equal(eligible.some(row => row.residentId === "Pikachu"), false);
  const restored = commands.execute(saved, "actor", { ...command, enabled: true, expectedVersion: 2, requestId: "restore" }, "later");
  assert.equal(restored.ok, true, restored.error);
  assert.deepEqual(restored.game.state.v2.routeEncounterBySeriesId.Kanto.duplicatePreferencesByPlayerId, {});
  assert.equal(engine.getEligibleRouteResidents(restored.game.state.v2.routeEncounterBySeriesId.Kanto,{routeNumber:1,playerId:'a',ownedPokemon:restored.game.state.pokemonRecords}).some(r=>r.residentId==='Pikachu'),false,'turning the old preference ON cannot bypass exclusion');
  assert.equal(restored.game.state.v2.actionPhaseBySeriesId, undefined);
});

test('random Route generation excludes exact active species and keeps Legacy, Battle Box and other evolutionary stages',()=>{
 const game=fixture();game.state.pokemonRecords=[{id:'active',trainerId:'a',name:'Raichu',currentSpecies:'Raichu',baseSpecies:'Pikachu',status:'Active',rosterType:'Active'},{id:'legacy',trainerId:'a',name:'Eevee',status:'Active',rosterType:'Legacy'},{id:'box',trainerId:'a',name:'Abra',status:'Active',rosterType:'Battle Box'}];
 const pool=require('../random-acquisition-pool').owned(game.state,'a');assert.deepEqual(pool,['Raichu']);
 const engine=require('../versions/next-action-phase/implementation/route-encounter-engine');assert.equal(engine.getEligibleRouteResidents(game.state.v2.routeEncounterBySeriesId.Kanto,{routeNumber:1,playerId:'a',ownedPokemon:pool}).length,3);
 game.state.pokemonRecords[0].currentSpecies='Pikachu';game.state.pokemonRecords[0].name='Pikachu';
 const result=commands.execute(game,'actor',input(),'now');assert.equal(result.ok,true,result.error);assert.notEqual(routeOf(result.game).encounterResults[0].revisions[0].displayName,'Pikachu');
});
test("explore atomically spends one Action, rolls, persists and retries without another spend", () => {
  const game = fixture(), before = structuredClone(game), result = commands.execute(game, "actor", input(), "now");
  assert.equal(result.ok, true, result.error); assert.deepEqual(game, before);
  assert.equal(timing.actionUsed(timing.actionGymState(result.game.state), "a", result.game.state), 1);
  assert.ok(result.outcome.resultId); assert.equal(routeOf(result.game).encounterResults.length, 1);
  assert.deepEqual(routeOf(result.game).residents, routeOf(game).residents);
  const persisted = JSON.parse(JSON.stringify(result.game)), retried = commands.execute(persisted, "actor", input(), "later");
  assert.equal(retried.duplicate, true); assert.deepEqual(retried.outcome, result.outcome);
  assert.equal(commands.execute(persisted, "actor", { ...input(), requestId: "second", expectedVersion: 2 }, "later").ok, false);
});
test("Ball inventory pauses before a random draw; owner can draw once without a second Action", () => {
  const game = fixture(); game.state.players[0].inventory.push({ id: "ball", canonicalId: "dream-ball-token" });
  const result = commands.execute(game, "actor", input(), "now"); assert.equal(result.ok, true, result.error);
  assert.equal(result.outcome.resultId, "");
  const command = { command: "draw", playerId: "a", opportunityId: result.outcome.opportunityId, requestId: "draw", expectedVersion: 2 };
  assert.equal(commands.execute(result.game, "host", command, "later").status, 403);
  const drawn = commands.execute(result.game, "actor", command, "later"); assert.equal(drawn.ok, true, drawn.error);
  assert.equal(drawn.game.state.v2.actionPhaseBySeriesId.Kanto.spends.length, 1);
  assert.equal(commands.execute(drawn.game, "actor", command, "later").duplicate, true);
  assert.equal(commands.execute(drawn.game, "actor", { ...command, requestId: "again", expectedVersion: 3 }, "later").ok, false);
});
test("wrong seats, turns, phase, stale versions, invalid RNG and exhausted shared budgets fail atomically", () => {
  assert.equal(commands.execute(fixture(), "host", input(), "now").status, 403);
  for (const mutate of [g => { g.version++; }, g => { g.state.currentPhase = "battle"; }, g => { timing.actionGymState(g.state).turnOrderPlayerIds = ["b", "a"]; },
    g => { timing.actionGymState(g.state).playerVisits.a = [{ actionCost: 3 }]; },
    g => { timing.actionGymState(g.state).destinationCommit = { status: "accepted", playerId: "a" }; }]) {
    const game = fixture(); mutate(game); const before = structuredClone(game);
    assert.equal(commands.execute(game, "actor", input(), "now").ok, false); assert.deepEqual(game, before);
  }
  for (const field of ["seed", "residentId", "result", "available"]) assert.equal(commands.execute(fixture(), "actor", { ...input(), [field]: "forged" }, "now").status, 400);
});
test("snapshot saves cannot add or erase Route spends, rewrite ownership or draw pending normal opportunities", () => {
  const game = fixture(); game.state.players[0].inventory.push({ id: "ball", name: "Beast Ball" });
  const next = commands.execute(game, "actor", input(), "now").game;
  assert.equal(commands.snapshotConflict(next, structuredClone(next.state)), "");
  assert.match(commands.snapshotConflict(game, next.state), /server command/);
  for (const mutate of [s => { s.v2.actionPhaseBySeriesId.Kanto.actions = []; }, s => { s.v2.actionPhaseBySeriesId.Kanto.spends = []; },
    s => { s.v2.actionPhaseBySeriesId.Kanto.actions[0].playerId = "b"; },
    s => { s.v2.routeEncounterBySeriesId.Kanto.routes[0].pendingEncounterOpportunities[0].status = "consumed"; }]) {
    const incoming = structuredClone(next.state); mutate(incoming);
    assert.match(commands.snapshotConflict(next, incoming), /server command/);
  }
});
test("missing populations initialize on the server without accepting a client seed", () => {
  const game = fixture(); delete game.state.v2.routeEncounterBySeriesId.Kanto;
  const result = commands.execute(game, "actor", input(), "now"); assert.equal(result.ok, true, result.error);
  const routes = result.game.state.v2.routeEncounterBySeriesId.Kanto;
  assert.equal(routes.routes.length, 9); assert.ok(routes.routes.every(route => route.residents.length === 24));
});

test("saved populations cannot be reweighted, substituted or erased", () => {
  const game = fixture();
  for (const mutate of [route => { route.residents[0].encounterWeight = 999; }, route => { route.residents[0].displayName = "Mew"; }, route => { route.residents = []; }]) {
    const incoming = structuredClone(game.state); mutate(incoming.v2.routeEncounterBySeriesId.Kanto.routes[0]);
    assert.match(commands.snapshotConflict(game, incoming), /populations/);
  }
});

test("an empty eligible pool rolls back the whole Action instead of charging for a failed draw", () => {
  const game = fixture();
  routeOf(game).suppressions = [{ status: "active", residentIds: routeOf(game).residents.map(row => row.residentId) }];
  const before = structuredClone(game), result = commands.execute(game, "actor", input(), "now");
  assert.equal(result.ok, false); assert.deepEqual(game, before);
});

test("previous-Gym Route Actions do not consume the current Gym allowance", () => {
  const game = fixture();
  game.state.v2.actionPhaseBySeriesId = { Kanto: { actions: [1, 2, 3].map(id => ({ actionId: `old-${id}`, playerId: "a", gym: 2, settlementStatus: "settled" })), spends: [],
    playerActionLedger: { a: { available: 3, spentActionIds: ["old-1", "old-2", "old-3"] } } } };
  const result = commands.execute(game, "actor", input(), "now");
  assert.equal(result.ok, true, result.error);
  assert.equal(timing.actionUsed(timing.actionGymState(result.game.state), "a", result.game.state), 1);
});

test("[ROUTE-EXTRA-001] Extra Encounter consumes the exact Token once without spending an Action and protects its operation", () => {
  const game = fixture(); game.state.players[0].inventory.push({ id: "extra", canonicalId: "extra-encounter-token" });
  const command = { ...input(), command: "extra-encounter", tokenId: "extra" };
  const result = commands.execute(game, "actor", command, "now");
  assert.equal(result.ok, true, result.error); assert.ok(result.outcome.resultId);
  assert.equal(result.game.state.players[0].inventory.length, 0);
  assert.equal(timing.actionUsed(timing.actionGymState(result.game.state), "a", result.game.state), 0);
  const persisted = JSON.parse(JSON.stringify(result.game));
  assert.equal(commands.execute(persisted, "actor", command, "later").duplicate, true);
  assert.equal(commands.execute(persisted, "actor", { ...command, requestId: "another", expectedVersion: 2 }, "later").ok, false);
  assert.equal(commands.snapshotConflict(result.game, structuredClone(result.game.state)), "");
  assert.match(commands.snapshotConflict(game, result.game.state), /Extra Encounter/);
  const forged = structuredClone(result.game.state); forged.v2.routeEffectOperationsBySeriesId.Kanto[0].consumedToken.name = "Forged";
  assert.match(commands.snapshotConflict(result.game, forged), /Extra Encounter/);
});

test("Extra Encounter rejects wrong Tokens, future Routes and empty pools without consumption", () => {
  const command = { ...input(), command: "extra-encounter", tokenId: "extra" };
  for (const mutate of [g => { g.state.players[0].inventory[0].canonicalId = "master-ball-token"; },
    g => { g.state.gym = 0; }, g => { routeOf(g).suppressions = [{ status: "active", residentIds: routeOf(g).residents.map(row => row.residentId) }]; }]) {
    const game = fixture(); game.state.players[0].inventory.push({ id: "extra", canonicalId: "extra-encounter-token" }); mutate(game);
    const before = structuredClone(game);
    assert.equal(commands.execute(game, "actor", command, "now").ok, false); assert.deepEqual(game, before);
  }
});

test('Extra Encounter rejects unavailable exact inventory and expired copies without mutation',()=>{
 for(const change of [t=>t.reserved=true,t=>t.consumed=true,t=>t.quantity=0,t=>t.status='unavailable',
   t=>t.tokenRuntimeState={kind:'temporaryCopy',status:'active',createdSeries:'Kanto',createdGym:2},
   t=>t.tokenRuntimeState={kind:'cooldown',status:'active',createdSeries:'Kanto',createdGym:3,cooldownGyms:2,anchorPhase:'action'}]){
  const game=fixture(),token={id:'extra',canonicalId:'extra-encounter-token'};change(token);game.state.players[0].inventory.push(token);
  const before=structuredClone(game),result=commands.execute(game,'actor',{...input(),command:'extra-encounter',tokenId:'extra'},'now');
  assert.equal(result.ok,false,JSON.stringify(token));assert.deepEqual(game,before);
 }
 const game=fixture();game.state.players.forEach(p=>p.inventory.push({id:'extra',canonicalId:'extra-encounter-token'}));
 const before=structuredClone(game);assert.equal(commands.execute(game,'actor',{...input(),command:'extra-encounter',tokenId:'extra'},'now').ok,false);assert.deepEqual(game,before);
});

test('Extra Encounter current temporary copy creates its own opportunity and undo retains exact runtime state',()=>{
 const game=fixture(),token=require('../token-inventory-runtime').temporaryCopy({id:'original',canonicalId:'extra-encounter-token'},{id:'extra',ownerPlayerId:'a',series:'Kanto',gym:3});
 game.state.players[0].inventory.push(token);
 const first=commands.execute(game,'actor',{...input(),command:'extra-encounter',tokenId:'extra'},'now');assert.equal(first.ok,true,first.error);
 const decision=first.game.undoFoundation.decisions.find(d=>d.type==='undoRouteStart');assert.ok(decision);
 const undo=require('../undo-commands'),restored=undo.execute(first.game,'host',{command:'undo',decisionId:decision.id,requestId:'restore-extra',expectedVersion:first.game.version},'later');
 assert.equal(restored.ok,true,restored.error);assert.deepEqual(restored.game.state.players[0].inventory,[token]);
 const replay=commands.execute(restored.game,'actor',{...input(),command:'extra-encounter',tokenId:'extra',requestId:'replay',expectedVersion:restored.game.version},'later');assert.equal(replay.ok,true,replay.error);
 assert.equal(routeOf(replay.game).encounterResults[0].revisions[0].residentId,routeOf(first.game).encounterResults[0].revisions[0].residentId);
 assert.equal(timing.actionUsed(timing.actionGymState(replay.game.state),'a',replay.game.state),0);
});

test("Extra Encounter preserves the pre-draw Ball window and draws without a second Token", () => {
  const game = fixture(); game.state.players[0].inventory.push({ id: "extra", canonicalId: "extra-encounter-token" }, { id: "dream", name: "Dream Ball" });
  const result = commands.execute(game, "actor", { ...input(), command: "extra-encounter", tokenId: "extra" }, "now");
  assert.equal(result.ok, true, result.error); assert.equal(result.outcome.resultId, "");
  const drawn = commands.execute(result.game, "actor", { command: "draw", playerId: "a", opportunityId: result.outcome.opportunityId, requestId: "draw", expectedVersion: 2 }, "later");
  assert.equal(drawn.ok, true, drawn.error); assert.ok(drawn.outcome.resultId);
  assert.deepEqual(drawn.game.state.players[0].inventory, [{ id: "dream", name: "Dream Ball" }]);
});

test("Master Ball selects only a resident known to its owner, consumes once and binds both references", () => {
  const game = fixture(); game.state.players[0].inventory.push({ id: "master", name: "Master Ball" });
  routeOf(game).privateKnowledgeByPlayerId.a = ["Pikachu"];
  const opened = commands.execute(game, "actor", input(), "now"); assert.equal(opened.ok, true, opened.error);
  const command = { command: "master-ball", playerId: "a", opportunityId: opened.outcome.opportunityId, residentId: "Pikachu", tokenId: "master", requestId: "master", expectedVersion: 2 };
  const selected = commands.execute(opened.game, "actor", command, "later"); assert.equal(selected.ok, true, selected.error);
  assert.equal(routeOf(selected.game).encounterResults[0].revisions[0].displayName, "Pikachu");
  assert.equal(selected.game.state.players[0].inventory.length, 0);
  assert.equal(selected.game.state.v2.actionPhaseBySeriesId.Kanto.actions[0].resultId, selected.outcome.resultId);
  assert.equal(commands.execute(JSON.parse(JSON.stringify(selected.game)), "actor", command, "later").duplicate, true);
  assert.match(commands.snapshotConflict(opened.game, selected.game.state), /Master Ball/);
  assert.equal(commands.snapshotConflict(selected.game, structuredClone(selected.game.state)), "");
  const rewound = structuredClone(selected.game.state); rewound.v2.routeEncounterBySeriesId.Kanto.counters.result = 0;
  assert.match(commands.snapshotConflict(selected.game, rewound), /rewound/);
  const before = structuredClone(opened.game);
  assert.equal(commands.execute(opened.game, "actor", { ...command, residentId: "Eevee" }, "later").ok, false);
  assert.deepEqual(opened.game, before);
  routeOf(opened.game).pendingEncounterOpportunities[0].encounterBalls = [{ kind: "move", name: "Ice Beam" }];
  assert.equal(commands.execute(opened.game, "actor", command, "later").ok, false);
});

test("server Repel refunds through host undo and replays the same five residents", () => {
  const game = fixture();
  game.state.players[0].inventory.push({ id: "repel", name: "Repel Token" });
  routeOf(game).residents = Array.from({ length: 9 }, (_, i) => ({ residentId: `resident-${i}`, battleTier: { id: "lc" } }));
  const command = { command: "repel", playerId: "a", routeNumber: 1, battleTierId: "lc", tokenId: "repel", requestId: "repel", expectedVersion: 1 };
  const result = commands.execute(game, "actor", command, "now"); assert.equal(result.ok, true, result.error);
  const selected = routeOf(result.game).suppressions[0].residentIds;
  assert.equal(selected.length, 5); assert.equal(new Set(selected).size, 5);
  assert.equal(commands.execute(result.game, "actor", command, "later").duplicate, true);
  const undo = require("../undo-commands.js").execute(result.game, "host", { command: "undo", decisionId: result.game.state.log[0].id, requestId: "undo", expectedVersion: 2 }, "later");
  assert.equal(undo.ok, true, undo.error); assert.equal(undo.game.state.players[0].inventory.length, 1);
  const replay = commands.execute(JSON.parse(JSON.stringify(undo.game)), "actor", { ...command, requestId: "replay", expectedVersion: 3 }, "later");
  assert.equal(replay.ok, true, replay.error); assert.deepEqual(routeOf(replay.game).suppressions[0].residentIds, selected);
  assert.match(commands.snapshotConflict(game, result.game.state), /Repel/);
  const exhausted = fixture(); exhausted.state.players[0].inventory.push({ id: "repel", name: "Repel Token" });
  const before = structuredClone(exhausted);
  assert.equal(commands.execute(exhausted, "actor", command, "now").ok, false); assert.deepEqual(exhausted, before);
});

test("Beast/Dream declarations validate catalogs, consume once and support pre-draw host undo", () => {
  const game = fixture(); game.state.players[0].inventory.push({ id: "beast", name: "Beast Ball" }, { id: "dream", name: "Dream Ball" });
  const opened = commands.execute(game, "actor", input(), "now"); assert.equal(opened.ok, true, opened.error);
  const command = { command: "encounter-ball", playerId: "a", opportunityId: opened.outcome.opportunityId, tokenId: "beast", kind: "move", name: "Ice Beam", requestId: "beast", expectedVersion: 2 };
  for (const name of ["Imaginary Move", "Splash"]) {
    const before = structuredClone(opened.game);
    assert.equal(commands.execute(opened.game, "actor", { ...command, name }, "later").ok, false); assert.deepEqual(opened.game, before);
  }
  const chosen = commands.execute(opened.game, "actor", command, "later"); assert.equal(chosen.ok, true, chosen.error);
  assert.equal(commands.execute(chosen.game, "actor", command, "later").duplicate, true);
  assert.match(commands.snapshotConflict(opened.game, chosen.game.state), /Ball choices/);
  const undone = require("../undo-commands.js").execute(chosen.game, "host", { command: "undo", decisionId: chosen.game.state.log[0].id, requestId: "undo", expectedVersion: 3 }, "later");
  assert.equal(undone.ok, true, undone.error); assert.equal(undone.game.state.players[0].inventory.length, 2);
  const dream = { ...command, tokenId: "dream", kind: "ability", name: "Huge Power", requestId: "dream", expectedVersion: 4 };
  assert.equal(commands.execute(undone.game, "actor", { ...dream, name: "Wonder Guard" }, "later").ok, false);
  const apex = commands.execute(undone.game, "actor", dream, "later"); assert.equal(apex.ok, true, apex.error);
  const drawn = commands.execute(apex.game, "actor", { command: "draw", playerId: "a", opportunityId: command.opportunityId, requestId: "draw", expectedVersion: 5 }, "later");
  assert.equal(drawn.ok, true, drawn.error);
  assert.equal(commands.execute(drawn.game, "actor", { ...command, requestId: "late", expectedVersion: 6 }, "later").ok, false);
  assert.equal(require("../undo-commands.js").execute(drawn.game, "host", { command: "undo", decisionId: apex.game.state.log[0].id, requestId: "late-undo", expectedVersion: 6 }, "later").ok, false);
});

test("server acquisition grants or recovers Apex Balls for payment once, persists, and host undo restores payment and result", () => {
  for (const [name, tier, expected] of [["Pikachu", "safari", "granted"], ["Abra", "lc", "refunded"]]) {
    const game = fixture(); routeOf(game).residents = [{ residentId: name, speciesId: name.toLowerCase(), displayName: name, permanent: true, encounterWeight: 1, battleTier: { id: tier }, routeId: "route-1" }];
    game.state.players[0].inventory.push({ id: "dream", name: "Dream Ball" });
    game.state.players[0].balance=2000;
    const opened = commands.execute(game, "actor", input(), "now");
    const declared = commands.execute(opened.game, "actor", { command: "encounter-ball", playerId: "a", opportunityId: opened.outcome.opportunityId, tokenId: "dream", kind: "ability", name: "Huge Power", requestId: "declare", expectedVersion: 2 }, "later");
    const drawn = commands.execute(declared.game, "actor", { command: "draw", playerId: "a", opportunityId: opened.outcome.opportunityId, requestId: "draw", expectedVersion: 3 }, "later");
    const command = { command: "acquire", playerId: "a", actionId: opened.outcome.actionId, requestId: "acquire", expectedVersion: 4 };
    if(expected==='refunded'){
      const before=structuredClone(drawn.game),pending=commands.execute(drawn.game,'actor',command,'later');assert.equal(pending.ok,false);assert.equal(pending.ballRecovery.options[0].id,'dream');assert.deepEqual(drawn.game,before);
      const declined=commands.execute(drawn.game,'actor',{...command,recoverBallIds:[]},'later');assert.equal(declined.ok,true,declined.error);assert.equal(declined.game.state.players[0].balance,2000);assert.equal(declined.game.state.players[0].inventory.length,0);
      const poor=structuredClone(drawn.game);poor.state.players[0].balance=999;assert.equal(commands.execute(poor,'actor',{...command,recoverBallIds:['dream']},'later').ok,false);
      command.recoverBallIds=['dream'];
    }
    const result = commands.execute(drawn.game, "actor", command, "later"); assert.equal(result.ok, true, result.error);
    assert.equal(result.game.state.players[0].balance,expected==='refunded'?1000:2000);
    const pokemon = result.game.state.pokemonRecords[0];
    assert.equal(pokemon.routeEncounterMetadata.ballOutcomes[0].status, expected);
    assert.equal(pokemon.effectBuffs.length, expected === "granted" ? 1 : 0);
    assert.equal(result.game.state.players[0].inventory.length, expected === "refunded" ? 1 : 0);
    assert.equal(commands.execute(result.game, "actor", command, "later").duplicate, true);
    const repeated = commands.execute(result.game, "actor", { ...command, requestId: "again", expectedVersion: 5 }, "later");
    assert.equal(repeated.ok, true, repeated.error); assert.equal(repeated.game.state.pokemonRecords.length, 1);
    assert.match(commands.snapshotConflict(drawn.game, result.game.state), /acquisition/);
    const undo = require("../undo-commands.js").execute(JSON.parse(JSON.stringify(result.game)), "host", { command: "undo", decisionId: result.game.state.log[0].id, requestId: "undo", expectedVersion: 5 }, "later");
    assert.equal(undo.ok, true, undo.error); assert.equal(undo.game.state.pokemonRecords.length, 0);
    assert.equal(undo.game.state.players[0].inventory.length, 0);
    assert.equal(undo.game.state.players[0].balance,2000);
    const replay = commands.execute(undo.game, "actor", { ...command, requestId: "reacquire", expectedVersion: 6 }, "later");
    assert.equal(replay.ok, true, replay.error); assert.equal(replay.game.state.pokemonRecords[0].name, name);
    assert.equal(replay.game.state.pokemonRecords[0].routeEncounterMetadata.ballOutcomes[0].status, expected);
  }
});


test('Matching Legacy retrieval preserves identity and development, applies Dream grant and restores on host undo',()=>{
 for(const pool of ['inactive','battle-box']){
 let game=fixture();game.state.players[0].inventory=[{id:'dream',name:'Dream Ball'}];let n=0;
 const run=c=>{const r=commands.execute(game,'actor',{playerId:'a',requestId:'legacy'+(++n),expectedVersion:game.version,...c},'now');assert.equal(r.ok,true,r.error);game=r.game;return r.outcome;};
 const start=run({command:'explore',routeNumber:1});run({command:'encounter-ball',opportunityId:start.opportunityId,tokenId:'dream',kind:'ability',name:'Levitate'});const drawn=run({command:'draw',opportunityId:start.opportunityId});
 const rev=routeOf(game).encounterResults.find(r=>r.resultId===drawn.resultId).revisions[0];
 const old={id:'legacy-instance',name:rev.displayName,currentSpecies:rev.displayName,trainerId:'a',status:'Active',rosterType:'Legacy',legacyPool:pool,effectBuffs:[{id:'old-development',type:'moveGrant',moveNames:['Surf']}],log:[{id:'old-log'}]};
 game.state.pokemonRecords.push(structuredClone(old));game.state.pokemonLog=[{id:'historic',pokemonId:old.id}];game.state.battleTeams={'Kanto:G1':{slots:[{pokemonRecordId:old.id}]}};
 const acquired=run({command:'acquire',actionId:start.actionId,legacyPokemonId:old.id});assert.equal(acquired.pokemonRecordId,old.id);assert.equal(game.state.pokemonRecords.length,1);const p=game.state.pokemonRecords[0];assert.equal(p.rosterType,'Active');assert.equal(p.effectBuffs[0].id,'old-development');assert.ok(p.effectBuffs.some(b=>b.abilityName==='Levitate'));assert.equal(game.state.players[0].inventory.length,0);
 const d=game.undoFoundation.decisions.find(d=>d.type==='undoRouteAcquisition');assert.ok(d);const restored=require('../undo-commands.js').execute(JSON.parse(JSON.stringify(game)),'host',{command:'undo',decisionId:d.id,requestId:'restore-legacy',expectedVersion:game.version},'later');assert.equal(restored.ok,true,restored.error);assert.deepEqual(restored.game.state.pokemonRecords[0],old);assert.equal(restored.game.state.pokemonLog.find(e=>e.id==='historic').undone,undefined);
 }
});

test("Demo host explores an unassigned Trainer out of order without controlling linked rivals", () => {
 const g=fixture();g.state.players[1].siteUserId='';
 const command={...input(),playerId:'b'};
 assert.equal(commands.execute(g,'host',command,'now').status,403);
 g.state.testingTools={freeMode:true,ignoreTurnOrder:true};
 const r=commands.execute(g,'host',command,'now');assert.equal(r.ok,true,r.error);
 assert.equal(timing.actionUsed(timing.actionGymState(r.game.state),'b',r.game.state),1);
 assert.equal(commands.execute(g,'host',input(),'now').status,403);
 assert.equal(commands.execute(g,'actor',command,'now').status,403);
 assert.equal(commands.execute(g,'',command,'now').status,401);
 g.state.testingTools={freeMode:false,ignoreTurnOrder:false};g.state.players[1].siteUserId='host';
 assert.equal(commands.execute(g,'host',command,'now').status,409);
});

test("Whole Route undo uses saved server steps and retains revealed replay",()=>{
 const undo=require('../undo-commands.js');let g=commands.execute(fixture(),'actor',input(),'now').game;
 const group=undo.view(g,'host').actionGroups.find(g=>g.label==='Routes');assert.ok(group);assert.equal(group.blockedReason,'');
 const r=undo.execute(g,'host',{command:'undo-action',decisionId:group.id,requestId:'whole-route',expectedVersion:g.version},'later');assert.equal(r.ok,true,r.error);
 assert.equal(timing.actionUsed(timing.actionGymState(r.game.state),'a',r.game.state),0);
 const replay=commands.execute(r.game,'actor',{...input(),expectedVersion:r.game.version,requestId:'route-replay'},'later');assert.equal(replay.ok,true,replay.error);
 assert.deepEqual(routeOf(replay.game).encounterResults[0].revisions[0].residentId,routeOf(g).encounterResults[0].revisions[0].residentId);
});

test('Payday Extra Encounter costs persist and reverse exactly once',()=>{const g=fixture();g.state.players[0].inventory.push({id:'extra',canonicalId:'extra-encounter-token'});require('./payday-test-helper.js').verify(g,commands,{...input(),command:'extra-encounter',tokenId:'extra'});});
test('Payday Repel costs persist and reverse exactly once',()=>{const g=fixture();g.state.players[0].inventory.push({id:'repel',name:'Repel Token'});for(let i=0;i<2;i++)routeOf(g).residents.push({...routeOf(g).residents[0],residentId:'extra-'+i});routeOf(g).residents.push({residentId:'charizard',speciesId:'charizard',displayName:'Charizard',battleTier:{id:'ou'},encounterWeight:1});require('./payday-test-helper.js').verify(g,commands,{command:'repel',playerId:'a',routeNumber:1,battleTierId:'lc',tokenId:'repel',requestId:'payday-repel',expectedVersion:1});});

for(const kind of ['dream','beast','master'])for(const grouped of [false,true])test('Payday '+kind+' Ball '+(grouped?'grouped':'individual')+' undo refunds once',()=>{
 let game=require('./payday-test-helper.js').attach(fixture());routeOf(game).publicDiscoveryResidentIds=['Pikachu'];
 game.state.players[0].inventory=[{id:kind,name:kind==='dream'?'Dream Ball':kind==='beast'?'Beast Ball':'Master Ball',...(kind==='master'?{canonicalId:'master-ball-token'}:{})}];
 let seq=0;const run=body=>{const result=commands.execute(game,'actor',{playerId:'a',requestId:'paid-ball-'+(++seq),expectedVersion:game.version,...body},'now');assert.equal(result.ok,true,result.error);game=result.game;return result.outcome;};
 const start=run({command:'explore',routeNumber:1});
 assert.equal(game.state.players[0].balance,5000);
 if(kind==='master')run({command:'master-ball',opportunityId:start.opportunityId,tokenId:kind,residentId:'Pikachu'});
 else run({command:'encounter-ball',opportunityId:start.opportunityId,tokenId:kind,kind:kind==='dream'?'ability':'move',name:kind==='dream'?'Levitate':'Flamethrower'});
 assert.equal(game.state.players[0].balance,4000);assert.equal(game.paydayPaymentReceipts.length,1);
 if(grouped&&kind!=='master')run({command:'draw',opportunityId:start.opportunityId});
 const decisions=game.undoFoundation.decisions;
 const decision=grouped?decisions.find(d=>d.type==='undoRouteStart'&&d.selectionKind!=='master-ball'):decisions.at(-1);
 const undo=require('../undo-commands.js');
 const whole=grouped&&kind==='master'?require('../action-undo-groups.js').groups(game)[0]:null;
 const body={command:whole?'undo-action':'undo',decisionId:whole?.id||decision.id,requestId:'paid-ball-undo',expectedVersion:game.version};
 const result=undo.execute(JSON.parse(JSON.stringify(game)),'host',body,'later');assert.equal(result.ok,true,result.error);game=result.game;
 assert.equal(game.state.players[0].balance,5000);assert.equal(game.state.players.find(p=>p.id==='payee').balance,5000);
 assert.equal(undo.execute(game,'host',body,'later').duplicate,true);
 if(!grouped&&kind!=='master'){
  const group=game.undoFoundation.decisions.find(d=>d.type==='undoRouteStart');
  const again=undo.execute(game,'host',{command:'undo',decisionId:group.id,requestId:'paid-start-undo',expectedVersion:game.version},'later');
  assert.equal(again.ok,true,again.error);assert.equal(again.game.state.players[0].balance,5000);
 }
});

for(const kind of ['repel','master-ball'])test('B6.3 '+kind+' rejects unavailable and ambiguous exact Tokens atomically',()=>{
 for(const flags of [{reserved:true},{consumed:true},{status:'unavailable'},{quantity:0}]){
  const game=fixture();game.state.players[0].inventory=[{id:'exact',name:kind==='repel'?'Repel':'Master Ball',...flags}];
  const before=structuredClone(game),request={command:kind,playerId:'a',tokenId:'exact',requestId:'invalid',expectedVersion:game.version,...(kind==='repel'?{routeNumber:1,battleTierId:'lc'}:{opportunityId:'pending',residentId:'Pikachu'})};
  const result=commands.execute(game,'actor',request,'now');assert.equal(result.ok,false);assert.match(result.error,/unavailable/);assert.deepEqual(game,before);
 }
 const game=fixture();game.state.players[0].inventory=[{id:'duplicate',name:kind==='repel'?'Repel':'Master Ball'},{id:'duplicate',name:kind==='repel'?'Repel':'Master Ball'}];
 const before=structuredClone(game),result=commands.execute(game,'actor',{command:kind,playerId:'a',tokenId:'duplicate',requestId:'duplicate',expectedVersion:game.version,...(kind==='repel'?{routeNumber:1,battleTierId:'lc'}:{opportunityId:'pending',residentId:'Pikachu'})},'now');
 assert.equal(result.ok,false);assert.match(result.error,/unavailable/);assert.deepEqual(game,before);
});

test('B6.3 Repel changes only its owner pool for this Action Phase and retains residents',()=>{
 const game=fixture();game.state.players[0].inventory.push({id:'repel-scope',name:'Repel'});
 routeOf(game).residents=Array.from({length:9},(_,i)=>({residentId:'scope-'+i,speciesId:'pikachu',displayName:'Pikachu',battleTier:{id:'lc'},encounterWeight:1}));
 const result=commands.execute(game,'actor',{command:'repel',playerId:'a',routeNumber:1,battleTierId:'lc',tokenId:'repel-scope',requestId:'scope',expectedVersion:1},'now');assert.equal(result.ok,true,result.error);
 const routes=result.game.state.v2.routeEncounterBySeriesId.Kanto,engine=require('../versions/next-action-phase/implementation/route-encounter-engine');
 assert.equal(engine.getEligibleRouteResidents(routes,{routeNumber:1,playerId:'a'}).length,4);
 assert.equal(engine.getEligibleRouteResidents(routes,{routeNumber:1,playerId:'other'}).length,9);
 assert.equal(routeOf(result.game).residents.length,9);
 for(const context of [{gym:game.state.gym,phase:'shop'},{gym:Number(game.state.gym)+1,phase:'action'}])assert.equal(engine.getEligibleRouteResidents({...routes,encounterContext:context},{routeNumber:1,playerId:'a'}).length,9);
});

test('B6.3 legacy Repel scope recovers exact provenance and refuses missing history',()=>{
 const game=fixture();const route=routeOf(game);
 route.suppressions=[{suppressionId:'legacy-repel',status:'active',source:{kind:'repel-token'},residentIds:['Pikachu']}];
 game.state.v2.routeEffectOperationsBySeriesId={Kanto:[{operationId:'legacy-op',suppressionId:'legacy-repel',playerId:'a'}]};
 game.state.log=[{type:'route-repel',gym:2,undoData:{operationId:'legacy-op'}}];
 const normalize=require('../route-repel-context'),routes=game.state.v2.routeEncounterBySeriesId.Kanto,before=structuredClone(routes);
 assert.deepEqual(normalize(game.state,routes).routes[0].suppressions[0].context,{playerId:'a',gym:2,phase:'action'});assert.deepEqual(routes,before);
 game.state.log=[];assert.throws(()=>normalize(game.state,routes),/verified/);
});

for(const kind of ['move','ability'])test('B6.4 '+kind+' Ball validates exact available inventory before declaration',()=>{
 for(const flags of [{reserved:true},{consumed:true},{status:'unavailable'},{quantity:0}]){
  const game=fixture();game.state.players[0].inventory=[{id:'ball',name:kind==='move'?'Beast Ball':'Dream Ball',...flags}];
  const opened=commands.execute(game,'actor',input(),'now');assert.equal(opened.ok,true,opened.error);
  const before=structuredClone(opened.game),result=commands.execute(opened.game,'actor',{command:'encounter-ball',playerId:'a',opportunityId:opened.outcome.opportunityId,tokenId:'ball',kind,name:kind==='move'?'Ice Beam':'Levitate',requestId:'declare-invalid',expectedVersion:opened.game.version},'now');
  assert.equal(result.ok,false);assert.match(result.error,/unavailable/);assert.deepEqual(opened.game,before);
 }
 const game=fixture();game.state.players[0].inventory=[{id:'ball',name:kind==='move'?'Beast Ball':'Dream Ball'}];
 const opened=commands.execute(game,'actor',input(),'now');opened.game.state.players[1].inventory.push({...opened.game.state.players[0].inventory[0]});
 const before=structuredClone(opened.game),result=commands.execute(opened.game,'actor',{command:'encounter-ball',playerId:'a',opportunityId:opened.outcome.opportunityId,tokenId:'ball',kind,name:kind==='move'?'Ice Beam':'Levitate',requestId:'duplicate-ball',expectedVersion:opened.game.version},'now');
 assert.equal(result.ok,false);assert.deepEqual(opened.game,before);
});

test('B6.4 two failed Balls recover independently and reject duplicate or forged recovery choices',()=>{
 const game=fixture();routeOf(game).residents=[{residentId:'abra',speciesId:'abra',displayName:'Abra',permanent:true,encounterWeight:1,battleTier:{id:'lc'},routeId:'route-1'}];
 game.state.players[0].balance=2500;game.state.players[0].inventory=[{id:'beast',name:'Beast Ball'},{id:'dream',name:'Dream Ball'}];
 const opened=commands.execute(game,'actor',input(),'now');let next=opened.game;
 for(const [tokenId,kind,name] of [['beast','move','Shell Smash'],['dream','ability','Huge Power']]){
  const result=commands.execute(next,'actor',{command:'encounter-ball',playerId:'a',opportunityId:opened.outcome.opportunityId,tokenId,kind,name,requestId:tokenId,expectedVersion:next.version},'now');assert.equal(result.ok,true,result.error);next=result.game;
 }
 next=commands.execute(next,'actor',{command:'draw',playerId:'a',opportunityId:opened.outcome.opportunityId,requestId:'draw',expectedVersion:next.version},'now').game;
 const command={command:'acquire',actionId:opened.outcome.actionId,playerId:'a',requestId:'acquire',expectedVersion:next.version};
 for(const ids of [['beast','beast'],['forged']]){const before=structuredClone(next);assert.equal(commands.execute(next,'actor',{...command,recoverBallIds:ids},'now').ok,false);assert.deepEqual(next,before);}
 for(const ids of [[],['beast'],['dream'],['beast','dream']]){
  const result=commands.execute(next,'actor',{...command,recoverBallIds:ids},'now');assert.equal(result.ok,true,result.error);
  assert.equal(result.game.state.players[0].balance,2500-ids.length*1000);assert.equal(result.game.state.players[0].inventory.length,ids.length);
  assert.equal(result.game.state.pokemonRecords[0].effectBuffs.length,0);
 }
});

test('B7.3 host confirms saved Route result, cannot draw, respects responses and retains undo',()=>{
 let g=fixture();assert.equal(commands.execute(g,'host',input(),'now').status,403);
 const started=commands.execute(g,'actor',input(),'now');assert.equal(started.ok,true,started.error);g=JSON.parse(JSON.stringify(started.game));
 const c={command:'acquire',playerId:'a',actionId:started.outcome.actionId,requestId:'host-confirm',expectedVersion:g.version};
 assert.equal(commands.execute(g,'rival',c,'now').status,403);
 const pending=structuredClone(g);pending.state.interactionEvents=[{id:'response',status:'open',sourceType:'token',payload:{tokenId:'reroll-token'}}];assert.equal(commands.execute(pending,'host',c,'now').ok,false);
 const r=commands.execute(g,'host',c,'now');assert.equal(r.ok,true,r.error);assert.equal(r.game.state.pokemonRecords.length,1);assert.equal(commands.execute(r.game,'host',c,'now').duplicate,true);
 const d=r.game.undoFoundation.decisions.at(-1),reversed=require('../undo-commands').execute(JSON.parse(JSON.stringify(r.game)),'host',{command:'undo',decisionId:d.id,requestId:'host-undo',expectedVersion:r.game.version},'later');assert.equal(reversed.ok,true,reversed.error);assert.equal(reversed.game.state.pokemonRecords.length,0);
});
