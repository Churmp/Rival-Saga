'use strict';
const {randomUUID}=require('node:crypto');
const shards=require('./class-ruin-shards');
const referee=require('./perk-referee-declaration');
const payday=require('./payday-costs');
const {available}=require('./cash-income');
const history=require('./completed-battle-targets');
const legality=require('./token-declaration-legality');
const definition=require('./token-effect-contract').definitionFor('wicked-blow');
const negate='fusion-negate',wicked='fusion-wicked';
const slide='rock-slide';
const isRoot=e=>e?.sourceType==='class-activation'&&[wicked,slide].includes(e.payload?.classAbility);
function spend(state,id,colors,copySource){
  const items=shards.fusionPayment(state,id,colors,copySource);
  if(!items)throw Error('Shard Fusion requires two '+colors[0]+' and two '+colors[1]+' Shards.');
  const p=state.players.find(row=>row.id===id);
  const spent=p.inventory.flatMap((item,index)=>items.includes(item)?[{index,item}]:[]);
  p.inventory=p.inventory.filter(i=>!items.includes(i));
  return spent;
}
function protectedTarget(state,actor,pokemon){
  const effects=require('./token-control-effects');
  return pokemon.trainerId!==actor&&(effects.safeHavenProtects(state,pokemon.id,actor)||effects.pokemonHasVeteranProtection(state,pokemon));
}
function target(game,actor,pokemon){
  if(protectedTarget(game.state,actor,pokemon))return {ok:false,reason:'This Pokémon is protected against opposing negative effects.'};
  return legality.validate(game.state,{actorPlayerId:actor,payload:{declaringPlayerId:actor}},definition,
    {targetPokemonId:pokemon.id,targetPlayerId:pokemon.trainerId,targetText:pokemon.name},game);
}
// Only the Wicked Blow recipe. Negate and Master Ball have separate windows.
function wickedUses(game,id){
  return (game.undoFoundation?.decisions||[]).filter(d=>d.type==='undoFusionWicked'&&!d.quickChange&&d.status!=='undone'&&
    d.playerId===id&&d.series===game.state.series&&Number(d.gym)===Number(game.state.gym)).length;
}
function view(game,id,copySource){
  if(!shards.fusionPayment(game.state,id,['Blue','Green'],copySource))return;
  try{referee.requireOrdinaryWindow(game,id);}catch{return;}
  return wickedTargets(game,id,()=>true);
}
function wickedTargets(game,id,eligible){
  const targets=history.eligibleRecords(game.state,game.latestCompletedBattleTargets).filter(p=>eligible(p)&&target(game,id,p).ok);
  if(targets.length)return {playerId:id,targets:targets.map(p=>{
    const fee=payday.quote(game.state,{payerId:id,affectedPlayerId:p.trainerId}).reduce((total,row)=>total+row.amount,0);
    return {id:p.id,name:p.name,owner:p.trainerId,fee,affordable:fee<=available(Number(game.state.players.find(row=>row.id===id)?.balance||0))};
  })};
}
function execute(game,user,c,now=new Date().toISOString(),copy){
  const fail=(error,status=409)=>({ok:false,status,error});
  const rock=c.command===slide,ability=rock?slide:wicked,name=rock?'Rock Slide':'Shard Fusion';
  const undoType=rock?'undoRockSlide':'undoFusionWicked';
  const copySource=copy&&require('./class-actor-performances').pendingSource(game,copy,c.playerId,'ruin-maniac.shard-fusion');
  if(copy&&(c.command!==wicked||!copySource))return fail('Refresh this Shard Fusion performance.');
  if(!user||!require('./room-authority').controlledTrainerIds(game,user).includes(c.playerId))return fail('Only the controlling Trainer can declare '+name+'.',403);
  if(![c.requestId,c.pokemonId].every(s=>typeof s==='string'&&s.length&&s.length<=160))return fail('Choose an exact target.',400);
  if(rock&&Object.keys(c).some(k=>!['command','requestId','playerId','pokemonId','expectedVersion','clientId','gymId','windowId','buildId'].includes(k)))
    return fail('Choose one Rock Slide target. The server determines the payment.',400);
  const fingerprint=JSON.stringify([ability,c.playerId,c.pokemonId]);
  const prior=game.playerTeamReceipts?.find(r=>r.userId===user&&r.requestId===c.requestId);
  if(prior)return prior.fingerprint===fingerprint?{ok:true,game,duplicate:true}:fail('Request identity changed.');
  if(c.expectedVersion!==game.version)return fail('Refresh before declaring '+name+'.');
  if(rock&&c.gymId&&c.gymId!==game.state.series+':G'+Number(game.state.gym))return fail('Refresh the current Battle results.');
  const next=structuredClone(game),s=next.state,id=ability+':'+randomUUID();
  try{
    if(!rock)referee.requireOrdinaryWindow(next,c.playerId);
    const pokemon=history.eligibleRecords(s,next.latestCompletedBattleTargets).find(p=>p.id===c.pokemonId);
    if(!pokemon)throw Error('Choose a Pokémon from the latest completed Battle Phase.');
    const slideUse=rock&&require('./class-rock-slide').check(next,c.playerId,pokemon);
    const legal=target(next,c.playerId,pokemon);if(!legal.ok)throw Error(legal.reason);
    const cost=rock?{trailPayment:require('./class-trail-counters').spend(s,c.playerId,3,id),...slideUse}:
      {spent:spend(s,c.playerId,['Blue','Green'],copySource)};
    const fee=payday.commit(next,{payerId:c.playerId,affectedPlayerId:pokemon.trainerId,sourceEffectId:id,paymentId:id+':payday'},now);
    if(!rock)require('./opening-flow-commands').recordControl(next,c.playerId);
    referee.publishInSourceWindow(next,{activityId:id,playerId:c.playerId},pokemon,{title:name+' · Wicked Blow',tokenName:'Wicked Blow',tokenId:'wicked-blow',
      sourceType:'class-activation',payload:{classAbility:ability,declaringPlayerId:c.playerId},logType:ability,undoType,
      ...(rock?{summary:'Rock Slide · Spent 3 Trail Counters to declare Wicked Blow on '+pokemon.name+'.'}:{})},now);
    const e=s.interactionEvents.at(-1);require('./wicked-blow-runtime').bind(next,e);
    next.activity[next.activity.findIndex(row=>row.id===id)]=structuredClone(e);
    const decisions=next.undoFoundation.decisions;
    const samePayment=d=>rock?(d.useNumber??1)===cost.useNumber&&d.trailPayment.instanceId===cost.trailPayment.instanceId:
      d.spent.length===cost.spent.length&&cost.spent.every(r=>d.spent.some(old=>old.item.id===r.item.id));
    const previous=decisions.findLast(d=>d.type===undoType&&d.status==='undone'&&d.playerId===c.playerId&&d.series===s.series&&d.gym===s.gym&&samePayment(d));
    if(previous){
      // A corrected payment retains the revealed result for its exact historical target.
      for(const [key,roll] of Object.entries(next.wickedBlowRolls||{})){
        const parts=JSON.parse(key);
        if(parts[0]===previous.activityId){parts[0]=id;next.wickedBlowRolls[JSON.stringify(parts)]=roll;}
      }
    }
    Object.assign(decisions.at(-1),cost,{paymentId:fee?.id||''});
    (next.playerTeamReceipts||=[]).push({userId:user,requestId:c.requestId,fingerprint});
    next.version++;next.updatedAt=now;return {ok:true,game:next};
  }catch(error){return fail(error.message);}
}
function verify(game,e){
  const id=require('./referee-teleport').consumptionEventId(game,e);
  const type=e.payload?.classAbility===slide?'undoRockSlide':'undoFusionWicked';
  const d=game.undoFoundation?.decisions.find(row=>row.type===type&&row.status==='available'&&row.activityId===id);
  if(!d||!isRoot(e)||e.payload.tokenId!=='wicked-blow'||d.playerId!==e.actorPlayerId)throw Error('Restore the original Class Wicked Blow declaration.');
  return d;
}
function reason(game,d){
  const e=game.state.interactionEvents?.find(r=>r.id===d.activityId);
  if(e?.status!=='open'||e.responses.length||d.gym!==game.state.gym||d.series!==game.state.series)return 'Reverse later responses and settlement first.';
  if(d.trailPayment){
    if(require('./post-payout-boundary').currentResult(game)?.finalizedAt)return 'Reverse Battle payout first.';
    try{require('./class-trail-counters').refund({...game.state},d.trailPayment);}catch(error){return error.message;}
  }else if(d.spent.some(r=>game.state.players.some(p=>p.inventory?.some(i=>i.id===r.item.id))))return 'Restore the original Shard payment first.';
  return d.paymentId?payday.undoReason(game,d.paymentId):'';
}
function reverse(game,d){
  if(d.paymentId){
    // Preserve the enclosing undo decision and its live receipt list.
    const refunded=payday.reverse(game,d.paymentId);
    game.state=refunded.state;
    game.paydayPaymentReceipts=refunded.paydayPaymentReceipts;
  }
  referee.remove(game,d.activityId);delete game.wickedBlowSources[d.activityId];
  if(d.trailPayment)require('./class-trail-counters').refund(game.state,d.trailPayment);
  else shards.restore(game.state,d);
}
function negatePayment(game,e,step){
  const requestId=step.response?.id?.slice('referee-response:'.length);
  const r=game.refereeResponseReceipts?.[requestId]?.shardPayment;
  if(!r||step.response.id!==r.id||step.response.respondingToPromptId!==r.promptId||r.activityId!==e.id||r.playerId!==step.actorPlayerId||step.response.paymentSource!==negate||step.response.tokenName!=='Immunity'||step.response.tokenId!==r.id)throw Error('Restore the original Shard Fusion response.');
  return r;
}
function negateOptions(game,controlled){
  if(!game.state||!controlled.some(id=>shards.fusionPayment(game.state,id,['Red','Blue'])))return [];
  const e=game.state.interactionEvents?.find(r=>r.status==='open'&&r.payload?.responsesAllowed);
  if(!e||!require('./referee-legacy-authority').hasAuthoritativeDeclaration(game,e.id))return [];
  const copy=structuredClone(e),priority=require('./referee-priority'),step=priority.currentInteractionPromptStep(copy);
  const id=priority.ensureInteractionPromptPriority(copy,step,game.state).currentPriorityPlayerId;
  if(!controlled.includes(id)||!shards.fusionPayment(game.state,id,['Red','Blue']))return [];
  const effects=require('./token-control-effects');
  if(effects.tokenActivationBlocked(game.state,id)||effects.protectionTokenUseReason(game.state,id,require('./token-notion-catalog').entries.find(r=>r.id==='immunity'))||
    require('./referee-response-resolution').protectionTargetReason(e,step,'immunity'))return [];
  if(require('./class-permafrost').ignoresClasses(e,step))return [];
  if(step.kind==='event'&&(e.sourceType==='class-trigger'||e.payload.classAbility==='ruin-workshop'))return [];
  const fee=payday.quote(game.state,{payerId:id,affectedPlayerId:step.actorPlayerId}).reduce((sum,row)=>sum+row.amount,0);
  return [{activityId:e.id,promptId:step.id,playerId:id,fee,affordable:fee<=available(Number(game.state.players.find(p=>p.id===id)?.balance||0))}];
}
module.exports={wickedUses,wickedTargets,protectedTarget,negateOptions,spend,view,execute,verify,reason,reverse,isRoot,negatePayment};
