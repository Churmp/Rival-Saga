"use strict";
const assert = require("node:assert/strict");
const { test } = require("node:test");
const snapshots = require("../private-draft-snapshots.js");
const { startTemporaryServer, stopTemporaryServer, controlStateFixture } = require("./token-controller-test-fixture.js");

function game() {
  return { members: [{userId:"host", role:"owner"}], state: { players:[{id:"a",siteUserId:"alice"},{id:"b",siteUserId:"bob"}],
    teambuilder:{buildsByPlayerId:{a:[{id:"a1",notes:"ALICE_PRIVATE"}], b:[{id:"b1",notes:"BOB_PRIVATE"}]}, activeBuildByPlayerId:{a:"a1",b:"b1"}},
    log:[{id:"old-log",undoData:{previousTeambuilder:{buildsByPlayerId:{b:[{id:"old",notes:"HISTORY_PRIVATE"}]}}}}]
  }};
}
test("new phase undo frames preserve private Sabotage windows and reject forged targets", () => {
  const source = game();
  const revision = {id:"repair", affectedPlayerId:"b", status:"confirmed", affectedPokemonRecordId:"PRIVATE",
    scopeBaseline:{unrelatedSlots:[{snapshot:{moves:["PRIVATE"]}}]}};
  source.state.phaseState = {gym:{battlePhase:{revisionWindows:[revision]}}};
  const incoming = snapshots.project(source.state,source,"alice");
  const frame = () => ({phaseState:structuredClone(incoming.phaseState)});
  const undoData = {actionType:"undoPhaseAdvance", previousState:frame(), newState:frame()};
  incoming.log.unshift({id:"advance", type:"gameflow-advance", undoData});
  const restored = snapshots.restore(source,incoming,"alice");
  assert.ok(restored.ok);
  for (const key of ["previousState","newState"])
    assert.deepEqual(restored.state.log[0].undoData[key].phaseState,source.state.phaseState);
  assert.doesNotMatch(JSON.stringify(snapshots.project(restored.state,source,"host")), /PRIVATE/);
  undoData.previousState.phaseState.gym.battlePhase.revisionWindows[0].affectedPokemonRecordId = "forged";
  assert.equal(snapshots.restore(source,incoming,"alice").ok,false);
});
test("legacy delivery filters canonical and nested draft collections without a host bypass", () => {
  const source = game();
  source.state.log[0].undoData.teambuilderFields=[{key:"buildsByPlayerId",previousExists:true,previous:structuredClone(source.state.teambuilder.buildsByPlayerId),appliedExists:true,applied:structuredClone(source.state.teambuilder.buildsByPlayerId)}];
  const before = structuredClone(source);
  assert.doesNotMatch(JSON.stringify(snapshots.project(source,source,"host")), /PRIVATE/);
  assert.doesNotMatch(JSON.stringify(snapshots.project(source,source,"alice")), /BOB_PRIVATE|HISTORY_PRIVATE/);
  assert.match(JSON.stringify(snapshots.project(source,source,"alice")), /ALICE_PRIVATE/);
  assert.deepEqual(source,before);
  const filtered = snapshots.project(source.state,source,"host");
  assert.deepEqual(snapshots.restore(source,filtered,"host").state.log,source.state.log);
});
test("filtered save restores rival drafts and undo copies; forged edits fail", () => {
  const source = game(), view = snapshots.project(source.state,source,"alice");
  view.teambuilder.buildsByPlayerId.a[0].notes = "Changed";
  view.teambuilder.buildsByPlayerId.b = []; // Client normalization.
  const result = snapshots.restore(source,view,"alice");
  assert.equal(result.ok,true);
  assert.deepEqual(result.state.teambuilder.buildsByPlayerId.b,source.state.teambuilder.buildsByPlayerId.b);
  assert.deepEqual(result.state.log,source.state.log);
  assert.equal(result.state.teambuilder.buildsByPlayerId.a[0].notes,"Changed");
  view.teambuilder.buildsByPlayerId.b = [{id:"forged"}];
  assert.equal(snapshots.restore(source,view,"alice").ok,false);
  assert.equal(snapshots.restore(source,view,"host").ok,false);
});

