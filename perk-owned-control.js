'use strict';
const {randomUUID}=require('node:crypto');
const declaration=require('./perk-referee-declaration');
const effects=require('./token-control-effects');
const perks=require('./perk-runtime');
const timing=require('./provisional-declaration-runtime');
const definitions={
  'roid-rage':{title:'Roid Rage',tokenId:'rage-candy-bar'},
  'substitute-doll':{title:'Substitute Doll',tokenId:'substitute'}
};
const supported=id=>Object.hasOwn(definitions,id);
const isRoot=e=>e?.sourceType==='perk-activation'&&supported(e.payload?.perkId);
function remaining(game,playerId,perkId){
  const s=game.state;
  const order=s.seriesOrder?.length?s.seriesOrder:['Kanto','Johto','Hoenn','Sinnoh','Unova','Kalos','Alola','Galar','Paldea'];
  let wait=0;
  for(const row of Object.values(game.ownedControlDeclarations||{})){
    if(row.playerId!==playerId||row.perkId!==perkId)continue;
    const elapsed=effects.gymDistance(row.series,row.gym,s.series,s.gym,order);
    if(elapsed>=0)wait=Math.max(wait,2-elapsed);
  }
  return wait;
}
function recipients(s,id){
  return (s.pokemonRecords||[]).filter(m=>m.trainerId===id&&effects.activeRosterEligibility(s,m).ok);
}
function view(game,controlled){
  const s=game.state;
  return controlled.flatMap(playerId=>Object.keys(definitions).flatMap(perkId=>{
    if(!perks.has(s,playerId,perkId))return [];
    const wait=remaining(game,playerId,perkId);
    const open=!wait&&timing.ordinaryControlTimingStatus(s,{playerId,serverLockedTeams:game.serverLockedTeams,
      isBlocking:require('./interaction-situation-lifecycle').isBlocking}).open;
    return [{perkId,playerId,title:definitions[perkId].title,wait,open,
      targets:open?recipients(s,playerId).map(p=>p.id):[]}];
  }));
}
function open(game,{playerId,perkId,targetPokemonId},now){
  const s=game.state;
  if(!supported(perkId)||!perks.has(s,playerId,perkId)||remaining(game,playerId,perkId))
    throw Error('This Perk is unavailable.');
  declaration.requireOrdinaryWindow(game,playerId);
  const targets=recipients(s,playerId).filter(m=>m.id===targetPokemonId);
  if(targets.length!==1)throw Error('Choose one Pokémon on your Active Roster.');
  const activityId=perkId+':'+randomUUID();
  const source={activityId,playerId,perkId,targetPokemonId,series:s.series,gym:Number(s.gym)};
  (game.ownedControlDeclarations||={})[activityId]=source;
  const {title,tokenId}=definitions[perkId];
  declaration.publish(game,source,targets[0],{title,tokenName:title,tokenId,logType:'owned-control-perk',
    undoType:'undoOwnedControlDeclaration',payload:{perkId}},now);
}
function verify(game,event){
  const origin=require('./referee-teleport').consumptionEventId(game,event);
  const row=game.ownedControlDeclarations?.[origin],p=event.payload;
  if(!isRoot(event)||!row||row.perkId!==p.perkId||row.playerId!==event.actorPlayerId||
    p.tokenId!==definitions[row.perkId].tokenId||p.targetPlayerId!==row.playerId||event.targetPlayerId!==row.playerId)
    throw Error('Restore the original Perk declaration.');
  let target=row.targetPokemonId;
  for(const response of event.responses||[]){
    const change=require('./class-rookie-response').confirmedReplacement(game,event,response);
    if(change?.originalId===target)target=change.replacementId;
  }
  if(target!==p.targetPokemonId)throw Error('Restore the verified Perk recipient.');
  return row;
}
function resolveDoll(s,event,snatch,now){
  const owner=snatch?.responderPlayerId||event.actorPlayerId;
  const target=recipients(s,owner).find(p=>p.id===(snatch?.targetPokemonId||event.payload.targetPokemonId));
  if(!target)return {result:'noEffect',reason:'The Doll recipient is no longer available.',statusIds:[]};
  const id='referee-status:doll:'+event.id;
  const status={id,type:'substitute-doll',name:'Substitute Doll',status:'active',sourceType:'perk',serverManaged:true,
    series:s.series,gym:Number(s.gym),sourceEffectId:event.id,actorPlayerId:event.actorPlayerId,
    targetPlayerId:owner,targetPokemonId:target.id,targetPokemonName:target.name,applicationScope:'rosterInstance',
    affectedRosterInstanceIds:[target.id],createdAt:now,payload:{expiresAtGymEnd:true}};
  (s.lingeringStatuses||=[]).push(status);
  return {result:'resolved',reason:'Substitute Doll protects '+target.name+' for this Gym.',statusIds:[id]};
}
function reason(game,d){
  const e=game.state.interactionEvents?.find(row=>row.id===d.activityId);
  if(e?.status!=='open'||e.responses?.length)return 'Undo later Referee decisions first.';
  try{verify(game,e);}catch(error){return error.message;}
  return '';
}
function reverse(game,d){
  const why=reason(game,d);if(why)throw Error(why);
  declaration.remove(game,d.activityId);
  delete game.ownedControlDeclarations[d.activityId];
}
module.exports={isRoot,open,view,verify,remaining,reason,reverse,recipients,resolveDoll};
