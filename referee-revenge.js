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
 const protection=require('./universal-defense').resolve(state,{
  threats:bound.pokemonIds.map(pokemonId=>({pokemonId,trainerId:owner.id})),insuranceEligible:true,
  effect:{effectType:'revenge',sourceEffectId:event.id,sourcePlayerId:event.actorPlayerId},
  choices:{insurance:event.payload.insuranceChoices,guardian:event.payload.guardianChoices},
  options:{...options,deferSubstitute:options.previewReleases}
 });
 if(protection.pending)return {result:protection.kind+'Choice',[protection.kind+'Choice']:protection.pending,statusIds:[]};
 const affected=protection.remaining.map(row=>row.pokemonId);
 const backup=options.previewReleases?{saved:[]}:require('./perk-backup-save').plan(state,affected,options.backupSaveChoices);
 if(backup.pending)return {result:'backupSaveChoice',pending:backup.pending,statusIds:[]};
 const released=[],destroyed=[];
 for(const id of bound.pokemonIds){
  if(protection.excludedRosterInstanceIds.includes(id))continue;
  const pokemon=state.pokemonRecords.find(p=>p.id===id);
  if(backup.saved.includes(id))require('./perk-backup-save').archive(state,pokemon,event.id,options.now);
  else{
   Object.assign(pokemon,{status:'Released',rosterType:'Released',releasedAt:options.now,releasedSeries:state.series,releasedGym:Number(state.gym),releasedByEffectId:event.id,releaseReason:'Revenge'});
   for(const player of state.players)if(Array.isArray(player.pokemonIds))player.pokemonIds=player.pokemonIds.filter(value=>value!==id);
   released.push(id);
  }
  for(const resource of resources.filter(r=>r.pokemonId===id)){
   const index=owner.inventory.findIndex(r=>r.id===resource.id);if(index<0)continue;
   owner.inventory.splice(index,1);destroyed.push(resource.id);
   for(const record of state.pokemonRecords)if(record.heldItemInventoryId===resource.id){record.heldItem='';record.heldItemInventoryId='';}
   for(const builds of Object.values(state.teambuilder?.buildsByPlayerId||{}))for(const build of builds)for(const slot of build.slots||[])if(slot.itemInventoryItemId===resource.id){slot.item='';slot.itemInventoryItemId='';}
  }
 }
 if(backup.saved.length)require('./team-rule-context').syncOwnershipLists(state,owner.id);
 const summary=affected.length?`Revenge released ${released.length} Pokémon and destroyed ${destroyed.length} held Items.`:'Protection prevented Revenge’s releases.';
 return {result:affected.length?'resolved':'negated',reason:summary+(backup.saved.length?' Backup Save moved '+state.pokemonRecords.find(p=>p.id===backup.saved[0]).name+' into Legacy History.':''),
   statusIds:[...(protection.consumedStatusIds||[]),...protection.policyIds],protectedInventoryIds:destroyed,
   resultData:{affectedRosterInstanceIds:affected,releasedPokemonIds:released,destroyedInventoryIds:destroyed,...(backup.saved.length?{backupSavedPokemonIds:backup.saved}:{})}};
}
module.exports={resolve};
