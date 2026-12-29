'use strict';
const {isDeepStrictEqual:equal}=require('node:util');
const board=require('./bulletin-automation');
const timing=require('./provisional-declaration-runtime');

// Keep command-time income with its source, so the source's ordinary balance
// and inventory checks see exactly the state it committed.
function settle(game,now,previous) {
  const s=game.state;
  if (!s?.bulletinBoardSessions?.length) return [];
  const changes=board.reconcile(s,now,timing.phaseFor(s),s.bulletinBoardSessions,null,game);
  if (!changes.length || !previous) return changes;
  const d=game.undoFoundation?.decisions?.at(-1);
  if (!d || d.status!=='available' || previous.undoFoundation?.decisions?.some(r=>r.id===d.id)) return changes;
  const payments=changes.filter(c=>c.ledger).map(c=>c.ledger);
  // Restore the exact pre-roll pick on undo, including a miss. Otherwise
  // replaying a retained draw would let a Trainer change a known prediction.
  for(const old of previous.state.bulletinBoardSessions||[]){
    for(const q of old.quests||[]){
      if(!q.watch)continue;
      const after=s.bulletinBoardSessions.find(v=>v.id===old.id)?.quests.find(t=>t.id===q.id);
      if(after?.watch || !after?.lastRoll)continue;
      (d.bulletinRolls||=[]).push({session:old.id,quest:q.id,watch:q.watch,prior:q.lastRoll,result:after.lastRoll});
    }
  }
  if (payments.length || d.bulletinRolls) d.bulletinPayments=payments;
  return changes;
}

function withoutPayments(s,d) {
  const players=s.players.slice(), visits=s.bulletinBoardSessions.slice();
  const removed=new Set();
  for (const payment of [...d.bulletinPayments].reverse()) {
    const pi=players.findIndex(p=>p.id===payment.playerId);
    const vi=visits.findIndex(v=>v.id===payment.bulletinBoardSessionId);
    const q=visits[vi]?.quests.find(row=>row.ledgerEntryId===payment.id);
    if (!q?.automatic || players[pi]?.balance!==payment.balanceAfter ||
      !equal(s.moneyLedger?.find(l=>l.id===payment.id),payment)) return null;
    players[pi]={...players[pi],balance:payment.balanceBefore};
    const restored={...q,status:'active',completed:false,paid:false,reward:payment.grossAmount??payment.amount};
    delete restored.ledgerEntryId;
    delete restored.automatic;
    delete restored.completedAt;
    visits[vi]={...visits[vi],status:'active',completedAll:false,freeNextGymVisit:false,
      quests:visits[vi].quests.map(row=>row===q?restored:row)};
    removed.add(payment.id);
  }
  for(const row of d.bulletinRolls||[]){
    const vi=visits.findIndex(v=>v.id===row.session);
    const q=visits[vi]?.quests.find(t=>t.id===row.quest);
    if(!q || !equal(q.lastRoll,row.result))return null;
    const restored={...q,watch:structuredClone(row.watch)};
    if(row.prior)restored.lastRoll=structuredClone(row.prior);
    else delete restored.lastRoll;
    visits[vi]={...visits[vi],quests:visits[vi].quests.map(t=>t===q?restored:t)};
  }
  if(!removed.size)return {...s,bulletinBoardSessions:visits};
  return {...s,players,bulletinBoardSessions:visits,moneyLedger:s.moneyLedger.filter(l=>!removed.has(l.id)),
    log:s.log.filter(l=>!removed.has(l.ledgerEntryId))};
}

// Raw Talent is decided at End Shopping, in the same merge/undo patch as
// other Gym-end income, before moving to the next Gym.
function endShopping(game,previous,patch,now) {
  const s=game.state;
  if (!previous || timing.phaseStateRecord(s)?.flowState!=='endGym' ||
      timing.phaseStateRecord(previous)?.flowState==='endGym' || timing.phaseFor(s)!=='shop') return;
  const visits=(s.bulletinBoardSessions||[]).filter(v=>v.confirmed && v.status==='active' &&
    v.quests.some(q=>q.title==='Raw Talent' && !q.paid));
  if (!visits.length) return;
  const before=structuredClone(s.bulletinBoardSessions);
  const changes=board.reconcile(s,now,'shop',visits,'Raw Talent');
  if (!changes.length) return;
  (patch.fields||=[]).push({key:'bulletinBoardSessions',before,after:structuredClone(s.bulletinBoardSessions)});
  for(const {ledger,log} of changes) {
    (patch.cash||=[]).push(ledger);
    (patch.log||=[]).push(log);
  }
}
module.exports={settle,withoutPayments,endShopping};
