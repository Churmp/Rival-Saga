"use strict";
const assert = require("node:assert/strict");
const { test } = require("node:test");
const { project } = require("../player-delivery.js");
const nodePath = require("node:path");
const store = require("../game-record-store.js").createStore();
const { startTemporaryServer, stopTemporaryServer, controlStateFixture } = require("./token-controller-test-fixture.js");

function fixture() {
  return {
    id: "privacy", version: 4, members: [{ userId: "host", role: "owner" }, { userId: "alice" }],
    state: {
      series: "Kanto", gym: 1,
      players: [{ id: "a", name: "Same Name", siteUserId: "alice" }, { id: "h", name: "Same Name", siteUserId: "host" }],
      phaseState: { "Kanto:G1": { battlePhase: { substep: "sabotage" } } },
      teambuilder: { buildsByPlayerId: { a: [{ moves: ["ALICE_SECRET"] }], h: [{ moves: ["HOST_SECRET"] }] } },
      battleTeams: { "Kanto:G1": { a: { locked: true, lockedSlots: [{ selectedBattleSpecies: "Pikachu", setSnapshot: { ability: "LOCKED_SECRET" } }] } } },
      history: [{ undoData: { password: "HISTORY_SECRET" } }],
      unknownFutureField: "FUTURE_SECRET"
    }
  };
}

test("public projection excludes unknown fields, history, builds and hidden team identity", () => {
  const game = fixture();
  const before = structuredClone(game);
  const view = project(game);
  assert.equal(view.public.trainers[0].team, null);
  assert.deepEqual(view.private.trainers, []);
  assert.doesNotMatch(JSON.stringify(view), /SECRET|Pikachu/);
  assert.deepEqual(game, before);
});

test("host has only their own private data; reassignment takes effect immediately", () => {
  const game = fixture();
  assert.doesNotMatch(JSON.stringify(project(game, "host")), /ALICE_SECRET|LOCKED_SECRET/);
  assert.match(JSON.stringify(project(game, "host")), /HOST_SECRET/);
  assert.match(JSON.stringify(project(game, "alice")), /ALICE_SECRET/);
  game.state.players[0].siteUserId = "replacement";
  assert.deepEqual(project(game, "alice").private.trainers, []);
  assert.match(JSON.stringify(project(game, "replacement")), /LOCKED_SECRET/);
});

test("preview reveals species but never sets; unknown phase fails closed", () => {
  const game = fixture();
  for (const substep of ["teamPreview", "rivalBattles", "battleDataReporting"]) {
    game.state.phaseState["Kanto:G1"].battlePhase.substep = substep;
    const view = project(game, "host");
    assert.equal(view.public.trainers[0].team[0].species, "Pikachu");
    assert.doesNotMatch(JSON.stringify(view), /ALICE_SECRET|LOCKED_SECRET/);
  }
  game.state.phaseState["Kanto:G1"].battlePhase.substep = "unknown";
  assert.equal(project(game).public.trainers[0].team, null);
});

