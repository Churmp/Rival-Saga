"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const history = require("../completed-battle-targets.js");
function fixture(gym = 1) {
  const players = ["a", "b"].map(id => ({ id }));
  const pokemonRecords = players.flatMap(player => Array.from({ length: 6 }, (_, i) => ({ id: `${player.id}${i}`, name: "Abra", trainerId: player.id, status: "Active", rosterType: "Active" })));
  const state = { players, pokemonRecords, phaseState: { [`Kanto:G${gym}`]: { currentPhase: "battle-results" } },
    battleTeams: { [`Kanto:G${gym}`]: Object.fromEntries(players.map(player => [player.id, { lockedSlots: pokemonRecords.filter(p => p.trainerId === player.id).map(p => ({ pokemonRecordId: p.id })) }])) },
    battleRecords: [{ id: `result-${gym}`, series: "Kanto", gym, player1Id: "a", player2Id: "b", winnerId: "a",
      player1Pokemon: pokemonRecords.filter(p => p.trainerId === "a").map(p => ({ pokemonId: p.id })),
      player2Pokemon: pokemonRecords.filter(p => p.trainerId === "b").map(p => ({ pokemonId: p.id })) }] };
  return { state, battlePreparationReceipts: [{ gymId: `Kanto:G${gym}`, requestId: `preview-${gym}`, broughtPokemonByPlayer: history.capturePreview(state, `Kanto:G${gym}`) }] };
}

test('completed history uses the latest verified Parting Shot Party and rejects unverified replacement receipts',()=>{
 const game=fixture(),historyBefore=structuredClone(game.battlePreparationReceipts[0]);
 game.state.interactionEvents=[{id:'swap',resolution:'resolved',payload:{tokenId:'parting-shot',consumptionRecordId:'spent'},actorPlayerId:'a'}];
 game.refereeDeclarationReceipts={swap:{identity:JSON.stringify(['swap','spent','a'])}};
 game.refereeResolutionReceipts={r:{identity:JSON.stringify(['swap','event:swap','a']),resolution:{result:'resolved'}}};
 const revised=structuredClone(historyBefore);revised.requestId='parting-shot:swap';revised.sourceEffectId='swap';revised.broughtPokemonByPlayer[0].pokemonIds[0]='incoming';game.battlePreparationReceipts.push(revised);
 game.state.battleRecords[0].player1Pokemon[0].pokemonId='incoming';
 assert.equal(history.completionCandidate(game,'Kanto',1).ok,true);assert.deepEqual(game.battlePreparationReceipts[0],historyBefore);
 delete game.refereeResolutionReceipts.r;assert.equal(history.completionCandidate(game,'Kanto',1).ok,false);
});
test("historical targets require captured Preview and complete exact matchups", () => {
  for (const mutate of [g => { g.battlePreparationReceipts = []; }, g => { g.state.battleRecords = []; },
    g => { g.state.phaseState["Kanto:G1"].currentPhase = "battle"; },
    g => { g.state.battleRecords[0].player1Pokemon[0].pokemonId = "forged"; },
    g => { g.state.battleRecords.push(structuredClone(g.state.battleRecords[0])); }]) {
    const game = fixture(); mutate(game); const before = structuredClone(game);
    assert.equal(history.recordCompletion(game, "Kanto", 1).ok, false); assert.deepEqual(game, before);
  }
});
test("completed pool persists across incomplete phases and retries; newer completion replaces it", () => {
  const game = fixture(); assert.equal(history.recordCompletion(game, "Kanto", 1).ok, true);
  const saved = JSON.parse(JSON.stringify(game)), original = structuredClone(saved.latestCompletedBattleTargets);
  assert.equal(history.recordCompletion(saved, "Kanto", 1).duplicate, true);
  assert.equal(history.recordCompletion(saved, "Kanto", 2).ok, false);
  assert.deepEqual(saved.latestCompletedBattleTargets, original);
  const next = fixture(2); next.state.pokemonRecords[0].id = "new";
  next.battlePreparationReceipts[0].broughtPokemonByPlayer[0].pokemonIds[0] = "new";
  next.state.battleRecords[0].player1Pokemon[0].pokemonId = "new";
  next.latestCompletedBattleTargets = original;
  assert.equal(history.recordCompletion(next, "Kanto", 2).ok, true);
  assert.ok(next.latestCompletedBattleTargets.pokemonIds.includes("new"));
  assert.ok(!next.latestCompletedBattleTargets.pokemonIds.includes("a0"));
});
test("historical identity survives transfer; missing history, releases and duplicate IDs have no eligible targets", () => {
  const game = fixture(); history.recordCompletion(game, "Kanto", 1);
  assert.deepEqual(history.eligibleRecords(game.state, null), []);
  game.state.pokemonRecords[0].trainerId = "b";
  assert.equal(history.eligibleRecords(game.state, game.latestCompletedBattleTargets).find(p => p.id === "a0").trainerId, "b");
  game.state.pokemonRecords[0].status = "Released";
  game.state.pokemonRecords[1].rosterType = "Legacy";
  game.state.pokemonRecords.push({ ...game.state.pokemonRecords[2] });
  const ids = history.eligibleRecords(game.state, game.latestCompletedBattleTargets).map(p => p.id);
  assert.ok(!ids.includes("a0") && !ids.includes("a1") && !ids.includes("a2"));
});

