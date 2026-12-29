'use strict';
function fixture(g=require('./class-d-payout-fixture').fixture()){
  const s=g.state;
  s.phase=s.currentPhase='action';
  s.phaseState={'Kanto:G3':{currentPhase:'action',flowState:'action'}};
  s.battleTeams={};s.battleSchedules={};s.battleRecords=[];
  s.players.forEach((p,i)=>{
    p.trainerClass=s.classStateByPlayerId[p.id].className=['Juggler','Actor','Sage'][i];
    p.siteUserId||=['alice','bob','carol'][i];
    p.balance=10000;
    p.inventory=[];
  });
  if(!g.members?.length)g.members=[{userId:'host',role:'owner'},...s.players.map(p=>({userId:p.siteUserId,role:'player'}))];
  s.rosterAcquisitions=s.pokemonRecords.filter(p=>p.id!=='n-3').map(p=>({
    playerId:p.trainerId,pokemonId:p.id,series:s.series,gym:s.gym,phase:'action',rewardKeys:[]
  }));
  require('../provisional-declaration-runtime').actionGymState(s,{create:true}).turnOrderPlayerIds=s.players.map(p=>p.id);
  return g;
}
function declare(g,ability){
  return require('../player-team-commands').execute(g,g.state.players[0].siteUserId,
    {command:'juggle',ability,playerId:'ninja',pokemonIds:['a-1','t-1'],requestId:'original-'+ability,expectedVersion:g.version},new Date().toISOString());
}
function resolve(g){
  const e=g.state.interactionEvents.at(-1),passed=require('./referee-response-fixture').passAll(g,e.id);
  return require('../referee-resolution-command').apply(passed,{activityId:e.id,playerId:e.actorPlayerId,
    promptId:'event:'+e.id,expectedVersion:passed.version,requestId:'resolve-'+e.id},new Date().toISOString());
}
module.exports={fixture,declare,resolve};
