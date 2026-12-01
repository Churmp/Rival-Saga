'use strict';
const equal=require('node:util').isDeepStrictEqual;
function apply(state,roll,now){
 const fast=roll.sliceId==='fast-track';
 const effect={id:`vr-headstart:${roll.id}`,type:fast?'victory-road-fast-track':'victory-road-headstart',status:'active',targetPlayerId:roll.playerId,actorPlayerId:roll.playerId,sourceEffectId:roll.id,sourceType:'victory-road',series:state.series,gym:state.gym,durationGyms:fast?2:3,persistsAcrossSeries:true,createdAt:now,payload:fast?{startsAfterGyms:1,naturalTierBonus:1}:{startsAfterGyms:1,bonusActions:1}};
 if((state.lingeringStatuses||[]).some(s=>s.id===effect.id))throw Error('Headstart has already been awarded.');
 return {effect,state:{...state,lingeringStatuses:[...(state.lingeringStatuses||[]),effect]}};
}
function reason(state,effect){
 if(state.series!==effect.series||Number(state.gym)!==Number(effect.gym))return 'Return to the award Gym before reversing Headstart.';
 return equal(state.lingeringStatuses?.find(s=>s.id===effect.id),effect)?'':'Reverse later changes to Headstart first.';
}
function snapshotConflict(game,next){
 const view=s=>(s.lingeringStatuses||[]).filter(e=>['victory-road-headstart','victory-road-fast-track'].includes(e.type));
 return equal(view(game.state),view(next))?'':'Headstart rewards must use authoritative commands.';
}
module.exports={apply,reason,snapshotConflict};
