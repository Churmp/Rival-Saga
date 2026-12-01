"use strict";
const assert=require('node:assert/strict');const {test}=require('node:test');
const commands=require('../player-team-commands.js'),projection=require('../private-team-snapshots.js');
const now='2026-09-30T12:00:00Z';
function fixture(){return {id:'reserve',version:1,members:[{userId:'host',role:'owner'}],state:{series:'Kanto',gym:1,players:[{id:'a',siteUserId:'alice'},{id:'b',siteUserId:'bob'}],phaseState:{'Kanto:G1':{currentPhase:'battle',battlePhase:{substep:'teamPreview'}}},actionServiceSessions:[{locationId:'ranger-base',playerId:'a',series:'Kanto',gym:1,reserveRegistration:{}}],battleSchedules:{'Kanto:G1':{generatedBattles:[1,2,3,4].map(i=>({id:'battle'+i,player1Id:'a',player2Id:'b',status:'Not Started'}))}},battleTeams:{'Kanto:G1':{a:{locked:true,lockedSlots:Array.from({length:7},(_,i)=>({pokemonRecordId:'p'+i,selectedBattleSpecies:'Gible',setSnapshot:{ability:'PRIVATE_SET'}}))}}}}};}
function request(game,reserveId='p6',battleId='battle1'){return {command:'prepare-reserve',playerId:'a',gymId:'Kanto:G1',battleId,reserveId,requestId:battleId,expectedVersion:game.version};}
function finish(game,id){game.state.battleSchedules['Kanto:G1'].generatedBattles.find(b=>b.id===id).battleRecordId='result';}
test('Reserve command locks six without changing seven frozen sets and retries safely',()=>{
 const game=fixture(),before=structuredClone(game),cmd=request(game),result=commands.execute(game,'alice',cmd,now);
 assert.equal(result.ok,true,result.error);assert.deepEqual(game,before);
 const team=result.game.state.battleTeams['Kanto:G1'].a;assert.deepEqual(team.lockedSlots,game.state.battleTeams['Kanto:G1'].a.lockedSlots);
 assert.equal(team.rangerReserve.currentIds.length,6);assert.equal(team.rangerReserve.swaps.length,0);
 assert.equal(commands.execute(result.game,'alice',cmd,now).duplicate,true);assert.equal(result.game.state.log.length,1);
 result.game.state.players[0].siteUserId='replacement';assert.equal(commands.execute(result.game,'alice',cmd,now).status,403);
});
test('normal and Reserve Captain swap limits apply across different battles',()=>{
 for(const captain of [false,true]){
 let game=fixture();game.state.players[0].perks=captain?['Reserve Captain']:[];
 game=commands.execute(game,'alice',request(game),now).game;finish(game,'battle1');
 game=commands.execute(game,'alice',request(game,'p5','battle2'),now).game;finish(game,'battle2');
 const second=commands.execute(game,'alice',request(game,'p4','battle3'),now);assert.equal(second.ok,captain);
 if(captain){finish(second.game,'battle3');assert.equal(commands.execute(second.game,'alice',request(second.game,'p3','battle4'),now).status,409);}
 else assert.equal(commands.execute(game,'alice',request(game,'p5','battle3'),now).ok,true,'keeping six costs no swap');
 }
});
test('Reserve rejects wrong actor, phase, battle, roster, expired purchase and ordinary save tampering',()=>{
 for(const mutate of [g=>g.state.phaseState['Kanto:G1'].battlePhase.substep='sabotage',g=>g.state.actionServiceSessions[0].gym=2,g=>g.state.battleSchedules['Kanto:G1'].generatedBattles[0].status='In Progress',g=>g.state.pendingBattle={scheduledBattleId:'battle1'},g=>g.state.battleTeams['Kanto:G1'].a.lockedSlots.pop()]){const game=fixture();mutate(game);const before=structuredClone(game);assert.equal(commands.execute(game,'alice',request(game),now).ok,false);assert.deepEqual(game,before);}
 const game=fixture();assert.equal(commands.execute(game,'host',request(game),now).status,403);assert.equal(commands.execute(game,'alice',request(game,'p0','battle2'),now).status,409);
 const committed=commands.execute(game,'alice',request(game),now).game,forged=structuredClone(committed.state);forged.battleTeams['Kanto:G1'].a.rangerReserve.reserveId='p1';assert.ok(commands.snapshotConflict(committed,forged));
});
test('opponents receive public lineup identifiers but no frozen sets or unknown fields',()=>{
 const game=commands.execute(fixture(),'alice',request(fixture()),now).game;
 const team=game.state.battleTeams['Kanto:G1'].a;team.rangerReserve.privateNotes='PRIVATE_NOTES';team.rangerReserve.preparedBattles.battle1.privateNotes='PRIVATE_NOTES';
 const publicTeam=projection.publicTeam(team,game,'Kanto:G1','a');assert.equal(publicTeam.rangerReserve.preparedBattles.battle1.pokemonIds.length,6);assert.doesNotMatch(JSON.stringify(publicTeam),/PRIVATE/);
 game.state.phaseState['Kanto:G1'].battlePhase.substep='sabotage';assert.equal(projection.publicTeam(team,game,'Kanto:G1','a').rangerReserve,undefined);
});
