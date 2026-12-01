"use strict";
const assert = require("node:assert/strict");
const {test} = require("node:test");
const {reveal} = require("../battle-preparation-commands.js");
const visibility = require("../gameplay-visibility.js");
const {project} = require("../player-delivery.js");
const {startTemporaryServer, stopTemporaryServer, controlStateFixture} = require("./token-controller-test-fixture.js");
function fixture() {
  return {id:"preview", version:3, members:[{userId:"host",role:"owner"}], state:{series:"Kanto",gym:1,
    players:[{id:"a",siteUserId:"alice",badgePoints:2}],
    pokemonRecords:[{id:"one",trainerId:"a",name:"Pikachu",status:"Active"}],
    phaseState:{"Kanto:G1":{currentPhase:"battle",battlePhase:{substep:"sabotage",revisionWindows:[],revisionOperations:[]}}},
    battleTeams:{"Kanto:G1":{a:{locked:true,lockedSlots:[{pokemonRecordId:"one",selectedBattleSpecies:"Pikachu",assignedBadgePoints:2,setSnapshot:{ability:"Static"}}]}}}}};
}
const command = () => ({command:"reveal-preview",gymId:"Kanto:G1",requestId:"one",expectedVersion:3});
test("Preview persists evolution, public summary grants and logs in the same commit without a browser", () => {
  const game=fixture();game.state.pokemonRecords[0].name="Gible";game.state.pokemonRecords[0].spriteUrl="old-gible.png";game.state.pokemonRecords[0].chosenSpriteKey="gible";
  const slot=game.state.battleTeams["Kanto:G1"].a.lockedSlots[0];slot.selectedBattleSpecies="Gabite";slot.setSnapshot.ability="Sand Veil";slot.assignedBadgePoints=1;
  const before=structuredClone(game),now="2026-09-30T12:00:00Z";
  const result=reveal(game,{userId:"host"},command(),now);
  assert.equal(result.ok,true,result.error);assert.deepEqual(game,before);
  const state=result.game.state,pokemon=state.pokemonRecords[0];
  assert.equal(pokemon.spriteUrl,"");assert.equal(pokemon.chosenSpriteKey,"");
  assert.equal(pokemon.name,"Gabite");assert.equal(pokemon.currentSpecies,"Gabite");assert.equal(pokemon.currentEvolutionStage,1);
  assert.deepEqual(state.players[0].pokemon,["Gabite"]);assert.equal(pokemon.evolutionHistory.length,1);
  assert.equal(state.pokemonLog.length,1);assert.equal(state.log.filter(entry=>entry.type==="team-preview-evolution").length,1);
  assert.equal(state.battleTeams["Kanto:G1"].a.lockedSlots[0].evolutionCommittedAt,now);
  assert.deepEqual(state.battleTeams["Kanto:G1"].a.lockedSlots[0].setSnapshot,slot.setSnapshot);
  assert.equal(state.battleRevealGrants.length,1);assert.equal(state.battleRevealGrants[0].revealLevel,"PUBLIC_SUMMARY");
  const reloaded=JSON.parse(JSON.stringify(result.game));
  assert.equal(reveal(reloaded,{userId:"host"},command(),now).duplicate,true);
  assert.equal(reloaded.state.pokemonRecords[0].evolutionHistory.length,1);
  assert.doesNotMatch(JSON.stringify(project(reloaded,"host")),/Static/);
});

