'use strict';
const equal=require('node:util').isDeepStrictEqual;
const supported=roll=>roll?.gateId==='format'&&Boolean(roll.formatReplacementId)&&['bluntmons','monotype','type-clause'].includes(roll.sliceId);
const candidates=(state,actor)=>require('./victory-road-bluntmons').candidates(state,actor);
const choices=(state,actor,selected)=>{if(!Array.isArray(selected)||selected.length)throw Error('This Format targets every rival.');return candidates(state,actor).map(({playerId})=>({playerId}));};
function read(game,id){
 const rows=(game.formatReplacementLedger?.records||[]).filter(r=>r.id===id),record=rows[0];if(rows.length!==1||!['responding','completed'].includes(record.status)||!supported(record.hostileSource))throw Error('The hostile replacement source is unavailable.');
 const source=record.hostileSource,original=game.victoryRoad?.rolls.find(r=>r.id===record.sourceRollId);
 if(source.id!==record.id||source.playerId!==record.playerId||source.sliceId!==record.acceptedSliceId||source.sliceId!==record.draws?.at(-1)?.result||original?.rewardStatus!=='completed'||original.playerId!==record.playerId)throw Error('The hostile replacement lineage changed.');
 return source;
}
function apply(game,roll,selected,now,{confirmed=false,excludedPlayerIds=[],sourceId=roll.id}={}){
 if(!supported(roll)||!confirmed)throw Error('Resolve the replacement through its response window.');
 const state={...game.state,lingeringStatuses:structuredClone(game.state.lingeringStatuses||[])},before=structuredClone(state.lingeringStatuses);
 for(const {playerId} of selected){
  if(excludedPlayerIds.includes(playerId)||!candidates(state,roll.playerId).some(p=>p.playerId===playerId))continue;
  if(require('./witness-protection').reason(state,{actorPlayerId:roll.playerId,targetPlayerId:playerId,negative:true,targetScope:'singlePlayer'}))continue;
  if(require('./guardian-angel').preventPlayer(state,playerId,sourceId,now))continue;
  const id='format-replacement-status:'+sourceId+':'+playerId;
  if(state.lingeringStatuses.some(s=>s.id===id))throw Error('This Format portion already resolved.');
  state.lingeringStatuses.push({id,type:'victory-road-format',format:roll.sliceId,status:'active',isCurse:false,phase:'battle',targetPlayerId:playerId,actorPlayerId:roll.playerId,sourceEffectId:sourceId,sourceType:'format-replacement',applicationScope:'singlePlayer',series:state.series,gym:Number(state.gym),durationGyms:1,persistsAcrossSeries:true,payload:{startsAfterGyms:0,coveredSeries:state.series,coveredGym:Number(state.gym)},createdAt:now});
 }
 const ids=state.lingeringStatuses.filter(s=>!equal(before.find(b=>b.id===s.id),s)).map(s=>s.id);
 return {state,patch:{restrictionOrder:{ids,before:before.filter(s=>ids.includes(s.id)),after:structuredClone(state.lingeringStatuses.filter(s=>ids.includes(s.id)))},before:[],after:[],beforeStatuses:[],afterStatuses:[]}};
}
module.exports={supported,read,candidates,choices,apply};
