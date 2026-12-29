'use strict';
const { randomUUID } = require('node:crypto');
const equal = require('node:util').isDeepStrictEqual;
const drag = require('./class-drag-under');
const windows = require('./post-roll-window');
const declarations = require('./perk-referee-declaration');
const payday = require('./payday-costs');
const isRoot = event => event?.sourceType === 'class-activation' && event.payload?.classAbility === 'drag-under';
const fail = (error, status = 409) => ({ ok:false, error, status });

const rewardStages = {pokemon:'Pokémon reward draw','token-draft':'Token Draft',candy:'Candy Jar',gate:'Gate wheel',slice:'reward wheel'};
const acceptedField = {pokemon:'pokemonAcceptedAt','token-draft':'tokenDraftAcceptedAt',candy:'candyAcceptedAt',gate:'gateAcceptedAt',slice:'sliceAcceptedAt'};
function rewardRef(input) {
  const indexed=input.optionIndex!==undefined;
  const validIndex=indexed ? ['pokemon','gate'].includes(input.spinStage) && Number.isSafeInteger(input.optionIndex) && input.optionIndex>=0
    : input.spinStage!=='pokemon';
  if (!Object.hasOwn(rewardStages,input.spinStage) || input.actionId!==undefined || !validIndex)
    throw Error('Choose one pending Victory Road roll.');
  return {kind:'victory-road',rollId:input.rollId,stage:input.spinStage};
}
function readReward(game,ref) {
  const adapter=require('./post-roll-victory-road'), value=adapter.read(game,ref);
  if (value.roll[acceptedField[ref.stage]] || !adapter.canReroll(game,value,value.ownerPlayerId))
    throw Error('This reward draw has already closed.');
  return value;
}
function validateReward(game,ref,optionIndex) {
  const value=readReward(game,ref);
  if(ref.stage==='gate') {
    const personal=value.roll.personalGateIds;
    if (personal ? !personal[optionIndex] || value.roll.roadToll?.paid && value.roll.roadToll.optionIndex===optionIndex : optionIndex!==undefined)
      throw Error('Choose an available Gate for this spin.');
  }
  if(ref.stage==='slice' && value.roll.gateId!=='token')require('./victory-road-eligibility').pool(game,value.roll);
  if(ref.stage==='pokemon') require('./victory-road-single-reroll').pool(game.state,value.roll,optionIndex);
}
function pendingRewardStage(roll) {
  if (roll.tokenDraft) return 'token-draft';
  if (roll.pokemonBatch) return 'pokemon';
  if (roll.candyBatch) return 'candy';
  if (roll.stage==='gate-selected') return 'gate';
  if (roll.stage==='reward-pending') return 'slice';
  return '';
}
function rewardOptions(game,excludeOwner,price) {
  const rolls=[];
  if (!game.victoryRoad?.rolls?.length || require('./post-payout-boundary').entryReason(game)) return rolls;
  for (const roll of game.victoryRoad.rolls) {
    const spinStage=pendingRewardStage(roll);
    if (roll.playerId===excludeOwner || !spinStage || roll.rewardStatus!=='pending' || roll.series!==game.state.series || roll.gym!==Number(game.state.gym)) continue;
    const ref={kind:'victory-road',rollId:roll.id,stage:spinStage};
    const saved=game.postRollWindows?.find(w=>equal(w.source,ref));
    if (saved && saved.status!=='decision') continue;
    try {
      const value=readReward(game,ref);
      if (saved && saved.revision!==value.revision) continue;
      const trainer=game.state.players.find(p=>p.id===value.ownerPlayerId)?.name||'Trainer';
      const choice={rollId:roll.id,spinStage,revision:value.revision,trainer,...price?.(value.ownerPlayerId)};
      // Present positions only. Validate the replacement pool at confirmation,
      // as the spin command does, without computing the catalog for every viewer.
      if(spinStage==='pokemon') roll.pokemonBatch.options.forEach((_,optionIndex)=>rolls.push({...choice,optionIndex}));
      else if(spinStage==='gate' && roll.personalGateIds)roll.personalGateIds.forEach((_,optionIndex)=>{
        if (!roll.roadToll?.paid || roll.roadToll.optionIndex!==optionIndex) rolls.push({...choice,optionIndex});
      });
      else rolls.push(choice);
    } catch { /* Stale entitlements do not offer reroll decisions. */ }
  }
  return rolls;
}

