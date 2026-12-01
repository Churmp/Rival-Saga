'use strict';
const equal=require('node:util').isDeepStrictEqual;
const supported=r=>r?.gateId==='format'&&['stabmons','alphabet-cup','almost-any-ability','inheritance','late-registration','open-roster','free-agent'].includes(r.sliceId);
function apply(game,roll,choices,now){
 if(!roll.sliceAcceptedAt||!Array.isArray(choices)||choices.length)throw Error('Accept this Format result; no Pokémon selection is required.');
 const effect={id:`vr-format:${roll.id}`,type:'victory-road-format',isCurse:false,phase:'action',format:roll.sliceId,status:'active',targetPlayerId:roll.playerId,actorPlayerId:roll.playerId,sourceEffectId:roll.id,sourceType:'victory-road',series:game.state.series,gym:Number(game.state.gym),durationGyms:2,persistsAcrossSeries:true,payload:{startsAfterGyms:1,partySlots:[0,1]},createdAt:now};
 if((game.state.lingeringStatuses||[]).some(s=>s.id===effect.id))throw Error('This Format reward is already applied.');
 return {state:{...game.state,lingeringStatuses:[...(game.state.lingeringStatuses||[]),effect]},patch:{format:effect,before:[],after:[],beforeStatuses:[],afterStatuses:[effect]}};
}
const canonicalStatus=s=>s?.type==='victory-road-format'?{...s,isCurse:s.isCurse??false,phase:s.phase||'action'}:s;
function reason(state,patch){const effect=patch.format;if(state.series!==effect.series||Number(state.gym)!==effect.gym)return 'Return to the award Gym before reversing this Format reward.';return equal(canonicalStatus(state.lingeringStatuses?.find(s=>s.id===effect.id)),canonicalStatus(effect))?'':'Reverse later changes to this Format reward first.';}
function reverse(state,patch){return {...state,lingeringStatuses:(state.lingeringStatuses||[]).filter(s=>s.id!==patch.format.id)};}
function snapshotConflict(game,next,{restrictionOrderUndoIds=[]}={}){const view=s=>(s.lingeringStatuses||[]).filter(e=>e.type==='victory-road-format'&&!restrictionOrderUndoIds.includes(e.id)).map(canonicalStatus);return equal(view(game.state),view(next))?'':'Format rewards require authoritative commands.';}
module.exports={canonicalStatus,supported,apply,reason,reverse,snapshotConflict};
