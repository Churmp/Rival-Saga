'use strict';
const effects=require('./token-control-effects');
const sliceId='no-escape';
const supported=roll=>roll?.gateId==='control'&&roll.sliceId===sliceId;

// A future-Battle obligation is not an Arena Trap activation in the current Gym.
// Selection binds exact identity and original owner; future legality is checked
// by the obligation's lifecycle, without substituting a different Pokémon.
function candidates(state,playerId){
  if(!state.players?.some(p=>p.id===playerId))throw Error('The reward recipient is unavailable.');
  return (state.pokemonRecords||[]).filter(p=>p.trainerId!==playerId&&p.status==='Active'&&p.rosterType==='Active'
    &&state.players.filter(owner=>owner.id===p.trainerId).length===1
    &&state.pokemonRecords.filter(other=>other.id===p.id).length===1
    &&!p.rental&&!p.temporary&&!p.isTemporary&&!p.temporaryActive&&!p.temporaryGrantId&&!p.temporarySourceId
    &&!p.breederStatus?.status&&!p.dragonDenStatus?.status&&!p.silphCoStatus?.status
    &&!effects.ceasefirePokemonReason(state,'arena-trap',playerId,[p.id])
    &&!effects.opposingTeamLockReason(state,p.trainerId,playerId))
    .map(p=>({pokemonId:p.id,trainerId:p.trainerId,name:p.currentSpecies||p.name,
      trainerName:state.players.find(owner=>owner.id===p.trainerId).name||'Trainer'}));
}
function choices(state,playerId,selected){
  const legal=candidates(state,playerId),owners=[...new Set(legal.map(p=>p.trainerId))];
  if(!Array.isArray(selected)||selected.length!==owners.length
    ||selected.some(c=>!c||Object.keys(c).length!==1||!legal.some(p=>p.pokemonId===c.pokemonId))
    ||owners.some(owner=>selected.filter(c=>legal.find(p=>p.pokemonId===c.pokemonId)?.trainerId===owner).length!==1))
    throw Error('Choose one available Pokémon from each rival.');
  return selected.map(c=>({pokemonId:c.pokemonId,targetPlayerId:legal.find(p=>p.pokemonId===c.pokemonId).trainerId}));
}
function targetStillOwned(state,target){
  const rows=(state.pokemonRecords||[]).filter(p=>p.id===target.pokemonId);
  return rows.length===1&&rows[0].trainerId===target.targetPlayerId&&rows[0].status==='Active'&&rows[0].rosterType==='Active';
}
function apply(game,roll,selected,now,{confirmed=false,excludedPokemonIds=[],sourceId=roll.id,guardianChoices={}}={}){
  if(!roll.sliceAcceptedAt)throw Error('Accept No Escape first.');
  if(!confirmed)selected=choices(game.state,roll.playerId,selected);
  const state={...game.state,lingeringStatuses:structuredClone(game.state.lingeringStatuses||[])};
  const before=structuredClone(state.lingeringStatuses),legal=candidates(state,roll.playerId);
  const options={series:state.series,gym:Number(state.gym),seriesOrder:state.seriesOrder||[state.series],now};
  const targets=selected.filter(t=>targetStillOwned(state,t)&&!excludedPokemonIds.includes(t.pokemonId)&&legal.some(p=>p.pokemonId===t.pokemonId));
  const threatened=[];
  for(const t of targets){
    const result=effects.interceptEffectWithSubstitute(state,{effectType:'arena-trap',sourceEffectId:sourceId,actorPlayerId:roll.playerId,
      sourcePlayerId:roll.playerId,selectedTargetType:'pokemon',applicationScope:'rosterInstance',targetPlayerId:t.targetPlayerId,
      targetPokemonId:t.pokemonId,selectedRosterInstanceIds:[t.pokemonId]},options);
    if(!result.excludedRosterInstanceIds?.includes(t.pokemonId))threatened.push(t);
  }
  const guardian=require('./guardian-angel').prevent(state,{actorPlayerId:roll.playerId,pokemonIds:threatened.map(t=>t.pokemonId),sourceId,choices:guardianChoices,now});
  if(guardian.pending)return {pending:guardian.pending};
  for(const t of threatened.filter(t=>!guardian.protectedIds.includes(t.pokemonId))){
    const p=state.pokemonRecords.find(p=>p.id===t.pokemonId);
    const status=effects.createStatus(state,{id:'vr-no-escape:'+sourceId+':'+p.id,type:'victory-road-no-escape',name:'No Escape',
      sourceType:'victory-road',sourceEffectId:sourceId,actorPlayerId:roll.playerId,targetPlayerId:t.targetPlayerId,targetPokemonId:p.id,
      targetPokemonName:p.currentSpecies||p.name,applicationScope:'rosterInstance',selectedTargetType:'pokemon',affectedEntityType:'pokemon',
      selectedRosterInstanceIds:[p.id],affectedRosterInstanceIds:[p.id],duration:'Next Battle Phase',durationGyms:2,
      payload:{noEscape:true,mustBeBrought:true,startsAfterGyms:1}},options);
    status.persistsAcrossSeries=true;
  }
  const equal=require('node:util').isDeepStrictEqual,ids=state.lingeringStatuses.filter(s=>!equal(before.find(b=>b.id===s.id),s)).map(s=>s.id);
  return {state,patch:{restrictionOrder:{ids,before:before.filter(s=>ids.includes(s.id)),after:structuredClone(state.lingeringStatuses.filter(s=>ids.includes(s.id)))},before:[],after:[],beforeStatuses:[],afterStatuses:[]}};
}
module.exports={sliceId,supported,candidates,choices,targetStillOwned,apply};