test("Preview commits a current rental evolution without adding permanent ownership", () => {
  const game=fixture();game.state.pokemonRecords=[];
  game.state.actionServiceSessions=[{locationId:"ranger-base",series:"Kanto",gym:1,rental:{pokemon:{id:"one",trainerId:"a",name:"Gible"}}}];
  game.state.battleTeams["Kanto:G1"].a.lockedSlots[0].selectedBattleSpecies="Gabite";game.state.battleTeams["Kanto:G1"].a.lockedSlots[0].setSnapshot.ability="Sand Veil";
  const result=reveal(game,{userId:"host"},command(),"2026-09-30T12:00:00Z");
  assert.equal(result.ok,true,result.error);
  assert.equal(result.game.state.actionServiceSessions[0].rental.pokemon.name,"Gabite");
  assert.deepEqual(result.game.state.players[0].pokemonIds,[]);
  assert.deepEqual(result.game.state.pokemonRecords,[]);
});
test("preview commits once without modifying private sets; retries reauthorize", () => {
  const game=fixture(), before=structuredClone(game), actor={userId:"host"}, request=command();
  const result=reveal(game,actor,request,"2026-09-29T12:00:00Z");
  assert.equal(result.ok,true);
  assert.deepEqual(game,before);
  assert.deepEqual(result.game.state.battleTeams["Kanto:G1"].a.lockedSlots[0].setSnapshot,game.state.battleTeams["Kanto:G1"].a.lockedSlots[0].setSnapshot);
  assert.equal(result.game.state.battleTeams["Kanto:G1"].a.lockedSlots[0].revealed,true);
  assert.equal(result.game.version,4);
  assert.equal(result.game.state.phaseState[request.gymId].battlePhase.substep,"teamPreview");
  assert.equal(reveal(result.game,actor,request,"2026-09-29T12:01:00Z").duplicate,true);
  assert.equal(reveal(result.game,actor,{...request,gymId:"Kanto:G2"},"2026-09-29T12:01:00Z").status,409);
  result.game.members[0].userId="replacement";
  assert.equal(reveal(result.game,actor,request,"2026-09-29T12:01:00Z").status,403);
  assert.doesNotMatch(JSON.stringify(project(result.game,"replacement")),/Static/);
});
test("preview rejects missing locks, revisions, stale requests and wrong phases without mutation", () => {
  const mutations=[
    game=>{game.state.players=[];},
    game=>{game.state.battleTeams["Kanto:G1"].a.locked=false;},
    game=>{game.state.battleTeams["Kanto:G1"].a.lockedSlots=[];},
    game=>{game.state.pokemonRecords[0].status="Released";},
    game=>{game.state.pokemonRecords[0].trainerId="rival";},
    game=>{game.state.lingeringStatuses=[{id:"ban",status:"active",type:"ban",targetPokemonName:"Pikachu",payload:{}}];},
    game=>{game.state.globalPokemonRules={pikachu:{status:"Banned"}};},
    game=>{
      game.state.pokemonRecords.push({id:"required",trainerId:"a",name:"Gible"});
      game.state.lingeringStatuses=[{id:"trap",status:"active",type:"arena-trap",applicationScope:"rosterInstance",series:"Kanto",gym:1,durationGyms:1,targetPokemonId:"required",targetPlayerId:"a",payload:{mustBeBrought:true}}];
    },
    game=>{game.state.battleTeams["Kanto:G1"].a.lockedSlots.push(structuredClone(game.state.battleTeams["Kanto:G1"].a.lockedSlots[0]));},
    game=>{game.state.phaseState["Kanto:G1"].battlePhase.substep="teamPreparation";},
    game=>{game.state.phaseState["Kanto:G1"].currentPhase="action";},
    game=>{game.state.phaseState["Kanto:G1"].battlePhase.revisionWindows=[{status:"open"}];},
    game=>{game.state.phaseState["Kanto:G1"].battlePhase.revisionWindows=[{status:"future"}];},
    game=>{game.state.phaseState["Kanto:G1"].battlePhase.revisionOperations=[{status:"RESOLVED",revisionTasks:[{status:"pending"}]}];},
    game=>{game.version++;},
    game=>{game.state.interactionEvents=[{id:"pending",status:"open",type:"token"}];}
  ];
  for(const mutate of mutations) {
    const game=fixture(); mutate(game); const before=structuredClone(game);
    assert.equal(reveal(game,{userId:"host"},command(),"2026-09-29T12:00:00Z").ok,false,JSON.stringify(game));
    assert.deepEqual(game,before);
  }
  assert.equal(reveal(fixture(),{userId:"alice"},command(),"2026-09-29T12:00:00Z").status,403);
  assert.equal(reveal(fixture(),{},command(),"2026-09-29T12:00:00Z").status,401);
  assert.equal(reveal(fixture(),{userId:"admin",isSiteAdmin:true},command(),"2026-09-29T12:00:00Z").ok,true);
});
test("visibility policy denies unknown disclosures and generic snapshots cannot reveal any Gym", () => {
  const game=fixture();
  for(const userId of ["","host","admin"]) {
    assert.equal(visibility.allows("team-set",game,userId,"a","Kanto:G1"),false);
    assert.equal(visibility.allows("team-identity",game,userId,"a","Kanto:G1"),false);
  }
  assert.equal(visibility.allows("team-set",game,"alice","a","Kanto:G1"),true);
  assert.equal(visibility.allows("battle-report",game,"alice","a","Kanto:G1"),false);
  assert.equal(visibility.allows("future",game,"alice","a","Kanto:G1"),false);
  for(const step of ["teamPreview","rivalBattles","battleDataReporting"]) {
    const incoming=structuredClone(game.state);
    incoming.phaseState["Future:G9"]={battlePhase:{substep:step}};
    assert.ok(visibility.snapshotRevealConflict(game,incoming));
    incoming.phaseState=structuredClone(game.state.phaseState);
    incoming.phaseState["Kanto:G1"].battlePhase.substep=step;
    assert.ok(visibility.snapshotRevealConflict(game,incoming));
  }
  assert.equal(visibility.snapshotRevealConflict(game,game.state),"");
});
test("HTTP preview enforces authorization, persists once, and blocks generic reveal saves", async () => {
  const server=await startTemporaryServer("battle-preview");
  try {
    async function request(path,body,cookie="",method=body?"POST":"GET") {
      const response=await fetch(server.baseUrl+path,{method,headers:{"content-type":"application/json",cookie},body:body?JSON.stringify(body):undefined});
      return {status:response.status,body:await response.json(),cookie:response.headers.get("set-cookie")?.split(";")[0]||""};
    }
    const account=await request("/api/users",{loginId:"preview-host",displayName:"Host",password:"preview-password",createOnly:true});
    const other=await request("/api/users",{loginId:"preview-other",displayName:"Host",password:"preview-password",createOnly:true});
    const created=await request("/api/games",{id:"preview-test"},account.cookie);
    const state=controlStateFixture("preview-test"), gymId=`${state.series}:G${Number(state.gym)}`;
    state.perkSystem = {};
    state.phaseState={[gymId]:{currentPhase:"battle",battlePhase:{substep:"sabotage",revisionWindows:[],revisionOperations:[]}}};
    state.battleTeams={[gymId]:Object.fromEntries(state.players.map(player=>[player.id,{locked:true,lockedSlots:[{pokemonRecordId:player.id,selectedBattleSpecies:"Pikachu",assignedBadgePoints:2,setSnapshot:{ability:"Static"}}]}]))};
    state.players.forEach(player => {player.badgePoints=2;});
    state.pokemonRecords=state.players.map(player=>({id:player.id,trainerId:player.id,name:"Pikachu",status:"Active",rosterType:"Active"}));
    const seeded=await request("/api/games/preview-test/state",{state,expectedVersion:created.body.game.version},account.cookie,"PUT");
    assert.equal(seeded.status,200,JSON.stringify(seeded.body));
    assert.equal((await request("/api/games/preview-test/claim",{},account.cookie)).status,200);
    const current=await request("/api/games/preview-test/player-view",null,account.cookie);
    const cmd={...command(),gymId,expectedVersion:current.body.version};
    const route="/api/games/preview-test/battle-preparation";
    assert.equal((await request(route,cmd)).status,401);
    assert.equal((await request(route,{...cmd,isSiteAdmin:true},other.cookie)).status,403);
    const projected=await request("/api/games/preview-test/state",null,account.cookie);
    const forged=structuredClone(projected.body.state);
    forged.phaseState[gymId].battlePhase.substep="teamPreview";
    const rejected=await request("/api/games/preview-test/state",{state:forged,expectedVersion:cmd.expectedVersion},account.cookie,"PUT");
    assert.equal(rejected.status,409,JSON.stringify(rejected.body));
    const committed=await request(route,cmd,account.cookie);
    assert.equal(committed.status,200,JSON.stringify(committed.body));
    assert.doesNotMatch(JSON.stringify(committed.body),/Static/);
    assert.equal(committed.body.view.public.trainers[0].team[0].species,"Pikachu");
    const replay=await request(route,cmd,account.cookie);
    assert.equal(replay.body.duplicate,true);
    assert.equal(replay.body.view.version,committed.body.view.version);
    assert.equal((await request(route,{...cmd,requestId:"stale"},account.cookie)).status,409);
    const reloaded=await request("/api/games/preview-test/state");
    assert.equal(reloaded.body.state.phaseState[gymId].battlePhase.substep,"teamPreview");
    assert.doesNotMatch(JSON.stringify(reloaded.body),/Static|battlePreparationReceipts/);
  } finally {await stopTemporaryServer(server);}
});


