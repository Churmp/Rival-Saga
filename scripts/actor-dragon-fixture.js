'use strict';
const roles=require('../class-actor-roles');
const {done,send,dragons,routeCopy}=require('./protagonist-performance-fixture');
const badge='dragon-tamer.badge-offering',calling='dragon-tamer.dragon-calling',gymId='Kanto:G3';
function actor(id){
  const g=require('./class-elemental-fixture')('Actor'),s=g.state;
  s.players.push({id:'b',name:'Rival',siteUserId:'bob',balance:10000,inventory:[]});
  g.members.push({userId:'bob',role:'player'});
  s.phase=s.currentPhase='start';
  s.phaseState[gymId]={currentPhase:'start',flowState:'preGym'};
  const chosen=done(send(g,'casting-call',{abilityId:id,gymId}));
  const st=chosen.state;
  st.players[0].badgePoints=5;
  if(id===calling){
    st.phase=st.currentPhase='action';
    st.phaseState[gymId]={currentPhase:'action',flowState:'action'};
    st.v2=require('./premium-route-fixture')().state.v2;
    require('../provisional-declaration-runtime').actionGymState(st,{create:true}).turnOrderPlayerIds=['a','b'];
  }else{
    st.phase=st.currentPhase='battle';
    st.phaseState[gymId]={currentPhase:'battle',flowState:'teamBuild',battlePhase:{substep:'teamPreparation',revisionWindows:[],revisionOperations:[]}};
    Object.assign(st.pokemonRecords[0],{name:'Gible',currentSpecies:'Gible',acquiredSpecies:'Gible'});
    Object.assign(st.teambuilder.buildsByPlayerId.a[0].slots[0],{moves:['Tackle'],ability:'Sand Veil',selectedBattleSpecies:'Gible'});
  }
  require('../team-rule-context').syncOwnershipLists(st);
  return chosen;
}
function immediate(id,quick=true){
  const g=id===badge?dragons(quick):routeCopy(false,quick);
  if(quick)roles.replace(g.state,'b',id,false,'casting:current');
  return g;
}
module.exports={actor,immediate,badge,calling,gymId};
