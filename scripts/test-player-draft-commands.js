"use strict";
const assert = require("node:assert/strict");
const { test } = require("node:test");
const { save } = require("../player-draft-commands.js");
function fixture() {
  return { version: 7, members: [{ userId: "host", role: "owner" }], state: {
    series: "Kanto", gym: 1,
    players: [{ id: "a", siteUserId: "alice" }, { id: "b", siteUserId: "bob" }],
    teambuilder: { buildsByPlayerId: { b: [{ id: "secret", moves: ["SECRET"] }] } },
    battleTeams: { "Kanto:G1": { b: { locked: true, lockedSlots: [{ ability: "SECRET" }] } } },
    history: [{ undoData: "PRIVATE" }], pokemonRecords: [{ id: "asset" }]
  } };
}
const command = () => ({ command: "save-draft", playerId: "a", requestId: "one", expectedVersion: 7, draft: { id: "draft", playerId: "a", slots: [{ moves: ["Tackle"] }] } });
function revisionFixture() {
  const game = fixture();
  const slots = [{pokemonRecordId:"target",moves:["Tackle"]},{pokemonRecordId:"other",moves:["Protect"]}];
  game.state.teambuilder.activeBuildByPlayerId = {a:"draft"};
  game.state.teambuilder.buildsByPlayerId.a = [{id:"draft",playerId:"a",slots}];
  game.state.battleTeams["Kanto:G1"].a = {locked:true,lockedSlots:structuredClone(slots)};
  game.state.phaseState = {"Kanto:G1":{currentPhase:"battle",battlePhase:{substep:"sabotage",revisionWindows:[{
    id:"revision",status:"open",revisionType:"sabotageSetRevision",affectedPlayerId:"a",affectedPokemonRecordId:"target",
    scopeBaseline:{teamPokemonRecordIds:["target","other"],badgeAssignments:[0,0],unrelatedSlots:[{pokemonRecordId:"other",snapshot:structuredClone(slots[1])}]}
  }]}}};
  const request = {...command(),draft:structuredClone(game.state.teambuilder.buildsByPlayerId.a[0])};
  request.draft.slots[0].moves = ["Thunderbolt"];
  return {game,request};
}
test("open revisions permit scoped draft edits without changing locked sets or confirming progress", () => {
  const {game,request}=revisionFixture();
  const result=save(game,"alice",request,"now");
  assert.equal(result.ok,true);
  assert.deepEqual(result.game.state.battleTeams,game.state.battleTeams);
  assert.deepEqual(result.game.state.phaseState,game.state.phaseState);
  assert.deepEqual(result.game.state.teambuilder.buildsByPlayerId.a[0].slots[0].moves,["Thunderbolt"]);
});
test("revision saves reject unrelated edits, team changes, stale scopes and host impersonation", () => {
  const mutations = [
    ({request}) => { request.draft.slots[1].moves=["Surf"]; },
    ({request}) => { request.draft.slots.reverse(); },
    ({request}) => { request.draft.slots[0].assignedBadgePoints=1; },
    ({request}) => { request.draft.id="another"; },
    ({game}) => { game.state.phaseState["Kanto:G1"].battlePhase.substep="teamPreview"; },
    ({game}) => { game.state.phaseState["Kanto:G1"].battlePhase.revisionWindows[0].status="confirmed"; },
    ({game}) => { game.state.phaseState["Kanto:G1"].battlePhase.revisionWindows[0].scopeBaseline=null; },
    ({game}) => { game.state.teambuilder.buildsByPlayerId.a=[]; },
    ({game}) => { game.state.phaseState["Kanto:G1"].battlePhase.revisionWindows[0].gym=2; }
  ];
  for (const mutate of mutations) {
    const data=revisionFixture(); mutate(data);
    assert.equal(save(data.game,"alice",data.request,"now").status,409);
  }
  const {game,request}=revisionFixture();
  assert.equal(save(game,"host",request,"now").status,403);
});
test("scoped saves preserve rival data, teams, history and assets without mutating input", () => {
  const game = fixture(), original = structuredClone(game);
  const result = save(game, "alice", command(), "now");
  assert.equal(result.ok, true);
  assert.equal(result.game.version, 8);
  assert.deepEqual(game, original);
  for (const key of ["battleTeams", "history", "pokemonRecords", "players"]) assert.deepEqual(result.game.state[key], game.state[key]);
  assert.deepEqual(result.game.state.teambuilder.buildsByPlayerId.b, game.state.teambuilder.buildsByPlayerId.b);
  assert.equal(result.game.state.teambuilder.buildsByPlayerId.a[0].updatedAt, "now");
});
test("authorization, stale writes and locked teams fail closed including for host", () => {
  const game = fixture();
  assert.equal(save(game, "", command(), "now").status, 401);
  for (const user of ["host", "bob", "outsider"]) assert.equal(save(game, user, command(), "now").status, 403);
  assert.equal(save(game, "alice", { ...command(), expectedVersion: 6 }, "now").status, 409);
  game.state.battleTeams["Kanto:G1"].a = { locked: true };
  assert.equal(save(game, "alice", command(), "now").status, 409);
});
test("retries are idempotent but cannot bypass reassignment or change payload", () => {
  const result = save(fixture(), "alice", command(), "now");
  assert.equal(save(result.game, "alice", command(), "later").duplicate, true);
  const changed = command(); changed.draft.name = "changed";
  assert.equal(save(result.game, "alice", changed, "later").status, 409);
  result.game.state.players[0].siteUserId = "replacement";
  assert.equal(save(result.game, "alice", command(), "later").status, 403);
});
