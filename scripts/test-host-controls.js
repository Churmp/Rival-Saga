"use strict";

const assert = require("node:assert/strict");
const { before, after, test } = require("node:test");
const path = require("node:path");
const { once } = require("node:events");
const { startTemporaryServer, stopTemporaryServer, controlStateFixture } = require("./token-controller-test-fixture");
let server;
before(async () => { server = await startTemporaryServer("host-controls"); });
after(async () => { await stopTemporaryServer(server); });

async function request(path, cookie, body, method = body ? "POST" : "GET") {
  const response = await fetch(server.baseUrl + path, { method, headers: { cookie, "content-type": "application/json" },
    body: body ? JSON.stringify(body) : undefined });
  return { status: response.status, body: await response.json(), cookie: response.headers.get("set-cookie")?.split(";")[0] };
}

async function account(name) {
  const response = await request("/api/users", "", { loginId: name, displayName: name, password: "host-controls-test", createOnly: true });
  assert.equal(response.status, 201);
  return response.cookie;
}

test("Take Control preserves seat ownership, rejects stale sessions, and lets the assigned player reclaim", async () => {
  const host = await account("control-host"), player = await account("control-player"), other = await account("control-other");
  const gameId = "trainer-control-test", room = "/api/games/" + gameId, route = room + "/trainer-control";
  const created = await request("/api/games", host, { id:gameId, members:[{userId:"control-player"}, {userId:"control-other"}] });
  assert.equal(created.status, 201);
  const store = require("../game-record-store").createStore(), file = path.join(server.dataDir, "games", gameId + ".json");
  const game = store.read(file);
  game.state = controlStateFixture(gameId);
  const trainer = game.state.players[0];
  trainer.siteUserId = "control-player";
  game.members = [{ userId:"control-host", role:"owner" }, { userId:"control-player", playerId:trainer.id }, {userId:"control-other"}];
  store.write(file, game);
  const take = { command:"take", requestId:"take-1", playerId:trainer.id, expectedVersion:game.version };
  assert.equal((await request(route, other, take)).status, 403);
  assert.equal((await request(route, host, {...take,expectedVersion:-1})).status, 409);
  const first = await request(route, host, take);
  assert.equal(first.status, 200, JSON.stringify(first.body));
  assert.equal(first.body.control.acting, true);
  assert.equal((await request(route, host, take)).body.duplicate, true);
  const ownerView = (await request(room + "/state", player)).body.control;
  assert.equal(ownerView.acting, false);
  assert.equal((await request(room + "/state", other)).body.control, null);
  const authority = require("../room-authority"), current = store.read(file);
  assert.equal(authority.trainerOwnerId(current,trainer.id), "control-player");
  assert.ok(authority.gameplayTrainerIds(current,"control-host").includes(trainer.id));
  assert.ok(!authority.controlledTrainerIds(current,"control-host").includes(trainer.id));
  assert.ok(!authority.gameplayTrainerIds(current,"control-player").includes(trainer.id));
  const reclaim = { command:"reclaim", requestId:"reclaim-1", playerId:trainer.id, controlId:ownerView.id };
  assert.equal((await request(route, other, reclaim)).status, 403);
  assert.equal((await request(route, player, {...reclaim,controlId:"old"})).status, 409);
  const reclaimed = await request(route, player, reclaim);
  assert.equal(reclaimed.status, 200);
  assert.equal((await request(route, player, reclaim)).body.duplicate, true);
  assert.equal((await request(route, host, take)).body.control, null);
  const again = await request(route, host, {...take, requestId:"take-2",expectedVersion:reclaimed.body.version});
  assert.equal(again.status, 200);
  assert.equal((await request(route, player, {...reclaim, requestId:"stale"})).status, 409);
  assert.equal((await request(room+"/room-authority",host,{command:"transfer-owner",userId:"control-other",
    expectedVersion:again.body.version,requestId:"transfer"})).status,200);
  assert.equal(store.read(file).trainerControl, undefined);
  assert.equal((await request(route, host, take)).status,403);
  assert.equal(store.read(file).hostAudit.filter(row=>row.item.includes("took control")).length,2);
});

