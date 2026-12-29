'use strict';
const gymId='Kanto:G3';
function fixture(kind,game=require('./class-d-payout-fixture').fixture()){
  const s=game.state;
  s.phase=s.currentPhase='battle';
  s.phaseState={[gymId]:{currentPhase:'battle',battlePhase:{substep:'teamPreparation',revisionWindows:[],revisionOperations:[]}}};
  s.battleTeams={};s.battleSchedules={};s.battleRecords=[];
  s.pokemonRecords=[];
  s.teambuilder={activeBuildByPlayerId:{},buildsByPlayerId:{}};
  for(const [i,p] of s.players.entries()){
    p.trainerClass=s.classStateByPlayerId[p.id].className=['Actor',kind==='old-friends'?'Veteran':'Snowboarder Skier','Sage'][i];
    p.siteUserId||=['alice','bob','carol'][i];
    p.badgePoints=20;
    const draft=p.id+'-team';
    s.teambuilder.activeBuildByPlayerId[p.id]=draft;
    s.teambuilder.buildsByPlayerId[p.id]=[{id:draft,playerId:p.id,series:s.series,gym:3,slots:[{pokemonRecordId:p.id+'0',moves:[],assignedBadgePoints:0}]}];
    ['Snorunt','Swinub','Spheal','Sneasel','Pikachu'].forEach((name,j)=>s.pokemonRecords.push({
      id:p.id+j,trainerId:p.id,name,currentSpecies:name,acquiredSpecies:name,status:'Active',rosterType:j===4?'Legacy':'Active',level:51,naturalLevel:51
    }));
  }
  if(!game.members?.length)game.members=[{userId:'host',role:'owner'},...s.players.map(p=>({userId:p.siteUserId,role:'player'}))];
  return game;
}
function input(kind,id){
  return {command:kind,playerId:id,gymId,...(kind==='old-friends'?{donorId:id+'4',move:'Thunder Shock',pokemonId:id+'0'}:{pokemonIds:[id+'1',id+'2']})};
}
module.exports={fixture,input};