function reviewChoices(game,excludeOwner,price) {
  const choices=[];
  function add(ref,adapter,idField,id){
    if(require('./referee-route-reroll').otherInteraction(game,ref.sessionId,ref.replacementId))return;
    try {
      const value=adapter.read(game,ref),saved=game.postRollWindows?.find(w=>equal(w.source,ref));
      if(value.ownerPlayerId===excludeOwner)return;
      if(ref.kind==='rebrand' && !require('./rebrand-acquisition').eligible(game.state,value.session.targetPlayerId,value.session.previousClass).length)return;
      if(ref.kind==='format-replacement' && !adapter.pool(game,value.record).length)return;
      if(saved && (saved.status!=='decision' || saved.revision!==value.revision))return;
      choices.push({[idField]:id,revision:value.revision,...price?.(value.ownerPlayerId),trainer:game.state.players.find(p=>p.id===value.ownerPlayerId)?.name||'Trainer'});
    } catch { /* A stale review cannot be rerolled. */ }
  }
  for(const session of game.state.classAcquisitions||[])if(session.status==='review')
    add({kind:'rebrand',sessionId:session.id},require('./post-roll-rebrand'),'sessionId',session.id);
  for(const record of game.formatReplacementLedger?.records||[])if(record.status==='review')
    add({kind:'format-replacement',replacementId:record.id},require('./post-roll-format-replacement'),'replacementId',record.id);
  return choices;
}
function pendingRolls(game,excludeOwner,price){
  const s=game.state;
  const blocked=(s.interactionEvents||[]).some(require('./interaction-situation-lifecycle').isBlocking);
  const records=[...(s.v2?.actionPhaseBySeriesId?.[s.series]?.actions||[]),...(s.v2?.routeEffectOperationsBySeriesId?.[s.series]||[])];
  const route=require('./post-roll-route'), rolls=reviewChoices(game,excludeOwner,price);
  if(blocked && !rolls.length)return [];
  const pendingIds=new Set((s.v2?.routeEncounterBySeriesId?.[s.series]?.routes||[]).flatMap(r=>(r.encounterResults||[]).filter(row=>row.status==='unresolved').map(row=>row.resultId)));
  for (const record of blocked?[]:records) {
    if (!pendingIds.has(record.resultId) || Number(record.gym)!==Number(s.gym)) continue;
    const ref={kind:'route',actionId:record.actionId||record.operationId};
    try {
      const value=route.read(game,ref);
      const window=game.postRollWindows?.find(w=>w.source.kind==='route' && w.source.actionId===ref.actionId);
      if (value.ownerPlayerId!==excludeOwner && (!window || window.status==='decision' && window.revision===value.revision) && route.canReroll(game,value,value.ownerPlayerId))
        rolls.push({actionId:ref.actionId,revision:value.revision,
          ...(price?{routeNumber:value.result.routeNumber,...price(value.ownerPlayerId)}:{}),trainer:s.players.find(p=>p.id===value.ownerPlayerId)?.name||'Trainer'});
    } catch { /* Completed and stale Route records have no pending roll. */ }
  }
  if(!blocked){
    rolls.push(...rewardOptions(game,excludeOwner,price));
    for(const row of require('./modifier-battle-drafts').pendingRerollChoices(game)){
      if(row.draftPlayerId!==excludeOwner)rolls.push({...row,...price?.(row.draftPlayerId)});
    }
  }
  return rolls;
}

