'use strict';
const effects=require('./token-control-effects');
function resolve(game,event,options){
 const state=game.state,ready=require('./revenge-authority').context(game,event);
 if(!ready.ok)return {result:game.revengeSources?.[event.payload.teleportOriginalEventId||event.id]?'noEffect':'systemFailure',reason:ready.reason,statusIds:[]};
 const bound=ready.bound,owner=state.players.find(p=>p.id===bound.offenderPlayerId);
 const resources=[];
 for(const equipment of bound.equipment){
  if(!equipment.itemName||!equipment.inventoryItemId)continue; // Includes virtual forced held Items.
  const rows=state.players.flatMap(p=>(p.inventory||[]).filter(r=>r.id===equipment.inventoryItemId).map(item=>({owner:p,item})));
  if(rows.length>1)return {result:'systemFailure',reason:'The held Item identity is ambiguous.',statusIds:[]};
  if(!rows.length||rows[0].owner.id!==owner.id)continue;
  const item=rows[0].item;
  if(effects.inventoryResourceCategory(item)!=='Item'||effects.inventoryResourceName(item).toLowerCase()!==equipment.itemName.toLowerCase())return {result:'systemFailure',reason:'The held Item record changed identity.',statusIds:[]};
  if(!effects.isMasterBallResource(item)&&!effects.playerHasActiveSafeguard(state,owner.id,'itemDestroy',options))resources.push({pokemonId:equipment.pokemonId,id:item.id});
 }
 const protection=effects.interceptEffectWithSubstitute(state,{effectType:'revenge',applicationScope:'selectedRosterInstances',selectedRosterInstanceIds:bound.pokemonIds,sourceEffectId:event.id,sourcePlayerId:event.actorPlayerId},options);
 const insured=require('./insurance-policy').prevent(state,{actorPlayerId:event.actorPlayerId,pokemonIds:bound.pokemonIds.filter(id=>!protection.excludedRosterInstanceIds.includes(id)),sourceId:event.id,choices:event.payload.insuranceChoices,now:options.now});
 if(insured.pending)return {result:'insuranceChoice',insuranceChoice:insured.pending,statusIds:[]};
 protection.excludedRosterInstanceIds.push(...insured.protectedIds);
 const guardian=require('./guardian-angel').prevent(state,{actorPlayerId:event.actorPlayerId,pokemonIds:bound.pokemonIds.filter(id=>!protection.excludedRosterInstanceIds.includes(id)),sourceId:event.id,choices:event.payload.guardianChoices,now:options.now});
 if(guardian.pending)return {result:'guardianChoice',guardianChoice:guardian.pending,statusIds:[]};
 protection.excludedRosterInstanceIds.push(...guardian.protectedIds);
 const released=[],destroyed=[];
 for(const id of bound.pokemonIds){
  if(protection.excludedRosterInstanceIds.includes(id))continue;
  const pokemon=state.pokemonRecords.find(p=>p.id===id);
  Object.assign(pokemon,{status:'Released',rosterType:'Released',releasedAt:options.now,releasedSeries:state.series,releasedGym:Number(state.gym),releasedByEffectId:event.id,releaseReason:'Revenge'});
  for(const player of state.players)if(Array.isArray(player.pokemonIds))player.pokemonIds=player.pokemonIds.filter(value=>value!==id);
  released.push(id);
  for(const resource of resources.filter(r=>r.pokemonId===id)){
   const index=owner.inventory.findIndex(r=>r.id===resource.id);if(index<0)continue;
   owner.inventory.splice(index,1);destroyed.push(resource.id);
   for(const record of state.pokemonRecords)if(record.heldItemInventoryId===resource.id){record.heldItem='';record.heldItemInventoryId='';}
   for(const builds of Object.values(state.teambuilder?.buildsByPlayerId||{}))for(const build of builds)for(const slot of build.slots||[])if(slot.itemInventoryItemId===resource.id){slot.item='';slot.itemInventoryItemId='';}
  }
 }
 return {result:released.length?'resolved':'negated',reason:released.length?`Revenge released ${released.length} Pokémon and destroyed ${destroyed.length} held Items.`:'Protection prevented Revenge’s releases.',statusIds:[...(protection.consumedStatusIds||[]),...insured.policyIds,...guardian.policyIds],protectedInventoryIds:destroyed,resultData:{releasedPokemonIds:released,destroyedInventoryIds:destroyed}};
}
module.exports={resolve};
