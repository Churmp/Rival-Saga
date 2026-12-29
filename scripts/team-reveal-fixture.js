'use strict';
const gymId='Kanto:G1',now='2026-12-27T18:00:00Z';
function fixture(){
  const players=['a','b'].map(id=>({id,siteUserId:id,name:id==='a'?'Alex':'Blair',balance:5000,badgePoints:0,inventory:[],
    perks:id==='a'?['Minor Inconvenience','Threat Assessment']:[]}));
  const pokemonRecords=players.flatMap(({id})=>[1,2].map(n=>({id:id+n,trainerId:id,name:'Gible',currentSpecies:'Gible',status:'Active',rosterType:'Active'})));
  const buildsByPlayerId=Object.fromEntries(players.map(({id})=>[id,[{playerId:id,id:'draft-'+id,series:'Kanto',gym:1,slots:[1,2].map(n=>({
    pokemonRecordId:id+n,selectedBattleSpecies:'Gible',moves:[n===1?'Tackle':'Sand Attack'],nature:'Jolly',ability:'Sand Veil',evs:{atk:8},ivs:{spe:0}
  }))}]]));
  return {id:'team-reveal',version:1,members:[{userId:'host',role:'owner'}],state:{series:'Kanto',gym:1,currentPhase:'battle',
    phaseState:{[gymId]:{currentPhase:'battle',flowState:'teamBuild',battlePhase:{substep:'teamPreparation'}}},
    players,pokemonRecords,log:[],interactionEvents:[],transactions:[],lingeringStatuses:[],
    teambuilder:{activeBuildByPlayerId:{a:'draft-a',b:'draft-b'},buildsByPlayerId}}};
}
module.exports={fixture,gymId,now};
