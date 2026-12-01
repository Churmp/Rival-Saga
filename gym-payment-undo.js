'use strict';
const equal=require('node:util').isDeepStrictEqual;
const hash=value=>require('node:crypto').createHash('sha256').update(JSON.stringify(value??null)).digest('hex');
const clone=value=>structuredClone(value??null);
const fields=['balance','sagaPoints','momentum','badgePoints','seriesPerformance'];
const values=p=>Object.fromEntries(fields.map(k=>[k,clone(p[k])]));
const inactive=r=>['undone','cancelled','withdrawn','cancelled-by-undo'].includes(r.status);
const events=s=>(s.interactionEvents||[]).filter(r=>!inactive(r)).map(r=>[r.id,hash(r)]);
const procedures=g=>hash([g.state.postPayoutProcedures||[],g.gymEventEngine?.procedures||[]]);
function capture(before,after) {
  return {schemaVersion:1,players:after.state.players.map(p=>({id:p.id,before:values(before.state.players.find(x=>x.id===p.id)),after:values(p),inventoryHash:hash(p.inventory||[])})),
    perkBefore:hash(before.state.perkSystem),perkAfter:hash(after.state.perkSystem),
    historicalBefore:clone(before.latestCompletedBattleTargets),historicalAfter:clone(after.latestCompletedBattleTargets),
    events:events(after.state),procedures:procedures(after),ledgerIds:(after.state.moneyLedger||[]).map(r=>r.id)};
}
function holder(state,patch) {
  const path=[...patch.path];
  if(patch.entityId)path[1]=(state[path[0]]||[]).findIndex(r=>r.id===patch.entityId);
  return {object:path.slice(0,-1).reduce((v,k)=>v?.[k],state),key:path.at(-1)};
}
function reason(game,payment) {
  const s=game.state,u=payment.undo;
  const allInReason=require('./victory-road-all-in').reason(s,payment.allInPatch);if(allInReason)return allInReason;
  const modifierReason=require('./modifier-development-commands').payoutReason(game,payment.modifierPatch);if(modifierReason)return modifierReason;
  const riskReason=require('./victory-road-risk-settlement').reason(s,payment.riskPatch);if(riskReason)return riskReason;
  const loanReason=require('./roster-loans').reason(payment.riskPatch?require('./victory-road-risk-settlement').reverse(s,payment.riskPatch,{players:false,validated:true}):s,payment.loanPatch);if(loanReason)return loanReason;
  if(!u)return 'This older payment has no safe reversal record. Preserve it for Referee correction; automatic undo is unavailable.';
  if(payment.reversal)return 'This payment has already been reversed.';
  if(s.series!==payment.result.series||Number(s.gym)!==payment.result.gym||require('./provisional-declaration-runtime').phaseFor(s)!=='battle-results')return 'Return to this Gym’s Battle Results before correcting payment; later Gym or Shop work must be reversed first.';
  if(s.seriesSettlements?.[s.series])return 'Reverse the dependent Series settlement first.';
  if((game.victoryRoad?.rolls||[]).some(r=>r.resultId===payment.result.id))return 'A saved Victory Road outcome depends on this payment. It cannot be rerolled by undoing payment.';
  if(!equal((s.gymResults||[]).find(r=>r.id===payment.result.id),payment.result))return 'Reverse dependent reward use or result changes before correcting payment.';
  if(!equal((s.battleRecords||[]).filter(b=>payment.result.battleRecordIds.includes(b.id)),payment.sourceBattles))return 'The payment’s Battle inputs changed. Referee recovery is required.';
  if(!equal((s.log||[]).find(r=>r.id===payment.log.id),payment.log)||payment.changes.some(c=>!equal((s.moneyLedger||[]).find(r=>r.id===c.money.id),c.money)))return 'The original payment evidence is incomplete. Referee recovery is required.';
  if((s.gymResults||[]).some(r=>!r.undone&&r.id!==payment.result.id&&r.series===s.series&&Number(r.gym)>=payment.result.gym))return 'Reverse later Gym results first.';
  if(u.perkAwardsChanged??(u.perkBefore!==u.perkAfter))return 'Payment generated random Perk offers. Preserve those known outcomes; this payment needs a Referee correction instead of automatic undo.';
  if(hash(s.perkSystem)!==u.perkAfter)return 'Reverse dependent Perk decisions first.';
  if(procedures(game)!==u.procedures)return 'Reverse dependent post-payout procedures first.';
  if(!equal(events(s),u.events))return 'Reverse later effect decisions before correcting payment.';
  if(!equal(game.latestCompletedBattleTargets??null,u.historicalAfter))return 'Reverse later completed Battle history first.';
  const oldIds=new Set(u.ledgerIds);
  if((s.moneyLedger||[]).some(r=>!oldIds.has(r.id)&&!r.undone))return 'Reverse later money transactions before correcting payment.';
  for(const row of u.players) {
    const p=s.players.find(p=>p.id===row.id);
    if(!p||!equal(values(p),row.after)||hash(p.inventory||[])!==row.inventoryHash)return 'Reverse later Trainer spending, rewards or development before correcting payment.';
  }
  for(const patch of payment.purgePatch.arena) {
    const {object,key}=holder(s,patch);
    if(!object||!equal(object[key]??null,patch.after))return 'Reverse later changes to the Purge participants first.';
  }
  for(const patch of payment.purgePatch.statuses)if(!equal(s.lingeringStatuses?.find(r=>r.id===patch.id),patch.after))return 'Reverse later Purge status changes first.';
  return '';
}
function reverse(game,payment,userId,now) {
  const blocked=reason(game,payment);if(blocked)throw Error(blocked);
  const s=game.state,u=payment.undo;
  // Copy only mutable award/participant collections; never restore history arrays.
  const victoryRoad=require('./victory-road-entitlements').cancelPayment(game,payment.result.id,now);
  const next={...game,victoryRoad,...(game.modifierEffectLedger?{modifierEffectLedger:structuredClone(game.modifierEffectLedger)}:{}),state:{...s,players:structuredClone(s.players),
    modifierInstances:structuredClone(s.modifierInstances||[]),gymResults:[...(s.gymResults||[])],log:[...(s.log||[])],moneyLedger:[...(s.moneyLedger||[])]}};
  for(const name of new Set(payment.purgePatch.arena.map(p=>p.path[0])))if(name!=='players')next.state[name]=structuredClone(s[name]);
  if(payment.purgePatch.statuses.length)next.state.lingeringStatuses=structuredClone(s.lingeringStatuses);
  for(const row of u.players) {
    const p=next.state.players.find(p=>p.id===row.id);
    for(const field of fields)if(row.before[field]===null)delete p[field];else p[field]=clone(row.before[field]);
    p.inventory=(p.inventory||[]).filter(i=>!(i.sourceType==='gym-winner'&&i.sourceId===payment.id));
  }
  require('./modifier-development-commands').reversePayout(next,payment.modifierPatch);
  for(const patch of [...payment.purgePatch.arena].reverse()) {
    const {object,key}=holder(next.state,patch);if(patch.before===null)delete object[key];else object[key]=clone(patch.before);
  }
  for(const patch of payment.purgePatch.statuses)next.state.lingeringStatuses[next.state.lingeringStatuses.findIndex(r=>r.id===patch.id)]=clone(patch.before);
  next.state=require('./victory-road-all-in').reverse(next.state,payment.allInPatch);
  next.state=require('./victory-road-risk-settlement').reverse(next.state,payment.riskPatch,{players:false,validated:true});
  next.state=require('./roster-loans').reverse(next.state,payment.loanPatch);
  next.latestCompletedBattleTargets=clone(u.historicalBefore);
  const result={...payment.result,undone:true,undoneAt:now,undoneBy:userId,momentumRewards:payment.result.momentumRewards.map(r=>({...r,status:'cancelled-by-undo'}))};
  next.state.gymResults[next.state.gymResults.findIndex(r=>r.id===result.id)]=result;
  const money=payment.changes.map(c=>({...c.money,id:`gym-payment-reversal:${payment.id}:${c.playerId}`,direction:'loss',sourceType:'gym-payout-reversal',timestamp:now,balanceBefore:c.money.balanceAfter,balanceAfter:c.money.balanceBefore,reversesLedgerId:c.money.id}));
  const log={id:`gym-payment-reversal:${payment.id}`,type:'undo-review',action:'gym-payment-reversal',category:'series',actorUserId:userId,linkedDecisionId:payment.log.id,paymentId:payment.id,timestamp:now,series:s.series,gym:s.gym,item:`${s.series} Gym ${s.gym} payment reversed for correction. Original payment and Battle evidence retained.`,undoable:false};
  next.state.moneyLedger.unshift(...money);next.state.log.unshift(log);
  const reversal={at:now,actorUserId:userId,result,money,log};
  next.gymPayments={...game.gymPayments,payments:game.gymPayments.payments.map(p=>p.id===payment.id?{...p,reversal}:p)};
  return next;
}
module.exports={capture,reason,reverse};
