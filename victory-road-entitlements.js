'use strict';
// Internal source adapters only. No HTTP command accepts grants or forfeitures.
const runtime=require('./victory-road-runtime');
const empty=()=>({schemaVersion:1,entitlements:[],rolls:[],events:[],forfeitures:[]});
const ledger=game=>game.victoryRoad||empty();
function put(game,record) {
  const old=ledger(game),found=(old.entitlements||[]).find(r=>r.id===record.id);
  if(found){for(const key of ['playerId','resultId','source','sourceId','placement','series','gym'])if(found[key]!==record[key])throw Error('Victory Road source identity changed.');return old;}
  return {...old,entitlementVersion:1,entitlements:[...(old.entitlements||[]),record]};
}
function baseRecords(game,now) {
  let next={...game,victoryRoad:ledger(game)};
  for(const p of game.state.players||[]) {
    const base=runtime.baseEntitlement(game.state,p.id),existing=next.victoryRoad.rolls.find(r=>r.id===base.id);
    // Adopt old saved draws without regenerating either their Gate or Shiny.
    const record={...base,catalogRevision:existing?.catalogRevision||base.catalogRevision,status:existing?'started':'earned',createdAt:now};
    next.victoryRoad=put(next,record);
  }
  return next.victoryRoad;
}
function issueExtra(game,{sourceId,playerId,ordinal=0},now) {
  if(typeof sourceId!=='string'||!sourceId||!Number.isSafeInteger(ordinal)||ordinal<0)throw Error('A stable extra-roll source and ordinal are required.');
  const base=runtime.baseEntitlement(game.state,playerId);
  return put(game,{...base,id:`victory-road:${base.resultId}:${playerId}:extra:${encodeURIComponent(sourceId)}:${ordinal}`,source:'extra',sourceId,ordinal,status:'earned',createdAt:now});
}
function scheduleForfeiture(game,{sourceId,playerId,afterSeries,afterGym},now) {
  if(!sourceId||!game.state.players.some(p=>p.id===playerId)||!Number.isInteger(afterGym)||afterGym<1||afterGym>9||!require('./gym-payment-calculation').regions.includes(afterSeries))throw Error('A valid forfeiture source and outgoing Gym are required.');
  const old=ledger(game),record={id:`vr-forfeit:${encodeURIComponent(sourceId)}`,sourceId,playerId,afterSeries,afterGym,status:'pending',createdAt:now};
  const prior=(old.forfeitures||[]).find(r=>r.id===record.id);
  if(prior){if(['sourceId','playerId','afterSeries','afterGym'].some(k=>prior[k]!==record[k]))throw Error('Forfeiture source identity changed.');return old;}
  return {...old,forfeitures:[...(old.forfeitures||[]),record]};
}
function applyForfeitures(game,now) {
  const s=game.state,old=ledger(game),entitlements=[...(old.entitlements||[])],forfeitures=[...(old.forfeitures||[])];
  const order=s.seriesOrder||[];
  for(let i=0;i<forfeitures.length;i++) {
    const f=forfeitures[i];if(f.status!=='pending')continue;
    const due=f.afterGym<9?s.series===f.afterSeries&&Number(s.gym)===f.afterGym+1:Number(s.gym)===1&&order.indexOf(s.series)===order.indexOf(f.afterSeries)+1&&order.includes(f.afterSeries);
    if(!due)continue;
    const base=runtime.baseEntitlement(s,f.playerId),index=entitlements.findIndex(r=>r.id===base.id),entry=entitlements[index];
    if(!entry||!['earned','forfeited'].includes(entry.status)||old.rolls.some(r=>r.id===entry.id))throw Error('Cannot forfeit a Victory Road outcome that has already started.');
    entitlements[index]={...entry,status:'forfeited',forfeitureIds:[...(entry.forfeitureIds||[]),f.id],forfeitedAt:now};
    forfeitures[i]={...f,status:'applied',entitlementId:entry.id,appliedAt:now};
  }
  return {...old,entitlements,forfeitures};
}
function prepare(game,now) {
  const next={...game,victoryRoad:baseRecords(game,now)};
  return applyForfeitures(next,now);
}
function cancelPayment(game,resultId,now) {
  const old=ledger(game);
  if(old.rolls.some(r=>r.resultId===resultId))throw Error('A saved Victory Road outcome prevents payment reversal.');
  if((old.entitlements||[]).some(r=>r.resultId===resultId&&r.source!=='base'&&r.status!=='cancelled'))throw Error('Reverse dependent extra Victory Road grants first.');
  return {...old,entitlements:(old.entitlements||[]).map(r=>r.resultId===resultId?{...r,status:'cancelled',cancelledAt:now}:r),forfeitures:(old.forfeitures||[]).map(f=>f.status==='applied'&&(old.entitlements||[]).some(r=>r.id===f.entitlementId&&r.resultId===resultId)?{id:f.id,sourceId:f.sourceId,playerId:f.playerId,afterSeries:f.afterSeries,afterGym:f.afterGym,status:'pending',createdAt:f.createdAt}:f)};
}
function available(game,playerId) {
  const q=runtime.qualification(game.state,playerId);
  return (ledger(game).entitlements||[]).filter(r=>r.playerId===playerId&&r.resultId===q.resultId&&r.status!=='cancelled');
}
function validForfeiture(game,entry) {
  return entry?.source==='base'&&entry.status==='forfeited'&&(entry.forfeitureIds||[]).length>0&&entry.forfeitureIds.every(id=>ledger(game).forfeitures?.some(f=>f.id===id&&f.status==='applied'&&f.playerId===entry.playerId&&f.entitlementId===entry.id));
}
function complete(roll){return !(roll.tokenQueue?.remaining>0||roll.tokenQueue?.activeRollId)&&roll.stage==='completed'&&(!roll.rewardStatus||roll.rewardStatus==='completed')&&(!roll.shinyStatus||['not-earned','completed'].includes(roll.shinyStatus));}
function revokeExtra(game,id,now) {
  const old=ledger(game),entry=(old.entitlements||[]).find(r=>r.id===id&&r.source==='extra');
  if(!entry||old.rolls.some(r=>r.id===id))throw Error('A started or missing extra roll cannot be revoked.');
  if(entry.status==='cancelled')return old;
  return {...old,entitlements:old.entitlements.map(r=>r.id===id?{...r,status:'cancelled',cancelledAt:now}:r)};
}
// Derive the queue from saved results so corrections, extra grants and reloads
// never need to synchronize a second turn counter.
function sequence(game) {
  const {state}=game;
  const key=state.series+':G'+Number(state.gym);
  const result=state.gymResults?.find(row=>row.key===key&&!row.undone);
  if(!result?.finalizedAt || !result.placements?.length)return null;
  const records=ledger(game);
  const rolls=records.rolls.filter(r=>r.resultId===result.id);
  const pending=rolls.filter(r=>!complete(r));
  const order=[];
  for(const {playerId} of [...result.placements].sort((a,b)=>a.rank-b.rank)){
    const q=runtime.qualification(state,playerId);
    if(!q.ready) return null;
    const entries=available(game,playerId);
    const base=entries.find(e=>e.source==='base');
    const mine=rolls.filter(r=>r.playerId===playerId);
    const baseDue=!validForfeiture(game,base)&&!mine.some(r=>r.source==='base'||r.id===base?.id);
    const extra=entries.some(e=>e.source==='extra'&&e.status==='earned'&&!mine.some(r=>r.id===e.id));
    if(baseDue||extra||pending.some(r=>r.playerId===playerId))order.push(playerId);
  }
  // Honor in-flight rewards from rooms that previously allowed parallel spins.
  return [...new Set([...pending.map(r=>r.playerId),...order])];
}
module.exports={prepare,issueExtra,scheduleForfeiture,cancelPayment,available,validForfeiture,complete,revokeExtra,sequence};
