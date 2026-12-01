"use strict";
const assert = require("node:assert/strict");
const { test } = require("node:test");
const snapshots = require("../private-draft-snapshots.js");
function fixture() {
  const revision = {id:"revision", affectedPlayerId:"b", status:"open",
    affectedPokemonRecordId:"POKEMON_SECRET", requiredChange:{move:"CHANGE_SECRET"}, note:"NOTE_SECRET",
    scopeBaseline:{unrelatedSlots:[{snapshot:{ability:"ABILITY_SECRET"}}]}};
  return {
    members:[{userId:"host",role:"owner"}],
    state: {
      players:[{id:"a",siteUserId:"alice"},{id:"b",siteUserId:"bob"}],
      teambuilder: {
        teamRepairByPlayerId:{b:{id:"team-repair",playerId:"b",selectedRosterInstanceIds:["TEAM_SECRET"]}},
        setRepairByStatusId:{curse:{id:"set-repair",playerId:"b",affectedBuilds:[{moveNames:["MOVE_SECRET"]}]}}
      },
      phaseState:{gym:{battlePhase:{revisionWindows:[revision], revisionOperations:[{operationId:"operation",revisionTasks:[{revisionWindowId:"revision",playerId:"b",status:"pending",affectedRosterInstanceIds:["TARGET_SECRET"]}]}]}}}
    }
  };
}
test("repair choices and revision baselines belong only to the affected player", () => {
  const game=fixture();
  game.state.log=[{id:"undo",undoData:{previousTeambuilder:structuredClone(game.state.teambuilder)}}];
  for(const user of ["host","alice",""]) {
    const view=snapshots.project(game.state,game,user);
    assert.doesNotMatch(JSON.stringify(view),/SECRET/);
    assert.deepEqual(snapshots.restore(game,view,user).state,game.state);
  }
  assert.match(JSON.stringify(snapshots.project(game.state,game,"bob")),/MOVE_SECRET/);
  assert.match(JSON.stringify(snapshots.project(game.state,game,"bob")),/ABILITY_SECRET/);
});
test("public revision progress preserves private targets, including reordered tasks and marker stripping", () => {
  const game=fixture();
  const view=snapshots.project(game.state,game,"host");
  const revision=view.phaseState.gym.battlePhase.revisionWindows[0];
  revision.status="canceled";
  assert.equal(snapshots.restore(game,view,"host").state.phaseState.gym.battlePhase.revisionWindows[0].requiredChange.move,"CHANGE_SECRET");
  delete revision.delivery;
  revision.affectedPokemonRecordId="forged";
  assert.equal(snapshots.restore(game,view,"host").ok,false);
  const original=game.state.phaseState.gym.battlePhase.revisionOperations[0].revisionTasks;
  original.push({revisionWindowId:"second",playerId:"b",status:"pending",affectedRosterInstanceIds:["SECOND_SECRET"]});
  const reordered=snapshots.project(game.state,game,"host");
  reordered.phaseState.gym.battlePhase.revisionOperations[0].revisionTasks.reverse();
  const restored=snapshots.restore(game,reordered,"host");
  assert.equal(restored.ok,true);
  assert.deepEqual(restored.state.phaseState.gym.battlePhase.revisionOperations[0].revisionTasks[0],original[1]);
});
test("rivals cannot forge repair records or relabel a baseline to reveal its sets", () => {
  const game=fixture(), view=snapshots.project(game.state,game,"host");
  view.teambuilder.setRepairByStatusId.curse={id:"set-repair",playerId:"a"};
  assert.equal(snapshots.restore(game,view,"host").ok,false);
  const relabeled=snapshots.project(game.state,game,"alice");
  relabeled.phaseState.gym.battlePhase.revisionWindows[0].affectedPlayerId="a";
  assert.equal(snapshots.restore(game,relabeled,"alice").ok,false);
});
test("owners can finish and remove repairs without rewriting a captured baseline", () => {
  const game=fixture(), view=snapshots.project(game.state,game,"bob");
  view.teambuilder.setRepairByStatusId.curse.status="completed";
  assert.equal(snapshots.restore(game,view,"bob").state.teambuilder.setRepairByStatusId.curse.status,"completed");
  delete view.teambuilder.setRepairByStatusId.curse;
  assert.deepEqual(snapshots.restore(game,view,"bob").state.teambuilder.setRepairByStatusId,{});
  delete view.teambuilder.teamRepairByPlayerId.b;
  assert.deepEqual(snapshots.restore(game,view,"bob").state.teambuilder.teamRepairByPlayerId,{});
  view.phaseState.gym.battlePhase.revisionWindows[0].scopeBaseline={};
  assert.equal(snapshots.restore(game,view,"bob").ok,false);
});
