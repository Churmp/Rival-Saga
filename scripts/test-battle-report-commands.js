"use strict";
const assert = require("node:assert/strict");
const {test} = require("node:test");
const commands = require("../battle-report-commands.js");
const delivery = require("../private-gameplay-delivery.js");
const {startTemporaryServer, stopTemporaryServer} = require("./token-controller-test-fixture.js");
const now = "2026-09-30T18:00:00Z";
function fixture() {
  return {id:"reports", version:1, members:[{userId:"host", role:"owner"}], state:{series:"Kanto", gym:1, pokemonRecords:[], interactionEvents:[], transactions:[], log:[], lingeringStatuses:[],
    players:[{id:"a", siteUserId:"alice"}, {id:"b", siteUserId:"bob"}, {id:"c", siteUserId:"carol"}],
    phaseState:{"Kanto:G1":{currentPhase:"battle", battlePhase:{substep:"teamPreview"}}},
    actionServiceSessions:[{id:"visit-session", actionVisitId:"visit", locationId:"ranger-base", playerId:"a", series:"Kanto", gym:1, status:"completed"}],
    actionPhaseState:{selections:{"Kanto-G1":{playerVisits:{a:[{id:"visit", locationId:"ranger-base"}]}}}},
    battleTeams:{"Kanto:G1":Object.fromEntries(["a", "b", "c"].map(id => [id, {locked:true, revisionNumber:2,
      lockedSlots:[0, 1].map(index => ({pokemonRecordId:id+index, selectedBattleSpecies:"Gible", setSnapshot:{level:100,
        moves:[id+index+"_PRIVATE_MOVE"], ability:id+index+"_PRIVATE_ABILITY", item:"Leftovers", nature:"Jolly", teraType:"Dragon",
        evs:{atk:252, spe:252}, ivs:{atk:31}, hiddenNotes:"DO_NOT_DELIVER", itemInventoryItemId:"PRIVATE_INVENTORY"}}))}]))}}};
}
const request = (game=fixture()) => ({command:"receive-battle-report", playerId:"a", gymId:"Kanto:G1", sessionId:"visit-session",
  requestId:"report", expectedVersion:game.version, selections:[{ownerPlayerId:"b", pokemonRecordId:"b0"}, {ownerPlayerId:"c", pokemonRecordId:"c1"}]});

test('Equipment Manager reveals both shared Items in each complete report set without inventory or battle choices',()=>{
  const game=fixture(),member=game.state.battleTeams['Kanto:G1'].b.lockedSlots[0];
  member.equipmentManager={item:'Choice Scarf',itemInventoryItemId:'SECOND_PRIVATE_COPY'};
  member.adaptiveLoadout=true;
  member.adaptiveSets=[member.setSnapshot,{...member.setSnapshot,nature:'Bold'}];
  const cmd=request(game),result=commands.execute(game,'alice',cmd,now);
  assert.ok(result.ok,result.error);
  const saved=JSON.parse(JSON.stringify(result.game)),reports=delivery.project(saved,'alice').battleReports;
  const target=reports[0].targets.find(t=>t.pokemonRecordId==='b0');
  assert.equal(target.sets.length,2);
  for(const set of [target.set,...target.sets])assert.deepEqual(set.items,['Leftovers','Choice Scarf']);
  assert.doesNotMatch(JSON.stringify(reports),/SECOND_PRIVATE_COPY|PRIVATE_INVENTORY|itemIndex|setIndex/);
  assert.deepEqual(delivery.project(saved,'bob').battleReports,[]);
  assert.ok(commands.execute(saved,'alice',cmd,now).duplicate);
});
test("M10.5 a Preview report can inspect visible opponents but cannot select hidden slots",()=>{
  const game=fixture(),gymId="Kanto:G1";
  game.state.modifierInstances=[{id:"partial",modifierId:"partial-preview",gymKey:gymId,status:"active"}];
  game.partialPreviewLedger={[gymId]:{sourceId:"partial",choices:{b:["b0","b1"]}}};
  const original=request(game);
  assert.equal(commands.execute(game,"alice",original,now).ok,false);
  const r=commands.execute(game,"alice",{...original,selections:original.selections.slice(1)},now);
  assert.equal(r.ok,true,r.error);
  assert.deepEqual(delivery.project(r.game,"alice").battleReports[0].targets.map(row=>row.pokemonRecordId),["c1"]);
});

