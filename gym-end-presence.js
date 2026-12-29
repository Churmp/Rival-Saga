'use strict';
const equal=require('node:util').isDeepStrictEqual;
const timing=require('./provisional-declaration-runtime');
const configs={
  'inventory-purge':{key:'inventoryPurgePresence',title:'Inventory Purge',source:'inventory-purge-choice'},
  'trade-deadline':{key:'tradeDeadlinePresence',title:'Trade Deadline',source:'trade-deadline-choice'}
};
function targets(game,state,modifier){
  if(modifier.modifierId==='inventory-purge')return [...new Set(require('./modifier-inventory-purge').threatened(state,modifier).map(t=>t.playerId))];
  if(require('./token-control-effects').ceasefireActive(state))return [];
  const qualified=require('./modifier-trade-deadline').qualifiedTrainers({...game,state});
  return state.players.filter(p=>!qualified.has(p.id)).map(p=>p.id);
}
function protectedOwners(game,state,modifier,now){
  const ids=targets(game,state,modifier),draft={...state};
  const answers=game[configs[modifier.modifierId].key]?.[modifier.id]||{};
  if((state.lingeringStatuses||[]).some(p=>p.type==='victory-road-guardian-angel'))draft.lingeringStatuses=structuredClone(state.lingeringStatuses);
  const plan=require('./universal-defense').resolve(draft,{
    effect:{effectType:modifier.modifierId,sourceEffectId:modifier.id},threats:ids.map(trainerId=>({trainerId})),
    choices:{guardian:game.gymEndGuardianChoices?.[modifier.id]},options:{now}
  });
  if(plan.pending){const error=Error('Gym-end protection requires a Trainer choice.');error.guardianPending=plan.pending;throw error;}
  const remaining=plan.remaining.map(row=>row.trainerId);
  const protectedIds=ids.filter(id=>!remaining.includes(id));
  protectedIds.push(...require('./class-presence-choice').protectPlayers(draft,remaining,answers));
  return {draft,protectedIds};
}
function active(state){return (state.modifierInstances||[]).filter(m=>configs[m.modifierId]&&m.status==='active'&&m.gymKey===`${state.series}:G${state.gym}`);}
// Simulate earlier choices in actual settlement order, without spending live counters.
function plan(game,stopId){
  let state={...game.state};
  for(const modifier of active(state)){
    if(modifier.id===stopId)return {state,modifier};
    try{state=protectedOwners(game,state,modifier).draft;}
    catch(error){if(error.guardianPending)return {state,modifier,kind:'guardian',pending:error.guardianPending};if(!error.presencePending)throw error;return {state,modifier,kind:'presence',pending:error.presencePending};}
  }
  return {state};
}
function choiceState(game,event){
  const planned=plan(game,event.payload.modifierId);
  if(!planned.modifier||planned.modifier.id!==event.payload.modifierId||planned.pending)throw Error('Finish earlier Gym-end protection choices first.');
  return planned.state;
}
function open(game,modifier,pending,now,kind){
  const config=configs[modifier.modifierId],id=modifier.modifierId+'-presence:'+modifier.id;
  const event={id,sourceType:config.source,actorPlayerId:pending.playerId,status:'open',series:game.state.series,gym:game.state.gym,phase:'shop',title:config.title,updatedAt:now,
    payload:{modifierId:modifier.id,[kind+'Pending']:pending,tokenName:config.title,responsesAllowed:false}};
  game.state={...game.state,interactionEvents:[...(game.state.interactionEvents||[]).filter(e=>e.id!==id),event],liveTable:{...game.state.liveTable,currentPendingEventId:id}};
}
function preflight(game,incoming,now){
  if(!game.state||!incoming||timing.phaseFor(game.state)!=='shop'||timing.phaseStateRecord(game.state)?.flowState==='endGym'||timing.phaseStateRecord(incoming)?.flowState!=='endGym')return false;
  const result=plan(game);if(!result.pending)return false;
  open(game,result.modifier,result.pending,now,result.kind);return true;
}
function resume(game,event,input,now,kind='presence'){
  const modifier=active(game.state).find(m=>m.id===event.payload.modifierId);
  if(!modifier||timing.phaseFor(game.state)!=='shop')return {ok:false,status:409,error:'This Modifier is no longer awaiting Gym-end protection.'};
  const key=kind==='guardian'?'gymEndGuardianChoices':configs[modifier.modifierId].key,next={...game,state:{...game.state},[key]:structuredClone(game[key]||{})};
  (next[key][modifier.id]||={})[input.playerId]=event.payload[kind+'Choices'][input.playerId];
  next.state.interactionEvents=next.state.interactionEvents.map(e=>e.id===event.id?{...e,status:'resolved',resolvedAt:now,payload:{...e.payload,guardianPending:undefined,presencePending:undefined}}:e);
  next.state.liveTable={...next.state.liveTable,currentPendingEventId:''};
  try{const result=plan(next);if(result.pending)open(next,result.modifier,result.pending,now,result.kind);}
  catch(error){return {ok:false,status:409,error:error.message};}
  next.version=game.version+1;next.updatedAt=now;
  return {ok:true,game:next};
}
function commitCounters(state,draft,patch){
  for(const key of ['classStateByPlayerId','doubleMajor','lingeringStatuses'])if(!equal(state[key],draft[key])){
    if(key==='doubleMajor')patch.doubleMajor={before:patch.doubleMajor?.before??structuredClone(state[key]),after:structuredClone(draft[key])};
    else {const existing=(patch.fields||=[]).find(c=>c.key===key);if(existing)existing.after=structuredClone(draft[key]);else patch.fields.push({key,before:structuredClone(state[key]),after:structuredClone(draft[key])});}
    state[key]=draft[key];
  }
}
module.exports={preflight,resume,choiceState,protectedOwners,commitCounters};
