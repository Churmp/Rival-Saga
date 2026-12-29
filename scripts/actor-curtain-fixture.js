'use strict';
const {room,send,done,settle,reload,gymId,transformation}=require('./actor-silence-fixture');
const roles=require('../class-actor-roles');
const curtain='fairy-tale-girl.curtain-call';
const incomingSet={selectedBattleSpecies:'Gible',ability:'Sand Veil',moves:['Tackle']};
function preview(mode='current',shield=false){
  const g=room('curtain-call'),s=g.state;
  if(mode==='stored')roles.replace(s,'b',transformation,true,'replace');
  if(mode==='paid'){
    roles.replace(s,'b',transformation,false,'replace');
    roles.replace(s,'b',curtain,false,'spotlight',true);
  }
  if(mode==='absent')roles.replace(s,'b',transformation,false,'replace');
  s.phaseState[gymId].battlePhase={substep:'teamPreview',revisionWindows:[]};
  g.serverLockedTeams={[gymId]:['b']};
  s.battleTeams={[gymId]:{b:{locked:true,revisionNumber:1,lockedSlots:[{pokemonRecordId:'p1',
    selectedBattleSpecies:'Gible',assignedBadgePoints:1,revealed:true,setSnapshot:{ability:'Sand Veil',moves:['Tackle']}}]}}};
  s.players[1].inventory.push({id:'shot',type:'TOKEN',name:'Parting Shot',tokenDefinitionId:'parting-shot'});
  for(const id of ['first','second'])s.lingeringStatuses.push({id,type:'curse-silencing',name:'Silencing',isCurse:true,
    targetPokemonId:'p1',applicationScope:'rosterInstance',affectedRosterInstanceIds:['p1'],status:'active',payload:{maxMoves:2}});
  if(shield)require('../token-control-effects').resolveSubstitutePlacement(s,{targetPokemonId:'p3',sourceEffectId:'guard'},
    {series:s.series,gym:s.gym,makeId:()=>'shield'});
  return g;
}
function provisional(mode,shield){
  const g=preview(mode,shield),s=g.state;
  const {interactionEvents,liveTable,tokenConsumptions}=require('./referee-response-fixture').undeclaredFixture().state;
  Object.assign(s,{interactionEvents,liveTable,tokenConsumptions});
  const root=interactionEvents[0],spent=tokenConsumptions[0];
  Object.assign(root,{gym:s.gym,phase:'battle',actorPlayerId:'b',title:'Parting Shot'});
  Object.assign(root.payload,{tokenId:'parting-shot',effectContractId:'parting-shot',tokenName:'Parting Shot',
    declarationStage:'provisional',draftSelections:{targetPokemonIds:['p1','p3']}});
  Object.assign(spent,{playerId:'b',tokenDefinitionId:'parting-shot',tokenName:'Parting Shot',
    inventoryItem:{...s.players[1].inventory.pop(),id:spent.tokenId}});
  g.activity=[reload(root)];
  return g;
}
const choice={activityId:'root',incomingSet,curseId:'second'};
function prepare(g,fields={}){
  const next=done(send(g,'prepare-parting-shot',{...choice,...fields},'b'));
  const e=next.state.interactionEvents[0];
  Object.assign(e.payload,{declarationStage:'confirmed',targetPokemonIds:['p1','p3']});
  next.activity=[reload(e)];
  next.refereeDeclarationReceipts={root:{identity:JSON.stringify([e.id,next.state.tokenConsumptions[0].id,'b'])}};
  return next;
}
module.exports={preview,provisional,choice,prepare,curtain,settle,send,done,reload,gymId,transformation};
