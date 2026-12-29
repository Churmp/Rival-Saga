'use strict';

// Read-only guard. Result calculation/payment and Event procedure resolution
// remain owned by their source systems; this never marks them complete.
const timing = require('./provisional-declaration-runtime');
const terminal = status => ['completed', 'resolved', 'cancelled', 'canceled', 'undone', 'cancelled-by-undo', 'skipped', 'canceledRefunded'].includes(status);

function pendingReason(game) {
  return requiredReason(game)||require('./perk-winner').pending(game);
}
function requiredReason(game) {
  if(game.state?.players?.some(p=>require('./perk-battle-finish').spotlight(game,p.id).length))
    return 'Choose the Spotlight Battle Steal in Trainer Perks before advancing.';
  const pendingLoss=require('./class-street-performance').pending(game.state);
  if(pendingLoss)return 'Finish '+pendingLoss.title+' in the Live Referee before advancing.';
  if(require('./class-gambler-rewards').pending(game))return 'Choose the Parlay Pokémon on the Battle tab before advancing.';
  const state = game.state || {};
  const current = row => row.series === state.series && Number(row.gym) === Number(state.gym);
  if ((state.lingeringStatuses || []).some(row => row.type === 'curse-purge' && row.status === 'active')) {
    return 'Resolve the pending Purge after Battle payout before continuing.';
  }
  if ((state.postPayoutProcedures || []).some(row => current(row) && !terminal(row.status))) {
    return 'Complete the required post-payout procedure before continuing.';
  }
  if ((game.gymEventEngine?.procedures || []).some(row => row.timing === 'post-payout'
    && row.series === state.series && Number(row.gym) <= Number(state.gym) && !terminal(row.status))) {
    return 'Complete the pending post-payout Gym Event before continuing.';
  }
  return '';
}

