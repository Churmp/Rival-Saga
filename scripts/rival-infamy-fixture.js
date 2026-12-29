'use strict';
module.exports=function rival(game,id='a'){
  const s=game.state;
  Object.assign(s.players.find(p=>p.id===id),{trainerClass:'Rival',trainerClassInstanceId:'rival-'+id});
  (s.classStateByPlayerId||={})[id]={className:'Rival',instanceId:'rival-'+id};
  return game;
};
