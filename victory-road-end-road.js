'use strict';
const effects=require('./token-control-effects');
const sliceId='end-of-the-road',supported=r=>r?.gateId==='roster'&&r.sliceId===sliceId;
function candidates(state,playerId){
  if(effects.ceasefireReason(state,'forced-release'))return [];
  return (state.pokemonRecords||[]).filter(p=>p.trainerId!==playerId&&p.status==='Active'&&p.rosterType==='Active'&&!p.rental&&!p.reserved&&!p.breederStatus?.status&&!p.dragonDenStatus?.status&&!p.silphCoStatus?.status
    &&state.players.filter(t=>t.id===p.trainerId).length===1&&state.pokemonRecords.filter(t=>t.id===p.id).length===1)
    .map(p=>({pokemonId:p.id,name:p.currentSpecies||p.name,trainerId:p.trainerId,trainerName:state.players.find(t=>t.id===p.trainerId).name}));
}
function choices(state,playerId,selected){
  const legal=candidates(state,playerId),owners=[...new Set(legal.map(p=>p.trainerId))];
  if(!Array.isArray(selected)||selected.length!==owners.length||selected.some(c=>Object.keys(c||{}).join()!=='pokemonId'||!legal.some(p=>p.pokemonId===c.pokemonId))
    ||new Set(selected.map(c=>legal.find(p=>p.pokemonId===c.pokemonId).trainerId)).size!==owners.length)throw Error('Choose one available Pokémon from each rival.');
  return selected.map(c=>({pokemonId:c.pokemonId}));
}
function apply(game,roll,selected,now,{confirmed=false,excludedPokemonIds=[],sourceId=roll.id}={}){
  if(!supported(roll)||!roll.sliceAcceptedAt)throw Error('Accept End of the Road first.');
  if(!confirmed)choices(game.state,roll.playerId,selected);
  const original=game.state,state={...original};
  for(const field of ['players','pokemonRecords','lingeringStatuses','teambuilder','battleTeams'])if(original[field]!==undefined)state[field]=structuredClone(original[field]);
  state.pokemonLog=[...(original.pokemonLog||[])];state.effectOperations=[...(original.effectOperations||[])];
  const legal=new Set(candidates(state,roll.playerId).map(p=>p.pokemonId)),released=[];
  const options={series:state.series,gym:state.gym,phase:require('./provisional-declaration-runtime').phaseFor(state),seriesOrder:state.seriesOrder,now};
  for(const id of new Set(selected.map(c=>c.pokemonId))){
    if(!legal.has(id)||excludedPokemonIds.includes(id))continue;
    const p=state.pokemonRecords.find(p=>p.id===id);
    const block=effects.interceptEffectWithSubstitute(state,{effectType:'forced-release',sourceEffectId:sourceId,sourcePlayerId:roll.playerId,actorPlayerId:roll.playerId,applicationScope:'rosterInstance',selectedTargetType:'pokemon',targetPokemonId:id,selectedRosterInstanceIds:[id],targetPlayerId:p.trainerId},options);
    if(block.excludedRosterInstanceIds.includes(id))continue;
    if(require('./insurance-policy').prevent(state,{actorPlayerId:roll.playerId,pokemonIds:[id],sourceId,now}).protectedIds.length)continue;
    if(require('./guardian-angel').prevent(state,{actorPlayerId:roll.playerId,pokemonIds:[id],sourceId,now}).protectedIds.length)continue;
    require('./temporary-action-transfers').clearDraftReferences(state,p);
    effects.releaseExactRosterInstance(state,id,{sourceEffectId:sourceId,reason:'End of the Road',releasedAt:now});
    const entry={id:require('node:crypto').randomUUID(),pokemonId:id,pokemonName:p.name,trainerId:p.trainerId,action:'End of the Road',series:state.series,gym:Number(state.gym),timestamp:now,sourceEffectId:sourceId};
    (p.log||=[]).push(entry);state.pokemonLog.push(entry);
    state.effectOperations.push({id:require('node:crypto').randomUUID(),sourceEffectId:sourceId,operationType:'releasePokemon',targetObjectId:id,targetPlayerId:p.trainerId});
    require('./team-rule-context').syncOwnershipLists(state,p.trainerId);released.push(id);
  }
  return {state,summary:released.length+' Pokémon released. Normal restoration remains available.',patch:{before:[],after:[],beforeStatuses:[],afterStatuses:[],endRoad:{releasedPokemonIds:released}}};
}
module.exports={sliceId,supported,candidates,choices,apply};
