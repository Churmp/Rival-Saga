'use strict';
const now='2026-12-21T07:00:00.000Z',gymId='Kanto:G3';
const role=(s,id,name)=>{
  s.classStateByPlayerId[id].className=s.players.find(p=>p.id===id).trainerClass=name;
};
function add(s,id,owner,name){
  s.pokemonRecords.push({id,trainerId:owner,name,currentSpecies:name,acquiredSpecies:name,rosterType:'Active',status:'Active',level:51,naturalLevel:51,moves:['Tackle']});
}
function fixture(){
  const game=require('./martyrdom-fixture').props({sageTarget:true}),s=game.state;
  role(s,'third','Hex Maniac');role(s,'ninja','Blackbelt');
  s.lingeringStatuses=[];s.activePlayerId='third';
  for(const [i,name] of ['Shedinja','Gastly','Weedle','Onix'].entries())add(s,'donor'+i,'third',name);
  add(s,'bench','ninja','Meganium');
  for(const [i,slot] of s.battleTeams[gymId].aroma.lockedSlots.entries())
    slot.setSnapshot.ability=s.teambuilder.buildsByPlayerId.aroma[0].slots[i].ability='Overgrow';
  return game;
}
function command(g,extra={}){
  return {command:'ability-hex',requestId:'cast',expectedVersion:g.version,playerId:'third',
    materialIds:['donor0','donor1','donor2'],forcedAbility:'Stall',speciesName:'Meganium',...extra};
}
function settle(g,id=g.state.liveTable.currentPendingEventId){
  const ready=require('./referee-response-fixture').passAll(g,id);
  const event=ready.state.interactionEvents.find(e=>e.id===id);
  const input={requestId:'resolve-'+id,activityId:id,playerId:event.actorPlayerId,expectedVersion:ready.version,
    promptId:require('../referee-priority').currentInteractionPromptStep(event).id};
  return require('../referee-resolution-command').apply(ready,input,now);
}
module.exports={fixture,role,add,command,settle,now,gymId};
