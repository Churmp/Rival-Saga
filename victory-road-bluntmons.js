'use strict';
const equal=require('node:util').isDeepStrictEqual;
const sliceId='bluntmons';
const supported=roll=>roll?.gateId==='format'&&['bluntmons','monotype','type-clause'].includes(roll.sliceId);
function candidates(state,actorPlayerId){
  return (state.players||[]).filter(p=>p.id!==actorPlayerId&&state.players.filter(other=>other.id===p.id).length===1)
    .map(p=>({playerId:p.id,name:p.name||'Trainer'}));
}
function choices(state,actorPlayerId,selected){
  if(!Array.isArray(selected)||selected.length)throw Error('Bluntmons targets every rival; no individual selection is required.');
  return candidates(state,actorPlayerId).map(({playerId})=>({playerId}));
}
function apply(game,roll,selected,now,{confirmed=false,excludedPlayerIds=[],presenceChoices={},guardianChoices={},sourceId=roll.id}={}){
  if(!supported(roll)||!roll.sliceAcceptedAt||!confirmed)throw Error('Resolve Bluntmons through its response window.');
  const state={...game.state,lingeringStatuses:structuredClone(game.state.lingeringStatuses||[])};
  if(state.classStateByPlayerId)state.classStateByPlayerId=structuredClone(state.classStateByPlayerId);
  const before=structuredClone(state.lingeringStatuses),threatened=[];
  for(const {playerId} of selected){
    if(excludedPlayerIds.includes(playerId)||!candidates(state,roll.playerId).some(p=>p.playerId===playerId))continue;
    if(require('./token-control-effects').opposingPlayerEffectReason(state,roll.playerId,playerId))continue;
    if(require('./universal-defense').protectTrainer(state,playerId,sourceId,now,guardianChoices))continue;
    threatened.push(playerId);
  }
  let protectedIds;
  try{protectedIds=require('./effect-protection-runtime').protectReward(state,roll.sliceId,threatened,presenceChoices);}
  catch(error){if(error.presencePending)return {pending:error.presencePending,kind:'presence'};throw error;}
  for(const playerId of threatened.filter(id=>!protectedIds.includes(id))){
    if(roll.perkFormat){
      state.lingeringStatuses.push(require('./perk-move-formats').status(state,'bluntmons',roll.playerId,playerId,sourceId,now));
      continue;
    }
    const id='vr-'+roll.sliceId+':'+sourceId+':'+playerId;
    if(state.lingeringStatuses.some(s=>s.id===id))throw Error('This Bluntmons portion already resolved.');
    state.lingeringStatuses.push({id,type:'victory-road-format',isCurse:false,phase:'action',format:roll.sliceId,status:'active',targetPlayerId:playerId,actorPlayerId:roll.playerId,sourceEffectId:sourceId,sourceType:'victory-road',applicationScope:'singlePlayer',series:state.series,gym:Number(state.gym),durationGyms:2,persistsAcrossSeries:true,payload:{startsAfterGyms:1,partySlots:[0,1]},createdAt:now});
  }
  const ids=state.lingeringStatuses.filter(s=>!equal(before.find(b=>b.id===s.id),s)).map(s=>s.id);
  return {state,patch:{restrictionOrder:{ids,before:before.filter(s=>ids.includes(s.id)),after:structuredClone(state.lingeringStatuses.filter(s=>ids.includes(s.id)))},before:[],after:[],beforeStatuses:[],afterStatuses:[]}};
}
module.exports={sliceId,supported,candidates,choices,apply};
