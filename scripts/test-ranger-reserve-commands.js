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
test('M10.4 Reserve preparation waits for Free Agency to finish',()=>{
 const game=fixture();
 game.formatTeamLedger={'Kanto:G1':{stage:'free-agent'}};
 assert.match(commands.execute(game,'alice',request(game),now).error,/Finish the Party choices/);
 game.formatTeamLedger['Kanto:G1'].stage='completed';
 assert.equal(commands.execute(game,'alice',request(game),now).ok,true);
});
test('M10.7 Reserve preparation waits for the joint reveal and keeps the Gym lead on the lineup',()=>{
 const game=fixture(),state=game.state,gymId='Kanto:G1';
 state.modifierInstances=[{id:'leads',modifierId:'open-leads',status:'active',gymKey:gymId}];
 state.phaseState[gymId].battlePhase.teamPreviewRevealedAt=now;
 state.battleTeams[gymId].b={locked:true,lockedSlots:[{pokemonRecordId:'b0',selectedBattleSpecies:'Pikachu'}]};
 assert.match(commands.execute(game,'alice',request(game),now).error,/private lead choices/);
 game.openLeadLedger={[gymId]:{sourceId:'leads',revealedAt:now,choices:{a:'p6',b:'b0'}}};
 assert.match(commands.execute(game,'alice',request(game),now).error,/Gym lead/);
 const prepared=commands.execute(game,'alice',request(game,'p5'),now);
 assert.equal(prepared.ok,true,prepared.error);
 const started=require('../battle-preparation-commands').reveal(prepared.game,{userId:'host'},
  {command:'start-battle',gymId,battleId:'battle1',requestId:'start',expectedVersion:prepared.game.version},now);
 assert.equal(started.ok,true,started.error);
 assert.deepEqual(started.game.battlePreparationReceipts.at(-1).lineups.a,['p6','p0','p1','p2','p3','p4']);
});
test('opponents receive public lineup identifiers but no frozen sets or unknown fields',()=>{
 const game=commands.execute(fixture(),'alice',request(fixture()),now).game;
 const team=game.state.battleTeams['Kanto:G1'].a;team.rangerReserve.privateNotes='PRIVATE_NOTES';team.rangerReserve.preparedBattles.battle1.privateNotes='PRIVATE_NOTES';
 const publicTeam=projection.publicTeam(team,game,'Kanto:G1','a');assert.equal(publicTeam.rangerReserve.preparedBattles.battle1.pokemonIds.length,6);assert.doesNotMatch(JSON.stringify(publicTeam),/PRIVATE/);
 game.state.phaseState['Kanto:G1'].battlePhase.substep='sabotage';assert.equal(projection.publicTeam(team,game,'Kanto:G1','a').rangerReserve,undefined);
});
test('M10.8 narrows the prepared Reserve six to four and keeps the registered Reserve out',()=>{
 const game=fixture(),state=game.state,gymId='Kanto:G1',battleId='battle1';
 state.modifierInstances=[{id:'short',modifierId:'short-match',status:'active',gymKey:gymId}];
 state.phaseState[gymId].battlePhase.teamPreviewRevealedAt=now;
 state.pendingBattle={scheduledBattleId:battleId};
 const short=require('../short-match');
 const opened=short.open(game,{userId:'host'},{gymId,requestId:'open',expectedVersion:game.version},now);
 assert.equal(opened.ok,true,opened.error);
 const picks=['p0','p1','p2','p3'];
 const choose=(g,pokemonIds)=>short.choose(g,'alice',{playerId:'a',gymId,battleId,pokemonIds,requestId:'four',expectedVersion:g.version},now);
 assert.equal(choose(opened.game,picks).status,409);
 const reserve=commands.execute(opened.game,'alice',request(opened.game),now);
 assert.equal(reserve.ok,true,reserve.error);
 assert.equal(choose(reserve.game,['p0','p1','p2','p6']).status,409);
 const accepted=choose(reserve.game,picks);assert.equal(accepted.ok,true,accepted.error);
 assert.deepEqual(accepted.game.shortMatchLedger[gymId].choices[battleId].a,picks);
 assert.equal(accepted.game.state.battleTeams[gymId].a.rangerReserve.preparedBattles[battleId].pokemonIds.length,6);
});
test('M10.2 keeps Reserve lineups private until their specific matchup begins',()=>{
 const game=fixture(),state=game.state,gymId='Kanto:G1';
 state.modifierInstances=[{id:'hidden',modifierId:'hidden-information',status:'active',gymKey:gymId}];
 state.phaseState[gymId].battlePhase.blindPreviewOpenedAt=now;
 state.battleTeams[gymId].b={locked:true,lockedSlots:[{pokemonRecordId:'b0',selectedBattleSpecies:'Pikachu',setSnapshot:{ability:'Static'}}]};
 const prepared=commands.execute(game,'alice',request(game),now);
 assert.equal(prepared.ok,true,prepared.error);
 assert.equal(prepared.game.state.log[0].pokemonIds,undefined);
 let team=prepared.game.state.battleTeams[gymId].a;
 assert.equal(projection.publicTeam(team,prepared.game,gymId,'a').rangerReserve,undefined);
 const r=require('../battle-preparation-commands').reveal(prepared.game,{userId:'host'},
  {command:'start-hidden-battle',gymId,battleId:'battle1',requestId:'start',expectedVersion:prepared.game.version},now);
 assert.equal(r.ok,true,r.error);
 team=r.game.state.battleTeams[gymId].a;
 const view=projection.publicTeam(team,r.game,gymId,'a');
 assert.deepEqual(view.selected,['p0','p1','p2','p3','p4','p5']);
 assert.deepEqual(view.rangerReserve,{preparedBattles:{battle1:{pokemonIds:view.selected}}});
 assert.doesNotMatch(JSON.stringify(view),/p6|PRIVATE_SET/);
});
test('claimed Reserve Captain allows the second swap after reload only with active ownership and registration',()=>{
 let game=fixture();
 const choices=['reserve-captain','ace-slot','undertaker'].map(id=>{
   const d=require('../team-access-context').perkDefinitions.find(row=>row.id===id);
   assert.equal(d.tier,'B');return {perkId:id,perkName:d.name,tier:d.tier,description:d.description,isConsumable:d.isConsumable,uses:d.uses};
 });
 game.state.perkSystem={assignments:[],pendingRolls:[{rollId:'offer',playerId:'a',choices,claimed:false}]};
 const claim=require('../perk-commands').execute(game,'alice',{command:'claim',rollId:'offer',perkId:'reserve-captain',playerId:'a',requestId:'claim',expectedVersion:game.version},now);
 assert.equal(claim.outcome,'claimed',claim.error);game=claim.game;
 const unregistered=structuredClone(game);unregistered.state.actionServiceSessions=[];
 assert.equal(commands.execute(unregistered,'alice',request(unregistered),now).status,409);
 game=commands.execute(game,'alice',request(game),now).game;finish(game,'battle1');
 game=commands.execute(game,'alice',request(game,'p5','battle2'),now).game;finish(game,'battle2');
 game=JSON.parse(JSON.stringify(game));
 for(const mode of ['cold-wave','replaced','expired']){
   const copy=structuredClone(game),assignment=copy.state.perkSystem.assignments[0];
   if(mode==='cold-wave')require('../token-control-effects').resolveColdWave(copy.state,{targetPlayerId:'a',choiceKind:'perks',sourceEffectId:'freeze'},{series:'Kanto',gym:1});
   else if(mode==='replaced')assignment.status='replaced';
   else Object.assign(assignment,{vendingTemporary:true,series:'Kanto',gym:5});
   assert.equal(commands.execute(copy,'alice',request(copy,'p4','battle3'),now).status,409,mode);
   assert.equal(commands.execute(copy,'alice',request(copy,'p5','battle3'),now).ok,true);
 }
 const input=request(game,'p4','battle3'),second=commands.execute(game,'alice',input,now);
 assert.equal(second.ok,true,second.error);
 assert.equal(commands.execute(second.game,'alice',input,now).duplicate,true);
 assert.deepEqual(second.game.state.battleTeams['Kanto:G1'].a.rangerReserve.swaps.map(s=>s.battleId),['battle2','battle3']);
});

