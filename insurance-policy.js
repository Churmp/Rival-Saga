'use strict';
const equal=require('node:util').isDeepStrictEqual;
const type='victory-road-insurance-policy';
function available(state,playerId){
 const order=state.seriesOrder||['Kanto','Johto','Hoenn','Sinnoh','Unova','Kalos','Alola','Galar','Paldea'];
 const key=JSON.stringify([state.series,Number(state.gym)]);
 return (state.lingeringStatuses||[]).filter(s=>s.type===type&&s.status==='active'&&s.targetPlayerId===playerId&&(()=>{
  const age=require('./token-control-effects').gymDistance(s.series,s.gym,state.series,state.gym,order);
  return age>=1&&age<=3&&!s.payload?.uses?.[key];
 })()).sort((a,b)=>-require('./token-control-effects').gymDistance(a.series,a.gym,b.series,b.gym,order)||a.id.localeCompare(b.id));
}
// Call only after legality and other protections; previews must use discarded state.
function prevent(state,{actorPlayerId,pokemonIds,sourceId,choices={},optional=true,now}){
 const groups=new Map();
 for(const id of new Set(pokemonIds)){
  const p=state.pokemonRecords.find(p=>p.id===id);
  if(!p||p.trainerId===actorPlayerId||!actorPlayerId||p.status!=='Active'||p.rosterType!=='Active')continue;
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
   if(!Array.isArray(selected)||(optional?selected.length>count:selected.length!==count)||new Set(selected).size!==count||selected.some(id=>!ids.includes(id)))
    return {pending:{playerId,pokemonIds:ids,count,...(optional?{optional:true}:{})},protectedIds:[],policyIds:[]};
  }
  selected.slice(0,count).forEach((pokemonId,i)=>assignments.push({policy:policies[i],pokemonId}));
 }
 const key=JSON.stringify([state.series,Number(state.gym)]);
 for(const {policy,pokemonId} of assignments){policy.payload||={};policy.payload.uses||={};policy.payload.uses[key]={sourceId,pokemonId,at:now};}
 return {protectedIds:assignments.map(a=>a.pokemonId),policyIds:assignments.map(a=>a.policy.id)};
}
function apply(state,roll,now){
 const effect={id:`vr-insurance:${roll.id}`,type,status:'active',targetPlayerId:roll.playerId,actorPlayerId:roll.playerId,sourceEffectId:roll.id,sourceType:'victory-road',series:state.series,gym:state.gym,durationGyms:4,persistsAcrossSeries:true,createdAt:now,payload:{startsAfterGyms:1,uses:{}}};
 if((state.lingeringStatuses||[]).some(s=>s.id===effect.id))throw Error('Insurance Policy has already been awarded.');
 return {effect,state:{...state,lingeringStatuses:[...(state.lingeringStatuses||[]),effect]}};
}
function reason(state,effect){return equal(state.lingeringStatuses?.find(s=>s.id===effect.id),effect)?'':'Reverse later Insurance Policy uses before undoing this reward.';}
function snapshotConflict(game,next,{allowInsuranceUsageUndo=false}={}){const view=s=>(s.lingeringStatuses||[]).filter(e=>e.type===type).map(e=>{if(!allowInsuranceUsageUndo)return e;const copy=structuredClone(e);if(copy.payload)delete copy.payload.uses;return copy;});return equal(view(game.state),view(next))?'':'Insurance Policy requires authoritative commands.';}
module.exports={available,prevent,apply,reason,snapshotConflict};
