"use strict";
const windows = require('./post-roll-window');
const route = require('./post-roll-route');
const { randomUUID } = require('node:crypto');
const equal = require('node:util').isDeepStrictEqual;

function wheelInteraction(game,event,sessionId,replacementId){
  if(replacementId && event.id===replacementId)return true;
  if(!sessionId)return false;
  if(event.id===sessionId)return true;
  const sessions=game.state.classAcquisitions||[],current=sessions.find(s=>s.id===sessionId),queued=sessions.find(s=>s.id===event.id);
  return Boolean(((current?.victoryRoadQueue && queued?.victoryRoadQueue)||(current?.dirtyTricksQueue && queued?.dirtyTricksQueue)) && queued.status==='queued' && event.status==='queued'
    && queued.sourceEventId===current.sourceEventId && game.rebrandOrigins?.[queued.id]?.sourceEventId===queued.sourceEventId);
}
function otherInteraction(game,sessionId,replacementId){
  return (game.state.interactionEvents||[]).some(event=>require('./interaction-situation-lifecycle').isBlocking(event)
    && !wheelInteraction(game,event,sessionId,replacementId));
}

const perks=require('./perk-runtime');
function sources(state,playerId){
  const token=inventoryToken(state,playerId);
  return perks.rerollSources(state,playerId,token?[token]:[]);
}
function availableToken(state,playerId,tokenId){
  if(tokenId===undefined)tokenId=sources(state,playerId)[0]?.id;
  if(tokenId===perks.rerollKey)return sources(state,playerId).find(r=>r.id===tokenId);
  return inventoryToken(state,playerId,tokenId);
}
function inventoryToken(state,playerId,tokenId){
  if(require('./token-control-effects').tokenActivationBlocked(state,playerId))return;
  const player=state.players.find(p=>p.id===playerId);
  return player?.inventory?.find(item=>item.id && (tokenId===undefined||item.id===tokenId) &&
    !item.reserved && !item.consumed && item.status!=='unavailable' && Number(item.quantity??1)>0 &&
    require('./token-effect-contract').inventoryDefinitionFor(item)?.id==='reroll-token' &&
    require('./token-inventory-runtime').itemAvailability(item,{state,playerId,series:state.series,gym:state.gym,
      phase:require('./provisional-declaration-runtime').phaseFor(state)}).ok);
}

// The source command authenticates the account and checks its receipt first.
function declareWheel(game,{playerId,tokenId,revision,index},source,now){
  const grave=source.kind==='double-grave';
  const adapter=grave?require('./class-double-grave-wheel'):require('./post-roll-momentum');
  const value=adapter.read(game,source);
  if(value.revision!==revision||!adapter.canReroll(game,value,playerId))throw Error('Refresh the pending wheel result.');
  if(grave&&(!Number.isInteger(index)||index<0||index>value.spin.additional.length))throw Error('Choose a current Curse Wheel result.');
  const token=tokenId&&availableToken(game.state,playerId,tokenId);
  if(!token)throw Error('Choose an available Reroll Token you own.');
  return declare(game,{playerId,optionIndex:index},token,now,{wheel:source});
}

