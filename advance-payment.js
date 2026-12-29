'use strict';
// Source grant and exact correction; cash-income owns shared net-income quotes.
const equal=require('node:util').isDeepStrictEqual;
const type='advance-payment';
function active(state,playerId){return require('./cash-income').active(state,playerId);}
function award(state,roll,now){
 if(roll?.gateId!=='risk'||roll.sliceId!=='advance-payment'||roll.riskMode!=='reward'||!roll.sliceAcceptedAt||roll.rewardStatus!=='pending')throw Error('Accept Advance Payment before collecting it.');
 const players=(state.players||[]).filter(p=>p.id===roll.playerId),p=players[0];
 if(players.length!==1||!Number.isSafeInteger(p.balance)||!Number.isSafeInteger(p.balance+40000))throw Error('Invalid Advance Payment recipient balance.');
 const id='vr-advance:'+roll.id;
 if((state.lingeringStatuses||[]).some(s=>s.id===id)||(state.moneyLedger||[]).some(m=>m.id===id))throw Error('Advance Payment has already been collected.');
 const status={id,type,sourceType:'victory-road',sourceEffectId:roll.id,targetPlayerId:p.id,actorPlayerId:p.id,status:'active',series:state.series,gym:Number(state.gym),durationGyms:5,persistsAcrossSeries:true,createdAt:now,payload:{startsAfterGyms:1,coveredGyms:4}};
 const money={id,playerId:p.id,amount:40000,direction:'gain',sourceType:'victory-road',sourceLabel:'Advance Payment',sourceEffectId:roll.id,series:state.series,gym:Number(state.gym),timestamp:now,balanceBefore:p.balance,balanceAfter:p.balance+40000};
 return {state:{...state,moneyLedger:[money,...(state.moneyLedger||[])],lingeringStatuses:[...(state.lingeringStatuses||[]),status]},patch:{before:[],after:[],beforeStatuses:[],afterStatuses:[],payment:{playerId:p.id,before:p.balance,after:p.balance+40000},advancePayment:{status,money}}};
}
function reason(state,patch){
 const {status,money}=patch.advancePayment;
 return state.series!==status.series||Number(state.gym)!==status.gym||!equal(state.lingeringStatuses?.find(s=>s.id===status.id),status)||!equal(state.moneyLedger?.find(m=>m.id===money.id),money)||state.players.find(p=>p.id===patch.payment.playerId)?.balance!==patch.payment.after?'Reverse later Advance Payment income or spending first.':'';
}
function reverse(state,patch){return {...state,lingeringStatuses:(state.lingeringStatuses||[]).filter(s=>s.id!==patch.advancePayment.status.id),moneyLedger:(state.moneyLedger||[]).filter(m=>m.id!==patch.advancePayment.money.id)};}
function snapshotConflict(game,next){
 const view=s=>(s.lingeringStatuses||[]).filter(x=>x.type===type);
 return equal(view(game.state),view(next))?'':'Advance Payment requires authoritative commands.';
}
module.exports={type,active,award,reason,reverse,snapshotConflict};
