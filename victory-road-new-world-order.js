'use strict';
const effects=require('./token-control-effects');
const supported=r=>r?.gateId==='chaos'&&r.sliceId==='new-world-order';
function candidates(state,playerId){return state.players.filter(p=>p.id!==playerId).map(p=>{
 if(!Number.isSafeInteger(p.balance))throw Error('New World Order requires valid cash balances.');
 return {playerId:p.id,name:p.name||'Trainer',amount:require('./cash-income').roundIncome(Math.max(0,p.balance)/5)};
});}
function choices(state,playerId,input){if(!Array.isArray(input)||input.length)throw Error('New World Order calculates its own amounts.');return candidates(state,playerId).filter(p=>p.amount>0).map(({playerId,amount})=>({playerId,amount}));}
function apply(game,roll,selected,now,{confirmed=false,excludedPlayerIds=[],presenceChoices={},guardianChoices={},sourceId=roll.id}={}){
 if(!supported(roll)||!roll.sliceAcceptedAt||!confirmed)throw Error('Resolve New World Order through its response window.');
 const state={...game.state,players:game.state.players.map(p=>({...p})),moneyLedger:[...(game.state.moneyLedger||[])],lingeringStatuses:structuredClone(game.state.lingeringStatuses||[])};
 if(state.classStateByPlayerId)state.classStateByPlayerId=structuredClone(state.classStateByPlayerId);
 const threatened=[];
 const receiver=state.players.find(p=>p.id===roll.playerId);if(!receiver||!Number.isSafeInteger(receiver.balance))throw Error('The cash recipient is unavailable.');
 const transfers=[];
 for(const c of selected){
  const p=state.players.find(p=>p.id===c.playerId);if(!p||excludedPlayerIds.includes(c.playerId))continue;
  if(!Number.isSafeInteger(c.amount)||c.amount<0||!Number.isSafeInteger(p.balance)||p.id===receiver.id)throw Error('Invalid committed cash transfer.');
  const amount=Math.min(c.amount,require('./cash-income').roundIncome(Math.max(0,p.balance)));
  if(!amount||effects.opposingPlayerEffectReason(state,roll.playerId,p.id)||effects.playerHasActiveSafeguard(state,p.id,'moneySteal',{series:state.series,gym:state.gym})||require('./universal-defense').protectTrainer(state,p.id,sourceId,now,guardianChoices))continue;
  threatened.push({player:p,amount});
 }
 let protectedIds;
 try{protectedIds=require('./effect-protection-runtime').protectReward(state,'new-world-order',threatened.map(t=>t.player.id),presenceChoices);}
 catch(error){if(error.presencePending)return {pending:error.presencePending,kind:'presence'};throw error;}
 for(const {player:p,amount} of threatened.filter(t=>!protectedIds.includes(t.player.id))){
  const income=require('./cash-income').quote(state,receiver.id,amount);
  if(!Number.isSafeInteger(receiver.balance+income.amount))throw Error('Cash balance exceeds its supported range.');
  for(const [player,delta,details] of [[p,-amount,{}],[receiver,income.amount,income]]){
   const before=player.balance;player.balance+=delta;state.moneyLedger.unshift({...details,id:sourceId+':cash:'+p.id+':'+player.id,playerId:player.id,amount:delta,direction:delta<0?'spend':'gain',sourceType:'victory-road',sourceEffectId:sourceId,sourceLabel:'New World Order',series:state.series,gym:state.gym,timestamp:now,balanceBefore:before,balanceAfter:player.balance});
  }
  transfers.push({playerId:p.id,grossAmount:amount,receivedAmount:income.amount});
 }
 return {state,patch:{newWorldOrder:{transfers},before:[],after:[],beforeStatuses:[],afterStatuses:[]},summary:'New World Order collected $'+transfers.reduce((n,t)=>n+t.receivedAmount,0)+'.'};
}
module.exports={supported,candidates,choices,apply};