test("Max All Players uses room ownership and retries one persisted test setup", async () => {
  const host = await account("max-setup-host"), player = await account("max-setup-player");
  const gameId = "max-setup-http", route = `/api/games/${gameId}/max-testing-setup`;
  const created = await request("/api/games", host, { id: gameId, members: [{ userId: "max-setup-player" }] });
  assert.equal(created.status, 201);
  const store = require("../game-record-store").createStore();
  const file = path.join(server.dataDir, "games", `${gameId}.json`);
  const state = controlStateFixture(gameId);
  const game = store.read(file);
  store.write(file, { ...game, state });
  const command = { requestId: "max-setup", expectedVersion: game.version };
  assert.equal((await request(route, player, command)).status, 403);
  assert.equal((await request(route, host, { ...command, expectedVersion: game.version + 1 })).status, 409);
  const applied = await request(route, host, command);
  assert.equal(applied.status, 200, JSON.stringify(applied.body));
  assert.equal(applied.body.data.pokemonAdded, 26 * state.players.length);
  const retry = await request(route, host, command), saved = store.read(file);
  assert.equal(retry.body.duplicate, true);
  assert.equal(saved.version, game.version + 1);
  assert.equal(saved.state.log.filter(row => row.type === "admin-max-testing-setup").length, 1);
  assert.ok(saved.state.moneyLedger.every(row => row.sourceType !== "admin-max-testing-setup" || row.balanceAfter - row.balanceBefore === row.amount));
});