function snapshotConflict(game, next, options = {}) {
  if (!game.state) return '';
  const phase = timing.phaseFor(next);
  const enteringRewardWindow = phase === 'shop' || (phase === 'battle-results' && timing.phaseStateRecord(next)?.flowState === 'victoryRoad');
  const previous=timing.phaseFor(game.state),changedGym=game.state.series!==next.series||Number(game.state.gym)!==Number(next.gym);
  const beforeFlow=timing.phaseStateRecord(game.state)?.flowState,afterFlow=timing.phaseStateRecord(next)?.flowState;
  if(previous==='shop'&&!options.undoDecision&&(changedGym||phase!=='shop'||beforeFlow!==afterFlow)&&require('./perk-broke-boy-bonus').pending(game.state))
    return 'Resolve Broke Boy Bonus before ending Shopping.';
  if(previous==='shop'&&!options.undoDecision&&(changedGym||phase!=='shop'||beforeFlow!==afterFlow) && Object.keys(require('./shop-orders').orders(game)).length)
    return 'Settle all pending orders with End Shopping first.';
  if(previous==='shop' && !options.undoDecision && (changedGym||phase!=='shop'||beforeFlow!==afterFlow)){
    if(!changedGym&&timing.phaseStateRecord(game.state)?.shopOrderSettlementId&&afterFlow!=='endGym')
      return 'Undo Shop settlement to reopen Shopping.';
    const pending=(game.state.players||[]).some(p=>require('./perk-runtime').marketWatcherOffers(game.state,p.id).length);
    if(beforeFlow==='marketWatcher' && (afterFlow!=='endGym'||changedGym||phase!=='shop'||pending))
      return 'Finish the Market Watcher choice before continuing Gym End.';
    if(beforeFlow!=='endGym'&&beforeFlow!=='marketWatcher'&&pending&&(afterFlow!=='marketWatcher'||changedGym||phase!=='shop'))
      return 'Close Shopping and resolve Market Watcher before continuing.';
    if(beforeFlow==='endGym'&&afterFlow==='marketWatcher'&&!changedGym)return 'Undo Gym End to revisit Market Watcher.';
  }
  if(!changedGym&&phase==='battle-results'&&timing.phaseStateRecord(next)?.flowState==='victoryRoad') {
    const classDecisionUndo=options.allowClassDecisionUndo&&require('node:util').isDeepStrictEqual(game.state.phaseState,next.phaseState);
    const undo = options.undoDecision;
    const childRelease = undo?.type==='undoRefereeResolution'&&undo.vultureOffer &&
      undo.expected?.interactionEvents?.find(e=>e.id===undo.vultureOffer.id&&e.sourceType==='vulture-choice');
    const releaseId = undo?.type === 'undoRefereeResolution' ? childRelease?.payload.releaseId||undo.activityId :
      undo?.type === 'undoRosterRelease' && undo.vultureOffer?.id === 'vulture:' + undo.id ? undo.id : null;
    const withdrawnOffer = releaseId && !(next.interactionEvents || []).some(event => event.id === 'vulture:' + releaseId)
      ? releaseId : null;
    const restoredChoice=undo?.type==='undoVulture' && undo.before?.sourceType==='vulture-choice' &&
      require('node:util').isDeepStrictEqual(next.interactionEvents?.find(e=>e.id===undo.before.id),undo.before)
      ? undo.after : null;
    const shelterUndo=undo?.type==='undoShelterChoice' && undo.after?.sourceType==='rescue-shelter-choice'
      && require('node:util').isDeepStrictEqual(next.interactionEvents?.find(e=>e.id===undo.after.id),undo.before||undefined);
    // A pending release reward can be browsed/saved in the current window.
    // It still blocks entering VR, claiming another reward, or advancing.
    const cold=require('./class-cold-storage'),equal=require('node:util').isDeepStrictEqual;
    const sameWindow=previous===phase&&beforeFlow===afterFlow&&equal(
      require('./referee-resolution-undo').comparablePhaseState(game.state.phaseState),
      require('./referee-resolution-undo').comparablePhaseState(next.phaseState));
    const unchangedReward=[];
    // Keep the reward window fixed while saving an untouched Class bonus or
    // undoing the exact step that owns it. The normal entry checks still apply.
    const bonus=sameWindow&&require('./class-bonus-choice').pending(game.state);
    if(bonus){
      const restored=next.interactionEvents?.find(e=>e.id===bonus.id);
      // A browser snapshot adds prompt defaults. The transaction guard checks
      // these same authoritative fields and retains the server's full event.
      const sameChoice=restored?.sourceType===bonus.sourceType&&restored.status===bonus.status&&
        restored.actorPlayerId===bonus.actorPlayerId&&equal(restored.payload,bonus.payload);
      if(sameChoice||(undo?.bonusEventId===bonus.id&&undo.id===bonus.payload.stepId&&
          equal(restored,undo.previousBonusEvent)))unchangedReward.push(bonus);
    }
    // Withdrawing paid targets reopens selection on this accepted roll.
    // All other pending interactions must still block advancement.
    if(sameWindow&&undo?.type==='undoVictoryRoadTargets'&&
      !next.interactionEvents?.some(event=>event.id===undo.activityId)){
      const blocked=require('./victory-road-dirty-tricks').reason(game,undo);
      if(blocked)return blocked;
      unchangedReward.push(game.state.interactionEvents.find(event=>event.id===undo.activityId));
    }
    // A response correction restores the open reward at its previous prompt.
    if(sameWindow&&undo?.type==='undoRefereeResolution'){
      const before=undo.passActivityBefore||undo.changes?.find(change=>change.key==='interactionEvents')?.before?.find(event=>event.id===undo.activityId);
      const current=game.state.interactionEvents?.find(event=>event.id===undo.activityId);
      if(current?.sourceType==='victory-road-hostile'&&current.status==='open'&&before?.status==='open'&&
        equal(before,next.interactionEvents?.find(event=>event.id===undo.activityId))){
        const hostile=require('./victory-road-hostile-response');
        try{
          hostile.verify(game,current);
          hostile.verify(game,before);
        }catch(error){return error.message;}
        unchangedReward.push(current);
      }
    }
    const dragRoot=sameWindow && ['undoRefereeResolution','undoDragUnder'].includes(undo?.type)
      && game.state.interactionEvents?.find(e=>e.id===undo.activityId && require('./class-drag-under-command').isRoot(e));
    const dragWindow=dragRoot && game.postRollWindows?.find(w=>w.id===dragRoot.payload.postRollWindowId && (w.source?.kind==='victory-road' || w.source?.kind==='rebrand' && game.rebrandOrigins?.[w.source.sessionId]));
    const gateChoices=sameWindow?(game.state.interactionEvents||[]).filter(event=>{
      if(event.status!=='open')return false;
      const root=event.sourceType==='route-screech-choice'?game.state.interactionEvents.find(e=>e.id===event.payload.parentId):event;
      if(!(root?.payload?.victoryRoadRollId||root?.payload?.momentumSpinId)||!require('./class-screech').isRoot(root))return false;
      try{require('./class-screech').verify(game,root);}catch{return false;}
      return equal(event,next.interactionEvents?.find(e=>e.id===event.id))||
        undo?.type==='undoRefereeResolution'&&[root.id,event.id].includes(undo.activityId);
    }):[];
    const wheelEvents=dragWindow?.source?.kind==='rebrand' ? game.state.interactionEvents.filter(e=>
      require('./referee-route-reroll').wheelInteraction(game,e,dragWindow.source.sessionId)
      && equal(e,next.interactionEvents?.find(row=>row.id===e.id))) : [];
    const dragRelease=dragWindow && undo.type==='undoDragUnder' && undo.release;
    const coldChoices=sameWindow?(game.state.interactionEvents||[]).filter(event=>event.sourceType===cold.sourceType&&event.status==='open'
      && cold.pending(game).some(row=>row.id===event.id)
      && (equal(event,next.interactionEvents?.find(e=>e.id===event.id))
        || (dragRelease||undo)?.coldStorageAwards?.includes(event.id)&&!cold.sourceReason(game,dragRelease||undo)&&!next.interactionEvents?.some(e=>e.id===event.id))):[];
    const reason=classDecisionUndo?pendingReason(game):entryReason(game,withdrawnOffer||(dragRelease?.vultureOffer && !next.interactionEvents?.some(e=>e.id===dragRelease.vultureOffer.id)?dragRelease.id:null),shelterUndo?undo.after:restoredChoice,[...unchangedReward,...coldChoices,...gateChoices,...(dragWindow?[...wheelEvents,dragRoot]:[])]);if(reason)return reason;
  }
  if(!changedGym&&phase==='shop'&&previous!=='shop') {
    const reason=shopReason(game);if(reason)return reason;
  }
  if(changedGym&&(previous==='battle-results'||currentResult(game)?.paymentId)) {
    if(previous!=='shop'||timing.phaseStateRecord(game.state)?.flowState!=='endGym')return 'Finish this Gym’s Shopping before advancing to the next Gym or Series.';
    const reason=shopReason(game);if(reason)return reason;
  }
  if (phase === 'shop' || game.state.series !== next.series || Number(game.state.gym) !== Number(next.gym)) {
    const pendingWheel=(game.state.gymResults || []).some(result=>!result.undone && result.series===game.state.series
      && (result.momentumRewards || []).some(reward=>reward.kind==='momentum-wheel' && reward.status==='pending'
        && !require('./momentum-wheel').completed(game,result,reward)));
    if(pendingWheel)return 'Resolve the earned Momentum Wheel after Victory Road before entering Shop.';
  }
  if (enteringRewardWindow || game.state.series !== next.series || Number(game.state.gym) !== Number(next.gym)) return pendingReason(game);
  return '';
}