function options(game,playerId,copySource) {
  const s=game.state, source=copySource||require('./class-ability-source').forAbility(s,playerId,'fisherman.drag-under');
  if (!source?.record || !source.instanceId) return null;
  const rookie=require('./class-rookie-interference');
  const leaders=rookie.source(s,playerId)?.record?rookie.leaders(s):[];
  const excluded=leaders.length===1&&leaders[0]!==playerId?leaders[0]:undefined;
  // Quote the validated owner while building each copy choice. Never send the
  // underlying draw, and keep the native Fisherman and House Odds rows unchanged.
  const price=copySource?affectedPlayerId=>{
    try{
      return {fee:payday.quote(s,{payerId:playerId,affectedPlayerId}).reduce((sum,p)=>sum+p.amount,0)};
    }catch{return {fee:null};}
  }:null;
  const rows=pendingRolls(game,excluded,price);
  if (!require('./referee-route-reroll').otherInteraction(game)){
    for(const row of require('./post-roll-momentum').choices(game,excluded)){
      const fee=price?.(game.momentumWheel.spins.find(spin=>spin.id===row.momentumSpinId).playerId);
      rows.push({...row,...fee});
    }
  }
  const rolls=price?rows.filter(row=>Number.isSafeInteger(row.fee)):rows;
  if (!rolls.length) return null;
  const donors=[];
  for (const p of s.pokemonRecords||[]) {
    if (p.trainerId!==playerId) continue;
    try { drag.eligibleDonor(game,playerId,p.id); donors.push({id:p.id,name:p.nickname||p.currentSpecies||p.name}); }
    catch { /* Unavailable roster records cannot pay the cost. */ }
  }
  return donors.length?{playerId,rolls,donors}:null;
}

function execute(game,userId,input,now=new Date().toISOString(),copy) {
  const {playerId,pokemonId,actionId,requestId,revision} = input;
  if (!userId) return fail('Sign in to use Drag Under.',401);
  if (!require('./room-authority').controlledTrainerIds(game,userId).includes(playerId)) return fail('Only the Fisherman may declare Drag Under.',403);
  const reward=input.rollId!==undefined;
  const draft=input.draftSourceId!==undefined || input.draftModifierId!==undefined || input.draftPlayerId!==undefined;
  const review=input.sessionId!==undefined || input.replacementId!==undefined;
  const momentum=input.momentumSpinId!==undefined;
  if(momentum && (review || draft || reward || actionId!==undefined))return fail('Choose one pending wheel.',400);
  if(review && (draft || reward || actionId!==undefined || input.sessionId!==undefined && input.replacementId!==undefined))return fail('Choose one pending wheel.',400);
  if (draft && (reward || actionId!==undefined || ![input.draftSourceId,input.draftModifierId,input.draftPlayerId].every(id=>typeof id==='string' && id.trim() && id.length<=200)))
    return fail('Choose one pending Gym draft.',400);
  if (!reward && (input.spinStage!==undefined || input.optionIndex!==undefined)) return fail('Choose a single pending roll.',400);
  const targetId=momentum?input.momentumSpinId:review?(input.sessionId??input.replacementId):draft?input.draftPlayerId:reward?input.rollId:actionId;
  const validId=(id,limit)=>typeof id==='string' && id.trim() && id.length<=limit;
  if (!validId(targetId,momentum||review?300:160) || !validId(pokemonId,160) || !validId(requestId,160) || !Number.isInteger(revision))
    return fail('Choose a current roll and an owned Water- or Ice-type Pokémon.',400);
  let ref;
  try { ref=momentum?{kind:'momentum-wheel',momentumSpinId:targetId}:review?(input.sessionId!==undefined?{kind:'rebrand',sessionId:input.sessionId}:{kind:'format-replacement',replacementId:input.replacementId}):draft?{kind:'battle-draft',sourceId:input.draftSourceId,modifierId:input.draftModifierId,playerId:input.draftPlayerId}:reward?rewardRef(input):{kind:'route',actionId}; } catch(error){return fail(error.message,400);}
  const fingerprint=JSON.stringify(['drag-under',playerId,pokemonId,(momentum||reward||draft||review)?ref:actionId,revision,...(reward?[input.optionIndex]:[])]);
  const receipt = (game.rosterReceipts||[]).find(r=>r.id===requestId && r.userId===userId);
  if (receipt) return receipt.fingerprint===fingerprint?{ok:true,duplicate:true,game}:fail('That request was already used.');
  if (!Number.isInteger(input.expectedVersion) || game.version!==input.expectedVersion) return fail('Refresh the current roll before declaring Drag Under.');
  if (require('./referee-route-reroll').otherInteraction(game,ref.sessionId,ref.replacementId)) return fail('Finish the current interaction first.');
  try {
    if(review && !reviewChoices(game).some(c=>c.revision===revision && c.sessionId===ref.sessionId && c.replacementId===ref.replacementId))return fail('Refresh the current wheel before declaring Drag Under.');
    if (draft) require('./modifier-battle-drafts').pendingReroll(game,ref);
    if (reward) {
      const reason=require('./post-payout-boundary').entryReason(game);
      if(reason)return fail(reason);
      validateReward(game,ref,input.optionIndex);
    }
    const opened = windows.open(structuredClone(game),ref);
    const next = opened.game, declaration = drag.prepare(next,opened.window.id,playerId,pokemonId,copy);
    if (revision!==declaration.revision) return fail('That roll has already changed.');
    const donor = require('./roster-commands').releaseTarget(next,playerId,pokemonId);
    if (declaration.ownerPlayerId!==playerId) payday.quote(next.state,{affectedPlayerId:declaration.ownerPlayerId,payerId:playerId});
    if (require('./class-shelter-release').open(next,input,donor,userId,fingerprint,now,{declaration,...(input.optionIndex!==undefined?{optionIndex:input.optionIndex}:{})}))
      return {ok:true,game:next};
    const result = publish(next,declaration,now,input.optionIndex);
    (result.game.rosterReceipts||=[]).push({id:requestId,userId,fingerprint});
    return result;
  } catch(error) { return fail(error.message); }
}

