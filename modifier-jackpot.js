'use strict';
const {modifierLoad}=require('./modifier-selection');
const {quote}=require('./cash-income');
const {isDeepStrictEqual:equal}=require('node:util');

function settle(state,generation,now){
  if(generation.status!=='complete'||generation.jackpot)return;
  const source=generation.instances.find(row=>row.modifierId==='modifier-jackpot'&&!row.suppressed&&
    ['pending','active','resolved'].includes(row.status));
  if(!source)return;
  const load=modifierLoad(generation.instances,generation.gymKey);
  const entries=load<4?[]:state.players.map(player=>{
    const income=quote(state,player.id,2000),balanceAfter=player.balance+income.amount;
    if(!Number.isSafeInteger(player.balance)||!Number.isSafeInteger(balanceAfter))throw Error('Restore Trainer balances before paying Modifier Jackpot.');
    return {id:source.instanceId+':jackpot:'+player.id,instanceId:source.instanceId,playerId:player.id,sourceType:'modifier-jackpot',
      sourceLabel:'Modifier Jackpot',direction:'gain',...income,balanceBefore:player.balance,balanceAfter,series:state.series,gym:state.gym,timestamp:now};
  });
  if(entries.length){
    state.players=state.players.map((player,i)=>({...player,balance:entries[i].balanceAfter}));
    state.moneyLedger=[...entries,...(state.moneyLedger||[])];
  }
  generation.jackpot={load,entries};
  source.status='resolved';
}

function reopen(state,flow){
  const saved=flow.generation.jackpot;
  if(flow.stage!=='events'||!saved)throw Error('Reopen Modifier Jackpot before evaluating the Gym Event.');
  const entries=saved.entries,ids=new Set(entries.map(row=>row.id));
  if(!equal((state.moneyLedger||[]).slice(0,entries.length),entries)||
    entries.some(row=>state.players.find(player=>player.id===row.playerId)?.balance!==row.balanceAfter))
    throw Error('Reverse later payments before reopening Modifier Jackpot.');
  const before=new Map(entries.map(row=>[row.playerId,row.balanceBefore]));
  if(entries.length){
    state.moneyLedger=state.moneyLedger.filter(row=>!ids.has(row.id));
    state.players=state.players.map(p=>before.has(p.id)?{...p,balance:before.get(p.id)}:p);
  }
  flow.generation={...flow.generation,instances:flow.generation.instances.map(row=>row.modifierId==='modifier-jackpot'?{...row,status:'active'}:row)};
  delete flow.generation.jackpot;
  flow.stage='modifiers';
}
module.exports={settle,reopen};
