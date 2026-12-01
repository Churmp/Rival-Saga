'use strict';

// Read-only guard. Result calculation/payment and Event procedure resolution
// remain owned by their source systems; this never marks them complete.
const timing = require('./provisional-declaration-runtime');
const terminal = status => ['completed', 'resolved', 'cancelled', 'canceled', 'undone', 'cancelled-by-undo', 'skipped', 'canceledRefunded'].includes(status);

function pendingReason(game) {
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
  if(!changedGym&&phase==='battle-results'&&timing.phaseStateRecord(next)?.flowState==='victoryRoad') {
    const classDecisionUndo=options.allowClassDecisionUndo&&require('node:util').isDeepStrictEqual(game.state.phaseState,next.phaseState);
    const reason=classDecisionUndo?pendingReason(game):entryReason(game);if(reason)return reason;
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
      && (result.momentumRewards || []).some(reward=>reward.kind==='momentum-wheel' && reward.status==='pending'));
    if(pendingWheel)return 'Resolve the earned Momentum Wheel after Victory Road before entering Shop.';
  }
  if (enteringRewardWindow || game.state.series !== next.series || Number(game.state.gym) !== Number(next.gym)) return pendingReason(game);
  return '';
}

function currentResult(game) {
  const s=game.state;
  return (s.gymResults||[]).find(r=>!r.undone&&((r.series===s.series&&Number(r.gym)===Number(s.gym))||r.key===`${s.series}:G${s.gym}`));
}
function entryReason(game) {
  const r=currentResult(game);
  if(!r?.id||!r.finalizedAt)return 'Finalize Gym results and payment before Victory Road.';
  if(timing.blockingActivity(game.state,require('./interaction-situation-lifecycle').isBlocking))return 'Finish the pending interaction before advancing rewards.';
  return pendingReason(game);
}
function shopReason(game) {
  const blocked=entryReason(game);if(blocked)return blocked;
  const s=game.state,result=currentResult(game),ledger=game.victoryRoad||{};
  if([...(s.postPayoutProcedures||[]),...(game.gymEventEngine?.procedures||[])].some(r=>r.series===s.series&&Number(r.gym)<=Number(s.gym)&&r.timing==='victory-road'&&!terminal(r.status)))return 'Finish the required Victory Road procedure before Shopping.';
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
  if((result.momentumRewards||[]).some(r=>r.kind==='momentum-wheel'&&r.status!=='completed'))return 'Resolve the earned Momentum Wheel after Victory Road before entering Shop.';
  return '';
}

module.exports = { pendingReason, snapshotConflict,entryReason,shopReason };
