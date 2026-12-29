'use strict';
const equal=require('node:util').isDeepStrictEqual;
const type='victory-road-game-master';
const supported=roll=>roll?.gateId==='chaos'&&roll.sliceId==='game-master';
// A reservation belongs to the award Gym's successor. Keeping the origin key
// works at Gym 9 without inventing a Series name before transition.
function reservationReason(game,roll){
  const sameOrigin=r=>r.series===roll.series&&Number(r.gym)===Number(roll.gym);
  const competing=(game.victoryRoad?.rolls||[]).some(r=>r.id!==roll.id&&supported(r)&&r.sliceAcceptedAt&&sameOrigin(r)&&!['cancelled','undone'].includes(r.status));
  const awarded=(game.state.lingeringStatuses||[]).some(s=>s.type===type&&s.sourceEffectId!==roll.id&&sameOrigin(s)&&s.status!=='undone');
  return competing||awarded?'Another Game Master already controls the upcoming Gym.':'';
}
function apply(state,roll,choices,now){
  if(!supported(roll)||!roll.sliceAcceptedAt||choices!==undefined)throw Error('Accept Game Master first; setup choices belong to the next Gym.');
  if(!state.players?.some(p=>p.id===roll.playerId))throw Error('The receiving Trainer is unavailable.');
  const effect={id:'vr-game-master:'+roll.id,type,status:'active',isCurse:false,phase:'action',targetPlayerId:roll.playerId,
    actorPlayerId:roll.playerId,sourceEffectId:roll.id,sourceType:'victory-road',series:state.series,gym:Number(state.gym),
    durationGyms:4,persistsAcrossSeries:true,createdAt:now,
    payload:{startsAfterGyms:1,bonusActions:1,cityAccess:true,setup:{status:'pending'}}};
  if((state.lingeringStatuses||[]).some(s=>s.id===effect.id))throw Error('Game Master has already been awarded.');
  const cityGrants=cityGrantsFor(effect);
  return {effect,cityGrants,state:{...state,lingeringStatuses:[...(state.lingeringStatuses||[]),effect],temporaryActionGrants:[...(state.temporaryActionGrants||[]),...cityGrants]}};
}
function cityGrantsFor(effect){return Object.keys(require('./temporary-action-runtime').catalogue).map(type=>({
 id:effect.id+':city:'+type,playerId:effect.targetPlayerId,type,sourceId:effect.sourceEffectId,gameMasterSourceId:effect.id,
 seriesId:effect.series,awardGym:Number(effect.gym),startsAtGym:Number(effect.gym)+1,expiresAfterGym:Number(effect.gym)+3,
 completedVisits:[],status:'active',awardedAt:effect.createdAt
}));}
function recoverCity(game,effect){
 const existing=(game.state.temporaryActionGrants||[]).filter(g=>g.gameMasterSourceId===effect.id);
 if(existing.length)return; // Never refill spent, closed or partially present access.
 const reward=game.victoryRoad?.grants?.find(g=>g.gameMaster?.id===effect.id);
 if(!reward)throw Error('Restore the original Game Master award record before recovering City access.');
 if(reward.gameMasterCityGrants)throw Error('Restore the recorded City grants; do not regenerate consumed access.');
 const grants=cityGrantsFor(effect);game.state.temporaryActionGrants=[...(game.state.temporaryActionGrants||[]),...grants];reward.gameMasterCityGrants=structuredClone(grants);
}
function age(state,effect,series=state.series,gym=state.gym){
  return require('./temporary-vending-rules').elapsed(state,effect,series,gym);
}
function active(state,playerId,series=state.series,gym=state.gym){
  return (state.lingeringStatuses||[]).filter(s=>s.type===type&&s.status==='active'&&s.targetPlayerId===playerId&&age(state,s,series,gym)>=1&&age(state,s,series,gym)<=3);
}
function pending(state){
  return (state.lingeringStatuses||[]).filter(s=>s.type===type&&s.status==='active'&&s.payload?.setup?.status==='pending'&&age(state,s)===1);
}
function reason(state,effect){
  if(state.series!==effect.series||Number(state.gym)!==effect.gym)return 'Return to the award Gym before reversing Game Master.';
  return equal(state.lingeringStatuses?.find(s=>s.id===effect.id),effect)?'':'Reverse Game Master setup or access changes before its award.';
}
function snapshotConflict(game,next){
  const view=s=>(s.lingeringStatuses||[]).filter(e=>e.type===type).map(e=>({isCurse:false,phase:'action',...e}));
  return equal(view(game.state),view(next))?'':'Game Master awards and setup require authoritative commands.';
}
module.exports={type,supported,apply,active,pending,reason,snapshotConflict,reservationReason,recoverCity};
