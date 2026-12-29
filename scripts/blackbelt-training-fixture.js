'use strict';
function fixture(){
  const g=require('./metamorphosis-fixture').fixture();
  g.version=1;g.members=[{userId:'host',role:'owner'},{userId:'owner',role:'player'}];
  Object.assign(g.state.players[0],{siteUserId:'owner',trainerClass:'Blackbelt',trainerClassInstanceId:'blackbelt'});
  g.state.players.forEach(p=>{p.inventory=[];p.balance=5000;});
  g.state.classStateByPlayerId={a:{className:'Blackbelt',instanceId:'blackbelt'}};
  g.state.seriesOrder=['Kanto','Johto'];g.state.currentPhase='battle-results';g.state.interactionEvents=[];g.state.log=[];
  g.state.battleTeams={'Kanto:G3':{a:{locked:true,lockedSlots:[{pokemonRecordId:'bug'},{pokemonRecordId:'ground'}]}}};
  return g;
}
module.exports={fixture};
