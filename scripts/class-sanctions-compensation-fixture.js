'use strict';
function fixture(secondary=false){
  const game=require('./temporary-presence-fixture')('sanctions-office');
  const s=game.state,p=s.players[1];
  p.trainerClass=secondary?'Sage':'Rich Kid';p.trainerClassInstanceId='rich';p.balance=2000;p.perks=[];
  s.classStateByPlayerId.b={className:p.trainerClass,instanceId:'rich',obtainedSeries:'Kanto',obtainedGym:1,obtainedPhase:'start',obtainedAt:'before',lifetimeGyms:9,premiumSelectionCharges:0};
  if(secondary)require('./double-major-test-fixture')(s,'b','Rich Kid');
  s.pokemonRecords.push({id:'rival-two',name:'Machop',trainerId:'b',status:'Active',rosterType:'Active'},
    {id:'rival-copy',name:'Abra',trainerId:'b',status:'Active',rosterType:'Active'});
  return game;
}
function command(game,sanction='restrain'){
  return {command:'visit',playerId:'a',grantId:'grant',sanction,targetIds:sanction==='restrain'?['rival','rival-two']:['rival'],requestId:'sanction',expectedVersion:game.version};
}
module.exports={fixture,command};