test("save preparation rejects forged sources, supports unused-source rollback and protects dependencies", () => {
  const game = fixture(), prepared = history.prepareSnapshot(game, game.state);
  assert.equal(prepared.ok, true);
  game.latestCompletedBattleTargets = prepared.source;
  const incoming = structuredClone(game.state);
  incoming.phaseState["Kanto:G1"].currentPhase = "battle";
  assert.equal(history.prepareSnapshot(game, incoming).source, null);
  game.state.interactionEvents = [{ id: "effect", status: "resolved", payload: { historicalBattleSourceId: history.sourceId(prepared.source) } }];
  assert.equal(history.prepareSnapshot(game, incoming).ok, false);
  game.state.interactionEvents[0].status = "undone";
  assert.equal(history.prepareSnapshot(game, incoming).ok, true);
  assert.equal(history.prepareSnapshot(game, { ...game.state, latestCompletedBattleTargets: prepared.source }).ok, false);
  const future = structuredClone(game.state);
  future.phaseState["Kanto:G2"] = { currentPhase: "battle" };
  assert.deepEqual(history.prepareSnapshot(game, future).source, prepared.source);
  future.phaseState["Kanto:G2"].currentPhase = "battle-results";
  const unavailable = history.prepareSnapshot(game, future);
  assert.equal(unavailable.source, null);
  assert.match(unavailable.unavailableReason, /predates/);
});

test("HTTP completion persists server-derived targets and rejects forgery, stale writes and incomplete results", async () => {
  const { startTemporaryServer, stopTemporaryServer } = require("./token-controller-test-fixture.js");
  const fs = require("node:fs"), path = require("node:path");
  const server = await startTemporaryServer("completed-targets");
  try {
    async function request(url, body, cookie = "", method = body ? "POST" : "GET") {
      const response = await fetch(server.baseUrl + url, { method, headers: { "content-type": "application/json", cookie }, body: body ? JSON.stringify(body) : undefined });
      return { status: response.status, body: await response.json(), cookie: response.headers.get("set-cookie")?.split(";")[0] || "" };
    }
    const user = await request("/api/users", { loginId: "history-host", displayName: "History Host", password: "history-password", createOnly: true });
    const created = await request("/api/games", { id: "history-source" }, user.cookie);
    assert.equal(created.status, 201);
    const file = path.join(server.dataDir, "games", "history-source.json");
    const stored = JSON.parse(fs.readFileSync(file, "utf8")), setup = fixture();
    Object.assign(setup.state, { series: "Kanto", gym: 1, currentPhase: "battle", interactionEvents: [], transactions: [], log: [], lingeringStatuses: [] });
    setup.state.phaseState["Kanto:G1"].currentPhase = "battle";
    stored.state = setup.state; stored.battlePreparationReceipts = setup.battlePreparationReceipts;
    fs.writeFileSync(file, JSON.stringify(stored));
    const incoming = structuredClone(stored.state);
    incoming.currentPhase = "battle-results"; incoming.phaseState["Kanto:G1"].currentPhase = "battle-results";
    const url = "/api/games/history-source/state", read = () => JSON.parse(fs.readFileSync(file, "utf8"));
    const incomplete = structuredClone(incoming); incomplete.battleRecords = [];
    assert.equal((await request(url, { state: incomplete, expectedVersion: stored.version }, user.cookie, "PUT")).status, 409);
    assert.deepEqual(read(), stored);
    const saved = await request(url, { state: incoming, expectedVersion: stored.version }, user.cookie, "PUT");
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    const completed = read();
    assert.equal(completed.latestCompletedBattleTargets.pokemonIds.length, 12);
    assert.equal((await request(url, { state: incoming, expectedVersion: stored.version }, user.cookie, "PUT")).status, 409);
    assert.deepEqual(read(), completed);
    const forged = { ...completed.state, latestCompletedBattleTargets: { pokemonIds: ["forged"] } };
    assert.equal((await request(url, { state: forged, expectedVersion: completed.version }, user.cookie, "PUT")).status, 409);
    assert.deepEqual(read(), completed);
  } finally { await stopTemporaryServer(server); }
});
