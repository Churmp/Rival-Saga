(function(root,factory){
 const server=typeof module==='object'&&module.exports;
 const api=factory(server?require('./token-control-effects'):root.rivalSagaControlTokenEffects,server?require('node:util').isDeepStrictEqual:null);
 if(server)module.exports=api;else root.SagaGuardianAngel={available:api.available,preventPlayer:api.preventPlayer};
})(globalThis,function(effects,equal){
'use strict';
const type='victory-road-guardian-angel';
function available(state,playerId){
 const order=state.seriesOrder||['Kanto','Johto','Hoenn','Sinnoh','Unova','Kalos','Alola','Galar','Paldea'];
 const key=JSON.stringify([state.series,Number(state.gym)]);
 return (state.lingeringStatuses||[]).filter(s=>s.type===type&&s.status==='active'&&s.targetPlayerId===playerId&&(()=>{
  const age=effects.gymDistance(s.series,s.gym,state.series,state.gym,order);
  return age>=1&&age<=2&&!s.payload?.uses?.[key];
 })()).sort((a,b)=>-effects.gymDistance(a.series,a.gym,b.series,b.gym,order)||a.id.localeCompare(b.id));
}
// Call only after legality and other protections; previews must use discarded state.
function prevent(state,{actorPlayerId,pokemonIds=[],sourceId,choices={},now,allowSelf=false,optional=true}){
 const groups=new Map();
 for(const id of new Set(pokemonIds)){
  const p=state.pokemonRecords.find(p=>p.id===id);
  if(!p||(!allowSelf&&p.trainerId===actorPlayerId)||p.status!=='Active'||p.rosterType!=='Active')continue;
  if(!groups.has(p.trainerId))groups.set(p.trainerId,[]);
  groups.get(p.trainerId).push(id);
 }
 const assignments=[];
 for(const [playerId,ids] of groups){
  const policies=available(state,playerId),count=Math.min(ids.length,policies.length);
  if(!count)continue;
  let selected=ids;
  if(optional||count<ids.length){
   selected=choices[playerId];
   if(!Array.isArray(selected)||(optional?selected.length>count:selected.length!==count)||new Set(selected).size!==selected.length||selected.some(id=>!ids.includes(id)))
    return {pending:{playerId,pokemonIds:ids,count,...(optional?{optional:true}:{})},protectedIds:[],policyIds:[]};
  }
  selected.slice(0,count).forEach((pokemonId,i)=>assignments.push({policy:policies[i],pokemonId}));
 }
 const key=JSON.stringify([state.series,Number(state.gym)]);
 for(const {policy,pokemonId} of assignments){policy.payload||={};policy.payload.uses||={};policy.payload.uses[key]={sourceId,pokemonId,at:now};}
 return {protectedIds:assignments.map(a=>a.pokemonId),policyIds:assignments.map(a=>a.policy.id)};
}
function apply(state,roll,now){
 const effect={id:`vr-guardian:${roll.id}`,type,status:'active',targetPlayerId:roll.playerId,actorPlayerId:roll.playerId,sourceEffectId:roll.id,sourceType:'victory-road',series:state.series,gym:state.gym,durationGyms:3,persistsAcrossSeries:true,createdAt:now,payload:{startsAfterGyms:1,uses:{}}};
 if((state.lingeringStatuses||[]).some(s=>s.id===effect.id))throw Error('Guardian Angel has already been awarded.');
 return {effect,state:{...state,lingeringStatuses:[...(state.lingeringStatuses||[]),effect]}};
}
function reason(state,effect){return equal(state.lingeringStatuses?.find(s=>s.id===effect.id),effect)?'':'Reverse later Guardian Angel uses before undoing this reward.';}
function snapshotConflict(game,next,{allowGuardianUsageUndo=false,undoDecision}={}){
 const view=s=>[...(s.interactionEvents||[]).filter(e=>e.sourceType==='guardian-choice'),...(s.lingeringStatuses||[]).filter(e=>e.type===type)].map(e=>{if(!allowGuardianUsageUndo)return e;const copy=structuredClone(e);if(copy.payload)delete copy.payload.uses;return copy;});
 // The validated host inverse may remove this exact direct-Action continuation.
 // Shared saves never receive this server-owned decision or exemption.
 if(undoDecision?.type==='undoCurrentTransfer'&&undoDecision.curseTransfer&&undoDecision.pending
   &&equal(game.state.interactionEvents?.find(e=>e.id===undoDecision.id),undoDecision.event)
   &&equal(view(game.state).filter(e=>e.id!==undoDecision.id),view(next)))return '';
 if(undoDecision?.type==='undoTemporaryAction'&&undoDecision.after?.interactionEvents?.some(e=>e.sourceType==='guardian-choice'&&e.payload?.guardianResume?.command==='visit')
   &&equal(view(game.state),view(undoDecision.after))&&equal(view(next),view(undoDecision.before)))return '';
 return equal(view(game.state),view(next))?'':'Guardian Angel requires authoritative commands.';
}
function preventPlayer(state,playerId,sourceId,now){
 const policy=available(state,playerId)[0];if(!policy)return false;
 const key=JSON.stringify([state.series,Number(state.gym)]);policy.payload||={};policy.payload.uses||={};policy.payload.uses[key]={sourceId,playerId,at:now};return policy.id;
}
return {available,prevent,preventPlayer,apply,reason,snapshotConflict};
});