test("M10.5 Scouting freezes one selected set per opponent despite Hidden Information",()=>{
  const game=fixture(),gymId="Kanto:G1";
  const modifiers=require("../team-preview-modifiers");
  game.state.modifierInstances=["scouting-report","hidden-information","open-books","partial-preview"]
    .map(modifierId=>({id:modifierId,modifierId,gymKey:gymId,status:"active"}));
  game.serverLockedTeams={[gymId]:["a","b","c"]};
  let draws=0;
  modifiers.captureScouting(game,n=>{draws++;return n-1;});
  assert.equal(draws,6);
  const report=delivery.project(game,"alice").scoutingReports;
  assert.deepEqual(report[0].targets.map(target=>target.ability),["b1_PRIVATE_ABILITY","c1_PRIVATE_ABILITY"]);
  assert.doesNotMatch(JSON.stringify(report),/Leftovers|Jolly|PRIVATE_INVENTORY/);
  assert.deepEqual(delivery.project(game,"host").scoutingReports,[]);
  game.state.battleTeams[gymId].b.lockedSlots[1].setSnapshot.ability="CHANGED";
  modifiers.captureScouting(game,()=>{throw Error("Scouting must not reroll");});
  assert.deepEqual(delivery.project(game,"alice").scoutingReports,report);
  assert.equal(modifiers.partialSource(game.state),null);
  assert.deepEqual(require("../gameplay-visibility").publicSlots(game,gymId,"b"),[]);
});

test('Ranger Contract receives two frozen sets per rival only during Preview',()=>{
  const game=fixture();game.state.actionServiceSessions[0].rangerContract=true;
  assert.equal(delivery.project(game,'alice').battleReportOptions[0].choicesPerOpponent,2);
  assert.equal(commands.execute(game,'alice',request(game),now).ok,false);
  const cmd={...request(game),selections:['b','c'].flatMap(ownerPlayerId=>[0,1].map(i=>({ownerPlayerId,pokemonRecordId:ownerPlayerId+i})))};
  const early=structuredClone(game);early.state.phaseState['Kanto:G1'].currentPhase='action';
  assert.equal(commands.execute(early,'alice',cmd,now).ok,false);
  const result=commands.execute(game,'alice',cmd,now);assert.equal(result.ok,true,result.error);
  const reloaded=JSON.parse(JSON.stringify(result.game));
  assert.equal(delivery.project(reloaded,'alice').battleReports[0].targets.length,4);
  assert.equal(delivery.project(reloaded,'alice').battleReports[0].source,'Ranger Contract');
  assert.deepEqual(delivery.project(reloaded,'bob').battleReports,[]);
});

