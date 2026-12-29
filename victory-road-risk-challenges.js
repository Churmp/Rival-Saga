'use strict';
const equal=require('node:util').isDeepStrictEqual;
const types=['bounty-hunter','ironman-contract'];
function candidates(state,playerId){return state.players.filter(p=>p.id!==playerId).map(p=>({playerId:p.id,name:p.name}));}
function apply(game,roll,choices,now){
 const s=game.state,bounty=roll.sliceId==='bounty-hunter',choice=choices?.[0];
 if(!types.includes(roll.sliceId)||!Array.isArray(choices)||choices.length!==(bounty?1:0)||bounty&&(!choice||Object.keys(choice).join()!=='playerId'||!candidates(s,roll.playerId).some(p=>p.playerId===choice.playerId)))throw Error('Choose one other Trainer for Bounty Hunter, or confirm Ironman without Pokémon choices.');
 const status={id:'risk-challenge:'+roll.id,type:roll.sliceId,status:'active',sourceType:'victory-road',sourceEffectId:roll.id,targetPlayerId:roll.playerId,series:s.series,gym:s.gym,persistsAcrossSeries:true,createdAt:now,payload:bounty?{rivalPlayerId:choice.playerId}:{}};
 if(s.lingeringStatuses?.some(r=>r.id===status.id))throw Error('This challenge already exists.');
 const state={...s,lingeringStatuses:[...(s.lingeringStatuses||[]),status]},patch={before:[],after:[],beforeStatuses:[],afterStatuses:[],riskChallenge:{status}};
 if(bounty){
  const p=s.players.find(p=>p.id===roll.playerId),income=require('./cash-income').quote(s,p.id,3000),after=p.balance+income.amount;
  if(!Number.isSafeInteger(p.balance)||!Number.isSafeInteger(after))throw Error('Invalid Bounty Hunter balance.');
  const money={...income,id:'bounty-start:'+roll.id,playerId:p.id,direction:'gain',sourceType:'victory-road',sourceLabel:'Bounty Hunter',sourceEffectId:roll.id,series:s.series,gym:s.gym,timestamp:now,balanceBefore:p.balance,balanceAfter:after};
  state.moneyLedger=[money,...(s.moneyLedger||[])];patch.payment={playerId:p.id,before:p.balance,after};patch.riskChallenge.money=money;
 }
 return {state,patch};
}
function reason(s,patch){const c=patch.riskChallenge;return s.series!==c.status.series||Number(s.gym)!==Number(c.status.gym)||!equal(s.lingeringStatuses?.find(r=>r.id===c.status.id),c.status)||c.money&&(!equal(s.moneyLedger?.find(r=>r.id===c.money.id),c.money)||s.players.find(p=>p.id===patch.payment.playerId)?.balance!==patch.payment.after)?'Reverse later challenge use, settlement or spending first.':'';}
function reverse(s,patch){return {...s,lingeringStatuses:(s.lingeringStatuses||[]).filter(r=>r.id!==patch.riskChallenge.status.id),moneyLedger:(s.moneyLedger||[]).filter(r=>r.id!==patch.riskChallenge.money?.id)};}
function snapshotConflict(game,next){const view=s=>({statuses:(s.lingeringStatuses||[]).filter(r=>types.includes(r.type)),money:(s.moneyLedger||[]).filter(r=>r.sourceLabel==='Bounty Hunter'),certifications:(s.pokemonRecords||[]).flatMap(p=>(p.effectBuffs||[]).filter(b=>b.sourceName==='Ironman Contract').map(b=>({pokemonId:p.id,buff:b})))});return equal(view(game.state),view(next))?'':'Risk challenges require authoritative commands.';}
module.exports={types,candidates,apply,reason,reverse,snapshotConflict};
