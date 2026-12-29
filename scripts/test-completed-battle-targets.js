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
for(const oldSave of [false,true])test('Parting Shot preview includes earlier Volt Switch once; older save '+oldSave,()=>{
 const game=fixture(),gymId='Kanto:G1',record=game.state.battleRecords[0];
 record.scheduledBattleId='match';
 game.voltSwitchReceipts=[{id:'volt',gymId,status:'confirmed',playerId:'a',outgoingId:'a0',incomingId:'electric',priorBattleRecordIds:[],battleId:'match'}];
 const event={id:'shot',resolution:'resolved',payload:{tokenId:'parting-shot',consumptionRecordId:'spent'},actorPlayerId:'b'};
 game.state.interactionEvents=[event];
 game.refereeDeclarationReceipts={shot:{identity:JSON.stringify(['shot','spent','b'])}};
 game.refereeResolutionReceipts={r:{identity:JSON.stringify(['shot','event:shot','b']),resolution:{result:'resolved'}}};
 const revised=structuredClone(game.battlePreparationReceipts[0]);
 Object.assign(revised,{sourceEffectId:'shot',requestId:'parting-shot:shot'});
 revised.broughtPokemonByPlayer[0].pokemonIds[0]='electric';revised.broughtPokemonByPlayer[1].pokemonIds[0]='replacement';
 if(oldSave)game.undoFoundation={decisions:[{id:'confirm-volt',series:'Kanto',gym:1,type:'undoVoltSwitch',confirm:true,receiptId:'volt',status:'available'},
   {activityId:'shot',type:'undoRefereeResolution',status:'available',partingShotPrivate:[{key:'battlePreparationReceipts'}]}]};
 else revised.capturedSwaps=['volt'];
 game.battlePreparationReceipts.push(revised);
 record.player1Pokemon[0].pokemonId='electric';record.player2Pokemon[0].pokemonId='replacement';
 const run=()=>history.completionCandidate(game,'Kanto',1);
 const result=run();assert.ok(result.ok,result.reason);
 assert.ok(result.source.pokemonIds.includes('a0'));assert.ok(result.partyByPlayer[0].pokemonIds.includes('a0'));
 record.player1Pokemon[0].pokemonId='a0';assert.equal(run().ok,false);
});
for(const receipts of ["legacySubstituteReceipts","voltSwitchReceipts"])test(receipts+" preserve prior matchup lineups and outgoing brought credit", () => {
  const game = fixture(), first = game.state.battleRecords[0];
  const preview = game.battlePreparationReceipts[0].broughtPokemonByPlayer;
  preview.push({playerId:'c', pokemonIds:['c0']});
  first.scheduledBattleId = 'first-match';
  const later = {...structuredClone(first), id:'after', scheduledBattleId:'second-match', player2Id:'c', player2Pokemon:[{pokemonId:'c0'}]};
  later.player1Pokemon[0].pokemonId = 'legacy';
  game.state.battleRecords.push(later, {...structuredClone(later), id:'other', player1Id:'b',
    scheduledBattleId:'third-match', winnerId:'b', player1Pokemon:structuredClone(first.player2Pokemon)});
  const receipt = {gymId:'Kanto:G1', status:'confirmed', playerId:'a', incomingId:'legacy',
    outgoingId:'a0', battleId:'second-match', priorBattleRecordIds:[first.id]};
  game[receipts] = [receipt];
  const run = () => history.completionCandidate(game,'Kanto',1);
  const result = run();
  assert.equal(result.ok,true,result.reason);
  assert.deepEqual(result.partyByPlayer[0].pokemonIds,[...preview[0].pokemonIds,'legacy']);
  first.player1Pokemon[0].pokemonId = 'legacy';
  assert.equal(run().ok,false);
  receipt.priorBattleRecordIds = [];
  receipt.battleId = 'first-match';
  assert.ok(run().source.pokemonIds.includes('a0'));
  assert.equal(game.state.battleRecords.some(r=>r.player1Pokemon.some(p=>p.pokemonId==='a0')),false);
  receipt.status = 'undone';
  assert.equal(run().ok,false);
  game.state[receipts] = [{...receipt,status:'confirmed'}];
  assert.equal(run().ok,false);
  first.player1Pokemon[0].pokemonId = later.player1Pokemon[0].pokemonId = 'a0';
  assert.equal(run().ok,true);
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
test("results require the full short Preview team or six distinct members of a larger pool", () => {
  const game = fixture();
  const participants = game.battlePreparationReceipts[0].broughtPokemonByPlayer;
  participants[0].pokemonIds = ["a0", "a1"];
  participants[1].pokemonIds.push("b6");
  const record = game.state.battleRecords[0];
  record.player1Pokemon = [{ pokemonId: "a1" }, { pokemonId: "a0" }];
  record.player2Pokemon[0].pokemonId = "b6";
  const complete = history.completionCandidate(game, "Kanto", 1);
  assert.equal(complete.ok, true);
  assert.deepEqual(complete.source.pokemonIds, ["a0", "a1", "b0", "b1", "b2", "b3", "b4", "b5", "b6"]);
  const legacy=structuredClone(game);
  legacy.latestCompletedBattleTargets={...complete.source,pokemonIds:complete.source.pokemonIds.filter(id=>id!=="b0")};
  assert.deepEqual(history.prepareSnapshot(legacy,legacy.state).source,legacy.latestCompletedBattleTargets);

  for (const [side, pokemonIds] of [
    [1, []], [1, ["a0"]], [1, ["a0", "a0"]], [1, ["a0", "a2"]], [1, ["a0", "a1", "a2"]],
    [2, ["b1", "b2", "b3", "b4", "b5"]], [2, participants[1].pokemonIds]
  ]) {
    const edited = structuredClone(game);
    edited.state.battleRecords[0][`player${side}Pokemon`] = pokemonIds.map(pokemonId => ({ pokemonId }));
    const result = history.completionCandidate(edited, "Kanto", 1);
    assert.equal(result.ok, false);
    assert.match(result.reason, /server-revealed team/);
  }
});
test("Short Match credits the entire finalized Party and Reserve without adding combatants",()=>{
  const game=fixture(), gymId='Kanto:G1', record=game.state.battleRecords[0];
  game.state.modifierInstances=[{modifierId:'short-match',gymKey:gymId,status:'active',id:'four'}];
  record.scheduledBattleId='match';
  const lineups={};
  game.battlePreparationReceipts[0].broughtPokemonByPlayer[1].pokemonIds.push('b6');
  for(const [index,id] of ['a','b'].entries()){
    const side=record['player'+(index+1)+'Pokemon'];
    side.length=4;
    lineups[id]=side.map(row=>row.pokemonId);
  }
  game.battlePreparationReceipts.push({gymId,battleId:'match',lineups});
  const result=history.recordCompletion(game,'Kanto',1);
  assert.ok(result.ok,result.reason);
  assert.equal(result.source.pokemonIds.length,13);
  assert.equal(history.recordCompletion(game,'Kanto',1).duplicate,true);
  record.player1Pokemon[0].pokemonId='a4';
  assert.equal(history.completionCandidate(game,'Kanto',1).ok,false);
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
    // This room already has a captured Preview and a completed Rival Battle.
    Object.assign(setup.state.phaseState["Kanto:G1"],{currentPhase:"battle",flowState:"rivalBattles",battlePhase:{substep:"rivalBattles"}});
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

for(const size of [4,8])test('ordered Volt Switch and Legacy Substitute preserve locked '+size+'-member lineups across two matches',()=>{
  const game=fixture(),gymId='Kanto:G1',preview=game.battlePreparationReceipts[0].broughtPokemonByPlayer;
  const ids=owner=>Array.from({length:size===4?6:8},(_,i)=>owner+i);
  preview[0].pokemonIds=ids('a');preview[1].pokemonIds=ids('b');preview.push({playerId:'c',pokemonIds:ids('c')});
  game.state.modifierInstances=[{id:'format',gymKey:gymId,modifierId:size===4?'short-match':'long-match',status:'active'}];
  const first=game.state.battleRecords[0],key=first.id;
  game.voltSwitchReceipts=[{id:'volt',gymId,status:'confirmed',playerId:'a',incomingId:'electric',outgoingId:'a0',
    confirmedVersion:2,battleId:'ab',priorBattleRecordIds:[]}];
  game.legacySubstituteReceipts=[{id:'legacy',gymId,status:'confirmed',playerId:'a',incomingId:'archive',outgoingId:'electric',
    confirmedVersion:3,battleId:'ac',priorBattleRecordIds:[key]}];
  game.state.battleRecords=[['ab','a','b','electric'],['ac','a','c','archive'],['bc','b','c','b0']].map(([match,left,right,lead],i)=>{
    const leftIds=[lead,...ids(left).slice(1,size)],rightIds=ids(right).slice(0,size);
    game.battlePreparationReceipts.push({gymId,battleId:match,lineups:{[left]:leftIds,[right]:rightIds}});
    return {...first,id:i?match:key,scheduledBattleId:match,player1Id:left,player2Id:right,winnerId:left,
      player1Pokemon:leftIds.map(pokemonId=>({pokemonId})),player2Pokemon:rightIds.map(pokemonId=>({pokemonId}))};
  });
  const run=()=>history.completionCandidate(game,'Kanto',1);
  assert.ok(run().ok,run().reason);
  game.state.battleRecords[0].player1Pokemon[0].pokemonId='archive';
  assert.equal(run().ok,false);
  game.battlePreparationReceipts.find(r=>r.battleId==='ab').lineups.a[0]='archive';
  assert.equal(run().ok,false);
});
