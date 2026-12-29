'use strict';
const equal=require('node:util').isDeepStrictEqual;
const source='sage-martyrdom';

// The source receipt outlives Sage. There is no replacement Class or acquisition.
function lose(s,playerId,instanceId,id,now){
  const p=s.players.find(t=>t.id===playerId),prior=s.classStateByPlayerId?.[playerId];
  if(p?.trainerClass!=='Sage'||!instanceId||p.trainerClassInstanceId!==instanceId||prior?.instanceId!==instanceId||
    prior.className!=='Sage'||require('./class-lock').reason(s,p))throw Error('Restore the original Sage before activating Martyrdom.');
  const loss={id,sourceEventId:id,playerId,previousClass:'Sage',previousInstanceId:instanceId,previousClassState:structuredClone(prior),
    className:'',series:s.series,gym:Number(s.gym),createdAt:now,acquisition:'none',lossCleanup:'completed',ownerMilestone:'classes'};
  const classLock={source,sourceEventId:id,status:'active',classInstanceId:instanceId,obtainedSeries:s.series,
    obtainedGym:Number(s.gym),durationGyms:2,createdAt:now};
  const hadRecords=Array.isArray(s.classChangeRecords);
  (s.classChangeRecords||=[]).push(loss);
  require('./token-control-effects').expireColdWaveOnClassChange(s,playerId,now);
  p.trainerClass='';p.trainerClassInstanceId='';
  s.classStateByPlayerId[playerId]={classLock};
  if(require('./class-lock').martyrdom(s,playerId)!=='martyrdom-locked')throw Error('Restore the current Gym and Sage history before sacrificing.');
  return {hadRecords,loss:structuredClone(loss),classLock:structuredClone(classLock)};
}
function reason(s,d){
  const p=s.players.find(t=>t.id===d.loss.playerId);
  if(!p||p.trainerClass||p.trainerClassInstanceId||!equal(s.classStateByPlayerId?.[p.id],{classLock:d.classLock})||
    !equal(s.classChangeRecords?.find(r=>r.id===d.loss.id),d.loss))return 'Restore the Martyrdom Class loss before correcting it.';
  return '';
}
function reverse(s,d){
  const blocked=reason(s,d);
  if(blocked)throw Error(blocked);
  const p=s.players.find(t=>t.id===d.loss.playerId);
  p.trainerClass=d.loss.previousClass;p.trainerClassInstanceId=d.loss.previousInstanceId;
  s.classStateByPlayerId[p.id]=structuredClone(d.loss.previousClassState);
  s.classChangeRecords=s.classChangeRecords.filter(r=>r.id!==d.loss.id);
  if(!d.hadRecords&&!s.classChangeRecords.length)delete s.classChangeRecords;
}
module.exports={lose,reason,reverse,source};

