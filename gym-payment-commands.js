'use strict';
const { randomUUID,createHash } = require('node:crypto');
const equal = require('node:util').isDeepStrictEqual;
const calculation = require('./gym-payment-calculation');
const timing = require('./provisional-declaration-runtime');
const authority = require('./room-authority');
const key = s => `${s.series}:G${s.gym}`;
function execute(game,userId,body,now) {
  const fail=(reason,status=409)=>({ok:false,status,reason});
  if(!userId || authority.ownerId(game)!==userId)return fail('Only the host can finalize Gym payment.',userId?403:401);
  if(!['pay','undo'].includes(body.command) || typeof body.requestId!=='string' || !body.requestId.trim() || body.requestId.length>160)return fail('A payment command and request identity are required.',400);
  const ledger=game.gymPayments||{schemaVersion:1,payments:[],receipts:[]};
  const receipt=ledger.receipts.find(r=>r.requestId===body.requestId);
  if(receipt)return receipt.userId===userId && receipt.gymKey===body.gymKey && (receipt.command||'pay')===body.command && (body.command!=='undo'||receipt.paymentId===body.paymentId)?{ok:true,duplicate:true,game}:fail('Payment request identity changed.');
  if(body.expectedVersion!==game.version)return fail('The game changed. Refresh before payment.');
  const s=game.state;
  if(body.gymKey!==key(s)||timing.phaseFor(s)!=='battle-results')return fail('Finalize payment during the current Gym Battle Results.');
  if(body.command==='undo') {
    const payment=ledger.payments.find(p=>p.id===body.paymentId&&p.gymKey===body.gymKey);
    if(!payment)return fail('This payment is unavailable.');
    try {
      const next=require('./gym-payment-undo').reverse(game,payment,userId,now);
      next.gymPayments.receipts=[...ledger.receipts,{requestId:body.requestId,userId,gymKey:key(s),paymentId:payment.id,command:'undo'}];
      return {ok:true,game:next};
    }catch(error){return fail(error.message);}
  }
  if((s.gymResults||[]).some(r=>!r.undone&&(r.key===key(s)||(r.series===s.series&&Number(r.gym)===s.gym)))||ledger.payments.some(p=>p.gymKey===key(s)&&!p.reversal))return fail('This Gym already has a result. Historical payouts are preserved; corrections require their dedicated workflow.');
  if(timing.blockingActivity(s,require('./interaction-situation-lifecycle').isBlocking))return fail('Resolve the pending interaction before payment.');
  if((s.postPayoutProcedures||[]).some(p=>['pre-payout','payout-input'].includes(p.timing)&&!['resolved','completed','cancelled','undone'].includes(p.status)))return fail('Resolve the pending payout input first.');
  try {
    const result=calculation.inputs(s), id=randomUUID();
    const next={...game,...(game.modifierEffectLedger?{modifierEffectLedger:structuredClone(game.modifierEffectLedger)}:{}),state:{...s,players:structuredClone(s.players),
      modifierInstances:structuredClone(s.modifierInstances||[]),log:[...(s.log||[])],moneyLedger:[...(s.moneyLedger||[])],gymResults:[...(s.gymResults||[])]}};
    const changes=[];
    for(const row of result.placements) {
      const p=next.state.players.find(p=>p.id===row.playerId);
      const before={balance:p.balance,sagaPoints:p.sagaPoints??0,momentum:p.momentum??0,badgePoints:p.badgePoints??0,seriesPerformance:structuredClone(p.seriesPerformance||[])};
      p.balance+=row.totalGymPayout;p.sagaPoints=(p.sagaPoints??0)+row.sagaPointsAwarded;p.momentum=row.momentumAfter;
      p.badgePoints=(p.badgePoints??0)+(s.gym<9?1:0);
      p.seriesPerformance ||= calculation.regions.map(label=>({label,sagaPoints:0,record:'0-0',placement:null}));
      let series=p.seriesPerformance.find(e=>e?.label===s.series);
      if(!series){series={label:s.series,sagaPoints:0};p.seriesPerformance[calculation.regions.indexOf(s.series)]=series;}
      series.sagaPoints=(series.sagaPoints??0)+row.sagaPointsAwarded;series.record=row.record;series.placement=row.rank;
      if(row.rank===1)(p.inventory||=[]).push({id:`gym-winner:${id}`,name:'Legacy Ticket',type:'TICKET',catalogId:'legacy-ticket',sourceType:'gym-winner',sourceId:id});
      const money={id:`gym-payment:${id}:${p.id}`,playerId:p.id,amount:row.totalGymPayout,direction:'gain',sourceType:'gym-payout',sourceLabel:`${s.series} Gym ${s.gym}`,paymentId:id,series:s.series,gym:s.gym,timestamp:now,balanceBefore:before.balance,balanceAfter:p.balance,
        modifierPayout:structuredClone(row.modifierPayout||[]),modifierMoney:Number(row.modifierMoney||0)};
      next.state.moneyLedger.unshift(money);changes.push({playerId:p.id,before,money});
    }
    Object.assign(result,{id:`gym-result:${id}`,finalizedAt:now,undone:false,paymentId:id});
    // Each reached threshold creates a durable entitlement. Reward consumers
    // must resolve these at their written windows, never treat payment as delivery.
    result.momentumRewards=result.placements.flatMap(r=>[
      {threshold:2,kind:'momentum-wheel',timing:'after-victory-road'},
      {threshold:3,kind:'extra-action',timing:'next-action-phase'},
      {threshold:5,kind:'firesale',timing:'following-shop'}
    ].filter(reward=>r.momentumAfter>=reward.threshold).map(reward=>({
      ...reward,id:`${id}:${r.playerId}:momentum:${reward.threshold}`,playerId:r.playerId,
      finalMomentum:r.momentumAfter,status:'pending',sourcePaymentId:id
    })));
    next.state.gymResults.unshift(result);
    const purgePatch={arena:[],statuses:[],log:[]};
    if((s.lingeringStatuses||[]).some(r=>r.type==='curse-purge'&&r.status==='active')) {
      for(const field of ['pokemonRecords','lingeringStatuses','interactionEvents','actionServiceSessions'])next.state[field]=structuredClone(s[field]||[]);
      require('./referee-purge').settle(next,purgePatch,now);
    }
    const loanSettlement=require('./roster-loans').settle(next.state,now);next.state=loanSettlement.state;
    const riskSettlement=require('./victory-road-risk-settlement').settle(next.state,result,now);next.state=riskSettlement.state;
    const allInSettlement=require('./victory-road-all-in').settle(next.state,now);next.state=allInSettlement.state;
    const modifierSettlement=require('./modifier-development-commands').settleAtPayout(next,now);
    const completed=require('./completed-battle-targets').recordCompletion(next,s.series,s.gym);
    if(!completed.ok && (game.battlePreparationReceipts||[]).some(r=>r.gymId===key(s)))throw Error(completed.reason);
    const perkBeforeAwards=JSON.stringify(next.state.perkSystem??null);
    const engine=require('./perk-acquisition').createEngine();
    for(const p of next.state.players)if(Math.floor(p.sagaPoints/8)*8>Number(next.state.perkSystem?.highestThresholdAwardedByPlayerId?.[p.id]||0))next.state=engine.transact(next.state,{command:'award-earned',playerId:p.id},now).state;
    const log={id:`gym-payment:${id}`,type:'gym-results',action:'gym-results',category:'series',series:s.series,gym:s.gym,timestamp:now,item:`${s.series} Gym ${s.gym} results finalized and payouts paid.`,paymentId:id,undoable:false};
    next.state.log.unshift(log);
    const sourceBattles=(s.battleRecords||[]).filter(b=>result.battleRecordIds.includes(b.id));
    const payment={id,gymKey:key(s),actorUserId:userId,paidAt:now,result:structuredClone(result),changes,log,purgePatch,loanPatch:loanSettlement.patch,riskPatch:riskSettlement.patch,allInPatch:allInSettlement.patch,modifierPatch:modifierSettlement.patch,
      sourceBattles:structuredClone(sourceBattles),sourceHash:createHash('sha256').update(JSON.stringify(sourceBattles)).digest('hex'),undo:{...require('./gym-payment-undo').capture(game,next),perkAwardsChanged:perkBeforeAwards!==JSON.stringify(next.state.perkSystem??null)}};
    next.gymPayments={...ledger,payments:[...ledger.payments,payment],receipts:[...ledger.receipts,{requestId:body.requestId,userId,gymKey:key(s),paymentId:id}]};
    next.victoryRoad=require('./victory-road-entitlements').prepare(next,now);
    return {ok:true,game:next};
  } catch(error){return fail(error.message);}
}
function snapshotConflict(game,next,{allowLegacyUndo=false}={}) {
  if(Object.hasOwn(next,'gymPayments'))return 'Gym payment receipts are server-owned.';
  if(!game.state)return '';
  if(!allowLegacyUndo && authority.linked(game) && !equal(game.state.gymResults||[],next.gymResults||[]))return 'Finalize or correct Gym results through the authoritative payment workflow.';
  for(const payment of game.gymPayments?.payments||[]) {
    if(!equal((next.gymResults||[]).find(r=>r.id===payment.result.id),payment.reversal?.result||payment.result))return 'Payment depends on this finalized result; use the payment correction command.';
    if(!payment.reversal&&!equal((next.battleRecords||[]).filter(b=>payment.result.battleRecordIds.includes(b.id)),payment.sourceBattles))return 'Correct payment dependencies before changing these Battle results.';
    if(!equal((next.log||[]).find(r=>r.id===payment.log.id),payment.log))return 'Retain the Gym payment history.';
    for(const change of payment.changes)if(!equal((next.moneyLedger||[]).find(r=>r.id===change.money.id),change.money))return 'Retain the Gym payment money ledger.';
    if(payment.reversal) {
      if(!equal((next.log||[]).find(r=>r.id===payment.reversal.log.id),payment.reversal.log))return 'Retain the payment reversal history.';
      for(const row of payment.reversal.money)if(!equal((next.moneyLedger||[]).find(r=>r.id===row.id),row))return 'Retain the payment reversal money ledger.';
    }
  }
  return '';
}
module.exports={execute,snapshotConflict};
