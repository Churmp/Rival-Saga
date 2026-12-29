'use strict';
const {send,done}=require('./protagonist-performance-fixture');
const {rolled,step}=require('./protagonist-wheel-fixture');
const gymId='Kanto:G3';
const open='parasol-lady.open-forecast',forecast='parasol-lady.castform-forecast',coverage='parasol-lady.weather-ball-coverage';
function cast(game,abilityId,playerId='a'){
  const s=game.state,prior=s.phaseState[gymId],{phase,currentPhase}=s;
  s.currentPhase=s.phase='start';
  s.phaseState[gymId]={currentPhase:'start',flowState:'preGym'};
  s.classStateByPlayerId[playerId].spotlight=2;
  const g=done(send(game,'casting-call',{abilityId,gymId},playerId));
  Object.assign(g.state,{phase,currentPhase});
  g.state.phaseState[gymId]=prior;
  return g;
}
function team(){
  const g=cast(require('./class-elemental-fixture')('Actor',2),coverage);
  for(const slot of g.state.teambuilder.buildsByPlayerId.a[0].slots)slot.moves=['Weather Ball'];
  return g;
}
function battles(){
  const game=require('./burn-payout-fixture')(),s=game.state;
  s.players[0].trainerClass=s.classStateByPlayerId.a.className='Actor';
  for(const id of ['first','second'])s.pokemonRecords.push({id,trainerId:'a',name:'Castform',status:'Active',source:id==='first'?'Route':'Trade'});
  s.players.push({id:'c',name:'Third',inventory:[],balance:5000});
  s.pokemonRecords.push({id:'third',name:'Chikorita',trainerId:'c'});
  game.battlePreparationReceipts[0].broughtPokemonByPlayer.push({playerId:'c',pokemonIds:['third']});
  for(const player of ['a','b'])s.battleRecords.push({id:player+'-c',series:'Kanto',gym:3,player1Id:'c',player2Id:player,winnerId:player,
    player2Pokemon:structuredClone(s.battleRecords[0][player==='a'?'player1Pokemon':'player2Pokemon']),player1Pokemon:[{pokemonId:'third',pokemonName:'Chikorita'}]});
  delete game.latestCompletedBattleTargets;
  const result=require('../completed-battle-targets').recordCompletion(game,'Kanto',3);
  if(!result.ok)throw Error(result.reason);
  return cast(game,forecast);
}
function opening(){
  const g=rolled(true,game=>{
    const next=cast(game,open,'b');
    Object.assign(game.state,next.state);
    Object.assign(game,{...next,state:game.state});
  });
  return step(g,'forecast-keep','a','slot0');
}
module.exports={cast,team,battles,opening,open,forecast,coverage,gymId};
