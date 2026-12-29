'use strict';
const family=require('../class-family-business');
function fixture(){
 const game=require('./family-memory-fixture').fixture();const s=game.state,gymId=family.gymKey(s),r=s.battleRecords[0];
 Object.assign(r,{winnerId:'b',player1Differential:-1,player2Differential:1});
 r.player2Pokemon=[{pokemonId:'other',kos:1,deaths:0,alive:true},{pokemonId:'fainted',kos:0,deaths:1,alive:false}];
 r.player1Pokemon=[{pokemonId:'out',kos:1,deaths:1,alive:false}];
 s.pokemonRecords.push({id:'fainted',trainerId:'b',name:'Oddish',rosterType:'Active',status:'Active'});
 require('../team-rule-context').syncOwnershipLists(s);
 game.battlePreparationReceipts[0].broughtPokemonByPlayer.find(p=>p.playerId==='b').pokemonIds.push('fainted');
 s.phaseState[gymId]={currentPhase:'battle',battlePhase:{substep:'rivalBattles'}};s.currentPhase='battle';
 s.battleSchedules={[gymId]:{generatedBattles:[{id:r.scheduledBattleId,player1Id:'a',player2Id:'b',status:'Completed',battleRecordId:r.id}]}};
 delete game.latestCompletedBattleTargets;game.legacySubstituteReceipts=[];
 return game;
}
function legalSets(row,state){
 const access=require('../server-team-rules').createAccess({...state,pokemonRecords:[...state.pokemonRecords,...row.pokemon]});
 return row.pokemon.map(mon=>({ability:access.teambuilderAbilityOptionsForPokemon(mon,{pokemonRecord:mon})[0],
   moves:[access.legalMoveOptionsForPokemon(mon,state.players[0],{pokemonRecord:mon})[0].name]}));
}
module.exports={fixture,legalSets};