test('Data Breach grants Preview reports to both sides without Action Phase drafts',()=>{
  let game=fixture();
  game.state.actionServiceSessions=[{id:'breach',locationId:'vending-machine',playerId:'a',series:'Kanto',gym:1,status:'completed',serverOwned:true,offerId:'breach',breachOpponentIds:['b','c']}];
  game.state.phaseState['Kanto:G1'].currentPhase='action';
  const selections=['b','c'].flatMap(ownerPlayerId=>[0,1].map(i=>({ownerPlayerId,pokemonRecordId:ownerPlayerId+i})));
  const cmd={...request(game),sessionId:'breach',selections};
  assert.equal(commands.execute(game,'alice',cmd,now).ok,false);
  assert.equal(delivery.project(game,'alice').battleReportOptions[0].choicesPerOpponent,2);
  assert.deepEqual(delivery.project(game,'bob').battleReportOptions[0].opponentIds,['a']);
  assert.deepEqual(delivery.project(game,'host').battleReportOptions,[]);
  game.state.phaseState['Kanto:G1'].currentPhase='battle';
  let result=commands.execute(game,'alice',cmd,now);assert.equal(result.ok,true,result.error);game=result.game;
  assert.equal(delivery.project(game,'alice').battleReports[0].targets.length,4);
  assert.equal(delivery.project(game,'alice').battleReports[0].source,'Data Breach');
  assert.deepEqual(delivery.project(game,'bob').battleReports,[]);
  const reply={...cmd,playerId:'b',expectedVersion:game.version,requestId:'reply',selections:[{ownerPlayerId:'c',pokemonRecordId:'c0'}]};
  assert.equal(commands.execute(game,'bob',reply,now).ok,false);
  reply.selections=[{ownerPlayerId:'a',pokemonRecordId:'a1'}];
  result=commands.execute(game,'bob',reply,now);assert.equal(result.ok,true,result.error);game=JSON.parse(JSON.stringify(result.game));
  const view=delivery.project(game,'bob');assert.equal(view.battleReports[0].targets.length,1);
  assert.match(JSON.stringify(view),/a1_PRIVATE/);assert.doesNotMatch(JSON.stringify(view),/b0_PRIVATE|c1_PRIVATE|a0_PRIVATE/);
  assert.doesNotMatch(JSON.stringify(game.state.log),/PRIVATE_MOVE|PRIVATE_ABILITY/);
  const incoming=structuredClone(game.state);incoming.actionServiceSessions=[];
  assert.ok(commands.snapshotConflict(game,incoming));
  game.state.gym=2;assert.deepEqual(delivery.project(game,'bob').battleReportOptions,[]);
});
test("server-created locks and atomic Preview feed the report without rival draft delivery", () => {
  let game=fixture(); game.state.players=game.state.players.slice(0,2);
  game.state.players.forEach(player=>player.badgePoints=0);
  game.state.battleTeams={}; game.state.phaseState['Kanto:G1'].battlePhase.substep='teamPreparation';
  game.state.pokemonRecords=game.state.players.map(player=>({id:player.id+'0',trainerId:player.id,name:'Gible',status:'Active'}));
  game.state.teambuilder={buildsByPlayerId:{},activeBuildByPlayerId:{}};
  for(const player of game.state.players) {
    game.state.teambuilder.buildsByPlayerId[player.id]=[{id:player.id+'-draft',playerId:player.id,series:'Kanto',gym:1,slots:[{pokemonRecordId:player.id+'0',moves:['Tackle'],ability:'Sand Veil',evs:{atk:252,spe:252}}]}];
    game.state.teambuilder.activeBuildByPlayerId[player.id]=player.id+'-draft';
    const locked=require('../player-team-commands.js').execute(game,player.siteUserId,{command:'submit-team',playerId:player.id,buildId:player.id+'-draft',gymId:'Kanto:G1',requestId:player.id+'-lock',expectedVersion:game.version},now);
    assert.equal(locked.ok,true,locked.error); game=locked.game;
  }
  const preview=require('../battle-preparation-commands.js').reveal(game,{userId:'host'},{command:'reveal-preview',gymId:'Kanto:G1',requestId:'preview',expectedVersion:game.version},now);
  assert.equal(preview.ok,true,preview.error);
  const result=commands.execute(preview.game,'alice',{...request(preview.game),selections:[{ownerPlayerId:'b',pokemonRecordId:'b0'}]},now);
  assert.equal(result.ok,true,result.error);
  const report=delivery.project(result.game,'alice').battleReports[0].targets[0];
  assert.equal(report.set.level,100);assert.equal(report.set.ability,'Sand Veil');assert.deepEqual(report.set.moves,['Tackle']);
  assert.equal(report.revisionNumber,1);
  assert.deepEqual(delivery.project(result.game,'host').battleReports,[]);
});
test("Battle Report delivers both Adaptive sets only to the recipient", () => {
  const game = fixture();
  const slot = game.state.battleTeams['Kanto:G1'].b.lockedSlots[0];
  slot.adaptiveLoadout = true;
  slot.adaptiveSets = [structuredClone(slot.setSnapshot), { ...structuredClone(slot.setSnapshot), moves: ['ADAPTIVE_PRIVATE_MOVE'] }];
  const result = commands.execute(game, 'alice', request(game), now);
  assert.equal(result.ok, true, result.error);
  const sets = delivery.project(result.game, 'alice').battleReports[0].targets.find(target => target.ownerPlayerId === 'b').sets;
  assert.equal(sets.length, 2);
  assert.deepEqual(sets[1].moves, ['ADAPTIVE_PRIVATE_MOVE']);
  assert.doesNotMatch(JSON.stringify(sets), /DO_NOT_DELIVER|PRIVATE_INVENTORY/);
  assert.doesNotMatch(JSON.stringify(delivery.project(result.game, 'host')), /ADAPTIVE_PRIVATE_MOVE/);
});

