'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fixture=require('./paralysis-bounty-fixture');
const history=require('../completed-battle-targets'),delivery=require('../private-gameplay-delivery');
const winners=(game,userId)=>delivery.project(game,userId).fullyParalyzedOpponents.map(row=>({
  ...row,opponents:row.opponents.map(({playerId,battleRecordId})=>({playerId,battleRecordId}))
}));

for(const secondary of [false,true])test('Fully Paralyzed uses only verified wins and privately delivers them for '+(secondary?'copied':'primary')+' Engineer',()=>{
 const game=fixture(secondary),s=game.state;
 s.players.push({id:'c',name:'Other rival'});
 game.battlePreparationReceipts[0].broughtPokemonByPlayer.push({playerId:'c',pokemonIds:['bench-c']});
 const initial=s.battleRecords[0];
 s.battleRecords.push({...initial,id:'ac',player1Id:'c',player2Id:'a',winnerId:'c',player1Pokemon:[{pokemonId:'bench-c'}],player2Pokemon:initial.player1Pokemon},
  {...initial,id:'bc',player1Id:'b',player2Id:'c',winnerId:'b',player1Pokemon:initial.player2Pokemon,player2Pokemon:[{pokemonId:'bench-c'}]});
 delete game.latestCompletedBattleTargets;
 assert.ok(history.recordCompletion(game,'Kanto',3).ok);
 const expected=[{playerId:'a',opponents:[{playerId:'b',battleRecordId:'battle'}]}];
 assert.deepEqual(winners(game,'owner'),expected);
 for(const id of ['host','spectator'])assert.deepEqual(winners(game,id),[]);
 s.paralysisBountyReports=[{series:'Kanto',gym:3,playerId:'a',status:'confirmed',targets:[]}];
 assert.deepEqual(winners(JSON.parse(JSON.stringify(game)),'owner'),expected);
 s.battleRecords[1].winnerId='a';
 assert.deepEqual(winners(game,'owner')[0].opponents,[...expected[0].opponents,{playerId:'c',battleRecordId:'ac'}]);
 s.battleRecords[1].undone=true;
 assert.deepEqual(winners(game,'owner'),[]);
});

test('No win, unverified history, class loss and leaving Results independently remove the owner choice',()=>{
 for(const change of [g=>g.state.battleRecords[0].winnerId='b',g=>delete g.latestCompletedBattleTargets,
  g=>g.state.players[0].trainerClass='Sage',g=>g.state.phaseState['Kanto:G3'].currentPhase='shop']){
  const g=fixture();change(g);assert.deepEqual(winners(g,'owner'),[]);
 }
});
