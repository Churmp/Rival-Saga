"use strict";
const {randomUUID}=require('node:crypto'),equal=require('node:util').isDeepStrictEqual;
function duplicate(state,playerId,r){
 const pool=require('./random-acquisition-pool'),key=pool.key(r.displayName||r.speciesId);
 return (state.pokemonRecords||[]).some(mon=>mon.trainerId===playerId&&!mon.rental&&!['Released','Removed'].includes(mon.status)&&!['Released','Removed'].includes(mon.rosterType)&&pool.key(pool.species(mon))===key);
}
function reward(state,result,now,copySource){
 const p=state.players.find(p=>p.id===result.playerId),r=result.revisions.find(r=>r.revisionNumber===result.currentRevision);
 const source=copySource||require('./class-ability-source').forAbility(state,p?.id,'fisherman.catch-and-release');
 if(!source?.record||!source.instanceId||!(r?.types||[]).some(t=>['Water','Ice'].includes(t)))return;
 if(!duplicate(state,p.id,r))return;
 const sourceId=JSON.stringify([state.series,result.resultId,result.currentRevision]);
 if((state.moneyLedger||[]).some(row=>row.sourceType==='fisherman-catch-release'&&row.sourceId===sourceId&&!row.undone))return;
 const before=Number(p.balance||0),income=require('./cash-income').quote(state,p.id,500);
 if(!Number.isSafeInteger(before)||!Number.isSafeInteger(before+income.amount))throw Error('Fisherman reward requires a valid balance.');
 p.balance=before+income.amount;
 (state.moneyLedger||=[]).unshift({...income,id:randomUUID(),playerId:p.id,sourceType:'fisherman-catch-release',sourceLabel:'Catch And Release duplicate bonus',sourceId,resultId:result.resultId,
  ...(source.instanceId?{classInstanceId:source.instanceId}:{}),
  direction:'gain',balanceBefore:before,balanceAfter:p.balance,series:state.series,gym:Number(state.gym),timestamp:now});
}
function capture(before,after,playerId,resultId){
 const entries=(after.state.moneyLedger||[]).filter(e=>e.sourceType==='fisherman-catch-release'&&e.resultId===resultId&&!(before.state.moneyLedger||[]).some(old=>old.id===e.id));
 return entries.length?{before:Number(before.state.players.find(p=>p.id===playerId).balance||0),after:Number(after.state.players.find(p=>p.id===playerId).balance||0),entries:structuredClone(entries)}:null;
}
function reason(game,d){const r=d.fishermanReward;if(!r)return '';try{const view=require('./payday-costs').reverseDirect(game,d);return Number(view.state.players.find(p=>p.id===d.playerId).balance||0)!==r.after||r.entries.some(e=>!equal(e,(view.state.moneyLedger||[]).find(row=>row.id===e.id)))?'Undo later changes to the Fisherman reward first.':'';}catch(error){return error.message;}}
function reverse(game,d){if(!d.fishermanReward)return;
 const refunded=require('./payday-costs').reverseDirect(game,d);
 if(refunded!==game){for(const p of game.state.players)p.balance=refunded.state.players.find(row=>row.id===p.id).balance;game.state.moneyLedger=refunded.state.moneyLedger;game.paydayPaymentReceipts=refunded.paydayPaymentReceipts;}
 game.state.players.find(p=>p.id===d.playerId).balance=d.fishermanReward.before;for(const e of d.fishermanReward.entries)game.state.moneyLedger.find(row=>row.id===e.id).undone=true;
}
module.exports={duplicate,reward,capture,reason,reverse};
