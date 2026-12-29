'use strict';
const equal=require('node:util').isDeepStrictEqual;
const effects=require('./token-control-effects');
// Internal adapter: only a successful authoritative root reaches this hook.
// Evidence comes from committed mutations, never the declared target alone.
function recipients(before,after,event,resolution){
 if(resolution?.result!=='resolved')return [];
 const token=event.payload?.tokenId,definition=require('./token-effect-contract').definitionFor(token);
 const curse=definition?.family==='Curse'||definition?.timingCategory==='curse';
 if(token==='purge-curse')return []; // Paid only when its post-battle releases commit.
 if(!curse&&!['restrict-token','extra-ban-token','steal-token','reroll-token','wicked-blow','surging-strikes'].includes(token))return [];
 const s=before.state,n=after.state,ids=new Set(),records=(s.pokemonRecords||[]).filter(p=>!p.rental&&!['Released','Removed'].includes(p.status));
 if(token==='steal-token')for(const p of records){const current=n.pokemonRecords?.find(r=>r.id===p.id);if(current&&current.trainerId!==p.trainerId)ids.add(p.trainerId);}
 if(['wicked-blow','surging-strikes'].includes(token))for(const id of rerollRecipients(s,n,event.id))ids.add(id);
 if(token==='reroll-token')for(const [series,routes] of Object.entries(s.v2?.routeEncounterBySeriesId||{}))for(const route of routes.routes||[])for(const result of route.encounterResults||[]){const changed=n.v2?.routeEncounterBySeriesId?.[series]?.routes?.find(r=>r.routeId===route.routeId)?.encounterResults?.find(r=>r.resultId===result.resultId);if(changed&&changed.currentRevision!==result.currentRevision)ids.add(result.playerId);}
 if(curse||['restrict-token','extra-ban-token'].includes(token)){
  const explicit=new Set([...(resolution.resultData?.affectedRosterInstanceIds||[]),resolution.resultData?.targetPokemonId].filter(Boolean));
  const statuses=(n.lingeringStatuses||[]).filter(r=>(resolution.statusIds||[]).includes(r.id)&&(r.sourceEffectId===event.id||r.sourceEventId===event.id));
  for(const p of records)if(explicit.has(p.id)||statuses.some(r=>effects.statusAffectsPokemon(r,p,{state:n,series:n.series,gym:n.gym,seriesOrder:n.seriesOrder||[]})))ids.add(p.trainerId);
 }
 return [...ids].filter(id=>id&&id!==event.actorPlayerId).sort();
}
function rerollRecipients(before,after,sourceId){const ids=new Set();for(const op of after.effectOperations||[])if(op.sourceEffectId===sourceId&&op.operationType==='rerollPokemon'&&!(before.effectOperations||[]).some(old=>old.id===op.id)){const p=before.pokemonRecords?.find(p=>p.id===op.targetObjectId&&!p.rental&&!['Released','Removed'].includes(p.status));if(p)ids.add(p.trainerId);}return [...ids];}
function settle(before,after,event,resolution,now){
 const ids=recipients(before,after,event,resolution);
 require('./class-rival-infamy').settleEffect(before.state,after.state,event,resolution,ids);
 return settleRecipients(before,after,event,ids,resolution,now);
}
function settleRecipients(before,after,event,recipientIds,resolution,now){
 const s=before.state,n=after.state,awards=[];
 for(const playerId of [...new Set(recipientIds)].filter(id=>id!==event.actorPlayerId)){
  const source=require('./class-ability-source').forAbility(s,playerId,'rich-kid.compensation-payout',effects);
  if(!source?.record)continue;
  const id=JSON.stringify(['class-compensation',event.id,playerId]);if((n.classCompensationPayouts||[]).some(r=>r.id===id))continue;
  const player=n.players.find(p=>p.id===playerId),income=require('./cash-income').quote(n,playerId,1000),balance=player?.balance;
  if(!Number.isSafeInteger(balance)||!Number.isSafeInteger(balance+income.amount))throw Error('Compensation Payout requires a valid Trainer balance.');
  // Caller may use a narrow transaction fork. Replace changed collections/rows.
  n.players=n.players.map(p=>p.id===playerId?{...p,balance:balance+income.amount}:p);
  n.moneyLedger=[{...income,id,playerId,amount:income.amount,direction:'gain',sourceType:'class-compensation',sourceEffectId:event.id,sourceLabel:'Compensation Payout',series:n.series,gym:n.gym,timestamp:now,balanceBefore:balance,balanceAfter:balance+income.amount},...(n.moneyLedger||[])];
  n.classCompensationPayouts=[...(n.classCompensationPayouts||[]),{id,playerId,sourceEffectId:event.id,classInstanceId:source.instanceId,amount:income.amount,series:n.series,gym:n.gym}];
  awards.push({playerId,amount:income.amount});
 }
 if(awards.length){resolution.compensationPayouts=awards;resolution.reason+=' Compensation Payout: '+awards.map(a=>(n.players.find(p=>p.id===a.playerId)?.name||'Trainer')+' +$'+a.amount).join(', ')+'.';}
 return awards;
}
function snapshotConflict(game,incoming){const recipients=new Set((game.state?.classCompensationPayouts||[]).map(r=>r.playerId));const view=s=>({balances:(s?.players||[]).filter(p=>recipients.has(p.id)).map(p=>[p.id,p.balance]),receipts:s?.classCompensationPayouts||[],ledger:(s?.moneyLedger||[]).filter(r=>r.sourceType==='class-compensation')});return equal(view(game.state),view(incoming))?'':'Compensation payouts require authoritative effect resolution.';}
function capture(before,after,sourceId){const rows=(after.classCompensationPayouts||[]).filter(r=>r.sourceEffectId===sourceId),ids=new Set(rows.map(r=>r.playerId));return {sourceId,rows,ledger:(after.moneyLedger||[]).filter(r=>r.sourceType==='class-compensation'&&r.sourceEffectId===sourceId),before:(before.players||[]).filter(p=>ids.has(p.id)).map(p=>({id:p.id,balance:p.balance})),after:(after.players||[]).filter(p=>ids.has(p.id)).map(p=>({id:p.id,balance:p.balance}))};}
function undoReason(state,patch){if(!patch)return '';const ids=new Set(patch.after.map(p=>p.id));return equal((state.players||[]).filter(p=>ids.has(p.id)).map(p=>({id:p.id,balance:p.balance})),patch.after)&&equal((state.classCompensationPayouts||[]).filter(r=>r.sourceEffectId===patch.sourceId),patch.rows)&&equal((state.moneyLedger||[]).filter(r=>r.sourceType==='class-compensation'&&r.sourceEffectId===patch.sourceId),patch.ledger)?'':'Undo later compensation or recipient balance changes first.';}
function reverse(state,patch){if(!patch)return;for(const before of patch.before)state.players.find(p=>p.id===before.id).balance=before.balance;state.classCompensationPayouts=(state.classCompensationPayouts||[]).filter(r=>r.sourceEffectId!==patch.sourceId);state.moneyLedger=(state.moneyLedger||[]).filter(r=>r.sourceType!=='class-compensation'||r.sourceEffectId!==patch.sourceId);}
module.exports={rerollRecipients,recipients,settle,settleRecipients,capture,undoReason,reverse,snapshotConflict};
