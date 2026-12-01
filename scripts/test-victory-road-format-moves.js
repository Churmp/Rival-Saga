'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const reward=require('../victory-road-rewards'),teams=require('../server-team-rules'),{fixture}=require('./pandaemonium-test-fixture');
for(const [slice,move] of [['stabmons','Thunder Cage'],['alphabet-cup','Precipice Blades']]){
 test(`${slice}: authoritative claim, retry, reload, future slots and correction`,()=>{
  const g=fixture('format',3,slice),id=g.victoryRoad.rolls[0].id,c={command:'claim',playerId:'a',rollId:id,requestId:'claim-format',expectedVersion:g.version,choices:[]};
  assert.equal(reward.execute(g,'b',c,'now').ok,false);
  const result=reward.execute(g,'a',c,'now');assert.equal(result.ok,true,result.reason);const saved=JSON.parse(JSON.stringify(result.game));
  assert.equal(saved.victoryRoad.rolls[0].rewardStatus,'completed');assert.equal(saved.state.lingeringStatuses.length,1);assert.equal(reward.execute(saved,'a',c,'later').duplicate,true);
  const p={id:'one',name:'Pikachu',trainerId:'a',status:'Active',rosterType:'Active'},has=(s,i,owner='a')=>teams.createAccess(s).legalMoveOptionsForPokemon(p,s.players.find(p=>p.id===owner),{pokemonRecord:p,partySlotIndex:i}).some(m=>m.name===move);
  assert.equal(has(saved.state,0),false);
  const next={...saved.state,gym:2};for(const index of [0,1])assert.equal(has(next,index),true);for(const index of [2,5,undefined,-1])assert.equal(has(next,index),false);assert.equal(has(next,0,'b'),false);assert.equal(has({...next,gym:3},0),false);
  next.pokemonRecords=[p];const build={slots:[{pokemonRecordId:'one',moves:[move]}]};assert.equal(teams.accessIssues(next,'a',build).some(i=>/move selection/.test(i.message)),false);build.slots=[{}, {}, {pokemonRecordId:'one',slotIndex:0,moves:[move]}];assert.equal(teams.accessIssues(next,'a',build).some(i=>i.slot===2&&/move selection/.test(i.message)),true,'forged slotIndex cannot confer slot access');
  const forged=structuredClone(saved.state);forged.lingeringStatuses=[];assert.ok(require('../victory-road-training').snapshotConflict(saved,forged));
  const undo=reward.execute(saved,'host',{command:'undo-reward',playerId:'a',rollId:id,requestId:'undo',expectedVersion:saved.version},'later');assert.equal(undo.ok,true,undo.reason);assert.equal(undo.game.state.lingeringStatuses.length,0);
 });
}
test('Gym 9 formats cross Series once; nonmatching moves remain unavailable',()=>{
 const F=require('../victory-road-format'),g=fixture('format',3,'stabmons');g.state.gym=9;g.state.seriesOrder=['Kanto','Johto'];
 const applied=F.apply(g,{...g.victoryRoad.rolls[0],sliceAcceptedAt:'now'},[],'now').state;require('../series-transition-cleanup').apply(applied,'Johto','later');applied.series='Johto';applied.gym=1;
 const p={id:'p',name:'Pikachu',trainerId:'a',status:'Active',rosterType:'Active'};applied.pokemonRecords=[p];
 const moves=teams.createAccess(applied).legalMoveOptionsForPokemon(p,applied.players[0],{partySlotIndex:0});assert.ok(moves.some(m=>m.name==='Thunder Cage'));assert.ok(!moves.some(m=>m.name==='Fissure'));
 applied.gym=2;assert.ok(!teams.createAccess(applied).legalMoveOptionsForPokemon(p,applied.players[0],{partySlotIndex:0}).some(m=>m.name==='Thunder Cage'));
});
for(const [format,move] of [['stabmons','Thunder Cage'],['alphabet-cup','Precipice Blades']])test(`${format}: actual private Team Lock retains format move provenance and rejects slot three`,()=>{
 const commands=require('../player-team-commands');
 function game(slot){const records=['Gible','Ralts','Pikachu'].map((name,i)=>({id:'p'+i,name,trainerId:'a',status:'Active',rosterType:'Active'})),slots=records.map(p=>({pokemonRecordId:p.id,moves:[],assignedBadgePoints:9}));if(slot===0)[slots[0],slots[2]]=[slots[2],slots[0]];slots[slot].moves=[move];return {id:'format-team',version:1,members:[{userId:'host',role:'owner'}],state:{series:'Kanto',gym:2,players:[{id:'a',siteUserId:'a',badgePoints:100,inventory:[]}],pokemonRecords:records,lingeringStatuses:[{id:'format',type:'victory-road-format',format,status:'active',targetPlayerId:'a',series:'Kanto',gym:1}],phaseState:{'Kanto:G2':{currentPhase:'battle',battlePhase:{substep:'teamPreparation'}}},interactionEvents:[],transactions:[],log:[],teambuilder:{activeBuildByPlayerId:{a:'draft'},buildsByPlayerId:{a:[{id:'draft',playerId:'a',series:'Kanto',gym:2,slots}]}}}};}
 const c={command:'submit-team',playerId:'a',buildId:'draft',gymId:'Kanto:G2',requestId:'lock',expectedVersion:1};
 const result=commands.execute(game(0),'a',c,'2026-11-29T12:00:00Z');assert.equal(result.ok,true,result.error);const snapshot=result.game.state.battleTeams['Kanto:G2'].a.lockedSlots[0].setSnapshot;assert.ok(snapshot.moves.includes(move));assert.equal(snapshot.moveProvenance.find(m=>m.moveName===move).source,'buff');assert.equal(commands.execute(game(2),'a',c,'2026-11-29T12:00:00Z').ok,false);
});
