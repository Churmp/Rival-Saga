"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const teams = require("../player-team-commands.js");
const adaptive = require("../ranger-adaptive-commands.js");
const delivery = require("../player-delivery.js");
const publicTeams = require("../private-team-snapshots.js");
const now = "2026-10-01T12:00:00Z";
function fixture() {
  return { version: 1, members: [{ userId: "host", role: "owner" }], state: { series: "Kanto", gym: 1,
    players: [{ id: "a", name: "A", siteUserId: "alice", badgePoints: 0 }], pokemonRecords: [{ id: "one", trainerId: "a", name: "Gible" }],
    phaseState: { "Kanto:G1": { currentPhase: "battle", battlePhase: { substep: "teamPreparation" } } },
    actionServiceSessions: [{ id: "ranger", actionVisitId: "visit", playerId: "a", locationId: "ranger-base", series: "Kanto", gym: 1, status: "completed", adaptiveLoadout: {} }],
    actionPhaseState: { selections: { "Kanto-G1": { playerVisits: { a: [{ id: "visit", locationId: "ranger-base" }] } } } },
    teambuilder: { activeBuildByPlayerId: { a: "primary" }, buildsByPlayerId: { a: [
      { id: "primary", playerId: "a", series: "Kanto", gym: 1, adaptiveLoadout: { pokemonRecordId: "one", alternateBuildId: "alternate" }, slots: [{ pokemonRecordId: "one", moves: ["Tackle"], ability: "Sand Veil" }] },
      { id: "alternate", playerId: "a", series: "Kanto", gym: 1, slots: [{ pokemonRecordId: "one", moves: ["Sand Attack"], ability: "Sand Veil" }] }
    ] } }, interactionEvents: [], lingeringStatuses: [] } };
}
function lock(game = fixture()) {
  return teams.execute(game, "alice", { command: "submit-team", playerId: "a", buildId: "primary", gymId: "Kanto:G1", requestId: "lock", expectedVersion: game.version }, now);
}
function repairFixture() {
  const game = lock().game;
  game.state.phaseState["Kanto:G1"].battlePhase.revisionWindows = [{ id: "repair", status: "open", revisionType: "sabotageSetRevision",
    affectedPlayerId: "a", affectedPokemonRecordId: "one", scopeBaseline: { teamPokemonRecordIds: ["one"], badgeAssignments: [0], unrelatedSlots: [] } }];
  return game;
}
test("M9.11 an Adaptive alternate using AAA binds the same protected holder at Team Lock", () => {
  const game = fixture();
  game.state.modifierInstances = [{ modifierId: "aaa-exhibition", gymKey: "Kanto:G1", status: "active" }];
  game.state.teambuilder.buildsByPlayerId.a[1].slots[0].ability = "Intimidate";
  const result = lock(game);
  assert.equal(result.ok, true, result.error);
  const team = result.game.state.battleTeams["Kanto:G1"].a;
  assert.deepEqual(team.lockedSlots[0].adaptiveSets.map(set => set.ability), ["Sand Veil", "Intimidate"]);
  assert.equal(team.aaaExhibitionPokemonId, "one");
});
test('Rules Lawyer applies to both Adaptive sets of its recipient while the alternate still needs a legal grant',()=>{
  const game=fixture(),s=game.state;
  s.players[0].perks=['Rules Lawyer'];
  s.modifierInstances=[{id:'block',modifierId:'ability-embargo',gymKey:'Kanto:G1',status:'active'}];
  s.pokemonRecords[0].effectBuffs=[{type:'abilityGrant',status:'active',abilityName:'Drizzle',duration:'permanent'}];
  s.teambuilder.buildsByPlayerId.a[1].slots[0].ability='Drizzle';
  assert.match(lock(game).error,/Alternate set.*Ability Embargo/);
  const picked=require('../perk-commands').execute(game,'alice',{command:'choose-battle-perk',playerId:'a',perkId:'rules-lawyer',
    pokemonIds:['one'],slotIndex:0,access:'block',requestId:'claim',expectedVersion:1},now);
  assert.ok(picked.ok,picked.error);
  const saved=JSON.parse(JSON.stringify(picked.game));
  const result=lock(saved);
  assert.ok(result.ok,result.error);
  const slot=result.game.state.battleTeams['Kanto:G1'].a.lockedSlots[0];
  assert.deepEqual(slot.adaptiveSets.map(set=>set.ability),['Sand Veil','Drizzle']);
  assert.doesNotMatch(JSON.stringify(delivery.project(result.game,'host')),/Drizzle|Sand Veil/);
  saved.state.pokemonRecords[0].effectBuffs=[];
  assert.match(lock(saved).error,/Alternate set.*ability list/);
});
test("M9.12 Adaptive sets keep one exhibition donor", () => {
  const game = fixture();
  game.state.modifierInstances = [{ modifierId: "inheritance-exhibition", gymKey: "Kanto:G1", status: "active" }];
  game.state.pokemonRecords.push(...["Charmander", "Cyndaquil"].map((name,index)=>({
    name, id:"donor"+index, trainerId:"a", rosterType:"Active", status:"Active"
  })));
  const [main,alt] = game.state.teambuilder.buildsByPlayerId.a.map(build=>build.slots[0]);
  Object.assign(main,{inheritanceDonorId:"donor0",ability:"Blaze",moves:["Ember"]});
  Object.assign(alt,{inheritanceDonorId:"donor1",ability:"Blaze",moves:["Ember"]});
  assert.match(lock(game).error,/same Inheritance donor/);
  alt.inheritanceDonorId="donor0";
  const result=lock(game);
  assert.equal(result.ok,true,result.error);
  assert.deepEqual(result.game.state.battleTeams["Kanto:G1"].a.lockedSlots[0].adaptiveSets.map(set=>set.inheritanceDonorId),
    ["donor0","donor0"]);
});
test("Adaptive alternate repair stays scoped and survives ordinary revision confirmation", () => {
  let game = repairFixture();
  const request = { command: "repair-adaptive-alternate", playerId: "a", gymId: "Kanto:G1", windowId: "repair", requestId: "repair-alt", expectedVersion: game.version,
    set: { moves: ["Tackle"], ability: "Sand Veil", nature: "Jolly" } };
  const result = teams.execute(game, "alice", request, now);
  assert.equal(result.ok, true, result.error); game = result.game;
  assert.equal(game.state.phaseState["Kanto:G1"].battlePhase.revisionWindows[0].status, "open");
  assert.equal(teams.execute(game, "alice", request, now).duplicate, true);
  assert.doesNotMatch(JSON.stringify(delivery.project(game, "host")), /Jolly|Sand Veil|Tackle/);
  game.state.teambuilder.buildsByPlayerId.a[0].slots[0].moves = ["Sand Attack"];
  // The old alternate draft is not the source of an already frozen set.
  game.state.teambuilder.buildsByPlayerId.a[1].slots[0].moves = ["FORGED"];
  const confirmed = teams.execute(game, "alice", { command: "confirm-revision", playerId: "a", buildId: "primary", gymId: "Kanto:G1", windowId: "repair", requestId: "confirm", expectedVersion: game.version }, now);
  assert.equal(confirmed.ok, true, confirmed.error);
  assert.deepEqual(confirmed.game.state.battleTeams["Kanto:G1"].a.lockedSlots[0].adaptiveSets.map(set => set.moves), [["Sand Attack"], ["Tackle"]]);
  assert.equal(confirmed.game.state.phaseState["Kanto:G1"].battlePhase.revisionWindows[0].status, "confirmed");
});
test("Adaptive repairs reject wrong actors, scope changes, illegal sets and closed windows atomically", () => {
  const request = { command: "repair-adaptive-alternate", playerId: "a", gymId: "Kanto:G1", windowId: "repair", requestId: "repair-alt", expectedVersion: 2, set: { moves: ["Tackle"], ability: "Sand Veil" } };
  for (const mutate of [g => g.state.phaseState["Kanto:G1"].battlePhase.revisionWindows[0].status = "confirmed",
    g => g.state.phaseState["Kanto:G1"].battlePhase.revisionWindows[0].affectedPokemonRecordId = "other",
    g => g.state.phaseState["Kanto:G1"].battlePhase.substep = "teamPreview",
    g => g.state.battleTeams["Kanto:G1"].a.adaptiveSelections = { battle: { setIndex: 0 } }]) {
    const game = repairFixture(); mutate(game); const before = structuredClone(game);
    assert.equal(teams.execute(game, "alice", request, now).ok, false); assert.deepEqual(game, before);
  }
  for (const set of [{ moves: ["FORGED"] }, { moves: ["Tackle"], pokemonRecordId: "other" }, { moves: "Tackle" }]) {
    const game = repairFixture(), before = structuredClone(game);
    assert.equal(teams.execute(game, "alice", { ...request, set }, now).ok, false); assert.deepEqual(game, before);
  }
  assert.equal(teams.execute(repairFixture(), "host", request, now).status, 403);
});
test("Adaptive freezes two separately validated sets, with no host disclosure before or after Preview", () => {
  const result = lock(); assert.equal(result.ok, true, result.error);
  const game = result.game, team = game.state.battleTeams["Kanto:G1"].a;
  assert.deepEqual(team.lockedSlots[0].adaptiveSets.map(set => set.moves), [["Tackle"], ["Sand Attack"]]);
  assert.doesNotMatch(JSON.stringify(delivery.project(game, "host")), /Tackle|Sand Attack|adaptiveLoadout/);
  game.state.phaseState["Kanto:G1"].battlePhase.substep = "teamPreview";
  const view = publicTeams.publicTeam(team, game, "Kanto:G1", "a");
  assert.equal(view.lockedSlots[0].adaptiveLoadout, true);
  assert.doesNotMatch(JSON.stringify(view), /Tackle|Sand Attack|Sand Veil/);
  game.state.teambuilder.buildsByPlayerId.a[1].slots[0].moves = ["FORGED"];
  assert.deepEqual(team.lockedSlots[0].adaptiveSets[1].moves, ["Sand Attack"]);
});
test("Adaptive rejects missing purchase, wrong draft, wrong form and illegal alternate moves atomically", () => {
  for (const mutate of [g => delete g.state.actionServiceSessions[0].adaptiveLoadout,
    g => g.state.actionServiceSessions[0].status = "undone",
    g => g.state.teambuilder.buildsByPlayerId.a[1].playerId = "other",
    g => g.state.teambuilder.buildsByPlayerId.a[1].slots[0].selectedBattleSpecies = "Garchomp",
    g => g.state.teambuilder.buildsByPlayerId.a[1].slots[0].moves = ["FORGED"]]) {
    const game = fixture(); mutate(game); const before = structuredClone(game);
    assert.equal(lock(game).ok, false); assert.deepEqual(game, before);
  }
});
test("A preselected blind report allows private choices only until the server starts the matchup", () => {
  const game = lock().game, gymId = 'Kanto:G1', battleId = 'next';
  const phase = game.state.phaseState[gymId].battlePhase;
  phase.substep = 'rivalBattles';
  game.state.modifierInstances = [{gymKey:gymId,modifierId:'hidden-information',status:'active'}];
  game.state.battleSchedules = {[gymId]:{generatedBattles:[{id:battleId,player1Id:'a',player2Id:'b',status:'Not Started'}]}};
  game.state.pendingBattle = {scheduledBattleId:battleId};
  const choose = () => adaptive.execute(game,'alice',{command:'choose-adaptive-set',playerId:'a',gymId,battleId,
    setIndex:1,requestId:'private',expectedVersion:game.version},now);
  assert.equal(choose().ok,true);
  phase.blindBattleStarts = [{battleId}];
  assert.equal(choose().status,409);
  phase.blindBattleStarts = [];
  game.battlePreparationReceipts = [{gymId,battleId}];
  assert.equal(choose().status,409);
});