function publish(game,declaration,now,optionIndex) {
  const {source}=windows.windowFor(game,declaration.windowId).window;
  const reward=source.kind==='victory-road';
  if(reward)validateReward(game,source,optionIndex);
  if(source.kind==='battle-draft')require('./modifier-battle-drafts').pendingReroll(game,source);
  const label=source.kind==='momentum-wheel'?'Momentum Wheel':source.kind==='rebrand'?'Class wheel':source.kind==='format-replacement'?'Format replacement wheel':source.kind==='battle-draft'?(source.modifierId==='move-draft'?'Move Draft':'Ability Draft'):reward?rewardStages[source.stage]:'Route encounter';
  const activityId = 'drag-under:'+randomUUID();
  const {game:next,decision:release} = drag.commitRelease(game,declaration,activityId,now);
  const payment = declaration.ownerPlayerId!==declaration.playerId && payday.commit(next,{affectedPlayerId:declaration.ownerPlayerId,payerId:declaration.playerId,sourceEffectId:activityId,paymentId:activityId},now);
  declarations.publishInSourceWindow(next,{activityId,playerId:declaration.playerId},null,{
    title:'Drag Under',tokenId:'drag-under',tokenName:'Drag Under',sourceType:'class-activation',
    message:'Respond before the '+label+' is rerolled.',summary:'Declared Drag Under on the '+label+'.',
    logType:'drag-under-declaration',undoType:'undoDragUnder',
    payload:{classAbility:'drag-under',...(declaration.copy?{actorCopy:declaration.copy}:{}),postRollWindowId:declaration.windowId,...(source.momentumSpinId?{momentumSpinId:source.momentumSpinId}:{}),...(source.sessionId?{rebrandSessionId:source.sessionId}:{}),...(source.replacementId?{formatReplacementId:source.replacementId}:{}),...(reward?{victoryRoadRollId:source.rollId}:{}),...(optionIndex!==undefined?{optionIndex}:{})}
  },now);
  Object.assign(next.undoFoundation.decisions.at(-1),{release,...(declaration.copy?{quickChange:declaration.copy}:{}),paymentId:payment?.id||'',...(optionIndex!==undefined?{optionIndex}:{})});
  next.version++; next.updatedAt=now;
  return {ok:true,game:next};
}
function checkShelter(game,start) {
  const saved=start.continuation.declaration;
  const {source}=windows.windowFor(game,saved.windowId).window;
  if(source.kind==='battle-draft')require('./modifier-battle-drafts').pendingReroll(game,source);
  if(source.kind==='victory-road')validateReward(game,source,start.continuation.optionIndex);
  if (!equal(saved,drag.prepare(game,saved.windowId,saved.playerId,saved.pokemonId,saved.copy))) throw Error('Restore the original Drag Under declaration first.');
}
function verify(game,event) {
  const d=game.undoFoundation?.decisions.find(d=>d.type==='undoDragUnder' && d.activityId===event.id && d.status==='available');
  if (!isRoot(event)||event.payload.tokenId!=='drag-under'||!d||d.playerId!==event.actorPlayerId||
      d.optionIndex!==event.payload.optionIndex||d.release.windowId!==event.payload.postRollWindowId||d.release.id!==event.id)
    throw Error('The Drag Under declaration could not be verified.');
  return d;
}
function resumeReview(game,event) {
  const stoppedScreech=event?.payload?.classAbility==='screech'&&event.payload.teamRoll?.kind==='format-replacement'&&
    ['negated','delayed','canceledRefunded'].includes(event.resolution);
  if(stoppedScreech || event?.payload?.houseOddsOwnerId && event.payload.tokenId==='reroll-token'){
    const review=event.payload.rebrandSessionId || event.payload.formatReplacementId;
    if(review && game.state.interactionEvents.some(e=>e.id===review && require('./interaction-situation-lifecycle').isBlocking(e)))
      game.state.liveTable={...game.state.liveTable,currentPendingEventId:review};
    return;
  }
  if(!isRoot(event) || !event.payload.rebrandSessionId && !event.payload.formatReplacementId)return;
  const d=verify(game,event);
  const source=game.postRollWindows.find(w=>w.id===d.release.windowId)?.source;
  const candidates=[d.release.vultureOffer?.id,...(d.release.coldStorageAwards||[]),source?.sessionId,source?.replacementId];
  const pending=candidates.find(id=>id && game.state.interactionEvents.some(e=>e.id===id && require('./interaction-situation-lifecycle').isBlocking(e)));
  if(pending)game.state.liveTable={...game.state.liveTable,currentPendingEventId:pending};
}
function reason(game,d) {
  const event=game.state.interactionEvents?.find(e=>e.id===d.activityId);
  if (event?.status!=='open'||event.responses?.length) return 'Undo later Referee decisions before correcting Drag Under.';
  try {
    verify(game,event);
    drag.checkUndoRelease(game,d.release);
    return d.paymentId?payday.undoReason(game,d.paymentId):'';
  } catch(error) { return error.message; }
}
function reverse(game,d) {
  Object.assign(game,drag.undoRelease(game,d.release));
  if (d.paymentId) {
    // Payday returns a cloned game. Keep the live undo store and its request receipts.
    const refunded=payday.reverse(game,d.paymentId);
    game.state=refunded.state;
    game.paydayPaymentReceipts=refunded.paydayPaymentReceipts;
  }
  declarations.remove(game,d.activityId);
  require('./class-cold-storage').syncPending(game);
}
module.exports={pendingRolls,validateReward,options,execute,isRoot,verify,resumeReview,checkShelter,publish,reason,reverse};