function declare(game, command, token, now, {houseOdds=false,wheel}={}) {
  const free=token?.id===perks.rerollKey;
  if(free){
    if(!perks.rerollRemaining(game.state,command.playerId))throw Error('No free Reroll remains this Gym.');
    token=require('./perk-token-access').receipt(game.state,{perk:'reroll',definition:{id:'reroll-token',name:'Reroll'}},randomUUID());
  }
  if(houseOdds && !require('./class-ability-source').forNative(game.state,command.playerId,'gambler.house-odds'))
    throw Error('House Odds requires an active Gambler.');
  if(require('./token-control-effects').tokenActivationBlocked(game.state,command.playerId))throw Error('Embargo prevents Reroll Token use.');
  const wheelName=wheel?.kind==='bulletin'?'Bulletin Board':wheel?.kind==='double-grave'?'Curse Wheel':'Momentum Wheel';
  const isDraft=Boolean(command.battleDraft),isFormat=Boolean(command.formatReplacementId),isVictoryRoad=Boolean(command.victoryRoadRollId),isRebrand=Boolean(command.sessionId),source=wheel?wheel:isDraft?command.battleDraft:isFormat?{kind:'format-replacement',replacementId:command.formatReplacementId}:isVictoryRoad?{kind:'victory-road',rollId:command.victoryRoadRollId,stage:command.spinStage,...(command.pathStep?{pathStep:command.pathStep}:{})}:isRebrand?{kind:'rebrand',sessionId:command.sessionId}:{kind:'route',actionId:command.actionId};
  if(isDraft){
    if(isFormat||isVictoryRoad||isRebrand||command.actionId)throw Error('Choose one exact Reroll source.');
    const value=require('./post-roll-battle-draft').read(game,source);
    if(!houseOdds && value.ownerPlayerId!==command.playerId)throw Error('Only the draft recipient may reroll.');
  }
  if(isFormat){
    if(isVictoryRoad||isRebrand||command.actionId)throw Error('Choose one exact Reroll source.');
    const adapter=require('./post-roll-format-replacement'),value=adapter.read(game,source);
    if(!houseOdds && value.ownerPlayerId!==command.playerId)throw Error('Only the recipient may reroll this replacement.');
    adapter.pool(game,value.record);
    if(!free&&!(game.state.players.find(p=>p.id===command.playerId)?.inventory||[]).some(t=>t.id===token.id&&require('./token-effect-contract').inventoryDefinitionFor(t)?.id==='reroll-token'))throw Error('Choose an available Reroll Token you own.');
  }
  if(otherInteraction(game,command.sessionId,command.formatReplacementId))throw Error('Finish the pending interaction first.');
  if(!free){
    const copies = game.state.players.flatMap(p => (p.inventory || []).filter(t => t.id === token.id));
    if (copies.length !== 1 || token.reserved || token.consumed || token.status === 'unavailable' || (token.quantity !== undefined && Number(token.quantity) < 1)) throw Error('The exact Reroll Token is unavailable.');
    const available = require('./token-inventory-runtime').itemAvailability(token, { state:game.state, playerId:command.playerId, series: game.state.series, gym: game.state.gym, phase: require('./provisional-declaration-runtime').phaseFor(game.state) });
    if (!available.ok) throw Error(available.reason);
  }
  if(isVictoryRoad&&command.spinStage==='pokemon')require('./victory-road-single-reroll').pool(game.state,require('./post-roll-victory-road').read(game,source).roll,command.optionIndex);
  let next = structuredClone(game);
  // Match the existing browser's empty Battle revision collections before undo
  // captures dependencies; a later reload/save must not look like a team edit.
  const battle = next.state.phaseState?.[next.state.series + ':G' + Number(next.state.gym)]?.battlePhase;
  if (battle) { battle.revisionWindows ||= []; battle.revisionOperations ||= []; }
  const opened = windows.open(next, source);
  const id = `route-reroll:${randomUUID()}`;
  // House Odds borrows only the owner's roll eligibility. The Gambler pays and declares.
  const ownerId=opened.window.ownerPlayerId;
  if(houseOdds && ownerId===command.playerId)throw Error('Use your own roll controls for this result.');
  next = windows.begin(opened.game, opened.window.id, houseOdds ? ownerId : command.playerId, id).game;
  const state = next.state, player = state.players.find(p => p.id === command.playerId);
  const consumptionId = `token-consumption:${randomUUID()}`;
  const payment = require('./payday-costs').commit(next, { paymentId: `payday:${id}`, sourceEffectId: id, payerId: player.id,
    affectedPlayerId:isRebrand ? state.classAcquisitions.find(r=>r.id===command.sessionId)?.targetPlayerId : ownerId }, now);
  if(!free)player.inventory.splice(player.inventory.findIndex(t => t.id === token.id), 1);
  const activity = { id, actorPlayerId: player.id, sourceType: 'token-use', sourceId: 'reroll-token', type: 'encounterToken',
    title: `${player.name} used Reroll`, message: wheel?'Reroll the pending '+wheelName+' result.':isDraft?'Reroll all five Gym draft offers.':isFormat?'Reroll the replacement Format reward.':isVictoryRoad?'Reroll the pending Victory Road spin.':isRebrand?'Reroll the pending Class.':'Reroll the pending Route encounter.', status: 'open', series: state.series, gym: state.gym, phase: require('./provisional-declaration-runtime').phaseFor(state),
    createdAt: now, updatedAt: now, eventOrder: 0, transactions: [], responseTypes: ['immunity'], eligiblePlayerIds: state.players.map(p => p.id), responses: [], promptResolutions: {},
    payload: { serverRefereeOwned: true, tokenId: 'reroll-token', tokenName: 'Reroll', tokenTimingCategory: 'encounter', declarationStage: 'confirmed',
      responsesAllowed: true, consumedTokenId: token.id, consumptionRecordId: consumptionId, consumptionState: 'consumed', mutationState: 'notStarted',
      ...(wheel?.kind==='double-grave'?{graveSpinId:wheel.graveSpinId,optionIndex:command.optionIndex}:{}),
      ...(wheel?.kind==='momentum-wheel'?{momentumSpinId:wheel.momentumSpinId}:{}),
      ...(isVictoryRoad&&command.spinStage==='gate'&&Number.isInteger(command.optionIndex)?{optionIndex:command.optionIndex}:{}),
      ...(isVictoryRoad&&command.spinStage==='pokemon'?{optionIndex:require('./victory-road-single-reroll').index(require('./post-roll-victory-road').read(game,source).roll,command.optionIndex)}:{}),
      postRollWindowId: opened.window.id, formatReplacementId:command.formatReplacementId||'', victoryRoadRollId:command.victoryRoadRollId||'', rebrandSessionId:command.sessionId||'', targetType: 'roll', targetScope: 'single', resumesAfter: wheel?'Return to your '+wheelName+'.':isDraft?'Return to your Team Building draft.':isFormat?'Return to your replacement Format reward.':isVictoryRoad?'Return to your Victory Road spin.':isRebrand?'Return to the Class choice.':'Return to your Route encounter.', paydayPaymentId: payment?.id || '' } };
  if(free){
    activity.payload.fundingPerk='reroll';
    activity.title=player.name+' used a free Reroll';
    activity.message+=' Free Reroll · '+(perks.rerollRemaining(state,player.id)-1)+' left this Gym.';
  }
  if(houseOdds){
    const owner=state.players.find(p=>p.id===ownerId);
    activity.title=player.name+' used House Odds on '+owner.name+'’s roll';
    activity.payload.houseOddsOwnerId=ownerId;
  }
  (state.tokenConsumptions ||= []).unshift({ id: consumptionId, playerId: player.id, tokenId: token.id,
    ...(free?{isVirtualActivation:true,fundingPerk:'reroll',perkSeries:state.series,perkGym:Number(state.gym)}:{}), tokenDefinitionId: 'reroll-token', tokenName: 'Reroll',
    promptId: `event:${id}`, consumptionMode: 'refundIfCanceled', refundStatus: 'not-refunded', refundedAt: '', refundReason: '', restoredTokenId: '', restoredByResponseId: '', restoredAt: '', eventOrder: 0, linkedEventId: id, linkedResponseId: '', status: 'consumed', quantity: 1, consumedAt: now, source: 'route-reroll-confirmation', inventoryItem: structuredClone(token) });
  (next.refereeDeclarationReceipts ||= {})[id] = { identity: JSON.stringify([id, consumptionId, player.id]), confirmedAt: now };
  (state.interactionEvents ||= []).unshift(activity);
  (state.liveTable ||= {}).currentPendingEventId = id;
  const priority = require('./referee-priority');
  const current = priority.ensureInteractionPromptPriority(activity, priority.currentInteractionPromptStep(activity), state);
  require('./interaction-situation-lifecycle').syncActivity(activity, { status: 'awaitingResponse', actingPlayerId: current.currentPriorityPlayerId || '',
    requiredAction: 'Respond or choose No Response.', blockingReason: 'Finish the Reroll response chain.', resumesAfter: activity.payload.resumesAfter }, { now });
  (next.activity ||= []).unshift(structuredClone(activity));
  (state.log ||= []).unshift({ id: `reroll-declaration:${id}`, action: 'token', category: 'tokens', type: 'interaction-declaration',
    title: activity.title, item: activity.message, linkedEventId: id, playerIds: [player.id], timestamp: now, undoable: false });
  return next;
}

