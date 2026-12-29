'use strict';
const {randomUUID}=require('node:crypto');
const {isDeepStrictEqual:equal}=require('node:util');
const sourceId='identity-crisis';
const key=state=>`${state.series}:G${Number(state.gym)}`;
const active=state=>require('./team-rule-context').gymPartyModifier(state,sourceId);

function stage(instance,prior){
  instance.identityCrisisSeed=prior?.identityCrisisSeed||randomUUID();
}

function enter(game,next,now,{excludeOwned=false,history}={}){
  const previous=game.state,source=active(previous);
  if(!source||previous.identityCrisis?.sourceId===source.id)return {previous,state:next};
  const saved=game.modifierEffectLedger?.instances.find(row=>row.id===source.id);
  const seed=saved?.identityCrisisSeed;
  if(!seed)throw Error('Identity Crisis needs its saved assignment seed.');
  const participants=previous.players.filter(player=>!previous.openingClassPresenceExemptions?.[source.id]?.includes(player.id)&&!require('./class-lock').reason(previous,player)).map(player=>player.id);
  const draw=require('./modifier-class-draw')(seed);
  const available=excludeOwned?{...previous,identityCrisis:{originals:previous.players}}:previous;
  const shuffle=require('./class-shuffle-assignment');
  const plan=shuffle.allocate(available,{id:source.id,eventId:'class-shuffle'},participants,{draw});
  const offers=shuffle.counselorOffers(available,plan,draw);
  const picks=require('./temporary-career-counselor').select(source,offers,saved.careerSelections,history);
  for(const seat of plan.allocation)if(picks[seat.playerId])seat.className=picks[seat.playerId];
  return replaceClasses(previous,next,source,plan.allocation,now);
}

function replaceClasses(previous,next,source,allocation,now){
  const originals={},temporary={};
  for(const {playerId,className} of allocation){
    const player=previous.players.find(row=>row.id===playerId),original=previous.classStateByPlayerId[playerId];
    originals[playerId]={trainerClass:player.trainerClass,trainerClassInstanceId:player.trainerClassInstanceId,owned:structuredClone(original)};
    temporary[playerId]={instanceId:`${source.id}:${playerId}`,className,lifetimeGyms:9,classAge:0,temporaryModifierId:source.id,
      obtainedAt:now,obtainedSeries:previous.series,obtainedGym:Number(previous.gym),
      obtainedPhase:require('./provisional-declaration-runtime').phaseFor(previous),premiumSelectionCharges:0};
  }
  const replace=state=>({...state,players:state.players.map(player=>temporary[player.id]?{
    ...player,trainerClass:temporary[player.id].className,trainerClassInstanceId:temporary[player.id].instanceId
  }:player),classStateByPlayerId:{...state.classStateByPlayerId,...temporary},
  identityCrisis:{sourceId:source.id,gymKey:key(previous),originals}});
  return {previous:replace(previous),state:replace(next)};
}

function settle(game,source,patch){
  const state=game.state,overlay=state.identityCrisis;
  if(overlay?.sourceId!==source.id)throw Error('Temporary Class replacement needs its saved original Classes.');
  state.players=state.players.map(player=>{
    const original=overlay.originals[player.id];
    if(!original)return player;
    if(player.trainerClassInstanceId!==`${source.id}:${player.id}`)throw Error('The temporary Class changed before restoration.');
    const before={trainerClass:player.trainerClass,trainerClassInstanceId:player.trainerClassInstanceId};
    const after={trainerClass:original.trainerClass,trainerClassInstanceId:original.trainerClassInstanceId};
    (patch.classIdentities||=[]).push({playerId:player.id,before,after});
    return {...player,...after};
  });
  const classes={...state.classStateByPlayerId};
  for(const [playerId,{owned}] of Object.entries(overlay.originals)){
    classes[playerId]={...owned,pausedGymKeys:[...new Set([...(owned.pausedGymKeys||[]),...(overlay.pausedGymKeys||[overlay.gymKey])])]};
  }
  const earlier=patch.fields?.find(change=>change.key==='classStateByPlayerId');
  if(earlier)earlier.after=structuredClone(classes);
  else (patch.fields||=[]).push({key:'classStateByPlayerId',before:structuredClone(state.classStateByPlayerId),after:structuredClone(classes)});
  state.classStateByPlayerId=classes;
  patch.identityCrisis={before:structuredClone(overlay),after:null};
  state.identityCrisis=null;
}

function restore(game,incoming){
  const rewardError=require('./victory-road-identity-crisis').restore(game,incoming);if(rewardError)return rewardError;
  if(Object.hasOwn(incoming,'identityCrisis'))return 'Temporary Class history requires server commands.';
  if(Object.hasOwn(game.state||{},'identityCrisis'))incoming.identityCrisis=game.state.identityCrisis;
  const activeIds=new Set(Object.keys(game.state?.identityCrisis?.originals||{}));
  const pauses=state=>Object.entries(state?.classStateByPlayerId||{}).filter(([,row])=>row?.pausedGymKeys?.length)
    .map(([playerId,row])=>[playerId,row.instanceId,row.pausedGymKeys]).sort(([a],[b])=>a.localeCompare(b));
  if(!equal(pauses(game.state),pauses(incoming)))return 'Class lifetime pauses require server commands.';
  const identity=state=>(state?.players||[]).filter(player=>activeIds.has(player.id))
    .map(player=>[player.id,player.trainerClass,player.trainerClassInstanceId,state.classStateByPlayerId?.[player.id]]);
  return equal(identity(game.state),identity(incoming))?'':'Temporary Classes require server commands.';
}

module.exports={stage,active,enter,replaceClasses,settle,restore};
