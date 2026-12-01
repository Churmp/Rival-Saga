"use strict";
const windows = require('./post-roll-window');
const route = require('./post-roll-route');
const { randomUUID } = require('node:crypto');
const equal = require('node:util').isDeepStrictEqual;

// Called after the Route command authenticates the account and checks its receipt.
function declare(game, command, token, now) {
  const isFormat=Boolean(command.formatReplacementId),isVictoryRoad=Boolean(command.victoryRoadRollId),isRebrand=Boolean(command.sessionId),source=isFormat?{kind:'format-replacement',replacementId:command.formatReplacementId}:isVictoryRoad?{kind:'victory-road',rollId:command.victoryRoadRollId,stage:command.spinStage}:isRebrand?{kind:'rebrand',sessionId:command.sessionId}:{kind:'route',actionId:command.actionId};
  if(isFormat){
    if(isVictoryRoad||isRebrand||command.actionId)throw Error('Choose one exact Reroll source.');
    const adapter=require('./post-roll-format-replacement'),value=adapter.read(game,source);
    if(value.ownerPlayerId!==command.playerId)throw Error('Only the recipient may reroll this replacement.');
    adapter.pool(game,value.record);
    if(require('./token-control-effects').playerHasEmbargo(game.state,command.playerId))throw Error('Embargo prevents Reroll Token use.');
    if(!(game.state.players.find(p=>p.id===command.playerId)?.inventory||[]).some(t=>t.id===token.id&&require('./token-effect-contract').inventoryDefinitionFor(t)?.id==='reroll-token'))throw Error('Choose an available Reroll Token you own.');
  }
  const queueSibling=e=>{
    if(!isRebrand)return false;
    const sessions=game.state.classAcquisitions||[],current=sessions.find(s=>s.id===command.sessionId),queued=sessions.find(s=>s.id===e.id);
    return current?.victoryRoadQueue&&queued?.victoryRoadQueue&&queued.status==='queued'&&e.status==='queued'
      &&queued.sourceEventId===current.sourceEventId&&game.rebrandOrigins?.[queued.id]?.sourceEventId===queued.sourceEventId;
  };
  if ((game.state.interactionEvents || []).some(e=>e.id!==command.sessionId&&!(isFormat&&e.id===command.formatReplacementId)&&!queueSibling(e)&&require('./interaction-situation-lifecycle').isBlocking(e))) throw Error('Finish the pending interaction first.');
  const copies = game.state.players.flatMap(p => (p.inventory || []).filter(t => t.id === token.id));
  if (copies.length !== 1 || token.reserved || token.consumed || token.status === 'unavailable' || (token.quantity !== undefined && Number(token.quantity) < 1)) throw Error('The exact Reroll Token is unavailable.');
  const available = require('./token-inventory-runtime').itemAvailability(token, { series: game.state.series, gym: game.state.gym, phase: require('./provisional-declaration-runtime').phaseFor(game.state) });
  if (!available.ok) throw Error(available.reason);
  if(isVictoryRoad&&command.spinStage==='pokemon')require('./victory-road-single-reroll').pool(game.state,require('./post-roll-victory-road').read(game,source).roll,command.optionIndex);
  let next = structuredClone(game);
  // Match the existing browser's empty Battle revision collections before undo
  // captures dependencies; a later reload/save must not look like a team edit.
  const battle = next.state.phaseState?.[next.state.series + ':G' + Number(next.state.gym)]?.battlePhase;
  if (battle) { battle.revisionWindows ||= []; battle.revisionOperations ||= []; }
  const opened = windows.open(next, source);
  const id = `route-reroll:${randomUUID()}`;
  next = windows.begin(opened.game, opened.window.id, command.playerId, id).game;
  const state = next.state, player = state.players.find(p => p.id === command.playerId);
  const consumptionId = `token-consumption:${randomUUID()}`;
  const payment = require('./payday-costs').commit(next, { paymentId: `payday:${id}`, sourceEffectId: id, payerId: player.id }, now);
  player.inventory.splice(player.inventory.findIndex(t => t.id === token.id), 1);
  const activity = { id, actorPlayerId: player.id, sourceType: 'token-use', sourceId: 'reroll-token', type: 'encounterToken',
    title: `${player.name} used Reroll`, message: isFormat?'Reroll the replacement Format reward.':isVictoryRoad?'Reroll the pending Victory Road spin.':isRebrand?'Reroll the pending Class.':'Reroll the pending Route encounter.', status: 'open', series: state.series, gym: state.gym, phase: require('./provisional-declaration-runtime').phaseFor(state),
    createdAt: now, updatedAt: now, eventOrder: 0, transactions: [], responseTypes: ['immunity'], eligiblePlayerIds: state.players.map(p => p.id), responses: [], promptResolutions: {},
    payload: { serverRefereeOwned: true, tokenId: 'reroll-token', tokenName: 'Reroll', tokenTimingCategory: 'encounter', declarationStage: 'confirmed',
      responsesAllowed: true, consumedTokenId: token.id, consumptionRecordId: consumptionId, consumptionState: 'consumed', mutationState: 'notStarted',
      ...(isVictoryRoad&&command.spinStage==='pokemon'?{optionIndex:require('./victory-road-single-reroll').index(require('./post-roll-victory-road').read(game,source).roll,command.optionIndex)}:{}),
      postRollWindowId: opened.window.id, formatReplacementId:command.formatReplacementId||'', victoryRoadRollId:command.victoryRoadRollId||'', rebrandSessionId:command.sessionId||'', targetType: 'roll', targetScope: 'single', resumesAfter: isFormat?'Return to your replacement Format reward.':isVictoryRoad?'Return to your Victory Road spin.':isRebrand?'Return to the Class choice.':'Return to your Route encounter.', paydayPaymentId: payment?.id || '' } };
  (state.tokenConsumptions ||= []).unshift({ id: consumptionId, playerId: player.id, tokenId: token.id, tokenDefinitionId: 'reroll-token', tokenName: 'Reroll',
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
  if (activity.payload?.tokenId !== 'reroll-token') return;
  const window = windows.windowFor(game, activity.payload.postRollWindowId).window;
  const key = JSON.stringify([window.identity, window.revision,...(Number.isInteger(activity.payload.optionIndex)?[activity.payload.optionIndex]:[])]);
  const replay = game.postRollReplay?.[key];
  const isRebrand=window.source.kind==='rebrand',isVictoryRoad=window.source.kind==='victory-road',isFormat=window.source.kind==='format-replacement';
  const result = windows.finish(game, activity.payload.postRollWindowId, activity.id, outcome, {optionIndex:activity.payload.optionIndex,...(replay ? (isRebrand||isVictoryRoad||isFormat?{result:replay}:typeof replay==='object'?{hazardReplay:replay}:{ residentId: replay }) : {})});
  if (outcome === 'resolved') {
    const replacement = isFormat?require('./post-roll-format-replacement').read(result.game,window.source).record.draws.at(-1).result:isVictoryRoad?require('./post-roll-victory-road').read(result.game,window.source).roll[window.source.stage==='token-draft'?'tokenDraft':window.source.stage==='pokemon'?'pokemonBatch':window.source.stage==='candy'?'candyBatch':window.source.stage==='gate'?'gateId':'sliceId']:isRebrand?require('./post-roll-rebrand').read(result.game,window.source).session.rolls.at(-1).result:(()=>{const r=route.read(result.game,window.source,{allowTerminal:true}).result.revisions.at(-1);return r.kind==='infestation'?structuredClone(r):r.residentId;})();
    const vrRoll=isVictoryRoad?result.game.victoryRoad.rolls.find(r=>r.id===window.source.rollId):null;
    game.postRollReplay = { ...game.postRollReplay, [key]: vrRoll?.gateId==='token'&&window.source.stage==='slice'?vrRoll.tokenWheel.landing.id:replacement };
  }
  // Preserve references held by the enclosing Referee transaction.
  game.postRollWindows = result.game.postRollWindows;
  if(isFormat){game.formatReplacementLedger=result.game.formatReplacementLedger;return;}
  if(isVictoryRoad){game.victoryRoad=result.game.victoryRoad;return;}
  game.state.v2 = result.game.state.v2;
  if(!isRebrand)for(const field of ["players","lingeringStatuses","interactionEvents","moneyLedger","liveTable"])game.state[field]=result.game.state[field];
  if(isRebrand)game.state.classAcquisitions=result.game.state.classAcquisitions;
}
function resolve(game, activity) {
  try { finish(game, activity, 'resolved'); return { result: 'resolved', reason: 'The pending result was rerolled. Choose whether to keep it or reroll again.', statusIds: [] }; }
  catch (error) { return { result: 'systemFailure', reason: error.message }; }
}
function capture(before, after, activityId) {
  const activity = after.state.interactionEvents?.find(a => a.id === activityId);
  if (activity?.payload?.tokenId !== 'reroll-token') return null;
  const id = activity.payload.postRollWindowId;
  const source=after.postRollWindows?.find(w=>w.id===id)?.source;
  return { id, before: structuredClone(before.postRollWindows?.find(w => w.id === id)), after: structuredClone(after.postRollWindows?.find(w => w.id === id)),...(source?.kind==='format-replacement'?{formatReplacement:{id:source.replacementId,before:structuredClone(before.formatReplacementLedger.records.find(r=>r.id===source.replacementId)),after:structuredClone(after.formatReplacementLedger.records.find(r=>r.id===source.replacementId))}}:{}),...(source?.kind==='victory-road'?{victoryRoad:{rollId:source.rollId,before:structuredClone(before.victoryRoad.rolls.find(r=>r.id===source.rollId)),after:structuredClone(after.victoryRoad.rolls.find(r=>r.id===source.rollId))}}:{}) };
}
function reason(game, decision) {
  const saved = decision.postRollPrivate;
  if(saved?.formatReplacement&&!equal(game.formatReplacementLedger?.records.find(r=>r.id===saved.formatReplacement.id),saved.formatReplacement.after))return 'Undo later Format replacement choices first.';
  if(saved?.victoryRoad&&!equal(game.victoryRoad?.rolls.find(r=>r.id===saved.victoryRoad.rollId),saved.victoryRoad.after))return 'Undo later Victory Road choices or rewards first.';
  return saved && !equal(game.postRollWindows?.find(w => w.id === saved.id), saved.after) ? 'Undo later changes to this roll decision first.' : '';
}
function reverse(game, decision, wholeUse) {
  const saved = decision.postRollPrivate;
  if (saved) {
    if(saved.formatReplacement)game.formatReplacementLedger={...game.formatReplacementLedger,records:game.formatReplacementLedger.records.map(r=>r.id===saved.formatReplacement.id?structuredClone(saved.formatReplacement.before):r)};
    if(saved.victoryRoad)game.victoryRoad={...game.victoryRoad,rolls:game.victoryRoad.rolls.map(r=>r.id===saved.victoryRoad.rollId?structuredClone(saved.victoryRoad.before):r)};
    game.postRollWindows = (game.postRollWindows || []).filter(w => w.id !== saved.id);
    if (saved.before) game.postRollWindows.push(structuredClone(saved.before));
  }
  if (wholeUse) {
    const activity = game.state.interactionEvents.find(a => a.id === decision.activityId);
    const window = game.postRollWindows?.find(w => w.id === activity?.payload?.postRollWindowId);
    if (window?.pendingEffectId === activity.id) { window.status = 'decision'; window.pendingEffectId = ''; }
  }
}
module.exports = { declare, finish, resolve, capture, reason, reverse };
