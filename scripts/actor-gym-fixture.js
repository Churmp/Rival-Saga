'use strict';
const timing=require('../provisional-declaration-runtime');
function fixture(ranger=false){
  const g=require('./blackbelt-training-fixture').fixture(),s=g.state;
  Object.assign(s.players[0],{trainerClass:'Actor',trainerClassInstanceId:'actor',balance:20000});
  s.classStateByPlayerId.a={className:'Actor',instanceId:'actor'};
  s.currentPhase=s.phase=ranger?'action':'shop';
  s.phaseState['Kanto:G3']={currentPhase:s.phase,flowState:ranger?'action':'shopping'};
  require('../class-actor-roles').replace(s,'a',ranger?'ranger.ranger-authority':'youngster.role-model',false,'casting:test');
  if(ranger){
    s.actionServiceSessions=[];
    timing.actionGymState(s,{create:true}).turnOrderPlayerIds=['a','b'];
  }else{
    s.battleRecords[0].player1Pokemon[0].kos=10;
    s.pokemonRecords[0].name='Regirock';
  }
  return g;
}
function end(g,previous=structuredClone(g.state),patch={}){
  g.state.phaseState['Kanto:G3'].flowState='endGym';
  require('../class-youngster-gym-end').settle(g,previous,patch,'now');
  return g;
}
module.exports={fixture,end};
