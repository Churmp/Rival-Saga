"use strict";
const assert = require("node:assert/strict");
const { test } = require("node:test");
const snapshots = require("../private-draft-snapshots.js");
function fixture() {
  return {members:[{userId:"host",role:"owner"}],state:{players:[{id:"a",siteUserId:"alice"},{id:"b",siteUserId:"bob"}],
    phaseState:{"Kanto:G1":{battlePhase:{substep:"sabotage"}}},
    battleTeams:{"Kanto:G1":{a:{playerId:"a",locked:true,selected:["SECRET_ID"],sourceBuildName:"SECRET_DRAFT",lockedSlots:[{pokemonRecordId:"SECRET_ID",selectedBattleSpecies:"Pikachu",setSnapshot:{moves:["SECRET_MOVE"],ability:"SECRET_ABILITY"}}]}}}}};
}
test("test seat switches replace private team access atomically and reject stale controls", () => {
  const game = fixture(), controls = require("../trainer-control"), authority = require("../room-authority");
  game.members.push({userId:"alice",testAccount:true},{userId:"bob",testAccount:true});
  game.version = 3;
  const host = {id:"host",displayName:"Host"};
  const post = body => controls.change(game,host,body,"now");
  const read = () => JSON.stringify(snapshots.project(game.state,game,"host"));
  assert.doesNotMatch(read(),/SECRET_MOVE/);
  assert.ok(post({command:"take",requestId:"a",expectedVersion:3,playerId:"a"}).changed);
  assert.match(read(),/SECRET_MOVE/);
  const swap = {command:"switch",playerId:"b",requestId:"b",controlId:game.trainerControl.id,expectedVersion:4};
  assert.equal(controls.change(game,{id:"alice"},swap,"now").status,403);
  assert.equal(post({...swap,expectedVersion:3}).status,409);
  assert.equal(post({...swap,controlId:"expired"}).status,409);
  assert.ok(post(swap).changed);
  assert.ok(post(swap).duplicate);
  assert.equal(game.version,5);
  assert.equal(game.hostAudit.length,2);
  assert.doesNotMatch(read(),/SECRET_MOVE/);
  assert.deepEqual(authority.controlledTrainerIds(game,"host"),["b"]);
  assert.ok(post({command:"release",controlId:game.trainerControl.id,playerId:"b",requestId:"release"}).changed);
  assert.deepEqual(authority.controlledTrainerIds(game,"host"),[]);
  assert.equal(authority.trainerOwnerId(game,"b"),"bob");
});
test("Taking gameplay control keeps private team sets assigned to the original Trainer", () => {
  const game = fixture();
  game.trainerControl = {hostId:"host", assignedId:"alice", playerId:"a", id:"session"};
  assert.ok(require("../room-authority").gameplayTrainerIds(game,"host").includes("a"));
  assert.doesNotMatch(JSON.stringify(snapshots.project(game.state,game,"host")),/SECRET|Pikachu/);
  assert.match(JSON.stringify(snapshots.project(game.state,game,"alice")),/SECRET_MOVE/);
});
test("owners retain sets while hosts and spectators receive only lock status before preview", () => {
  const game=fixture();
  game.state.log=[{undoData:{previousBattleTeams:structuredClone(game.state.battleTeams)}}];
  game.state.log[0].undoData.battleTeamFields=[{key:"Kanto:G1",previousExists:true,previous:structuredClone(game.state.battleTeams["Kanto:G1"]),appliedExists:true,applied:structuredClone(game.state.battleTeams["Kanto:G1"])}];
  for(const id of ["host","bob",""]) {
    const view=snapshots.project(game.state,game,id);
    assert.equal(view.battleTeams["Kanto:G1"].a.locked,true);
    assert.doesNotMatch(JSON.stringify(view),/SECRET|Pikachu/);
    assert.deepEqual(snapshots.restore(game,view,id).state.battleTeams,game.state.battleTeams);
    assert.deepEqual(snapshots.restore(game,view,id).state.log,game.state.log);
  }
  assert.match(JSON.stringify(snapshots.project(game.state,game,"alice")),/SECRET_MOVE/);
});
test("preview exposes identity without sets, and filtered round trips preserve authoritative teams", () => {
  const game=fixture();
  game.state.phaseState["Kanto:G1"].battlePhase.substep="teamPreview";
  const view=snapshots.project(game.state,game,"host");
  assert.equal(view.battleTeams["Kanto:G1"].a.lockedSlots[0].selectedBattleSpecies,"Pikachu");
  assert.doesNotMatch(JSON.stringify(view),/SECRET_MOVE|SECRET_ABILITY|SECRET_DRAFT|setSnapshot/);
  view.battleTeams["Kanto:G1"].a.lockedSlots[0].revealed=true;
  const restored=snapshots.restore(game,view,"host");
  assert.equal(restored.ok,true);
  assert.deepEqual(restored.state.battleTeams,game.state.battleTeams);
  view.battleTeams["Kanto:G1"].a.selected=["forged"];
  assert.equal(snapshots.restore(game,view,"host").ok,false);
});
test("omitted teams survive saves; unknown phases hide identity and reassignment removes set access", () => {
  const game=fixture();
  const incoming=structuredClone(game.state); delete incoming.battleTeams;
  assert.deepEqual(snapshots.restore(game,incoming,"host").state.battleTeams,game.state.battleTeams);
  game.state.phaseState["Kanto:G1"].battlePhase.substep="future";
  game.state.players[0].siteUserId="replacement";
  assert.doesNotMatch(JSON.stringify(snapshots.project(game.state,game,"alice")),/SECRET|Pikachu/);
});

test("preview never reveals discarded team identities from undo snapshots", () => {
  const game=fixture();
  game.state.phaseState["Kanto:G1"].battlePhase.substep="teamPreview";
  const previous=structuredClone(game.state.battleTeams);
  previous["Kanto:G1"].a.lockedSlots[0].pokemonRecordId="DISCARDED_SECRET";
  previous["Kanto:G1"].a.lockedSlots[0].selectedBattleSpecies="UnrevealedSpecies";
  game.state.log=[{undoData:{previousBattleTeams:previous}}];
  const view=snapshots.project(game.state,game,"host");
  assert.doesNotMatch(JSON.stringify(view),/DISCARDED_SECRET|UnrevealedSpecies/);
  assert.deepEqual(snapshots.restore(game,view,"host").state.log,game.state.log);
});
