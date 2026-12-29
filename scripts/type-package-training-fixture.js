'use strict';
module.exports=function fixture(breeder=false) {
  const g=require('./class-elemental-fixture')('Bug Catcher',0);
  const s=g.state;
  s.phase=s.currentPhase='action';s.phaseState['Kanto:G3']={currentPhase:'action',flowState:'action'};
  s.players[0].balance=30000;
  delete s.teambuilder;
  s.pokemonRecords=['Caterpie','Shedinja','Diglett','Nincada','Sandshrew','Pikachu'].map((name,i)=>({
    id:'p'+i,name,currentSpecies:name,trainerId:'a',status:'Active',rosterType:'Active'
  }));
  if(breeder) {
    s.players.push({id:'b',name:'Breeder',siteUserId:'bob',trainerClass:'Breeder',trainerClassInstanceId:'breeder',inventory:[]});
    s.classStateByPlayerId.b={instanceId:'breeder',className:'Breeder'};
    g.members.push({userId:'bob',role:'player'});
  }
  require('../team-rule-context').syncOwnershipLists(s,'a');
  return g;
}