function finish(game, activity, outcome) {
  if (activity.payload?.tokenId !== 'reroll-token' && !require('./class-drag-under-command').isRoot(activity)) return;
  const window = windows.windowFor(game, activity.payload.postRollWindowId).window;
  const key = JSON.stringify([window.identity, window.revision,...(Number.isInteger(activity.payload.optionIndex)?[activity.payload.optionIndex]:[])]);
  const replay = game.postRollReplay?.[key];
  const isMomentum=window.source.kind==='momentum-wheel',isGrave=window.source.kind==='double-grave';
  const isDraft=window.source.kind==='battle-draft',isRebrand=window.source.kind==='rebrand',isVictoryRoad=window.source.kind==='victory-road',isFormat=window.source.kind==='format-replacement';
  const result = windows.finish(game, activity.payload.postRollWindowId, activity.id, outcome, {optionIndex:activity.payload.optionIndex,...(require('./class-drag-under-command').isRoot(activity)?{sourceKind:'drag-under'}:{}),...(replay ? (isDraft||isRebrand||isVictoryRoad||isFormat||isMomentum||isGrave||window.source.kind==='bulletin'?{result:replay}:typeof replay==='object'?{hazardReplay:replay}:{ residentId: replay }) : {})});
  if(window.source.kind==='bulletin'){
    const ref=window.source;
    game.postRollWindows=result.game.postRollWindows.map(w=>w.id===window.id?{...w,status:'accepted'}:w);
    if(outcome==='resolved'){
      game.state.bulletinBoardSessions=result.game.state.bulletinBoardSessions;
      const session=game.state.bulletinBoardSessions.find(v=>v.id===ref.visitId);
      game.postRollReplay={...game.postRollReplay,[key]:structuredClone(session.quests[ref.index])};
    }
    return;
  }
  if(isGrave){
    if(outcome==='resolved'){
      const {spin}=require('./class-double-grave-wheel').read(result.game,window.source);
      game.postRollReplay={...game.postRollReplay,[key]:[spin.result,...spin.additional][activity.payload.optionIndex]};
    }
    game.postRollWindows=result.game.postRollWindows;
    game.doubleGraveSpins=result.game.doubleGraveSpins;
    return;
  }
  if (outcome === 'resolved') {
    const replacement = isMomentum?{draw:require('./post-roll-momentum').read(result.game,window.source,{allowTerminal:true}).spin.draw}:isDraft?require('./post-roll-battle-draft').read(result.game,window.source).record.offers[window.ownerPlayerId]:isFormat?require('./post-roll-format-replacement').read(result.game,window.source).record.draws.at(-1).result:isVictoryRoad?require('./post-roll-victory-road').read(result.game,window.source).roll[window.source.stage==='token-draft'?'tokenDraft':window.source.stage==='pokemon'?'pokemonBatch':window.source.stage==='candy'?'candyBatch':window.source.stage==='gate'?'gateId':'sliceId']:isRebrand?require('./post-roll-rebrand').read(result.game,window.source,{allowTerminal:true}).session.rolls.at(-1).result:(()=>{const r=route.read(result.game,window.source,{allowTerminal:true}).result.revisions.at(-1);return r.kind==='infestation'?structuredClone(r):r.residentId;})();
    const vrRoll=isVictoryRoad?result.game.victoryRoad.rolls.find(r=>r.id===window.source.rollId):null;
    let retained=replacement;
    if(window.source.pathStep){
      const position=Math.floor(activity.payload.optionIndex/3);
      retained={position,row:vrRoll.championPath.gates[position]};
    }
    if(vrRoll?.personalGateIds && window.source.stage==='gate')retained=vrRoll.personalGateIds[activity.payload.optionIndex];
    if(vrRoll?.gateId==='token' && window.source.stage==='slice'){
      const landing=vrRoll.tokenWheel.landing;
      retained=require('./victory-road-mortgage').isReplacement(game,vrRoll)?{slotId:landing.id,tokenId:landing.tokenId}:landing.id;
    }
    // Career Counselor retains its private pair under the acquisition key, with no single result yet.
    game.postRollReplay = isRebrand && !retained ? result.game.postRollReplay : { ...game.postRollReplay, [key]: retained };
  }
  // Preserve references held by the enclosing Referee transaction.
  game.postRollWindows = result.game.postRollWindows;
  if(isMomentum){game.momentumWheel=result.game.momentumWheel;return;}
  if(isDraft){game.battleDraftLedger=result.game.battleDraftLedger;return;}
  if(isFormat){game.formatReplacementLedger=result.game.formatReplacementLedger;return;}
  if(isVictoryRoad){game.victoryRoad=result.game.victoryRoad;return;}
  if(result.game.cartographerReplay)game.cartographerReplay=result.game.cartographerReplay;
  game.state.v2 = result.game.state.v2;
  if(!isRebrand)for(const field of ["players","lingeringStatuses","interactionEvents","moneyLedger","liveTable","classStateByPlayerId","doubleMajor"]){
    if(Object.hasOwn(result.game.state,field))game.state[field]=result.game.state[field];
  }
  if(isRebrand){
    game.state.classAcquisitions=result.game.state.classAcquisitions;
    const session=game.state.classAcquisitions.find(s=>s.id===window.source.sessionId);
    const counselor=require('./perk-career-counselor');
    if(counselor.pending(session))counselor.prompt(game.state,session);
  }
}
function resolve(game, activity) {
  try { finish(game, activity, 'resolved'); return { result: 'resolved', reason: 'The pending result was rerolled. Choose whether to keep it or reroll again.', statusIds: [] }; }
  catch (error) { return { result: 'systemFailure', reason: error.message }; }
}
function capture(before, after, activityId) {
  const activity = after.state.interactionEvents?.find(a => a.id === activityId);
  const screechLoss=activity?.payload?.classAbility==='screech' && activity.payload.routeActionId && activity.payload.postRollWindowId;
  if (activity?.payload?.tokenId !== 'reroll-token' && !screechLoss && !require('./class-drag-under-command').isRoot(activity)) return null;
  const id = activity.payload.postRollWindowId;
  const source=after.postRollWindows?.find(w=>w.id===id)?.source;
  if(source?.kind==='bulletin'){
    const draft=g=>structuredClone(g.state.bulletinBoardSessions.find(v=>v.id===source.visitId));
    const row=g=>structuredClone(g.postRollWindows.find(w=>w.id===id));
    return {id,before:row(before),after:row(after),bulletin:{before:draft(before),after:draft(after)}};
  }
  if(source?.kind==='momentum-wheel'||source?.kind==='double-grave'){
    const grave=source.kind==='double-grave';
    const spin=g=>structuredClone(grave?g.doubleGraveSpins.find(s=>s.id===source.graveSpinId):
      g.momentumWheel.spins.find(s=>s.id===source.momentumSpinId));
    const row=g=>structuredClone(g.postRollWindows.find(w=>w.id===id));
    return {id,before:row(before),after:row(after),[grave?'grave':'momentum']:{before:spin(before),after:spin(after)}};
  }
  return { ...(source?.kind==='battle-draft'?{battleDraft:{sourceId:source.sourceId,before:structuredClone(before.battleDraftLedger[source.sourceId]),after:structuredClone(after.battleDraftLedger[source.sourceId])}}:{}),id, before: structuredClone(before.postRollWindows?.find(w => w.id === id)), after: structuredClone(after.postRollWindows?.find(w => w.id === id)),...(source?.kind==='format-replacement'?{formatReplacement:{id:source.replacementId,before:structuredClone(before.formatReplacementLedger.records.find(r=>r.id===source.replacementId)),after:structuredClone(after.formatReplacementLedger.records.find(r=>r.id===source.replacementId))}}:{}),...(source?.kind==='victory-road'?{victoryRoad:{rollId:source.rollId,before:structuredClone(before.victoryRoad.rolls.find(r=>r.id===source.rollId)),after:structuredClone(after.victoryRoad.rolls.find(r=>r.id===source.rollId))}}:{}) };
}
function reason(game, decision) {
  const saved = decision.postRollPrivate;
  if(saved?.screechAward){
    const reason=require('./class-screech-gate').awardUndoReason(game,saved.screechAward);
    if(reason)return reason;
  }
  if(saved?.bulletin&&!equal(game.state.bulletinBoardSessions?.find(v=>v.id===saved.bulletin.after.id),saved.bulletin.after))
    return 'Undo later quest decisions first.';
  if(saved?.grave&&!equal(game.doubleGraveSpins?.find(row=>row.id===saved.grave.after.id),saved.grave.after))
    return 'Undo later Double Grave choices first.';
  if(saved?.momentum?.extra&&!equal(game.momentumWheel?.spins.find(s=>s.id===saved.momentum.extra.id),saved.momentum.extra))
    return 'Undo the additional Momentum reward first.';
  if(saved?.momentum&&!equal(game.momentumWheel?.spins.find(s=>s.id===saved.momentum.after.id),saved.momentum.after))
    return 'Undo later Momentum Wheel choices first.';
  if(saved?.battleDraft&&!equal(game.battleDraftLedger?.[saved.battleDraft.sourceId],saved.battleDraft.after))return 'Undo later Gym draft choices first.';
  if(saved?.formatReplacement&&!equal(game.formatReplacementLedger?.records.find(r=>r.id===saved.formatReplacement.id),saved.formatReplacement.after))return 'Undo later Format replacement choices first.';
  if(saved?.victoryRoad&&!equal(game.victoryRoad?.rolls.find(r=>r.id===saved.victoryRoad.rollId),saved.victoryRoad.after))return 'Undo later Victory Road choices or rewards first.';
  return saved && !equal(game.postRollWindows?.find(w => w.id === saved.id), saved.after) ? 'Undo later changes to this roll decision first.' : '';
}
function reverse(game, decision, wholeUse) {
  const saved = decision.postRollPrivate;
  if (saved) {
    if(saved.bulletin)game.state.bulletinBoardSessions=game.state.bulletinBoardSessions.map(v=>
      v.id===saved.bulletin.after.id?structuredClone(saved.bulletin.before):v);
    if(saved.grave)game.doubleGraveSpins=game.doubleGraveSpins.map(row=>
      row.id===saved.grave.after.id?structuredClone(saved.grave.before):row);
    if(saved.momentum)game.momentumWheel={...game.momentumWheel,spins:game.momentumWheel.spins.filter(s=>s.id!==saved.momentum.extra?.id).map(s=>
      s.id===saved.momentum.after.id?structuredClone(saved.momentum.before):s)};
    if(saved.battleDraft)game.battleDraftLedger={...game.battleDraftLedger,[saved.battleDraft.sourceId]:structuredClone(saved.battleDraft.before)};
    if(saved.formatReplacement)game.formatReplacementLedger={...game.formatReplacementLedger,records:game.formatReplacementLedger.records.map(r=>r.id===saved.formatReplacement.id?structuredClone(saved.formatReplacement.before):r)};
    if(saved.screechAward)require('./class-screech-gate').reverseAward(game,saved.screechAward);
    if(saved.gateEventId)game.victoryRoad={...game.victoryRoad,events:game.victoryRoad.events.filter(e=>e.id!==saved.gateEventId)};
    if(saved.victoryRoad)game.victoryRoad={...game.victoryRoad,rolls:game.victoryRoad.rolls.map(r=>r.id===saved.victoryRoad.rollId?structuredClone(saved.victoryRoad.before):r)};
    game.postRollWindows = (game.postRollWindows || []).filter(w => w.id !== saved.id);
    if (saved.before) game.postRollWindows.push(structuredClone(saved.before));
  }
  if (wholeUse) {
    const activity = game.state.interactionEvents.find(a => a.id === decision.activityId);
    const window = game.postRollWindows?.find(w => w.id === activity?.payload?.postRollWindowId);
    if (window?.pendingEffectId === activity.id) {
      // These decisions already live on the draft or comparison. Do not strand
      // a second open window when a host also reverses the underlying choice.
      if((window.source.kind==='bulletin'||window.source.pathStep)&&!window.resolvedEffects.length)
        game.postRollWindows=game.postRollWindows.filter(w=>w.id!==window.id);
      else {window.status='decision';window.pendingEffectId='';}
    }
  }
}

