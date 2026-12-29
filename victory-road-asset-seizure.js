'use strict';
const {randomUUID}=require('node:crypto');
const effects=require('./token-control-effects');
const sliceId='asset-seizure';
const supported=roll=>roll?.gateId==='control'&&roll.sliceId===sliceId;
function eligible(resource){
  return Boolean(resource?.id)&&!resource.consumed&&!['destroyed','consumed','removed'].includes(resource.status)
    &&!resource.inventoryCategoryContainer&&require('./graveyard-token-command').value(resource)>0;
}
function candidates(state,playerId){
  if(!state.players?.some(p=>p.id===playerId))throw Error('The reward recipient is unavailable.');
  const counts=new Map();for(const p of state.players)for(const r of p.inventory||[])counts.set(r.id,(counts.get(r.id)||0)+1);
  return state.players.filter(p=>p.id!==playerId&&!effects.opposingPlayerEffectReason(state,playerId,p.id))
    .flatMap(p=>(p.inventory||[]).filter(r=>eligible(r)&&counts.get(r.id)===1&&!require('./class-cold-storage-protection').blocks(state,r,'tokenDestroy'))
      .map(r=>({playerId:p.id,trainerName:p.name||'Trainer',resourceId:r.id,name:r.name,type:'TOKEN'})));
}
function choices(state,playerId,selected){
  const legal=candidates(state,playerId);
  if(!Array.isArray(selected)||selected.some(c=>!c||Object.keys(c).length!==2
    ||!legal.some(r=>r.playerId===c.playerId&&r.resourceId===c.resourceId))
    ||new Set(selected.map(c=>c.resourceId)).size!==selected.length
    ||state.players.filter(p=>p.id!==playerId).some(p=>selected.filter(c=>c.playerId===p.id).length!==Math.min(2,legal.filter(r=>r.playerId===p.id).length)))
    throw Error('Choose two available Tokens from each rival, or all available if fewer remain.');
  return selected.map(({playerId,resourceId})=>({playerId,resourceId}));
}
function apply(game,roll,selected,now,{confirmed=false,excludedPlayerIds=[],presenceChoices={},guardianChoices={},sourceId=roll.id}={}){
  if(!supported(roll)||!roll.sliceAcceptedAt)throw Error('Accept Asset Seizure first.');
  if(!confirmed)choices(game.state,roll.playerId,selected);
  const legal=candidates(game.state,roll.playerId);
  const targets=selected.filter(c=>!excludedPlayerIds.includes(c.playerId)&&legal.some(r=>r.playerId===c.playerId&&r.resourceId===c.resourceId));
  const owners=new Set(targets.map(c=>c.playerId));
  const state={...game.state,players:game.state.players.map(p=>owners.has(p.id)?{...p,inventory:structuredClone(p.inventory)}:p),
    lingeringStatuses:structuredClone(game.state.lingeringStatuses||[]),effectOperations:[...(game.state.effectOperations||[])]};
  if(state.classStateByPlayerId)state.classStateByPlayerId=structuredClone(state.classStateByPlayerId);
  const options={series:state.series,gym:state.gym,seriesOrder:state.seriesOrder||[state.series],now};
  const protectedOwners=new Set();
  for(const id of owners)if(effects.playerHasStickyHold(state,id)||effects.playerHasActiveSafeguard(state,id,'tokenDestroy',options)
    ||require('./universal-defense').protectTrainer(state,id,sourceId,now,guardianChoices))protectedOwners.add(id);
  try{for(const id of require('./effect-protection-runtime').protectReward(state,'asset-seizure',[...owners].filter(id=>!protectedOwners.has(id)),presenceChoices))protectedOwners.add(id);}
  catch(error){if(error.presencePending)return {pending:error.presencePending,kind:'presence'};throw error;}
  const destroyedResourceIds=[],affectedPlayerIds=new Set();
  for(const target of targets){
    if(protectedOwners.has(target.playerId))continue;
    const player=state.players.find(p=>p.id===target.playerId),index=player.inventory.findIndex(r=>r.id===target.resourceId);
    const originalIndex=game.state.players.find(p=>p.id===player.id).inventory.findIndex(r=>r.id===target.resourceId);
    const [resource]=player.inventory.splice(index,1);
    state.effectOperations.push({id:randomUUID(),operationType:'destroyInventoryResource',status:'resolved',
      sourceEffectId:sourceId,sourceActivationId:sourceId,sourceTokenName:'Asset Seizure',sourcePlayerId:roll.playerId,
      targetPlayerId:player.id,targetObjectId:resource.id,targetObjectName:resource.name,objectCategory:'Token',
      previousOwnerPlayerId:player.id,previousLocation:'inventory',newLocation:'destroyed',targetSnapshot:resource,
      undoData:{restoreOwnerPlayerId:player.id,restoreLocation:'inventory',inventoryIndex:originalIndex},createdAt:now});
    destroyedResourceIds.push(resource.id);affectedPlayerIds.add(player.id);
  }
  return {state,patch:{assetSeizure:{destroyedResourceIds,affectedPlayerIds:[...affectedPlayerIds]},before:[],after:[],beforeStatuses:[],afterStatuses:[]}};
}
module.exports={sliceId,supported,candidates,choices,apply};
