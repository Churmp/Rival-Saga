'use strict';

const crypto = require('node:crypto');
const priority = require('./referee-priority');
const lifecycle = require('./interaction-situation-lifecycle');
const payday = require('./payday-costs');
const classes = require('./class-ability-source');
const teleport = require('./referee-teleport');
const kind = 'dirty-trick';
const chargesPerGym = 2;
const isResponse = row => row?.classAbility === kind && row.source === 'class';
const fail = (error,status=409) => ({ok:false,status,error});

// Validate the pending declaration or response, independent of its payment method.
function verifyTarget(game,event,step) {
  if (event.status !== 'open' || event.payload?.declarationStage !== 'confirmed' ||
    !event.payload.responsesAllowed || event.payload.tokenId === 'purge-curse' ||
    !require('./referee-legacy-authority').hasAuthoritativeDeclaration(game,event.id))
    throw Error('Dirty Trick needs an unresolved, respondable effect.');
  if(step?.kind==='response'){
    const source=step.response;
    if(require('./perk-protection-response').payment(source.paymentSource))return require('./perk-protection-response').verified(game,event,step);
    if(require('./perk-magician').isResponse(source))return require('./class-rookie-response').verified(game,step);
    if(source.paymentSource==='fusion-negate')return require('./class-shard-fusion').negatePayment(game,event,step);
    if(isResponse(source))return verified(game,step);
    const receipt=Object.values(game.refereeResponseReceipts||{}).find(r=>r.response?.id===source.id)?.response;
    if(!receipt || !['playerId','tokenId','consumptionRecordId','paymentSource','purchaseLedgerId','paydayPaymentId','respondingToPromptId']
      .every(key=>receipt[key]===source[key]))throw Error('The response payment could not be verified.');
    const {record}=require('./referee-response-resolution').consumedRecord(game.state,event,step,game);
    if(record.source!=='referee-response-confirmation'||record.status!=='consumed')throw Error('The response Token is unavailable.');
    return;
  }
  if(require('./class-permafrost').ignoresClasses(event,step))throw Error('Permafrost ignores Trainer Class abilities.');
  const origin=paidDeclaration(game,event);
  // A server receipt alone does not make a new source respondable by Dirty Trick.
  // Keep the existing Class, trigger and Perk windows plus Ability Hex.
  if(require('./perk-referee-declaration').receiptRoot(origin)){
    const p=origin.payload;
    if(require('./class-maroon').isRoot(origin)||require('./ability-hex-command').isRoot(origin)||require('./class-scientist-lab').isRoot(origin)||
      require('./class-juggle').isRoot(origin)||require('./class-seasonal').isRoot(origin)||
      require('./class-shard-fusion').isRoot(origin)||require('./class-ruin-shards').isRoot(origin)||
      require('./class-screech').isRoot(origin)||require('./class-bitter-fragrance').isRoot(origin)||
      require('./class-drag-under-command').isRoot(origin)||require('./class-stance').isRoot(origin)||
      require('./class-mass-liberation').isRoot(origin)||require('./class-shared-reward').isRoot(origin)||
      require('./class-venom-seal').isRoot(origin)||require('./class-sound-ko-report').isTrigger(origin)||
      require('./class-encore-training').isTrigger(origin)||require('./class-liberation-tactics').isTrigger(origin)||
      p.classAbility==='fully-paralyzed'||p.perkId==='team-rocket'||require('./perk-dark-sage').isTrigger(origin)||origin.sourceType==='perk-activation'&&p.assignmentId)return;
    throw Error('This declaration does not open a Dirty Trick response.');
  }
  verifyToken(game,origin);
}

