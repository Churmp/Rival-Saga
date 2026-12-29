'use strict';
const effects=require('./token-control-effects');
const sliceId='total-embargo';
const supported=roll=>roll?.gateId==='control'&&roll.sliceId===sliceId;
function candidates(state,actorPlayerId){
  return (state.players||[]).filter(p=>p.id!==actorPlayerId
    &&state.players.filter(other=>other.id===p.id).length===1)
    .map(p=>({playerId:p.id,name:p.name||'Trainer'}));
}
function choices(state,actorPlayerId,selected){
  if(!Array.isArray(selected)||selected.length!==1||Object.keys(selected[0]||{}).length!==1
    ||!candidates(state,actorPlayerId).some(p=>p.playerId===selected[0].playerId))
    throw Error('Choose one rival for Total Embargo.');
  return [{playerId:selected[0].playerId}];
}
function apply(game,roll,selected,now,{confirmed=false,excludedPlayerIds=[],presenceChoices={},guardianChoices={},sourceId=roll.id}={}){
  if(!supported(roll)||!roll.sliceAcceptedAt)throw Error('Accept Total Embargo first.');
  if(!confirmed)selected=choices(game.state,roll.playerId,selected);
  const state={...game.state,lingeringStatuses:structuredClone(game.state.lingeringStatuses||[])};
  if(state.classStateByPlayerId)state.classStateByPlayerId=structuredClone(state.classStateByPlayerId);
  const before=structuredClone(state.lingeringStatuses),threatened=[];
  const options={series:state.series,gym:Number(state.gym),seriesOrder:state.seriesOrder||[state.series],now};
  for(const target of selected){
    const id=target.playerId;
    if(excludedPlayerIds.includes(id)||!candidates(state,roll.playerId).some(p=>p.playerId===id)
      ||effects.witnessTokenReason(state,'embargo',roll.playerId,id)
      ||effects.playerHasActiveSafeguard(state,id,'embargo',options))continue;
    if(require('./universal-defense').protectTrainer(state,id,sourceId,now,guardianChoices))continue;
    threatened.push(id);
  }
  let protectedIds;
  try{protectedIds=require('./effect-protection-runtime').protectReward(state,'total-embargo',threatened,presenceChoices);}
  catch(error){if(error.presencePending)return {pending:error.presencePending,kind:'presence'};throw error;}
  for(const id of threatened.filter(id=>!protectedIds.includes(id))){
    const status=effects.createStatus(state,{id:'vr-total-embargo:'+sourceId+':'+id,type:'embargo',name:'Total Embargo',
      sourceType:'victory-road',sourceEffectId:sourceId,actorPlayerId:roll.playerId,targetPlayerId:id,
      applicationScope:'singlePlayer',duration:'Next Gym',durationGyms:2,
      payload:{totalEmbargo:true,startsAfterGyms:1,blocksTokens:true,blocksVoluntaryTransactions:true}},options);
    status.persistsAcrossSeries=true;
  }
  const equal=require('node:util').isDeepStrictEqual,ids=state.lingeringStatuses.filter(s=>!equal(before.find(b=>b.id===s.id),s)).map(s=>s.id);
  return {state,patch:{restrictionOrder:{ids,before:before.filter(s=>ids.includes(s.id)),after:structuredClone(state.lingeringStatuses.filter(s=>ids.includes(s.id)))},before:[],after:[],beforeStatuses:[],afterStatuses:[]}};
}
module.exports={sliceId,supported,candidates,choices,apply};
