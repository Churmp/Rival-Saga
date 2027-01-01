'use strict';
const equal=require('node:util').isDeepStrictEqual;
const hash=value=>require('node:crypto').createHash('sha256').update(JSON.stringify(value??null)).digest('hex');
const clone=value=>structuredClone(value??null);
const fields=['balance','sagaPoints','momentum','badgePoints','seriesPerformance'];
const values=p=>Object.fromEntries(fields.map(k=>[k,clone(p[k])]));
const inactive=r=>['undone','cancelled','withdrawn','cancelled-by-undo'].includes(r.status);
function events(state, normalizePurge = false) {
  return (state.interactionEvents || []).filter(row => !inactive(row)).map(row => {
    if (!normalizePurge || row.payload?.tokenId !== 'purge-curse') return [row.id,hash(row)];
    const canonical = {...row};
    for (const key of ['responses','transactions']) if (Array.isArray(canonical[key]) && !canonical[key].length) delete canonical[key];
    for (const key of ['promptPriority','promptResolutions']) if (canonical[key] && !Array.isArray(canonical[key]) && !Object.keys(canonical[key]).length) delete canonical[key];
    return [row.id,hash(canonical)];
  });
}
const procedures=g=>hash([g.state.postPayoutProcedures||[],(g.gymEventEngine?.procedures||[]).map(row=>{if(row.eventId==='victory-road-choice'&&!Object.keys(row.gateChoices||{}).length&&row.status!=='cancelled-by-undo'){const {gateChoices,choiceReceipts,...saved}=row;return {...saved,status:'scheduled'};}if(row.eventId!=='pokemon-auction'||!row.market||row.market.moves.length)return row;const {market,auctionReceipts,...scheduled}=row;return {...scheduled,status:'scheduled'};})]);
function capture(before,after) {
  return {schemaVersion:1,players:after.state.players.map(p=>({id:p.id,before:values(before.state.players.find(x=>x.id===p.id)),after:values(p),inventoryHash:hash(p.inventory||[])})),
    perkBefore:hash(before.state.perkSystem),perkAfter:hash(after.state.perkSystem),
    historicalBefore:clone(before.latestCompletedBattleTargets),historicalAfter:clone(after.latestCompletedBattleTargets),
    blackbeltTrainingIds:(before.state.blackbeltTrainingUses||[]).map(r=>r.id),
    normalizePurge:true,events:events(after.state,true),procedures:procedures(after),ledgerIds:(after.state.moneyLedger||[]).map(r=>r.id)};
}
function holder(state,patch) {
  const path=[...patch.path];
  if(patch.entityId)path[1]=(state[path[0]]||[]).findIndex(r=>r.id===patch.entityId);
  return {object:path.slice(0,-1).reduce((v,k)=>v?.[k],state),key:path.at(-1)};
}
function reason(game,payment) {
  if(Object.values(game.winnerPerkDeclarations||{}).some(d=>d.resultId===payment.result.id))return 'Undo Gym winner rewards before correcting payout.';
  if(Object.values(game.battleFinishDeclarations||{}).some(d=>d.gymId===payment.gymKey&&d.action==='steal'))
    return 'Undo the Spotlight Battle Steal before reversing payment.';
  if(payment.shardBatches){
    try{game=require('./perk-lucky-shards').peel(game,payment);}catch(error){return error.message;}
  }
  if(payment.propReturns){
    try{game=require('./class-prop-juggle').reopen(game,payment.propReturns);}catch(error){return error.message;}
  }
  if(payment.streetPerformance){
    try{game=require('./class-street-performance').peel(game,payment.streetPerformance);}
    catch(error){return error.message;}
  }
  if(payment.gamblerRewards?.some(r=>r.claimId||r.visitId||r.luckyBreak))return 'Undo the Parlay choice or Jackpot visit before correcting payout.';
  for(const {costumeCharge:charge} of payment.changes)if(charge&&!equal(game.state.moneyLedger?.find(row=>row.id===charge.id),charge))
    return 'Restore the original Costume Change charge before correcting payment.';
  for(const {fullPaletteCharge:charge} of payment.changes)if(charge&&!equal(game.state.moneyLedger?.find(row=>row.id===charge.id),charge))
    return 'Restore the original Full Palette charge before correcting payment.';
  const coldSource = payment.purgePatch?.coldStorageSource;
  if (coldSource) {
    const blocked = require('./class-cold-storage').sourceReason(game,coldSource);
    if (blocked) return blocked;
  }
  if(payment.sketchTrainingPatch){
    game={...game,state:{...game.state}};
    try{for(const row of payment.sketchTrainingPatch)require('./class-sketch-training').change(game.state,row,true);}
    catch(error){return error.message;}
  }
  const taxReason=require('./perk-tax-collector').reason(game.state,payment.taxCollector);if(taxReason)return taxReason;
  if(payment.sageBlessings){
    const awarded=new Set(payment.sageBlessings.changes.flatMap(c=>c.add.map(b=>b.id)));
    if(game.painterCopyOffers?.some(o=>awarded.has(o.buffId)&&o.status!=='pending'))return 'Undo the dependent Painter decision before correcting Divine Favor.';
    try{game={...game,state:require('./class-sage-blessing').reverseDevelopment(game.state,payment.sageBlessings)};}
    catch(error){return error.message;}
  }
  if(payment.ruinResearch){
    const awarded=new Set(payment.ruinResearch.changes.flatMap(c=>c.add.map(b=>b.id)));
    if(game.painterCopyOffers?.some(o=>awarded.has(o.buffId)&&o.status!=='pending'))return 'Undo the dependent Painter decision before correcting Ancient Power.';
    try{game={...game,state:require('./class-ruin-research').reverseDevelopment(game.state,payment.ruinResearch)};}
    catch(error){return error.message;}
  }
  if(payment.toxicCultivation){
    try {game={...game,state:require('./class-toxic-cultivation').reverseLevels(game.state,payment.toxicCultivation)};}
    catch(error){return error.message;}
  }
  if(payment.eliteConditioning){
    try {game={...game,state:require('./class-elite-conditioning').apply(game.state,payment.eliteConditioning,true)};}
    catch(error){return error.message;}
  }
  if(payment.smeargleGrowth){
    try{game={...game,state:require('./perk-party-levels').apply(game.state,payment.smeargleGrowth,true)};}
    catch(error){return error.message;}
  }
  if(payment.partyLevels?.length){
    try {game={...game,state:require('./perk-party-levels').apply(game.state,payment.partyLevels,true)};}
    catch(error){return error.message;}
  }
  const s=game.state,u=payment.undo;
  if((s.blackbeltTrainingUses||[]).some(r=>r.series===payment.result.series&&Number(r.gym)===Number(payment.result.gym)&&!(u?.blackbeltTrainingIds||[]).includes(r.id)))return 'Undo the dependent Blackbelt training choices before correcting payment.';
  const classReason=require('./class-rich-kid-lifecycle').reason(s,payment.classRewardPatch);if(classReason)return classReason;
  const frostReason=require('./class-frost').reason(s,payment.frost);
  if(frostReason)return frostReason;
  const infamyReason=require('./class-rival-infamy').reason(s,payment.infamy);
  if(infamyReason)return infamyReason;
  const fameReason=require('./class-protagonist-fame').reason(s,payment.fame);
  if(fameReason)return fameReason;
  const shrineReason=require('./class-mystic-shrine').chargeReason(s,payment.shrineChanges);if(shrineReason)return shrineReason;
  const spotlightReason=require('./class-actor-spotlight').reason(s,payment.spotlight);
  if(spotlightReason)return spotlightReason;
  if(payment.purgePatch?.eventId)return 'The automatic Purge depends on this payment. Preserve its outcome for Referee correction.';
  const allInReason=require('./victory-road-all-in').reason(s,payment.allInPatch);if(allInReason)return allInReason;
  const modifierReason=require('./modifier-development-commands').payoutReason(game,payment.modifierPatch);if(modifierReason)return modifierReason;
  // Risk rewards settle before Tax Collector. Its final balances were validated above.
  let riskState=s;
  if(payment.riskPatch?.players.length && payment.taxCollector?.balances.length){
    riskState={...s,players:s.players.map(p=>{
      const tax=payment.taxCollector.balances.find(row=>row.id===p.id);
      return tax?{...p,balance:tax.before}:p;
    })};
  }
  const riskReason=require('./victory-road-risk-settlement').reason(riskState,payment.riskPatch);if(riskReason)return riskReason;
  const loanReason=require('./roster-loans').reason(payment.riskPatch?require('./victory-road-risk-settlement').reverse(s,payment.riskPatch,{players:false,validated:true}):s,payment.loanPatch);if(loanReason)return loanReason;
  if(!u)return 'This older payment has no safe reversal record. Preserve it for Referee correction; automatic undo is unavailable.';
  if(payment.reversal)return 'This payment has already been reversed.';
  if(s.series!==payment.result.series||Number(s.gym)!==payment.result.gym||require('./provisional-declaration-runtime').phaseFor(s)!=='battle-results')return 'Return to this Gym’s Battle Results before correcting payment; later Gym or Shop work must be reversed first.';
  if(s.seriesSettlements?.[s.series])return 'Reverse the dependent Series settlement first.';
  if(game.momentumWheel?.spins?.some(row=>row.resultId===payment.result.id))return 'A saved Momentum Wheel result depends on this payment.';
  if((game.victoryRoad?.rolls||[]).some(r=>r.resultId===payment.result.id))return 'A saved Victory Road outcome depends on this payment. It cannot be rerolled by undoing payment.';
  if(!equal((s.gymResults||[]).find(r=>r.id===payment.result.id),payment.result))return 'Reverse dependent reward use or result changes before correcting payment.';
  if(!equal((s.battleRecords||[]).filter(b=>payment.result.battleRecordIds.includes(b.id)),payment.sourceBattles))return 'The payment’s Battle inputs changed. Referee recovery is required.';
  if(!equal((s.log||[]).find(r=>r.id===payment.log.id),payment.log)||payment.changes.some(c=>!equal((s.moneyLedger||[]).find(r=>r.id===c.money.id),c.money)))return 'The original payment evidence is incomplete. Referee recovery is required.';
  if((s.gymResults||[]).some(r=>!r.undone&&r.id!==payment.result.id&&r.series===s.series&&Number(r.gym)>=payment.result.gym))return 'Reverse later Gym results first.';
  if(u.perkAwardsChanged??(u.perkBefore!==u.perkAfter))return 'Payment generated random Perk offers. Preserve those known outcomes; this payment needs a Referee correction instead of automatic undo.';
  if(hash(s.perkSystem)!==u.perkAfter)return 'Reverse dependent Perk decisions first.';
  if(procedures(game)!==u.procedures)return 'Reverse dependent post-payout procedures first.';
  if(!equal(events(s,u.normalizePurge),u.events))return 'Reverse later effect decisions before correcting payment.';
  if(!equal(game.latestCompletedBattleTargets??null,u.historicalAfter))return 'Reverse later completed Battle history first.';
  const oldIds=new Set(u.ledgerIds);
  if((s.moneyLedger||[]).some(r=>!oldIds.has(r.id)&&!r.undone))return 'Reverse later money transactions before correcting payment.';
  for(const row of u.players) {
    const p=s.players.find(p=>p.id===row.id);
    if(!p||!equal(values(p),row.after)||hash(p.inventory||[])!==row.inventoryHash)return 'Reverse later Trainer spending, rewards or development before correcting payment.';
  }
  if((payment.purgePatch.cash||[]).some(row=>!equal(s.moneyLedger.find(entry=>entry.id===row.id),row)))return 'Restore the original Purge payment evidence first.';
  for(const field of payment.purgePatch.fields||[])if(!equal(s[field.key],field.after))return 'Reverse dependent Purge awards first.';
  for(const patch of payment.purgePatch.arena) {
    const {object,key}=holder(s,patch);
    if(!object||!equal(object[key]??null,patch.after))return 'Reverse later changes to the Purge participants first.';
  }
  for(const shield of payment.reliable||[])if(!equal(s.lingeringStatuses?.find(r=>r.id===shield.id),shield))return 'Undo later Old Reliable protection first.';
  for(const patch of payment.purgePatch.statuses)if(!equal(s.lingeringStatuses?.find(r=>r.id===patch.id),patch.after))return 'Reverse later Purge status changes first.';
  return '';
}
function reverse(game,payment,userId,now) {
  const blocked=reason(game,payment);if(blocked)throw Error(blocked);
  if(payment.shardBatches)game=require('./perk-lucky-shards').peel(game,payment);
  if(payment.propReturns)game=require('./class-prop-juggle').reopen(game,payment.propReturns);
  if(payment.streetPerformance)game=require('./class-street-performance').peel(game,payment.streetPerformance);
  if(payment.sketchTrainingPatch){
    game={...game,state:{...game.state}};
    for(const row of payment.sketchTrainingPatch)require('./class-sketch-training').change(game.state,row,true);
  }
  if(payment.sageBlessings)game={...game,state:require('./class-sage-blessing').reverseDevelopment(game.state,payment.sageBlessings)};
  if(payment.ruinResearch)game={...game,state:require('./class-ruin-research').reverseDevelopment(game.state,payment.ruinResearch)};
  if(payment.toxicCultivation)game={...game,state:require('./class-toxic-cultivation').reverseLevels(game.state,payment.toxicCultivation)};
  if(payment.eliteConditioning)game={...game,state:require('./class-elite-conditioning').apply(game.state,payment.eliteConditioning,true)};
  if(payment.smeargleGrowth)game={...game,state:require('./perk-party-levels').apply(game.state,payment.smeargleGrowth,true)};
  if(payment.partyLevels?.length)game={...game,state:require('./perk-party-levels').apply(game.state,payment.partyLevels,true)};
  const s=game.state,u=payment.undo;
  // Copy only mutable award/participant collections; never restore history arrays.
  const victoryRoad=require('./victory-road-entitlements').cancelPayment(game,payment.result.id,now);
  const next={...game,victoryRoad,...(game.modifierEffectLedger?{modifierEffectLedger:structuredClone(game.modifierEffectLedger)}:{}),state:{...s,players:structuredClone(s.players),
    modifierInstances:structuredClone(s.modifierInstances||[]),gymResults:[...(s.gymResults||[])],log:[...(s.log||[])],moneyLedger:[...(s.moneyLedger||[])]}};
  for(const name of new Set(payment.purgePatch.arena.map(p=>p.path[0])))if(name!=='players')next.state[name]=structuredClone(s[name]);
  if((payment.ruinResearch||payment.sageBlessings)&&next.painterCopyOffers){
    const awarded=new Set([...(payment.ruinResearch?.changes||[]),...(payment.sageBlessings?.changes||[])].flatMap(c=>c.add.map(b=>b.id)));
    next.painterCopyOffers=next.painterCopyOffers.filter(o=>!awarded.has(o.buffId));
  }
  if (payment.purgePatch.coldStorageSource) require('./class-cold-storage').reverseSource(next,payment.purgePatch.coldStorageSource);
  require('./perk-tax-collector').reverse(next,payment.taxCollector);
  if(payment.spentPlates)require('./class-sailor').restorePlates(next.state,payment.spentPlates);
  if(payment.purgePatch.statuses.length)next.state.lingeringStatuses=structuredClone(s.lingeringStatuses);
  if(payment.reliable?.length)next.state.lingeringStatuses=next.state.lingeringStatuses.filter(r=>!payment.reliable.some(shield=>shield.id===r.id));
  for(const row of u.players) {
    const p=next.state.players.find(p=>p.id===row.id);
    for(const field of fields)if(row.before[field]===null)delete p[field];else p[field]=clone(row.before[field]);
    const rewardItems=[...(payment.toxicCultivation?.items||[]),...(payment.ruinResearch?.items||[])];
    p.inventory=(p.inventory||[]).filter(i=>!(i.sourceType==='gym-winner'&&i.sourceId===payment.id) &&
      !rewardItems.some(row=>row.playerId===p.id&&row.item.id===i.id));
  }
  require('./modifier-development-commands').reversePayout(next,payment.modifierPatch);
  const purgeLedgerIds=new Set((payment.purgePatch.cash||[]).map(row=>row.id));
  if(purgeLedgerIds.size)next.state.moneyLedger=next.state.moneyLedger.filter(row=>!purgeLedgerIds.has(row.id));
  for(const field of payment.purgePatch.fields||[]){
    if(field.before===null)delete next.state[field.key];else next.state[field.key]=clone(field.before);
  }
  for(const patch of [...payment.purgePatch.arena].reverse()) {
    const {object,key}=holder(next.state,patch);if(patch.before===null)delete object[key];else object[key]=clone(patch.before);
  }
  for(const patch of payment.purgePatch.statuses)next.state.lingeringStatuses[next.state.lingeringStatuses.findIndex(r=>r.id===patch.id)]=clone(patch.before);
  next.state=require('./class-rich-kid-lifecycle').reverse(next.state,payment.classRewardPatch);
  next.state=require('./class-mystic-shrine').reverseCharges(next.state,payment.shrineChanges);
  require('./class-frost').restore(next.state,payment.frost);
  require('./class-rival-infamy').restore(next.state,payment.infamy);
  require('./class-protagonist-fame').restore(next.state,payment.fame);
  require('./class-actor-spotlight').restore(next.state,payment.spotlight);
  next.state=require('./victory-road-all-in').reverse(next.state,payment.allInPatch);
  next.state=require('./victory-road-risk-settlement').reverse(next.state,payment.riskPatch,{players:false,validated:true});
  next.state=require('./roster-loans').reverse(next.state,payment.loanPatch);
  next.latestCompletedBattleTargets=clone(u.historicalBefore);
  const result={...payment.result,undone:true,undoneAt:now,undoneBy:userId,momentumRewards:payment.result.momentumRewards.map(r=>({...r,status:'cancelled-by-undo'}))};
  next.state.gymResults[next.state.gymResults.findIndex(r=>r.id===result.id)]=result;
  const money=payment.changes.map(c=>({...c.money,id:`gym-payment-reversal:${payment.id}:${c.playerId}`,direction:'loss',sourceType:'gym-payout-reversal',timestamp:now,balanceBefore:c.money.balanceAfter,balanceAfter:c.money.balanceBefore,reversesLedgerId:c.money.id}));
  for(const {fullPaletteCharge:charge} of payment.changes)if(charge)money.push({...charge,id:charge.id+':reversal',sourceType:'full-palette-reversal',
    direction:'gain',timestamp:now,balanceBefore:charge.balanceAfter,balanceAfter:charge.balanceBefore,reversesLedgerId:charge.id});
  const log={id:`gym-payment-reversal:${payment.id}`,type:'undo-review',action:'gym-payment-reversal',category:'series',actorUserId:userId,linkedDecisionId:payment.log.id,paymentId:payment.id,timestamp:now,series:s.series,gym:s.gym,item:`${s.series} Gym ${s.gym} payment reversed for correction. Original payment and Battle evidence retained.`,undoable:false};
  for(const {costumeCharge:charge} of payment.changes)if(charge)money.unshift({...charge,id:charge.id+':reversal',sourceType:'costume-change-reversal',
    direction:'gain',timestamp:now,balanceBefore:charge.balanceAfter,balanceAfter:charge.balanceBefore,reversesLedgerId:charge.id});
  next.state.moneyLedger.unshift(...money);next.state.log.unshift(log);
  delete next.state.pokemonAuction;
  delete next.state.victoryRoadChoice;
  const reversal={at:now,actorUserId:userId,result,money,log};
  // Both the payout screen and Activity Log close the same history step.
  if (game.undoFoundation?.decisions?.some(d => d.type === "undoGymPayment" && d.paymentId === payment.id)) {
    next.undoFoundation = { ...game.undoFoundation, decisions: game.undoFoundation.decisions.map(d =>
      d.type === "undoGymPayment" && d.paymentId === payment.id ? { ...d, status: "undone" } : d) };
  }
  next.gymPayments={...game.gymPayments,payments:game.gymPayments.payments.map(p=>p.id===payment.id?{...p,reversal}:p)};
  return next;
}
module.exports={capture,reason,reverse};
