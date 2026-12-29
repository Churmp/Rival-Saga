'use strict';

const effects = require('./token-control-effects');
const sliceId = 'incinerate';
const supported = roll => roll?.gateId === 'control' && roll.sliceId === sliceId;

// Keep the source's two-per-rival rule separate from ordinary Incinerate.
// Candidates carry exact inventory identities internally; UI labels use names.
function candidates(state, playerId) {
  if (!(state.players || []).some(player => player.id === playerId)) throw Error('The reward recipient is unavailable.');
  return state.players.filter(player => player.id !== playerId
    && !effects.opposingPlayerEffectReason(state, playerId, player.id)).flatMap(player =>
    effects.incinerateEligibleResources(player).filter(resource =>
      state.players.flatMap(owner => owner.inventory || []).filter(other => other.id === resource.id).length === 1)
      .map(resource => ({playerId:player.id,trainerName:player.name || 'Trainer',resourceId:resource.id,
        name:resource.name || resource.moveName || 'Resource',type:resource.type})));
}

function choices(state, playerId, selected) {
  const legal = candidates(state, playerId);
  if (!Array.isArray(selected) || selected.some(choice => !choice
    || Object.keys(choice).length !== 2 || typeof choice.playerId !== 'string' || typeof choice.resourceId !== 'string'
    || !legal.some(resource => resource.playerId === choice.playerId && resource.resourceId === choice.resourceId))) {
    throw Error('Choose eligible Items or TMs from your rivals.');
  }
  const validation = effects.validateIncinerateSelections(state, playerId, selected, {perRival:2});
  if (!validation.ok) throw Error(validation.reason);
  return validation.selections.map(({playerId,resourceId}) => ({playerId,resourceId}));
}

function apply(game, roll, selected, now, {confirmed=false,excludedPlayerIds=[],presenceChoices={},guardianChoices={},sourceId=roll.id}={}) {
  if (!supported(roll) || !roll.sliceAcceptedAt) throw Error('Accept Incinerate first.');
  if (!confirmed) choices(game.state,roll.playerId,selected);
  const legal=candidates(game.state,roll.playerId);
  const targets=selected.filter(c=>!excludedPlayerIds.includes(c.playerId)
    && legal.some(r=>r.playerId===c.playerId&&r.resourceId===c.resourceId));
  const owners=new Set(targets.map(c=>c.playerId));
  const state={...game.state,players:game.state.players.map(p=>owners.has(p.id)?{...p,inventory:structuredClone(p.inventory)}:p),
    lingeringStatuses:structuredClone(game.state.lingeringStatuses||[]),effectOperations:[...(game.state.effectOperations||[])]};
  if(state.classStateByPlayerId)state.classStateByPlayerId=structuredClone(state.classStateByPlayerId);
  const plans=targets.map(c=>{const player=state.players.find(p=>p.id===c.playerId),index=player.inventory.findIndex(r=>r.id===c.resourceId);
    return {player,index,resource:structuredClone(player.inventory[index])};});
  const options={series:state.series,gym:state.gym,seriesOrder:state.seriesOrder||[state.series],now,guardianExcludedPlayerIds:[]};
  for(const playerId of owners){
    if(effects.playerHasActiveSafeguard(state,playerId,'itemDestroy',options)
      ||effects.playerHasActiveSafeguard(state,playerId,'tmDestroy',options))continue;
    if(require('./universal-defense').protectTrainer(state,playerId,sourceId,now,guardianChoices))options.guardianExcludedPlayerIds.push(playerId);
  }
  const safeguardOwners=new Set(plans.filter(plan=>effects.playerHasActiveSafeguard(state,plan.player.id,
    effects.inventoryResourceCategory(plan.resource)==='TM'?'tmDestroy':'itemDestroy',options)).map(plan=>plan.player.id));
  let presenceOwners;
  try{presenceOwners=require('./effect-protection-runtime').protectReward(state,'incinerate',[...owners].filter(id=>!safeguardOwners.has(id)&&!options.guardianExcludedPlayerIds.includes(id)),presenceChoices);}
  catch(error){if(error.presencePending)return {pending:error.presencePending,kind:'presence'};throw error;}
  const remainingPlans=plans.filter(plan=>!presenceOwners.includes(plan.player.id));
  const result=effects.resolveIncineratePlans(state,{actorPlayerId:roll.playerId,sourceEffectId:sourceId,sourceTokenName:'Incinerate'},
    {actor:state.players.find(p=>p.id===roll.playerId),plans:remainingPlans,skippedPlayerIds:presenceOwners,selections:targets},options);
  if(result.result==='systemFailure')throw Error(result.reason);
  return {state,patch:{incinerate:{destroyedResourceIds:result.destroyedResourceIds,affectedPlayerIds:result.affectedPlayerIds},
    before:[],after:[],beforeStatuses:[],afterStatuses:[]}};
}

module.exports = {sliceId,supported,candidates,choices,apply};
