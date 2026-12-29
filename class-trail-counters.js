'use strict';

// Debit earned units without editing the acquisition snapshot held by undo.
// A modified row blocks its acquisition inverse until its spend is reversed.
function available(row){
  return (row.trailCounters||0)-(row.trailDebits?.length||0);
}
function balance(state,playerId,instanceId){
  return (state.rosterAcquisitions||[]).reduce((n,r)=>
    r.playerId===playerId&&r.hikerInstance===instanceId?n+available(r):n,0);
}
function spend(state,playerId,amount,id){
  const source=require('./class-ability-source').forClass(state,playerId,'Hiker');
  if(!source?.instanceId||!Number.isSafeInteger(amount)||amount<1||!id)throw Error('Invalid Trail Counter payment.');
  const history=state.rosterAcquisitions||[];
  if(history.some(r=>r.trailDebits?.includes(id)))throw Error('Trail Counter payment already recorded.');
  let remaining=amount;
  const rows=history.map(r=>{
    if(!remaining||r.playerId!==playerId||r.hikerInstance!==source.instanceId)return r;
    const count=Math.min(remaining,available(r));
    if(count<=0)return r;
    remaining-=count;
    return {...r,trailDebits:[...(r.trailDebits||[]),...Array(count).fill(id)]};
  });
  if(remaining)throw Error('Insufficient Trail Counters.');
  state.rosterAcquisitions=rows;
  return {id,amount,playerId,instanceId:source.instanceId};
}
function refund(state,payment){
  let count=0;
  const rows=(state.rosterAcquisitions||[]).map(r=>{
    if(r.playerId!==payment.playerId||r.hikerInstance!==payment.instanceId||!r.trailDebits?.includes(payment.id))return r;
    const row={...r,trailDebits:r.trailDebits.filter(id=>id!==payment.id)};
    count+=r.trailDebits.length-row.trailDebits.length;
    if(!row.trailDebits.length)delete row.trailDebits;
    return row;
  });
  if(count!==payment.amount)throw Error('Restore the Trail Counter payment before reversing it.');
  state.rosterAcquisitions=rows;
}
module.exports={available,balance,spend,refund};
