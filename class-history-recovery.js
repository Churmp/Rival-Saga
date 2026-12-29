"use strict";
// Recover only timing for an already identified instance. Never replay grants or restore spent privileges.
const equal=require('node:util').isDeepStrictEqual;
const fields=['obtainedSeries','obtainedGym','obtainedPhase','obtainedAt'];
function recover(game,now){
 const state=game.state,classes={...state.classStateByPlayerId},restored=[];
 for(const p of state.players||[]){
  if(require('./class-lifecycle').inspect(state,p.id).status!=='recovery-required')continue;
  const owned=classes[p.id];
  if(!p.trainerClassInstanceId||owned?.instanceId!==p.trainerClassInstanceId||owned.className!==p.trainerClass)continue;
  const candidates=[];
  for(const s of state.classAcquisitions||[]){
   const origin=game.rebrandOrigins?.[s.id];
   if(s.status!=='completed'||s.classInstanceId!==owned.instanceId||s.targetPlayerId!==p.id||s.rolls?.at(-1)?.result!==p.trainerClass||!s.lockedAt
    ||origin?.sourceEventId!==s.sourceEventId||origin.targetPlayerId!==p.id
    ||!(state.classChangeRecords||[]).some(r=>r.id===owned.instanceId&&r.sourceEventId===s.sourceEventId&&r.className===p.trainerClass))continue;
   candidates.push({sourceId:s.id,timing:{obtainedSeries:s.series,obtainedGym:s.gym,obtainedPhase:s.phase,obtainedAt:s.lockedAt}});
  }
  for(const grant of game.victoryRoad?.grants||[]){
   const promotion=grant.trainingPatch?.promotion,source=promotion?.after?.classState;
   if(grant.reversedAt||promotion?.playerId!==p.id||source?.instanceId!==owned.instanceId||source.className!==p.trainerClass)continue;
   candidates.push({sourceId:grant.id||grant.rollId,timing:Object.fromEntries(fields.map(k=>[k,source[k]]))});
  }
  if(!candidates.length||candidates.some(c=>!equal(c.timing,candidates[0].timing)))continue;
  const chosen=candidates[0];
  if(fields.some(k=>owned[k]!==undefined&&owned[k]!==null&&owned[k]!==''&&!equal(owned[k],chosen.timing[k]))||owned.lifetimeGyms!==undefined&&owned.lifetimeGyms!==9)continue;
  const recovered={...owned,...chosen.timing,lifetimeGyms:9};
  const probe={...state,classStateByPlayerId:{...classes,[p.id]:recovered}};
  if(require('./class-lifecycle').inspect(probe,p.id).status==='recovery-required')continue;
  classes[p.id]={...recovered,timelineRecovery:{sourceId:chosen.sourceId,recoveredAt:now}};restored.push(p.id);
 }
 return {state:restored.length?{...state,classStateByPlayerId:classes}:state,restored};
}
module.exports={recover};