test("HTTP snapshots and activity responses filter drafts; round-trip saves preserve rival secrets", async () => {
  const server = await startTemporaryServer("draft-snapshots");
  async function request(path, body, cookie = "", method = body ? "POST" : "GET") {
    const response = await fetch(server.baseUrl+path,{method,headers:{"content-type":"application/json",cookie},body:body?JSON.stringify(body):undefined});
    return { status:response.status, body:await response.json(), cookie:response.headers.get("set-cookie")?.split(";")[0] || "" };
  }
  try {
    const cookies = {};
    for (const id of ["snapshot-host","snapshot-alice","snapshot-bob"]) {
      const result = await request('/api/users',{loginId:id,displayName:id,password:"snapshot-test-password",createOnly:true});
      assert.equal(result.status,201); cookies[id]=result.cookie;
    }
    const host=cookies["snapshot-host"], alice=cookies["snapshot-alice"], bob=cookies["snapshot-bob"];
    const created=await request('/api/games',{id:"snapshot-room",members:[{userId:"snapshot-alice"},{userId:"snapshot-bob"}]},host);
    const state=controlStateFixture("snapshot-room");
    state.perkSystem={}; // Privacy fixture does not import unrelated Perk ownership.
    state.players[0].siteUserId="snapshot-alice"; state.players[1].siteUserId="snapshot-bob";
    const [a,b]=state.players.map(player=>player.id);
    state.teambuilder={buildsByPlayerId:{[a]:[{id:"a1",playerId:a,slots:[],notes:"ALICE_PRIVATE"}],[b]:[{id:"b1",playerId:b,slots:[],notes:"BOB_PRIVATE"}]},activeBuildByPlayerId:{[a]:"a1",[b]:"b1"}};
    state.teambuilder.setRepairByStatusId={curse:{id:"repair",playerId:b,affectedBuilds:[{moveNames:["REPAIR_PRIVATE"]}]}};
    state.teambuilder.teamRepairByPlayerId={[b]:{playerId:b,selectedRosterInstanceIds:["TEAM_REPAIR_PRIVATE"]}};
    state.phaseState={"Kanto:G1":{battlePhase:{revisionWindows:[{id:"window",affectedPlayerId:b,scopeBaseline:{unrelatedSlots:[{snapshot:{ability:"BASELINE_PRIVATE"}}]}}]}}};
    const path='/api/games/snapshot-room';
    const seeded=await request(path+'/state',{state,expectedVersion:created.body.game.version},host,"PUT");
    assert.equal(seeded.status,200,JSON.stringify(seeded.body));
    for(const cookie of [host,""]) for(const suffix of ["","/state"]) assert.doesNotMatch(JSON.stringify((await request(path+suffix,undefined,cookie)).body),/ALICE_PRIVATE|BOB_PRIVATE|REPAIR_PRIVATE|BASELINE_PRIVATE/);
    const own=await request(path+'/state',undefined,alice);
    assert.match(JSON.stringify(own.body),/ALICE_PRIVATE/); assert.doesNotMatch(JSON.stringify(own.body),/BOB_PRIVATE/);
    own.body.state.teambuilder.buildsByPlayerId[a][0].notes="ALICE_CHANGED";
    own.body.state.teambuilder.buildsByPlayerId[b]=[];
    assert.equal((await request(path+'/state',{state:own.body.state,expectedVersion:own.body.version},alice,"PUT")).status,200);
    assert.match(JSON.stringify((await request(path+'/state',undefined,bob)).body),/BOB_PRIVATE/);
    assert.match(JSON.stringify((await request(path+'/state',undefined,bob)).body),/REPAIR_PRIVATE/);
    assert.match(JSON.stringify((await request(path+'/state',undefined,bob)).body),/BASELINE_PRIVATE/);
    const latest=await request(path+'/state',undefined,host);
    latest.body.state.teambuilder.buildsByPlayerId[b]=[{id:"forged"}];
    assert.equal((await request(path+'/state',{state:latest.body.state,expectedVersion:latest.body.version},host,"PUT")).status,403);
    const activity=await request(path+'/activity',{id:"snapshot-history",status:"open",undoData:{previousTeambuilder:state.teambuilder}},host);
    assert.equal(activity.status,201); assert.doesNotMatch(JSON.stringify(activity.body),/ALICE_PRIVATE|BOB_PRIVATE/);
    assert.doesNotMatch(JSON.stringify((await request(path+'/activity',undefined,alice)).body),/BOB_PRIVATE/);
    assert.match(JSON.stringify((await request(path+'/activity',undefined,bob)).body),/BOB_PRIVATE/);
  } finally {await stopTemporaryServer(server);}
});