test("Reset Evolution preserves development, Series paths and exact multi-Trainer undo", async () => {
  const host = await account("reset-host"), guest = await account("reset-guest");
  const id = "reset-test", room = "/api/games/" + id, route = room + "/host-controls";
  assert.equal((await request("/api/games", host, { id, members: [{userId:"reset-guest"}] })).status, 201);
  const file = path.join(server.dataDir, "games", id + ".json"), store = require("../game-record-store").createStore();
  const read = () => store.read(file), state = controlStateFixture(id);
  const development = { nickname:"Ember", level:80, kills:11, customAbility:"Levitate", customMoves:["Fly"],
    buffs:[{speed:3}], evolutionHistory:[{fromSpecies:"Eevee",toSpecies:"Flareon"}] };
  function mon(id, name, trainerId, fields = {}) {
    return { id, name, trainerId, currentSpecies:name, status:"Active", ...fields };
  }
  state.pokemonRecords = [
    mon("fire","Flareon","gold",development), mon("dragon","Zweilous","red"),
    mon("split","Kirlia","red",require("../pokemon-acquisition-record").startingFields("Gardevoir",state.series,"prior")),
    mon("base","Eevee","gold"), mon("rent","Umbreon","gold",{rental:true}),
    mon("gone","Umbreon","red",{status:"Released"}), mon("copy","Umbreon","red",{temporary:true})
  ];
  Object.assign(state.pokemonRecords[2], {name:"Kirlia",currentSpecies:"Kirlia",currentEvolutionStage:1});
  require("../team-rule-context").syncOwnershipLists(state);
  const initial = structuredClone(state.pokemonRecords);
  const set = { pokemonRecordId:"fire", selectedBattleSpecies:"Flareon", selectedBattleForm:"Flareon",
    moves:["Fly"], item:"Leftovers", evs:{hp:252}, assignedBadgePoints:2 };
  state.teambuilder.buildsByPlayerId = {
    gold:[{id:"main",series:"Kanto",gym:1,slots:[set]}, {id:"alt",slots:[{pokemonRecordId:"fire"}]},
      {id:"history",series:"Johto",gym:1,slots:[structuredClone(set)]}],
    red:[{id:"other",slots:[{pokemonRecordId:"dragon",selectedBattleSpecies:"Hydreigon"}]}]
  };
  const originalBuilder = structuredClone(state.teambuilder);
  store.write(file, {...read(),state});
  const preview = (requestId, value, recordId, cookie = host) => request(route,cookie,{command:"preview",playerId:"gold",
    action:"reset-evolution",expectedVersion:read().version,reason:"private migration",requestId,value,recordId});
  const apply = requestId => request(route,host,{command:"apply",requestId});
  const undo = async requestId => {
    const game = read(), decisionId = game.state.log[0].id;
    const result = await request(room+"/undo",host,{command:"undo",decisionId,expectedVersion:game.version,requestId});
    assert.equal(result.status,200,JSON.stringify(result.body));
    assert.deepEqual(read().state.pokemonRecords,initial);
    assert.deepEqual(read().state.teambuilder,originalBuilder);
  };
  assert.equal((await preview("guest","all",null,guest)).status,403);
  assert.equal((await preview("wrong","one","dragon")).status,409);
  assert.equal((await preview("base","one","base")).status,409);
  assert.equal((await preview("empty","one")).status,409);
  const busy = read();
  busy.state.battleTeams = {"Kanto:G1":{red:{locked:true,lockedSlots:[{pokemonRecordId:"dragon"}]}}};
  store.write(file,busy);
  assert.equal((await preview("blocked","all")).status,409);
  delete busy.state.battleTeams;
  store.write(file,busy);
  assert.equal((await preview("stale","all")).status,200);
  const one = await preview("single","one","fire");
  assert.equal(one.body.data.before[0].branch,"Flareon");
  assert.deepEqual(read().state.pokemonRecords,initial);
  assert.equal((await apply("single")).status,200);
  assert.equal((await apply("stale")).status,409);
  assert.deepEqual(read().state.pokemonRecords.slice(1),initial.slice(1));
  const single = read().state.teambuilder.buildsByPlayerId;
  assert.deepEqual(single.gold[0].slots[0],{...set,selectedBattleSpecies:"Eevee",selectedBattleForm:"Eevee"});
  assert.equal(single.gold[1].slots[0].selectedBattleSpecies,"Eevee");
  assert.deepEqual(single.gold[2].slots[0],set);
  assert.deepEqual(single.red,originalBuilder.buildsByPlayerId.red);
  await undo("undo-one");
  const older = read(), middle = older.state.pokemonRecords[2];
  Object.assign(middle,{firstCaughtSeries:state.series,acquiredSpeciesName:"Gardevoir",seriesEvolutionLockSpeciesId:""});
  const recovered = require("../host-evolution-reset").plan(older,older.state.players[1],{value:"one",recordId:"split"},"now");
  assert.equal(recovered.before[0].branch,"Gardevoir");
  middle.firstCaughtSeries = "Johto";
  assert.equal(require("../host-evolution-reset").plan(older,older.state.players[1],{value:"one",recordId:"split"},"now").before[0].branch,"");
  const bulk = await preview("bulk","all");
  assert.equal(bulk.body.data.after,3);
  assert.equal((await apply("bulk")).status,200);
  assert.equal((await apply("bulk")).body.duplicate,true);
  const saved = read(), [fire,dragon,split] = saved.state.pokemonRecords;
  assert.equal(saved.state.teambuilder.buildsByPlayerId.red[0].slots[0].selectedBattleSpecies,"Deino");
  assert.deepEqual(saved.state.pokemonRecords.slice(3),initial.slice(3));
  assert.deepEqual([fire.name,dragon.name,split.name],["Eevee","Deino","Ralts"]);
  assert.deepEqual(saved.state.players[1].pokemon.slice(0,2),["Deino","Ralts"]);
  saved.state.players[0].siteUserId = "reset-host";
  const outsideBuilder = structuredClone(saved);
  delete outsideBuilder.state.teambuilder;
  const evolve = targetSpecies => require("../roster-evolution").execute(outsideBuilder,"reset-host",{
    command:"evolve",playerId:"gold",pokemonId:fire.id,targetSpecies,requestId:targetSpecies,expectedVersion:saved.version
  },"later");
  assert.match(evolve("Umbreon").error,/branch lock/);
  assert.equal(evolve("Flareon").ok,true);
  assert.equal(fire.acquiredSpeciesName,"Flareon");
  assert.equal(fire.seriesEvolutionLockSpeciesName,"Flareon");
  assert.equal(split.seriesEvolutionLockSpeciesName,"Gardevoir");
  assert.equal(split.seriesEvolutionLockCreatedAt,"prior");
  for (const [key,value] of Object.entries(development)) assert.deepEqual(fire[key],value);
  assert.doesNotMatch(JSON.stringify((await request(route,guest)).body),/Ember|private migration/);
  const decision = saved.undoFoundation.decisions.at(-1);
  const slot = saved.state.teambuilder.buildsByPlayerId.gold[0].slots[0];
  slot.selectedBattleSpecies = "Flareon";
  assert.match(require("../host-controls").undoReason(saved,decision),/Team Builder/);
  slot.selectedBattleSpecies = "Eevee";
  dragon.currentSpecies = "Zweilous";
  assert.match(require("../host-controls").undoReason(saved,decision),/later roster/);
  await undo("undo-bulk");
});