function paidDeclaration(game,event){
  if(!event.payload.teleportReturn)return event;
  const originId=teleport.consumptionEventId(game,event);
  let origin=event;
  const visited=new Set();
  while(origin.payload.teleportReturn){
    const delay=game.state.delayedEffects.find(row=>row.id===origin.payload.teleportDelayedEffectId);
    if(visited.has(origin.id) || !delay || delay.returnInteractionEventId!==origin.id ||
      delay.consumptionEventId!==originId || !teleport.verifiedRecord(game,delay))
      throw Error('The Teleport return no longer matches its delay receipt.');
    visited.add(origin.id);
    origin=game.state.interactionEvents.find(row=>row.id===delay.parentEffect.id);
    if(origin?.resolution!=='delayed')throw Error('The parent declaration was not delayed.');
  }
  if(origin.id!==originId ||
    origin.actorPlayerId!==event.actorPlayerId || origin.sourceType!==event.sourceType ||
    !['tokenId','classAbility','perkId','consumptionRecordId','consumedTokenId'].every(key=>origin.payload[key]===event.payload[key]) ||
    !require('./referee-legacy-authority').hasAuthoritativeDeclaration(game,origin.id))
    throw Error('Restore the original delayed declaration before responding.');
  return origin;
}

function verifyToken(game,event){
  if (event.sourceType !== 'token-use' || !Object.hasOwn(require('./referee-resolution-command').supportedRoots,event.payload.tokenId))
    throw Error('This source is not a pending Token activation.');
  const canonical=require('./referee-snatch').canonicalDefinitionId;
  const rows=(game.state.tokenConsumptions||[]).filter(c=>c.id===event.payload.consumptionRecordId);
  const row=rows[0];
  if(rows.length!==1 || row.status!=='consumed' || !(row.source==='provisional-declaration-confirmation'||event.payload.tokenId==='reroll-token'&&row.source==='route-reroll-confirmation') ||
    canonical(row.tokenDefinitionId)!==canonical(event.payload.tokenId) || row.linkedResponseId || row.linkedEventId!==event.id || row.playerId!==event.actorPlayerId || row.tokenId!==event.payload.consumedTokenId ||
    row.inventoryItem?.id!==row.tokenId || game.state.players.some(p=>p.inventory?.some(item=>item.id===row.tokenId)))
    throw Error('The exact consumed Token could not be verified.');
}

function allowance(game,event,step,playerId){
  // Teleport resumes the original activation. Nested responses have their own identities.
  const targetId=step.kind==='event'?'event:'+teleport.consumptionEventId(game,event):step.id;
  let remaining=chargesPerGym;
  for(const e of game.state.interactionEvents){
    for(const r of e.responses||[]){
      if(!isResponse(r)||r.playerId!==playerId)continue;
      if((r.targetActivationId||r.respondingToPromptId)===targetId)return;
      if(e.series===event.series&&Number(e.gym)===Number(event.gym))remaining--;
    }
  }
  if(remaining>0)return {remaining,targetId};
}

function offer(game,event,playerId){
  if(!event || !playerId || event.series!==game.state.series || Number(event.gym)!==Number(game.state.gym))return;
  const source=classes.forAbility(game.state,playerId,'plasma-grunt.dirty-trick');if(!source?.record)return;
  if(require('./class-liberation-tactics').isTrigger(event)){
    const earlier=game.state.interactionEvents.slice(0,game.state.interactionEvents.indexOf(event));
    if(earlier.some(e=>e.status==='open'&&require('./class-liberation-tactics').isTrigger(e)))return;
  }
  const step=priority.currentInteractionPromptStep(event);
  const projection={...event,promptPriority:structuredClone(event.promptPriority||{})};
  if(step.actorPlayerId===playerId||priority.ensureInteractionPromptPriority(projection,step,game.state).currentPriorityPlayerId!==playerId)return;
  try{
    verifyTarget(game,event,step);
    const uses=allowance(game,event,step,playerId);
    if(uses)return {activityId:event.id,promptId:step.id,playerId,classInstanceId:source.instanceId,...uses};
  }catch{return;}
}