test("per-battle selection is private, immutable, authorized and idempotent", () => {
  let game = lock().game;
  game.state.phaseState["Kanto:G1"].battlePhase.substep = "teamPreview";
  game.state.battleSchedules = { "Kanto:G1": { generatedBattles: [{ id: "battle", player1Id: "a", player2Id: "b", status: "Not Started" }] } };
  const request = { command: "choose-adaptive-set", playerId: "a", gymId: "Kanto:G1", battleId: "battle", setIndex: 1, requestId: "choice", expectedVersion: game.version };
  assert.equal(adaptive.execute(game, "host", request, now).status, 403);
  const premature = structuredClone(game.state); premature.battleSchedules["Kanto:G1"].generatedBattles[0].status = "In Progress";
  assert.match(adaptive.snapshotConflict(game, premature), /before starting/);
  const result = adaptive.execute(game, "alice", request, now); assert.equal(result.ok, true, result.error); game = result.game;
  assert.equal(adaptive.execute(game, "alice", request, now).duplicate, true);
  assert.equal(adaptive.execute(game, "alice", { ...request, requestId: "other", expectedVersion: game.version, setIndex: 0 }, now).status, 409);
  const view = publicTeams.publicTeam(game.state.battleTeams["Kanto:G1"].a, game, "Kanto:G1", "a");
  assert.deepEqual(view.adaptiveReadyBattleIds, ["battle"]);
  assert.doesNotMatch(JSON.stringify(view), /setIndex|adaptiveSelections|Sand Attack/);
});
test("Only simulated host results reuse prior Adaptive choices without exposing or locking them",()=>{
  const game=lock().game,s=game.state,key='Kanto:G1',team=s.battleTeams[key].a;
  s.phaseState[key].battlePhase.substep='rivalBattles';
  const schedule={generatedBattles:[1,2,3].map(order=>({order,id:'match-'+order,player1Id:'a',player2Id:'p'+order,status:'Not Started'}))};
  s.battleSchedules={[key]:schedule};
  const incoming=structuredClone(s);
  const match=incoming.battleSchedules[key].generatedBattles[1];
  Object.assign(match,{battleRecordId:'result',status:'Completed'});
  const record={id:'result',scheduledBattleId:match.id,series:s.series,gym:s.gym,player1Id:'a',player2Id:match.player2Id};
  incoming.battleRecords=[record];
  const check=(actor='host')=>adaptive.snapshotConflict(game,incoming,actor);
  const choice={'match-3':{setIndex:0}};
  team.adaptiveSelections=choice;
  incoming.battleTeams[key].a.adaptiveSelections=choice;
  record.simulation={id:'batch',previousStatus:'Not Started'};
  assert.match(check(),/before starting/);
  choice['match-1']={setIndex:1};
  const rules=require('../team-loadouts');
  const visible=publicTeams.publicTeam(team,game,key,'a');
  assert.equal(rules.simulationSource(visible,schedule,'a',match.id),'match-1');
  assert.doesNotMatch(JSON.stringify(visible),/setIndex|Sand Attack/);
  assert.match(check('alice'),/before starting/);
  assert.equal(check(),'');
  assert.deepEqual(rules.selectedSet(team.lockedSlots[0],rules.resultChoice(incoming,'a',match.id)).moves,['Sand Attack']);
  record.scheduledBattleId='wrong';
  assert.match(check(),/before starting/);
  record.scheduledBattleId=match.id;
  delete record.simulation;
  assert.match(check(),/before starting/);
  assert.equal(rules.resultChoice(incoming,'a',match.id),undefined);
});
test("Reserve lineup commands preserve Adaptive sets and private choices across battles", () => {
  const initial = fixture();
  initial.state.actionServiceSessions[0].reserveRegistration = {};
  for (let i = 2; i <= 7; i++) {
    initial.state.pokemonRecords.push({ id: `mon-${i}`, trainerId: "a", name: "Gible" });
    initial.state.teambuilder.buildsByPlayerId.a[0].slots.push({ pokemonRecordId: `mon-${i}`, moves: ["Tackle"], ability: "Sand Veil" });
  }
  const locked = lock(initial); assert.equal(locked.ok, true, locked.error);
  let game = locked.game;
  game.state.phaseState["Kanto:G1"].battlePhase.substep = "teamPreview";
  game.state.battleSchedules = { "Kanto:G1": { generatedBattles: [1, 2].map(i => ({ id: `battle-${i}`, player1Id: "a", player2Id: "b", status: "Not Started" })) } };
  const frozen = structuredClone(game.state.battleTeams["Kanto:G1"].a.lockedSlots);
  for (let i = 1; i <= 2; i++) {
    const reserve = teams.execute(game, "alice", { command: "prepare-reserve", playerId: "a", gymId: "Kanto:G1", battleId: `battle-${i}`,
      reserveId: i === 1 ? "mon-7" : "one", requestId: `reserve-${i}`, expectedVersion: game.version }, now);
    assert.equal(reserve.ok, true, reserve.error); game = reserve.game;
    const choice = teams.execute(game, "alice", { command: "choose-adaptive-set", playerId: "a", gymId: "Kanto:G1", battleId: `battle-${i}`,
      setIndex: i - 1, requestId: `choice-${i}`, expectedVersion: game.version }, now);
    assert.equal(choice.ok, true, choice.error); game = choice.game;
    assert.deepEqual(game.state.battleTeams["Kanto:G1"].a.lockedSlots, frozen);
    assert.equal(game.state.battleTeams["Kanto:G1"].a.rangerReserve.preparedBattles[`battle-${i}`].pokemonIds.length, 6);
    const publicView = publicTeams.publicTeam(game.state.battleTeams["Kanto:G1"].a, game, "Kanto:G1", "a");
    assert.doesNotMatch(JSON.stringify(publicView), /Sand Veil|Tackle|setIndex|adaptiveSets/);
    game.state.battleSchedules["Kanto:G1"].generatedBattles[i - 1].battleRecordId = `result-${i}`;
  }
  assert.equal(game.state.battleTeams["Kanto:G1"].a.rangerReserve.swaps.length, 1);
  assert.deepEqual(Object.values(game.state.battleTeams["Kanto:G1"].a.adaptiveSelections).map(choice => choice.setIndex), [0, 1]);
});