test('Foresight preview captures exact private sets atomically and replay preserves the frozen source',()=>{
 const game=fixture(),gymId='Kanto:G1',ids=['one','unbrought-1','unbrought-2','unbrought-3','unbrought-4'];
 game.serverLockedTeams={[gymId]:['a']};
 game.state.interactionEvents=[{id:'f',actorPlayerId:'a',series:'Kanto',gym:1,status:'resolved',resolution:'resolved',payload:{tokenId:'foresight-curse',consumptionRecordId:'spent',targetPokemonIds:ids}}];
 game.refereeDeclarationReceipts={f:{identity:JSON.stringify(['f','spent','a'])}};
 game.refereeResolutionReceipts={f:{identity:JSON.stringify(['f','event:f','a']),resolution:{result:'resolved'}}};
 game.privateGameplayRecords=[{id:'marker',kind:'foresight-marker',type:'private-foresight-marker',status:'active',sourceEffectId:'f',sourcePlayerId:'a',authorizedPlayerId:'a',series:'Kanto',gym:1,selectedRosterInstanceIds:ids}];
 const before=structuredClone(game),result=reveal(game,{userId:'host'},command(),'2026-11-17T12:00:00Z');
 assert.equal(result.ok,true,result.error);assert.deepEqual(game,before);
 const privateView=require('../private-gameplay-delivery');
 const view=privateView.project(result.game,'alice');assert.equal(view.foresightReports.length,1);assert.equal(view.foresightReports[0].targets.length,1);assert.equal(view.foresightReports[0].targets[0].set.ability,'Static');
 assert.deepEqual(privateView.project(result.game,'host').foresightReports,[]);assert.deepEqual(privateView.project(result.game,'').foresightReports,[]);
 assert.doesNotMatch(JSON.stringify(project(result.game,'host')),/Static/);
 const reloaded=JSON.parse(JSON.stringify(result.game));reloaded.state.battleTeams[gymId].a.lockedSlots[0].setSnapshot.ability='changed';
 assert.equal(reveal(reloaded,{userId:'host'},command(),'later').duplicate,true);
 assert.equal(privateView.project(reloaded,'alice').foresightReports[0].targets[0].set.ability,'Static');
 assert.equal(reloaded.privateGameplayRecords.filter(r=>r.kind==='foresight-submitted-sets').length,1);
 for(const mutate of [g=>delete g.refereeDeclarationReceipts.f,g=>delete g.refereeResolutionReceipts.f,g=>g.privateGameplayRecords[0].selectedRosterInstanceIds=['other','unbrought-1','unbrought-2','unbrought-3','unbrought-4'],g=>g.serverLockedTeams={}]){
  const invalid=structuredClone(game);mutate(invalid);const saved=structuredClone(invalid),rejected=reveal(invalid,{userId:'host'},command(),'2026-11-17T12:00:00Z');assert.equal(rejected.ok,false);assert.deepEqual(invalid,saved);assert.equal(invalid.state.phaseState[gymId].battlePhase.substep,'sabotage');
 }
});
