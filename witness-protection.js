'use strict';
const {isDeepStrictEqual:equal}=require('node:util');
const effects=require('./token-control-effects');
const type='victory-road-witness-protection';

function active(state,playerId){return effects.witnessProtectionStatuses(state,playerId);}

// The source must classify the effect and its actual target. Owning a targeted
// Pokemon does not turn a Pokemon-specific effect into a player-targeted one.
function reason(state,{actorPlayerId,targetPlayerId,negative=false,targetScope}={}){
  if(!negative||targetScope!=='singlePlayer'||!actorPlayerId||actorPlayerId===targetPlayerId)return '';
  return active(state,targetPlayerId).length?'Witness Protection prevents negative effects targeting this Trainer.':'';
}

function apply(state,roll,now){
  const effect={id:`vr-witness:${roll.id}`,type,status:'active',targetPlayerId:roll.playerId,actorPlayerId:roll.playerId,sourceEffectId:roll.id,sourceType:'victory-road',series:state.series,gym:state.gym,durationGyms:3,persistsAcrossSeries:true,createdAt:now,payload:{startsAfterGyms:1}};
  if((state.lingeringStatuses||[]).some(status=>status.id===effect.id))throw Error('Witness Protection has already been awarded.');
  return {effect,state:{...state,lingeringStatuses:[...(state.lingeringStatuses||[]),effect]}};
}

function snapshotConflict(game,next){
  const view=state=>(state.lingeringStatuses||[]).filter(status=>status.type===type);
  return equal(view(game.state),view(next))?'':'Witness Protection requires authoritative commands.';
}

module.exports={active,reason,apply,snapshotConflict};
