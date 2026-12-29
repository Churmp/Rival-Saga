'use strict';
const {fixture,send,done,settle}=require('./protagonist-performance-fixture');
const {cast}=require('./actor-weather-fixture');
const seasonal='ranger.seasonal',adapt='ranger.natural-adaptation';
const fields=(id,move='')=>({pokemonId:id+'mon',fromSpecies:'Diglett',targetSpecies:'Wiglett',move});
function room(mode='own'){
  const g=fixture('Ranger','action',true),s=g.state;
  s.pokemonRecords=s.players.map(p=>({id:p.id+'mon',trainerId:p.id,name:'Diglett',status:'Active',rosterType:'Active'}));
  for(const p of s.players)require('../team-rule-context').syncOwnershipLists(s,p.id);
  const staged=cast(g,mode==='quick'?adapt:seasonal,'b');
  if(mode==='shield'){
    staged.state.players[0].inventory=[{id:'shield',type:'TOKEN',name:'Immunity',tokenDefinitionId:'immunity'}];
    return staged;
  }
  if(mode==='own'||mode==='service')return staged;
  const root=done(send(staged,'seasonal',fields('a','Memento')));
  return mode==='quick'?settle(root):root;
}
function pass(g){
  const e=g.state.interactionEvents.at(-1),promptId='event:'+e.id;
  return done(require('../referee-pass-command').apply(g,{activityId:e.id,promptId,
    playerId:e.promptPriority[promptId].currentPriorityPlayerId,expectedVersion:g.version,requestId:'pass-'+g.version},'2026-12-26T20:00:00Z'));
}
module.exports={room,pass,fields,seasonal,adapt};