test("report atomically freezes selected sets, omits extra metadata and replays once", () => {
  const game=fixture(), before=structuredClone(game), cmd=request(game), result=commands.execute(game,"alice",cmd,now);
  assert.equal(result.ok,true,result.error); assert.deepEqual(game,before);
  const view=delivery.project(result.game,"alice");
  assert.equal(view.battleReports[0].targets.length,2);
  assert.match(JSON.stringify(view),/b0_PRIVATE_MOVE|c1_PRIVATE_ABILITY/);
  assert.doesNotMatch(JSON.stringify(view),/b1_PRIVATE|c0_PRIVATE|DO_NOT_DELIVER|PRIVATE_INVENTORY/);
  assert.doesNotMatch(JSON.stringify(result.game.state.log),/PRIVATE|"b0"|"c1"/);
  result.game.state.battleTeams['Kanto:G1'].b.lockedSlots[0].setSnapshot.moves=['CHANGED'];
  assert.match(JSON.stringify(delivery.project(result.game,'alice')),/b0_PRIVATE_MOVE/);
  assert.equal(commands.execute(result.game,'alice',cmd,now).duplicate,true);
  assert.equal(result.game.privateGameplayRecords.length,1); assert.equal(result.game.roomHistory.length,1);
  assert.equal(commands.execute(result.game,'alice',{...cmd,requestId:'again',expectedVersion:result.game.version},now).status,409);
});
test("session authority, disclosure timing and current Trainer assignment gate every read and retry", () => {
  const game=fixture(), cmd=request(game), saved=commands.execute(game,'alice',cmd,now).game;
  for(const user of ['', 'host', 'bob', 'carol']) assert.deepEqual(delivery.project(saved,user).battleReports,[]);
  assert.equal(commands.execute(game,'host',cmd,now).status,403);
  assert.equal(commands.execute(game,'',cmd,now).status,401);
  saved.state.players[0].siteUserId='replacement';
  assert.equal(commands.execute(saved,'alice',cmd,now).status,403);
  assert.deepEqual(delivery.project(saved,'alice').battleReports,[]);
  assert.equal(delivery.project(saved,'replacement').battleReports.length,1);
  saved.state.phaseState['Kanto:G1'].battlePhase.substep='sabotage';
  assert.deepEqual(delivery.project(saved,'replacement').battleReports,[]);
  saved.state.gym=2; assert.deepEqual(delivery.project(saved,'replacement').battleReports,[]);
});
test("wrong phase, expired/undone visits, hidden teams, pending repairs and stale commands reject without mutation", () => {
  for(const mutate of [g=>g.version++, g=>g.state.gym++, g=>g.state.phaseState['Kanto:G1'].battlePhase.substep='rivalBattles',
    g=>g.state.actionServiceSessions[0].status='undone', g=>g.state.actionPhaseState.selections['Kanto-G1'].playerVisits.a[0].undone=true,
    g=>g.state.battleTeams['Kanto:G1'].c.locked=false, g=>g.state.phaseState['Kanto:G1'].battlePhase.revisionWindows=[{status:'open'}]]) {
    const game=fixture(), cmd=request(game); mutate(game); const before=structuredClone(game);
    assert.equal(commands.execute(game,'alice',cmd,now).ok,false); assert.deepEqual(game,before);
  }
  for(const selections of [[], [{ownerPlayerId:'a',pokemonRecordId:'a0'}], [{ownerPlayerId:'b',pokemonRecordId:'unknown'},{ownerPlayerId:'c',pokemonRecordId:'c0'}]])
    assert.equal(commands.execute(fixture(),'alice',{...request(),selections},now).ok,false);
});
test("Scout Network requires two distinct selections per opponent and reports cannot be undone", () => {
  const game=fixture(); game.state.players[0].perks=['Scout Network'];
  assert.equal(commands.execute(game,'alice',request(game),now).status,400);
  const cmd={...request(game),selections:['b','c'].flatMap(ownerPlayerId=>[0,1].map(i=>({ownerPlayerId,pokemonRecordId:ownerPlayerId+i})))};
  const result=commands.execute(game,'alice',cmd,now); assert.equal(result.ok,true,result.error);
  assert.equal(delivery.project(result.game,'alice').battleReports[0].targets.length,4);
  cmd.selections[1]=cmd.selections[0]; assert.equal(commands.execute(game,'alice',cmd,now).status,400);
  const incoming=structuredClone(result.game.state); incoming.actionServiceSessions=[];
  assert.ok(commands.snapshotConflict(result.game,incoming));
  assert.equal(commands.snapshotConflict(result.game,result.game.state),'');
});
test("claimed Scout Network respects suppression, replacement and a short revealed team", () => {
  const game = fixture();
  const choices = require("../team-access-context").perkDefinitions
    .filter(d => ["scout-network", "reserve-captain", "ace-slot"].includes(d.id))
    .map(d => ({perkId:d.id, perkName:d.name, tier:d.tier, description:d.description, isConsumable:d.isConsumable, uses:d.uses}));
  game.state.perkSystem = {assignments:[], pendingRolls:[{rollId:"offer", playerId:"a", choices, claimed:false}]};
  const claim = require("../perk-commands").execute(game, "alice", {command:"claim", rollId:"offer", perkId:"scout-network",
    playerId:"a", requestId:"claim", expectedVersion:game.version}, now);
  assert.equal(claim.outcome, "claimed", claim.error);
  const saved = JSON.parse(JSON.stringify(claim.game));
  saved.state.battleTeams["Kanto:G1"].b.lockedSlots.pop();
  const cmd = request(saved);
  cmd.selections.push({ownerPlayerId:"c", pokemonRecordId:"c0"});
  for (const mode of ["suppressed", "expired", "replaced"]) {
    const copy = structuredClone(saved);
    const assignment = copy.state.perkSystem.assignments[0];
    if (mode === "suppressed") require("../token-control-effects").resolveColdWave(copy.state,
      {targetPlayerId:"a", choiceKind:"perks", sourceEffectId:"freeze"}, {series:"Kanto", gym:1});
    if (mode === "expired") Object.assign(assignment, {vendingTemporary:true, series:"Kanto", gym:-1});
    if (mode === "replaced") assignment.status = "replaced";
    assert.equal(delivery.project(copy, "alice").battleReportOptions[0].choicesPerOpponent, 1, mode);
    assert.equal(commands.execute(copy, "alice", cmd, now).status, 400, mode);
  }
  const result = commands.execute(saved, "alice", cmd, now);
  assert.equal(result.ok, true, result.error);
  const reload = JSON.parse(JSON.stringify(result.game));
  assert.equal(commands.execute(reload, "alice", cmd, now).duplicate, true);
  assert.equal(delivery.project(reload, "alice").battleReports[0].targets.length, 3);
  assert.deepEqual(delivery.project(reload, "bob").battleReports, []);
});
test("HTTP reports persist privately across commands, reloads, generic saves and logout", async () => {
  const server=await startTemporaryServer('battle-reports');
  try {
    const req=async(path,body,cookie='',method=body?'POST':'GET')=>{const r=await fetch(server.baseUrl+path,{method,headers:{'content-type':'application/json',cookie},body:body?JSON.stringify(body):undefined});return {status:r.status,body:await r.json(),headers:r.headers,cookie:r.headers.get('set-cookie')?.split(';')[0]||''};};
    const alice=await req('/api/users',{loginId:'alice',displayName:'Alice',password:'report-password',createOnly:true});
    const created=await req('/api/games',{id:'reports'});
    const initial=fixture().state; initial.players.forEach(player=>delete player.siteUserId);
    const seeded=await req('/api/games/reports/state',{state:initial,expectedVersion:created.body.game.version},'','PUT');
    assert.equal(seeded.status,200,JSON.stringify(seeded.body));
    await req('/api/games/reports/claim',{},alice.cookie);
    const room=await req('/api/games/reports/room-authority',null,alice.cookie);
    const assigned=await req('/api/games/reports/room-authority',{command:'assign-seat',playerId:'a',userId:'alice',requestId:'report-seat',expectedVersion:room.body.version},alice.cookie);
    assert.equal(assigned.status,200,JSON.stringify(assigned.body));
    const before=await req('/api/games/reports/player-view',null,alice.cookie);
    const cmd={...request(),expectedVersion:before.body.version};
    const result=await req('/api/games/reports/player-teams',cmd,alice.cookie);
    assert.equal(result.status,200,JSON.stringify(result.body));
    assert.equal(result.body.view.private.battleReports.length,1);
    assert.equal((await req('/api/games/reports/player-teams',cmd,alice.cookie)).body.duplicate,true);
    for(const path of ['/api/games/reports','/api/games/reports/state','/api/games/reports/player-view','/api/games/reports/activity']) {
      const publicResponse=await req(path); assert.doesNotMatch(JSON.stringify(publicResponse.body),/PRIVATE_MOVE|PRIVATE_ABILITY|privateGameplayRecords|privateGameplayReceipts/);
    }
    const own=await req('/api/games/reports/state',null,alice.cookie);
    assert.match(JSON.stringify(own.body.privateGameplay),/b0_PRIVATE_MOVE/);
    assert.doesNotMatch(JSON.stringify(own.body.state),/b0_PRIVATE_MOVE|c1_PRIVATE_ABILITY/);
    assert.equal(own.headers.get('cache-control'),'private, no-store');
    const saved=await req('/api/games/reports/state',{state:own.body.state,privateGameplayRecords:[],expectedVersion:own.body.version},alice.cookie,'PUT');
    assert.equal(saved.status,200,JSON.stringify(saved.body));
    assert.equal((await req('/api/games/reports/player-view',null,alice.cookie)).body.private.battleReports.length,1);
    own.body.state.actionServiceSessions=[];
    const denied=await req('/api/games/reports/state',{state:own.body.state,expectedVersion:(await req('/api/games/reports/player-view',null,alice.cookie)).body.version},alice.cookie,'PUT');
    assert.equal(denied.status,409);
    await req('/api/users/logout',{},alice.cookie);
    assert.deepEqual((await req('/api/games/reports/state',null,alice.cookie)).body.privateGameplay.battleReports,[]);
  } finally { await stopTemporaryServer(server); }
});