function pendingClassCancellation(game, activityId) {
  const state = game.state;
  const activity = state.interactionEvents?.find(row => row.id === activityId);
  if (activity?.status !== 'open' || activity.payload?.tokenId !== 'reroll-token'
    || !activity.payload.rebrandSessionId || activity.payload.mutationState !== 'notStarted'
    || activity.payload.declarationStage !== 'confirmed' || activity.payload.lingeringAromaDeclarationCostOperationId
    || !require('./referee-legacy-authority').hasAuthoritativeDeclaration(game, activityId)) throw Error('This Class Reroll is no longer pending.');
  if ((activity.responses || []).length || (activity.transactions || []).length) throw Error('Undo recorded responses before canceling this Reroll.');
  const { window, value } = windows.windowFor(game, activity.payload.postRollWindowId);
  if (window.source.kind !== 'rebrand' || window.source.sessionId !== activity.payload.rebrandSessionId
    || window.status !== 'responding' || window.pendingEffectId !== activity.id || window.ownerPlayerId !== (activity.payload.houseOddsOwnerId || activity.actorPlayerId)) throw Error('The saved Class result changed.');
  const records = (state.tokenConsumptions || []).filter(row => row.linkedEventId === activityId && row.status !== 'refunded');
  const [record] = records;
  if (records.length !== 1 || record.id !== activity.payload.consumptionRecordId || record.status !== 'consumed'
    || record.source !== 'route-reroll-confirmation' || record.tokenDefinitionId !== 'reroll-token'
    || record.playerId !== activity.actorPlayerId || !record.tokenId || record.inventoryItem?.id !== record.tokenId) throw Error('The original Reroll Token could not be verified.');
  const decision = { id: `cancel-class-reroll:${activityId}`, activityId, playerId: record.playerId, changes: [],
    wholeUse: { consumptionId: record.id, token: record.inventoryItem, originalIndex: -1 } };
  const blocked = require('./referee-resolution-undo').wholeUseReason(game, decision);
  if (blocked) throw Error(blocked);
  return { decision, result: value.session.rolls.at(-1).result };
}

module.exports = { availableToken, declareWheel, wheelInteraction, otherInteraction, declare, finish, resolve, capture, reason, reverse, pendingClassCancellation };

module.exports.sources=sources;