function mirror(game,event,now){
  const current=priority.ensureInteractionPromptPriority(event,priority.currentInteractionPromptStep(event),game.state);
  lifecycle.syncActivity(event,{status:current.currentPriorityPlayerId?'awaitingResponse':'pending',actingPlayerId:current.currentPriorityPlayerId||'',
    requiredAction:current.currentPriorityPlayerId?'Respond or choose No Response.':'Resolve the current prompt.'},{now});
  syncMirror(game,event);
}
function syncMirror(game,event){
  const rows=game.activity||=[],index=rows.findIndex(e=>e.id===event.id);
  if(index<0)rows.push(structuredClone(event));else rows[index]=structuredClone(event);
}
function record(before,next,event,response,entry,now){
  (next.state.log||=[]).unshift({...entry,linkedEventId:event.id,responseId:response.id,playerIds:[response.playerId],
    action:'class',category:'classes',undoable:true,timestamp:now});
  const d=require('./referee-resolution-undo').capture(before,next,next.state.log[0]);
  (next.undoFoundation||={decisions:[],requests:[],receipts:[]}).decisions.push(d);
  next.version++;next.updatedAt=now;
}
function declare(game,input,now){
  if(!['heads','tails'].includes(input.call)||typeof input.requestId!=='string'||!input.requestId.trim()||input.requestId.length>160 ||
    input.inventoryRecordId||input.paymentSource)return fail('Choose heads or tails for Dirty Trick.',400);
  const identity=JSON.stringify([input.activityId,input.promptId,input.playerId,kind,input.call]),prior=game.refereeResponseReceipts?.[input.requestId];
  if(prior)return prior.identity===identity?{ok:true,duplicate:true,game,response:prior.response}:fail('Request already used.');
  if(input.expectedVersion!==game.version)return fail('Refresh the current response.');
  const next=structuredClone(game),s=next.state,event=s.interactionEvents.find(e=>e.id===input.activityId);
  const option=offer(next,event,input.playerId);
  if(!option||option.promptId!==input.promptId)return fail('Dirty Trick is unavailable for this Trainer or effect.');
  const id='dirty-trick:'+crypto.randomUUID(),key=JSON.stringify([s.series,Number(s.gym),input.playerId,chargesPerGym-option.remaining+1]);
  const locked=next.dirtyTrickDraws?.[key];
  if(locked && locked.call!==input.call)return fail('Correction retains the original revealed call.');
  const response={id,source:'class',classAbility:kind,type:'response',status:'recorded',tokenName:'Dirty Trick',playerId:input.playerId,
    classInstanceId:option.classInstanceId,call:input.call,drawKey:key,targetActivationId:option.targetId,promptStepId:'response:'+id,respondingToPromptId:input.promptId,
    promptId:input.promptId,createsPrompt:true,resolutionMode:'automatic',eventOrder:1+Math.max(0,event.eventOrder||0,...event.responses.map(r=>r.eventOrder||0)),createdAt:now};
  try{const paid=payday.commit(next,{affectedPlayerId:priority.currentInteractionPromptStep(event).actorPlayerId,payerId:input.playerId,paymentId:id,sourceEffectId:id},now);if(paid)response.paydayPaymentId=paid.id;}catch(e){return fail(e.message);}
  event.responses.push(response);
  (event.promptResolutions||={})[response.promptStepId]={promptId:response.promptStepId,status:'open'};
  mirror(next,event,now);
  (next.refereeResponseReceipts||={})[input.requestId]={identity,response:structuredClone(response)};
  record(game,next,event,response,{id:'declare:'+id,type:'interaction-response',item:'Dirty Trick called '+input.call+'.'},now);
  return {ok:true,game:next,response};
}
function verified(game,step){
  const receipt=Object.values(game.refereeResponseReceipts||{}).find(r=>r.response?.id===step.response?.id);
  if(!isResponse(receipt?.response)||!['call','playerId','drawKey','targetActivationId','classInstanceId','respondingToPromptId'].every(k=>receipt.response[k]===step.response[k]))
    throw Error('The Dirty Trick response could not be verified.');
  return receipt.response;
}
function luckyView(game,controlled){
  const offers=[];
  for(const event of game.state.interactionEvents||[]){
    const row=event.luckyTrick;
    if(event.status!=='open'||!row||!controlled.includes(row.playerId))continue;
    const response=event.responses.find(r=>r.promptStepId===row.promptId&&r.playerId===row.playerId&&isResponse(r));
    const draw=game.dirtyTrickDraws?.[response?.drawKey];
    if(draw)offers.push({activityId:event.id,promptId:row.promptId,playerId:row.playerId,call:response.call,face:draw.face,
      ...(row.comparing?{reroll:draw.reroll}:{})});
  }
  return offers;
}
function stageLucky(before,next,event,step,response,input,now,comparing){
  event.luckyTrick={playerId:response.playerId,promptId:step.id,comparing};
  lifecycle.syncActivity(event,{status:'pending',actingPlayerId:response.playerId,
    requiredAction:'Choose the Dirty Trick coin result.',blockingReason:'Finish Lucky Break before resolving Dirty Trick.'},{now});
  syncMirror(next,event);
  const resolution={result:'luckyTrickChoice',promptId:step.id};
  (next.refereeResponseResolutionReceipts||={})[input.requestId]={
    identity:JSON.stringify([event.id,step.id,input.playerId,...(comparing?['compare']:[])]),resolution};
  record(before,next,event,response,{id:'dirty-trick-lucky:'+crypto.randomUUID(),type:'interaction-response',
    item:comparing?'Used Lucky Break on Dirty Trick.':'Dirty Trick flipped its coin. Waiting for the caller.'},now);
  return {ok:true,game:next,resolution};
}
function resolve(before,next,event,step,input,now){
  const parent=priority.interactionPromptChain(event).find(row=>row.id===step.parentId);
  verifyTarget(next,event,parent);
  const response=verified(next,step),draws=next.dirtyTrickDraws||={};
  const draw=draws[response.drawKey]||={call:response.call,face:crypto.randomInt(2)?'tails':'heads'};
  const lucky=require('./perk-lucky-break'),pending=event.luckyTrick;
  if(input.targetPokemonId||draw.call!==response.call)return fail('Restore the original Dirty Trick call.');
  if(!pending){
    if(input.luckyChoice)return fail('Reveal the original flip first.');
    if(lucky.availableForPlayer(next.state,response.playerId))
      return stageLucky(before,next,event,step,response,input,now,false);
  }else{
    if(pending.promptId!==step.id||response.playerId!==pending.playerId)return fail('Refresh the Dirty Trick decision.');
    if(input.luckyChoice==='compare'&&!pending.comparing){
      next.state=lucky.spendWheel(next.state,{playerId:response.playerId,id:response.id});
      draw.reroll??=crypto.randomInt(2)?'tails':'heads';
      return stageLucky(before,next,event,step,response,input,now,true);
    }
    if(input.luckyChoice!=='first'&&!(pending.comparing&&input.luckyChoice==='reroll'&&draw.reroll))
      return fail('Keep one Dirty Trick coin result.');
    delete event.luckyTrick;
  }
  const face=input.luckyChoice==='reroll'?draw.reroll:draw.face;
  const correct=face===response.call;
  const saved=event.responses.find(r=>r.id===response.id);
  let reason='Dirty Trick called '+response.call+' and flipped '+face+'. '+(correct?'The effect was negated. Committed costs and uses remain spent.':'The effect remains pending.');
  Object.assign(saved,{serverResolution:{kind,requestId:input.requestId},resolutionStatus:'resolved',resolvedAt:now});
  event.promptResolutions[step.id]={promptId:step.id,status:'resolved',resolvedAt:now,outcome:correct?'correct':'missed'};
  if(correct && parent.kind==='response'){
    saved.negatedResponseId=parent.response.id;
    Object.assign(parent.response,{resolutionStatus:'negated',resolutionOutcome:'negated-by-response',resolvedAt:now});
    event.promptResolutions[parent.id]={promptId:parent.id,status:'negated',outcome:'negated-by-response',resolvedAt:now,resolvedByPromptId:step.id};
    mirror(next,event,now);
  }else if(correct){
    event.promptResolutions[parent.id]={promptId:parent.id,status:'negated',outcome:'negated-by-response',resolvedAt:now,resolvedByPromptId:step.id};
    require('./referee-response-resolution').finishNegation(next,event,step,now);
    require('./taunt-runtime').advance(next,event,now);
    reason+=require('./class-sage').settle(next,event,now);
    syncMirror(next,event);
  }else mirror(next,event,now);
  const resolution={result:'resolved',reason,correct,face,promptId:step.id,resumedPromptId:step.parentId};
  (next.refereeResponseResolutionReceipts||={})[input.requestId]={identity:JSON.stringify([event.id,step.id,input.playerId,...(input.luckyChoice?[input.luckyChoice]:[])]),resolution};
  record(before,next,event,saved,{id:'dirty-trick-result:'+crypto.randomUUID(),type:'interaction-prompt-resolution',item:reason},now);
  return {ok:true,game:next,resolution};
}
module.exports={isResponse,offer,declare,verified,resolve,luckyView};