test('Reinforcements grants registration without a Ranger visit and preserves the submitted lineup after ownership changes',()=>{
 const game=fixture(),state=game.state;
 state.actionServiceSessions=[];
 delete state.battleTeams['Kanto:G1'].a;
 const roster=require('../team-rule-context'),rules=require('../server-team-rules');
 state.players[0].perks=['Reinforcements'];
 state.pokemonRecords=Array.from({length:7},(_,i)=>({id:'p'+i,name:'Gible',trainerId:'a',status:'Active',rosterType:'Active'}));
 const build={id:'build',slots:state.pokemonRecords.map(p=>({pokemonRecordId:p.id,moves:['Tackle']}))};
 assert.equal(roster.teamSize(state,'a'),7);
 assert.equal(roster.teamSize(state,'b'),6);
 const suppressed=structuredClone(state);
 require('../token-control-effects').resolveColdWave(suppressed,{targetPlayerId:'a',choiceKind:'perks',sourceEffectId:'freeze'},{series:'Kanto',gym:1});
 assert.equal(roster.teamSize(suppressed,'a'),6);
 const lock=rules.buildLockedTeam(state,'a',build,now);
 assert.equal(lock.ok,true,lock.error);
 assert.equal(lock.team.reinforcementsReserve,true);
 state.battleTeams['Kanto:G1'].a=lock.team;
 state.players[0].perks=[];
 const saved=JSON.parse(JSON.stringify(game)),cmd=request(saved);
 const result=commands.execute(saved,'alice',cmd,now);
 assert.equal(result.ok,true,result.error);
 assert.equal(result.game.state.battleTeams['Kanto:G1'].a.rangerReserve.currentIds.length,6);
 assert.equal(commands.execute(result.game,'alice',cmd,now).duplicate,true);
 assert.deepEqual(result.game.state.actionServiceSessions,[]);
 state.gym=2;assert.equal(roster.teamSize(state,'a'),6);
 state.players[0].perks=['Reinforcements'];assert.equal(roster.teamSize(state,'a'),7);
});
test('An existing Curse stays on the seventh Active Roster Pokémon through Reserve designation and swap',()=>{
 let game=fixture();
 const owner=game.state.players[0];Object.assign(owner,{balance:1000,perks:['Insurance Fraud']});
 game.state.pokemonRecords=Array.from({length:10},(_,i)=>({id:'p'+i,name:i===6?'Abra':'Gible',trainerId:'a',status:'Active',rosterType:'Active'}));
 const before=structuredClone(game.state),effects=require('../token-control-effects'),activity={id:'curse',phase:'action',actorPlayerId:'b',payload:{tokenId:'toxic-curse'}};
 const result=effects.resolveStandardCurse(game.state,{sourceEffectId:'curse',actorPlayerId:'b',tokenId:'toxic-curse',targetPokemonId:'p6'},{series:'Kanto',gym:1,phase:'action'});
 assert.equal(result.result,'resolved',result.reason);
 require('../insurance-fraud').settle(before,game.state,activity,result,now);
 const applications=structuredClone(game.state.lingeringStatuses),ledger=structuredClone(game.state.moneyLedger);
 assert.equal(ledger[0].amount,3000);
 for(const [reserve,battle] of [['p6','battle1'],['p5','battle2']]){
   const body=request(game,reserve,battle),r=commands.execute(game,'alice',body,now);assert.ok(r.ok,r.error);
   game=JSON.parse(JSON.stringify(r.game));assert.equal(commands.execute(game,'alice',body,now).duplicate,true);
   assert.deepEqual(game.state.lingeringStatuses,applications);assert.deepEqual(game.state.moneyLedger,ledger);
   assert.equal(game.state.players[0].balance,4000);
   assert.ok(game.state.pokemonRecords.every(p=>p.rosterType==='Active'&&p.trainerId==='a'));
   finish(game,battle);
 }
 assert.ok(game.state.battleTeams['Kanto:G1'].a.rangerReserve.currentIds.includes('p6'));
});
