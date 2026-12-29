'use strict';
const equal=require('node:util').isDeepStrictEqual;
const modifiers=require('./modifier-selection');
function apply(game,roll,choices,now){
 if(!roll.sliceAcceptedAt||choices!==undefined&&(!Array.isArray(choices)||choices.length))throw Error('Accept Ceasefire first; no target choices are needed.');
 const s=game.state,p=s.players.find(p=>p.id===roll.playerId);
 if(!p||!Number.isSafeInteger(p.balance)||!Number.isSafeInteger(p.balance+4000))throw Error('A valid Trainer balance is required.');
 const pending=Number(s.gym)===9,gym=pending?1:Number(s.gym)+1,gymKey=pending?'':`${s.series}:G${gym}`;
 const rows=s.modifierInstances||[],old=rows.find(r=>r.modifierId==='ceasefire'&&!['expired','canceled','cancelled'].includes(r.status)&&(pending?r.pendingNextSeries===s.series:r.gymKey===gymKey));
 const instance=old?{...old,awardSourceIds:[...(old.awardSourceIds||[]),roll.id]}:{instanceId:`vr-ceasefire:${roll.id}`,modifierId:'ceasefire',gymKey,series:pending?'':s.series,gym,status:'active',source:'victory-road',contributesToLoad:true,parameters:{},awardSourceIds:[roll.id],...(pending?{pendingNextSeries:s.series}:{}),createdAt:now,expiresAt:{series:pending?'':s.series,gym,boundary:'gym-end'}};
 if(old?.awardSourceIds?.includes(roll.id))throw Error('Ceasefire already awarded.');
 const instances=[...rows.filter(r=>r.instanceId!==instance.instanceId),instance];
 if(!pending)modifiers.validateInstances(instances,gymKey);
 const income=require('./cash-income').quote(s,p.id,4000);
 const ledger={...income,id:`vr-ceasefire-cash:${roll.id}`,playerId:p.id,direction:'earn',sourceType:'victory-road',sourceLabel:'Ceasefire',sourceEffectId:roll.id,series:s.series,gym:s.gym,timestamp:now,balanceBefore:p.balance,balanceAfter:p.balance+income.amount};
 return {state:{...s,modifierInstances:instances,moneyLedger:[ledger,...(s.moneyLedger||[])]},patch:{ceasefire:{before:old?structuredClone(old):null,after:structuredClone(instance),ledger,series:s.series,gym:s.gym},payment:{playerId:p.id,before:p.balance,after:p.balance+income.amount},before:[],after:[],beforeStatuses:[],afterStatuses:[]}};
}
function reason(s,patch){const p=patch.ceasefire;return s.series!==p.series||s.gym!==p.gym||!equal(s.modifierInstances?.find(r=>r.instanceId===p.after.instanceId),p.after)||!equal(s.moneyLedger?.find(r=>r.id===p.ledger.id),p.ledger)||s.players.find(r=>r.id===patch.payment.playerId)?.balance!==patch.payment.after?'Undo later Ceasefire awards or balance changes in the award Gym first.':'';}
function reverse(s,patch){const p=patch.ceasefire;return {...s,modifierInstances:[...(s.modifierInstances||[]).filter(r=>r.instanceId!==p.after.instanceId),...(p.before?[structuredClone(p.before)]:[])],moneyLedger:(s.moneyLedger||[]).filter(r=>r.id!==p.ledger.id)};}
function bindNextSeries(s,previous,next){s.modifierInstances=(s.modifierInstances||[]).map(r=>r.pendingNextSeries===previous?{...r,pendingNextSeries:null,series:next,gymKey:`${next}:G1`,expiresAt:{series:next,gym:1,boundary:'gym-end'}}:r);}
function snapshotConflict(game,next,options={}){
 const cash=s=>(s.moneyLedger||[]).filter(r=>r.sourceLabel==='Ceasefire');
 const restoredIds=require('./modifier-gym-end').undoIds(game.state,next,options.gymEndModifierUndo);
 if(options.undoDecision?.type==='undoModifierRoulette')
  for(const id of require('./modifier-roulette-effects').undoRestoredIds(game.state,next,options.undoDecision))restoredIds.add(id);
 const instances=s=>(s.modifierInstances||[]).filter(row=>!restoredIds.has(row.id));
 return equal(require('./modifier-economy').expectedUndoRows(instances(game.state),options.undoDecision),instances(next))&&equal(cash(game.state),cash(next))?'':'Gym Modifiers and Ceasefire payments require authoritative commands.';
}
module.exports={apply,reason,reverse,bindNextSeries,snapshotConflict};