test("HTTP player view uses session identity, rejects query impersonation and disables caching", async () => {
  const server = await startTemporaryServer("player-delivery");
  try {
    async function request(path, body, cookie = "", method = body ? "POST" : "GET") {
      const response = await fetch(server.baseUrl + path, { method, headers: { "content-type": "application/json", cookie }, body: body ? JSON.stringify(body) : undefined });
      return { response, body: await response.json(), cookie: response.headers.get("set-cookie")?.split(";")[0] || "" };
    }
    const account = await request("/api/users", { loginId: "delivery-owner", displayName: "Owner", password: "delivery-test-password", createOnly: true });
    assert.equal(account.response.status, 201);
    const created = await request("/api/games", { id: "delivery-test" }, account.cookie);
    const state = controlStateFixture("delivery-test");
    state.perkSystem = {};
    state.players[0].siteUserId = "delivery-owner";
    state.teambuilder = { buildsByPlayerId: { [state.players[0].id]: [{ moves: ["PRIVATE_SENTINEL"] }] } };
    const saved = await request("/api/games/delivery-test/state", { state, expectedVersion: created.body.game.version }, account.cookie, "PUT");
    assert.equal(saved.response.status, 200);
    const path = "/api/games/delivery-test/player-view";
    const own = await request(path, undefined, account.cookie);
    assert.equal(own.response.status, 200);
    assert.match(JSON.stringify(own.body), /PRIVATE_SENTINEL/);
    assert.equal(own.response.headers.get("cache-control"), "private, no-store");
    const anonymous = await request(path + "?userId=delivery-owner&playerId=gold&host=true");
    assert.doesNotMatch(JSON.stringify(anonymous.body), /PRIVATE_SENTINEL/);
    assert.deepEqual(anonymous.body.viewer.controlledTrainerIds, []);
    const command = { command: "save-draft", playerId: state.players[0].id, expectedVersion: own.body.version, requestId: "draft-request", draft: { id: "new-draft", playerId: state.players[0].id, slots: [{ ability: "NEW_PRIVATE" }] } };
    const draftPath = "/api/games/delivery-test/player-drafts";
    assert.equal((await request(draftPath, command)).response.status, 401);
    const committed = await request(draftPath, command, account.cookie);
    assert.equal(committed.response.status, 200);
    assert.match(JSON.stringify(committed.body.view), /NEW_PRIVATE/);
    assert.equal((await request(draftPath, command, account.cookie)).body.duplicate, true);
    assert.equal((await request(draftPath, { ...command, requestId: "stale" }, account.cookie)).response.status, 409);
    assert.doesNotMatch(JSON.stringify((await request(path)).body), /NEW_PRIVATE/);
    assert.match(JSON.stringify((await request(path, undefined, account.cookie)).body), /NEW_PRIVATE/);
    const playerId=command.playerId;
    Object.assign(state,(await request('/api/games/delivery-test/state',undefined,account.cookie)).body.state);
    const key=`${state.series}:G${Number(state.gym)}`;
    const revisionDraft={id:"revision-draft",playerId,series:state.series,gym:state.gym,slots:[{pokemonRecordId:"revision-target",ability:"Sand Veil",moves:["Tackle"]}]};
    state.pokemonRecords=[{id:"revision-target",trainerId:playerId,name:"Gible"}];
    state.teambuilder={buildsByPlayerId:{[playerId]:[revisionDraft]},activeBuildByPlayerId:{[playerId]:revisionDraft.id}};
    for (const rival of state.players.slice(1)) {
      const pokemonRecordId=rival.id+'-partner',id=rival.id+'-draft';
      state.pokemonRecords.push({id:pokemonRecordId,trainerId:rival.id,name:"Bulbasaur",status:"Active",rosterType:"Active"});
      state.teambuilder.buildsByPlayerId[rival.id]=[{id,playerId:rival.id,series:state.series,gym:state.gym,
        slots:[{pokemonRecordId,ability:"Overgrow",moves:["Tackle"]}]}];
      state.teambuilder.activeBuildByPlayerId[rival.id]=id;
    }
    state.battleTeams={};
    state.phaseState={[key]:{currentPhase:"battle",battlePhase:{substep:"teamPreparation"}}};
    // Install the private-team scenario in this isolated server fixture. Browser
    // saves deliberately cannot acquire roster entries or manufacture revisions.
    const savePath=nodePath.join(server.dataDir,"games","delivery-test.json");
    const prepared=store.read(savePath);
    prepared.state=state;
    store.write(savePath,prepared);
    const locked=await request("/api/games/delivery-test/player-teams",{command:"submit-team",playerId,buildId:revisionDraft.id,gymId:key,requestId:"delivery-lock",expectedVersion:(await request(path,undefined,account.cookie)).body.version},account.cookie);
    assert.equal(locked.response.status,200,JSON.stringify(locked.body));
    const waiting=store.read(savePath);
    assert.deepEqual(waiting.state.teamReadiness.playerIds,[playerId]);
    assert.ok(!waiting.state.battleTeams[key]?.[playerId]?.locked);
    const confirmed=await request("/api/games/delivery-test/player-teams",{command:"ready-all",playerId,gymId:key,requestId:"delivery-confirm",expectedVersion:waiting.version},account.cookie);
    assert.equal(confirmed.response.status,200,JSON.stringify(confirmed.body));
    const seeded=store.read(savePath);
    const lockedState=seeded.state;
    assert.ok(lockedState.players.every(p=>lockedState.battleTeams[key][p.id].locked));
    const ownView=(await request("/api/games/delivery-test/state",undefined,account.cookie)).body;
    assert.doesNotMatch(JSON.stringify(ownView),/Overgrow/);
    lockedState.phaseState[key]={currentPhase:"battle",battlePhase:{substep:"sabotage",revisionWindows:[{
      id:"http-revision",status:"open",revisionType:"sabotageSetRevision",affectedPlayerId:playerId,affectedPokemonRecordId:"revision-target",
      scopeBaseline:{teamPokemonRecordIds:["revision-target"],badgeAssignments:[0],unrelatedSlots:[]}
    }]}};
    store.write(savePath,seeded);
    const revisionVersion=(await request(path,undefined,account.cookie)).body.version;
    const revised=structuredClone(revisionDraft); revised.slots[0].moves=["REVISION_PRIVATE"];
    const revisionSave=await request(draftPath,{...command,draft:revised,requestId:"revision-edit",expectedVersion:revisionVersion},account.cookie);
    assert.equal(revisionSave.response.status,200,JSON.stringify(revisionSave.body));
    const reloaded=(await request(path,undefined,account.cookie)).body;
    assert.match(JSON.stringify(reloaded.private),/REVISION_PRIVATE/);
    assert.doesNotMatch(JSON.stringify(reloaded.private.trainers[0].submittedTeam),/REVISION_PRIVATE/);
    assert.doesNotMatch(JSON.stringify((await request(path)).body),/REVISION_PRIVATE/);
    await request("/api/users/logout", {}, account.cookie);
    assert.deepEqual((await request(path, undefined, account.cookie)).body.private.trainers, []);
  } finally {
    await stopTemporaryServer(server);
  }
});