test("host inspections and exact corrections persist with retry, dependencies, public audit and owner handoff", async () => {
  const host = await account("repair-host"), player = await account("repair-player"), visitor = await account("repair-visitor");
  const room = "/api/games/host-repair-test", route = room + "/host-controls";
  const created = await request("/api/games", host, { id: "host-repair-test", members: [{ userId: "repair-player" }] });
  assert.equal(created.status, 201);
  const state = controlStateFixture("host-repair-test");
  const trainer = state.players[0], playerId = trainer.id;
  const timing = require("../provisional-declaration-runtime");
  const actionGym = timing.actionGymState(state, { create: true });
  actionGym.playerVisits[playerId] = [{ id: "paid-visit", status: "completed", actionCost: 1, playerId }];
  const used = s => timing.actionUsed(timing.actionGymState(s), playerId, s);
  trainer.perks = ["Backup Save", "Insurance Fraud"];
  Object.assign(state.players[1], {perks:["Vulture"],balance:3000});
  state.pokemonRecords = ["first", "second"].map(id => ({ id, name: "Gible", currentSpecies: "Gible", status: "Active", rosterType: "Active", trainerId: playerId }));
  trainer.inventory = ["reserved", "ordinary"].map(id => ({ id, type: "TOKEN", name: "Reroll Token", ...(id === "reserved" ? { reserved: true } : {}) }));
  const file = path.join(server.dataDir, "games", "host-repair-test.json");
  const store = require("../game-record-store").createStore();
  store.write(file, { ...store.read(file), state });
  const before = () => request(room + "/state", host).then(result => result.body);
  const preview = async (requestId, action, fields = {}) => request(route, host, { command: "preview", requestId,
    action, playerId, reason: "private repair reason", expectedVersion: (await before()).version, ...fields });
  const apply = requestId => request(route, host, { command: "apply", requestId });
  const audit = async () => (await request(route, player)).body;
  const undo = async () => {
    const decisionId = (await audit()).entries.find(row => row.title.includes("changed")).decisionId;
    const result = await request(room + "/undo", host, { command: "undo", decisionId,
      requestId: `undo-${decisionId}`, expectedVersion: (await before()).version });
    assert.equal(result.status, 200, JSON.stringify(result.body));
  };

  assert.equal((await request(route, visitor)).status, 403);
  assert.equal((await request(route, player, { command: "inspect", requestId: "inspect", area: "roster", playerId })).status, 403);
  assert.equal((await audit()).options, undefined);
  const prior = await before();
  const inspect = { command: "inspect", requestId: "inspect", area: "roster", playerId };
  assert.equal((await request(route, host, inspect)).body.data.records.length, 2);
  assert.equal((await request(route, host, inspect)).body.duplicate, true);
  assert.equal((await audit()).entries.length, 1);
  assert.equal((await before()).version, prior.version);
  assert.equal((await request(route, host, { command: "inspect", requestId: "phase", area: "phase", phase: "battle" })).status, 200);
  assert.deepEqual((await before()).state.phaseState, prior.state.phaseState);

  const oldBalance = prior.state.players[0].balance;
  assert.equal((await preview("balance", "set-balance", { value: oldBalance + 500 })).status, 200);
  assert.equal((await preview("rename", "rename-pokemon", { recordId: "second", value: "Scout" })).status, 200);
  assert.equal((await apply("rename")).status, 200);
  assert.equal((await apply("rename")).body.duplicate, true);
  assert.equal((await apply("balance")).status, 409);
  assert.equal((await before()).state.pokemonRecords.find(row => row.id === "second").nickname, "Scout");
  assert.equal((await before()).state.pokemonRecords.find(row => row.id === "first").nickname, undefined);
  await undo();
  assert.equal((await before()).state.pokemonRecords.find(row => row.id === "second").nickname, "");

  const beforeRelease = store.read(file).state;
  const release = {command:"preview", action:"force-release", playerId, recordId:"second", reason:"private repair reason", requestId:"release", expectedVersion:(await before()).version};
  assert.equal((await request(route,player,release)).status,403);
  assert.equal((await request(route,host,release)).status,200);
  assert.equal((await request(route,player,{command:"apply",requestId:"release"})).status,403);
  assert.equal((await apply("release")).status,200);
  assert.equal((await apply("release")).body.duplicate,true);
  const afterRelease = store.read(file).state;
  assert.equal(afterRelease.pokemonRecords.find(p=>p.id==="second").releaseReason,"Host forced release");
  assert.deepEqual(afterRelease.pokemonRecords.find(p=>p.id==="first"),beforeRelease.pokemonRecords.find(p=>p.id==="first"));
  for(const field of ["interactionEvents","liveTable","moneyLedger","effectOperations"])
    assert.deepEqual(afterRelease[field],beforeRelease[field],field);
  await undo();
  assert.deepEqual(store.read(file).state.pokemonRecords,beforeRelease.pokemonRecords);

  assert.equal((await preview("balance-fresh", "set-balance", { value: oldBalance + 500 })).status, 200);
  assert.equal((await apply("balance-fresh")).status, 200);
  const paid = (await before()).state;
  assert.equal(paid.players[0].balance, oldBalance + 500);
  assert.equal(paid.moneyLedger.find(row => row.sourceType === "host-correction").amount, 500);
  const forged = structuredClone(paid);
  forged.moneyLedger = forged.moneyLedger.filter(row => row.sourceType !== "host-correction");
  assert.equal((await request(room + "/state", host, { state: forged, expectedVersion: (await before()).version }, "PUT")).status, 409);
  const dataDir = server.dataDir;
  const stopped = once(server.processHandle, "exit");
  server.processHandle.kill();
  await stopped;
  server = await startTemporaryServer("host-controls", { dataDir });
  assert.equal((await before()).state.players[0].balance, oldBalance + 500);
  assert.equal((await audit()).entries.some(row => row.title.includes("balance correction")), true);
  assert.equal((await apply("balance-fresh")).body.duplicate, true);
  await undo();
  assert.equal((await before()).state.players[0].balance, oldBalance);
  assert.equal((await before()).state.moneyLedger.some(row => row.sourceType === "host-correction"), false);

  for (const [action, value, read] of [
    ["set-actions-used", 2, used],
    ["reset-all-actions", 0, used],
    ["set-momentum", 17, s => s.players[0].momentum],
    ["set-saga-points", 16, s => s.players[0].sagaPoints],
    ["grant-token", "reroll-token", s => s.players[0].inventory[0].canonicalDefinitionId],
    ["grant-token", "safari-gc-ticket", s => s.players[0].inventory[0].catalogId],
    ["grant-token", "legacy-ticket", s => s.players[0].inventory[0].catalogId]
  ]) {
    const original = store.read(file).state;
    const id = "resource-" + action + "-" + value;
    assert.equal((await request(route, player, { command: "preview", requestId: id, playerId, action, value,
      reason: "unauthorized", expectedVersion: (await before()).version })).status, 403);
    const planned = await preview(id, action, { value });
    assert.equal(planned.status, 200, JSON.stringify(planned.body));
    assert.equal((await apply(id)).status, 200);
    assert.equal((await apply(id)).body.duplicate, true);
    const changed = store.read(file).state;
    assert.equal(read(changed), value);
    assert.deepEqual(timing.actionGymState(changed).playerVisits, actionGym.playerVisits);
    if (action === "set-saga-points") {
      assert.equal(changed.players[0].seriesPerformance.find(row => row.label === changed.series).sagaPoints, value);
      assert.ok(changed.perkSystem.pendingRolls.some(row => row.playerId === playerId));
    }
    await undo();
    const restored = store.read(file).state;
    assert.equal(read(restored), read(original));
    assert.deepEqual(restored.perkSystem, original.perkSystem);
    assert.deepEqual(restored.players[0].seriesPerformance, original.players[0].seriesPerformance);
    assert.deepEqual(restored.players[0].inventory, original.players[0].inventory);
  }
  for (const action of ["set-tm-level","set-item-level"]) assert.equal((await preview(action, action, {value: 2})).status, 409);
  assert.equal((await preview("invalid-points", "set-saga-points", {value: 1.5})).status, 409);

  assert.equal((await preview("reserved", "remove-token", { recordId: "reserved" })).status, 409);
  assert.equal((await preview("remove", "remove-token", { recordId: "ordinary" })).status, 200);
  assert.equal((await apply("remove")).status, 200);
  assert.deepEqual((await before()).state.players[0].inventory.map(row => row.id), ["reserved"]);
  await undo();
  assert.equal((await before()).state.players[0].inventory.length, 2);

  const tokenId = (await request(route, host)).body.options.tokens[0].id;
  for (const [id, action, value] of [["grant", "grant-token", tokenId], ["add", "add-pokemon", "Charmander"]]) {
    assert.equal((await preview(id, action, { value })).status, 200);
    const saved = await apply(id);
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    await undo();
  }
  const publicAudit = await audit();
  assert.equal(publicAudit.entries.filter(row => row.title.includes("reversed")).length, 13);
  assert.doesNotMatch(JSON.stringify(publicAudit), /private repair reason|Scout|ordinary/);
  assert.doesNotMatch(JSON.stringify((await request(room, player)).body), /private repair reason|hostRepairReceipts/);
  const transfer = await request(room + "/room-authority", host, { command: "transfer-owner", userId: "repair-player",
    expectedVersion: (await before()).version, requestId: "handoff" });
  assert.equal(transfer.status, 200);
  assert.equal((await apply("add")).status, 403);
  assert.equal((await request(route, player)).body.canRepair, true);

  const paidRoom = store.read(file);
  const gymKey = `${state.series}:G${state.gym}`;
  (paidRoom.state.phaseState ||= {})[gymKey] = { currentPhase: "battle-results", flowState: "gymPayout" };
  paidRoom.state.currentPhase = "battle-results";
  paidRoom.state.gymResults = [{ id: "paid-gym", key: gymKey, gym: state.gym, series: state.series,
    finalizedAt: new Date().toISOString(), placements: [{ playerId, rank: 1 }] }];
  store.write(file, paidRoom);
  const phaseDetails = (phase, requestId) => request(route, player, { command: "inspect", area: "phase", phase, requestId });
  assert.deepEqual((await phaseDetails("battle-results", "paid")).body.data.blockers, []);
  assert.match((await phaseDetails("shop", "shop-review")).body.data.blockers[0], /base Victory Road/);
});
