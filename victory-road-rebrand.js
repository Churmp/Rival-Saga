'use strict';
const classes=require('./rebrand-acquisition');
const effects=require('./token-control-effects');
const sliceId='rebrand';
const supported=roll=>roll?.gateId==='control'&&roll.sliceId===sliceId;
function candidates(state,actorPlayerId){
  return (state.players||[]).filter(p=>!classes.targetReason(state,actorPlayerId,p.id))
    .map(p=>({playerId:p.id,name:p.name||'Trainer',className:p.trainerClass||''}));
}
// Shortfalls use every available rival; no replacement is fabricated.
function choices(state,actorPlayerId,selected,dirtyTricks=false){
  const legal=candidates(state,actorPlayerId);
  if(!Array.isArray(selected)||selected.length!==Math.min(dirtyTricks===true?3:2,legal.length)||new Set(selected.map(p=>p?.playerId)).size!==selected.length
    ||selected.some(p=>!p||Object.keys(p).length!==1||!legal.some(t=>t.playerId===p.playerId)))
    throw Error('Choose the required number of different eligible rivals for Rebrand.');
  return selected.map(p=>({playerId:p.playerId}));
}
function prepare(game,roll,selected,now,{excludedPlayerIds=[],presenceChoices={},guardianChoices={},sourceId=roll.id}={}){
  if(!supported(roll)||!roll.sliceAcceptedAt)throw Error('Accept Rebrand first.');
  const state={...game.state,lingeringStatuses:structuredClone(game.state.lingeringStatuses||[])};
  if(state.classStateByPlayerId)state.classStateByPlayerId=structuredClone(state.classStateByPlayerId);
  const options={series:state.series,gym:Number(state.gym),seriesOrder:state.seriesOrder||[state.series],now};
  const targets=[];
  for(const target of selected){
    if(excludedPlayerIds.includes(target.playerId)||classes.targetReason(state,roll.playerId,target.playerId))continue;
    if(effects.playerHasActiveSafeguard(state,target.playerId,'rebrand',options))continue;
    if(require('./universal-defense').protectTrainer(state,target.playerId,sourceId,now,guardianChoices))continue;
    targets.push({playerId:target.playerId,previousClass:state.players.find(p=>p.id===target.playerId).trainerClass||''});
  }
  let protectedIds;
  try{protectedIds=require('./effect-protection-runtime').protectReward(state,'rebrand',targets.map(t=>t.playerId),presenceChoices);}
  catch(error){if(error.presencePending)return {pending:error.presencePending,kind:'presence'};throw error;}
  for(let i=targets.length-1;i>=0;i--)if(protectedIds.includes(targets[i].playerId))targets.splice(i,1);
  const equal=require('node:util').isDeepStrictEqual,before=game.state.lingeringStatuses||[],ids=state.lingeringStatuses.filter(s=>!equal(before.find(b=>b.id===s.id),s)).map(s=>s.id);
  return {state,targets,patch:{restrictionOrder:{ids,before:structuredClone(before.filter(s=>ids.includes(s.id))),after:structuredClone(state.lingeringStatuses.filter(s=>ids.includes(s.id)))},before:[],after:[],beforeStatuses:[],afterStatuses:[]}};
}
function apply(game,roll,selected,now,options={}){
 if(!options.confirmed)selected=choices(game.state,roll.playerId,selected);
 return prepare(game,roll,selected,now,options);
}
module.exports={sliceId,supported,candidates,choices,prepare,apply};
