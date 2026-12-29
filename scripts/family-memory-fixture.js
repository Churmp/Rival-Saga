'use strict';
const assert=require('node:assert/strict');
function fixture(breeder=false) {
  const game=require('./route-encounter-test-fixture').fixture(),s=game.state;
  const gymId=s.series+':G'+s.gym;
  Object.assign(s.players[0],{trainerClass:'Winstrate Family',trainerClassInstanceId:'family'});
  if(breeder)Object.assign(s.players[1],{trainerClass:'Breeder',siteUserId:'breeder'});
  s.classStateByPlayerId={a:{className:'Winstrate Family',instanceId:'family'}};
  s.phaseState={[gymId]:{currentPhase:'battle-results'}};s.currentPhase='battle-results';
  const mon=(id,name,trainerId)=>({id,name,trainerId,rosterType:'Active',status:'Active'});
  s.pokemonRecords=[mon('out','Gible','a'),{...mon('legacy','Abra','a'),rosterType:'Legacy',legacyPool:'battle-box'},mon('other','Pidgey','b')];
  require('../team-rule-context').syncOwnershipLists(s);
  const sides=[{playerId:'a',pokemonIds:['out']},{playerId:'b',pokemonIds:['other']}];
  game.battlePreparationReceipts=[{gymId,requestId:'preview',broughtPokemonByPlayer:sides}];
  game.legacySubstituteReceipts=[{id:'swap',status:'confirmed',gymId,playerId:'a',incomingId:'legacy',outgoingId:'out',battleId:'match',priorBattleRecordIds:[]}];
  s.battleRecords=[{id:'record',series:s.series,gym:s.gym,scheduledBattleId:'match',player1Id:'a',player2Id:'b',winnerId:'a',player1Pokemon:[{pokemonId:'legacy'}],player2Pokemon:[{pokemonId:'other'}]}];
  const completed=require('../completed-battle-targets').recordCompletion(game,s.series,s.gym);assert.ok(completed.ok,completed.reason);
  return game;
}
function designateForTax(state){
  const tax=require('../perk-tax-collector');
  state.players[0].balance=200;
  Object.assign(state.players[1],{balance:100,perks:['Tax Collector']});
  tax.open(state);
  tax.current(state).marks.push({id:'memory-mark',playerId:'b',targetId:'a',status:'active'});
}
module.exports={fixture,designateForTax};