function currentResult(game) {
  const s=game.state;
  return (s.gymResults||[]).find(r=>!r.undone&&((r.series===s.series&&Number(r.gym)===Number(s.gym))||r.key===`${s.series}:G${s.gym}`));
}
function entryReason(game, withdrawnReleaseId = null, restoredChoice = null, unchangedChoices = []) {
  const r=currentResult(game);
  if(!r?.id||!r.finalizedAt)return 'Finalize Gym results and payment before Victory Road.';
  const {isBlocking} = require('./interaction-situation-lifecycle');
  if(timing.blockingActivity(game.state,event => {
    if(unchangedChoices.some(choice=>choice.id===event.id&&require('node:util').isDeepStrictEqual(event,choice)))return false;
    if(restoredChoice && event.id===restoredChoice.id && require('node:util').isDeepStrictEqual(event,restoredChoice))return false;
    if (withdrawnReleaseId && event.id === 'vulture:' + withdrawnReleaseId && event.sourceType === 'vulture-choice'
      && event.payload?.releaseId === withdrawnReleaseId && event.status === 'open' && event.payload.answered?.length === 0) return false;
    return isBlocking(event);
  }))return 'Finish the pending interaction before advancing rewards.';
  return pendingReason(game);
}
function victoryRoadCompletionReason(game) {
  const migration=require('./victory-road-migration').pendingReason(game);if(migration)return migration;
  const blocked=entryReason(game);if(blocked)return blocked;
  const s=game.state,result=currentResult(game),ledger=game.victoryRoad||{};
  const unfinished=r=>r.series===s.series&&Number(r.gym)<=Number(s.gym)&&r.timing==='victory-road'&&!terminal(r.status);
  const choice=require('./event-victory-road-choice');
  if((s.postPayoutProcedures||[]).some(unfinished)||(game.gymEventEngine?.procedures||[]).some(r=>{
    if(!unfinished(r))return false;
    if(r!==choice.current(game))return true;
    const view=choice.currentView(game);
    return !view||view.participants.some(id=>!view.choices[id]);
  }))return 'Finish the required Victory Road procedure before Shopping.';
  const rolls=(ledger.rolls||[]).filter(r=>r.resultId===result.id);
  for(const player of s.players||[]) {
    const id=`victory-road:${result.id}:${player.id}:base`;
    const entitlement=(ledger.entitlements||[]).find(r=>r.id===id&&r.resultId===result.id&&r.playerId===player.id);
    if(require('./victory-road-entitlements').validForfeiture(game,entitlement))continue;
    const base=rolls.filter(r=>r.playerId===player.id&&r.series===s.series&&Number(r.gym)===Number(s.gym)&&(r.id===id||(!result.paymentId&&!r.source)));
    if(base.length!==1||!require('./victory-road-entitlements').complete(base[0]))return `Finish ${player.name||'each Trainer'}’s base Victory Road reward before Shopping.`;
  }
  if(rolls.some(r=>!require('./victory-road-entitlements').complete(r)))return 'Finish every additional Victory Road reward before Shopping.';
  // V1 owns minting/forfeiture. Only its private source-bound records can
  // establish extra obligations; client snapshots cannot mark them complete.
  for(const entitlement of (ledger.entitlements||[]).filter(r=>r.resultId===result.id&&r.status!=='cancelled')) {
    if(require('./victory-road-entitlements').validForfeiture(game,entitlement))continue;
    if(!rolls.some(r=>r.id===entitlement.id&&r.playerId===entitlement.playerId&&require('./victory-road-entitlements').complete(r)))return 'Finish every earned Victory Road entitlement before Shopping.';
  }
  return '';
}

function shopReason(game) {
  const reason=victoryRoadCompletionReason(game);if(reason)return reason;
  const result=currentResult(game);
  if((result.momentumRewards||[]).some(reward=>reward.kind==='momentum-wheel'&&reward.status!=='completed'
    && !require('./momentum-wheel').completed(game,result,reward)))return 'Resolve the earned Momentum Wheel after Victory Road before entering Shop.';
  // The same live loss records block the saved phase transition. Do not
  // expose the private reward choices or the secondary Class to the host.
  if(game.gritLosses?.length){
    const grit=require('./class-beginners-grit');
    const waiting=game.state.players.filter(p=>grit.view(game,p.id).length);
    if(waiting.length)return 'Waiting for '+waiting.map(p=>p.name).join(', ')+' to choose Level rewards on the Battle tab before Shopping.';
  }
  return '';
}

module.exports = { requiredReason,pendingReason, snapshotConflict,currentResult,entryReason,victoryRoadCompletionReason,shopReason };