test('Weak Spot freezes only above-cap opposing items and abilities for the controlling seat',()=>{
  const game=fixture(),gymId='Kanto:G1',state=game.state;
  state.players[0].perks=['Weak Spot'];
  state.phaseState[gymId].battlePhase.teamPreviewRevealedAt=now;
  const teams=state.battleTeams[gymId];
  teams.a.lockedSlots[0].selectedBattleSpecies='Gengar';
  teams.b.lockedSlots[0].selectedBattleSpecies='Gengar';
  const commit=g=>require('../server-team-rules').commitPreview(g.state,gymId,now,g,undefined,{previewItems:true});
  const read=(g,user)=>delivery.project(g,user).weakSpotReports;
  const blind=structuredClone(game);
  blind.state.modifierInstances=[{id:'blind',gymKey:gymId,modifierId:'hidden-information',status:'active'}];
  commit(blind);assert.deepEqual(read(blind,'alice'),[]);
  commit(game);
  assert.deepEqual(read(game,'alice'),[{playerId:'a',targets:[{playerId:'b',species:'Gengar',item:'Leftovers',ability:'b0_PRIVATE_ABILITY'}]}]);
  for(const viewer of ['bob','carol','host',''])assert.deepEqual(read(game,viewer),[]);
  const reloaded=JSON.parse(JSON.stringify(game));
  reloaded.state.battleTeams[gymId].b.lockedSlots[0].setSnapshot.item='Changed';
  commit(reloaded);assert.deepEqual(read(reloaded,'alice'),read(game,'alice'));
  const redacted=require('../private-draft-snapshots').project(state,game,'carol');
  assert.doesNotMatch(JSON.stringify(redacted.battleTeams[gymId].b),/b0_PRIVATE_ABILITY|Leftovers/);
  delete reloaded.state.phaseState[gymId].battlePhase.teamPreviewRevealedAt;
  assert.deepEqual(read(reloaded,'alice'),[]);
});
