'use strict';
const runtime=require('./victory-road-runtime');
const windows=require('./post-roll-window');
const source=require('./post-roll-victory-road');
const price=2000;

function available(game,roll){
  const state=game.state,player=state.players.find(p=>p.id===roll.playerId);
  return ['base','extra'].includes(roll.source)&&roll.stage==='gate-selected'&&!roll.gateAcceptedAt&&!roll.choiceEventId&&
    state.modifierInstances?.some(row=>row.modifierId==='road-toll'&&row.gymKey===state.series+':G'+state.gym&&row.status==='active'&&!row.suppressed)&&
    Number.isSafeInteger(player?.balance)&&player.balance>=price&&
    !game.victoryRoad.rolls.some(r=>r.resultId===roll.resultId&&r.playerId===roll.playerId&&r.roadToll?.paid);
}

function reversible(game,roll){
  const toll=roll.roadToll;
  return Boolean(toll?.paid&&roll.stage==='gate-selected'&&(roll.personalGateIds?!roll.gateAcceptedAt:roll.gateAcceptedAt===toll.at)&&
    roll.gateRevision===toll.revision&&(roll.personalGateIds?.[toll.optionIndex]??roll.gateId)===toll.replacement&&!roll.tokenWheel&&
    game.state.players.find(p=>p.id===roll.playerId)?.balance===toll.balanceAfter);
}

function apply(game,ref,value,command,now){
  const roll=value.roll,undo=command.command==='undo-road-toll';
  if(undo?!reversible(game,roll):!available(game,roll))throw Error(undo?
    'Reverse later Gate or balance changes before undoing Road Toll.':'Road Toll requires an unused personal Gate and $2,000.');
  const opened=windows.open(game,ref),w=opened.window;
  if(w.status!==(undo&&!roll.personalGateIds?'accepted':'decision'))throw Error('Road Toll cannot change this Gate decision.');
  const next=structuredClone(opened.game),window=next.postRollWindows.find(row=>row.id===w.id);
  const player=next.state.players.find(p=>p.id===roll.playerId),before=player.balance;
  if(!undo){
    const slot=roll.personalGateIds?command.optionIndex:0;
    const replayKey=JSON.stringify([slot,roll.personalGateIds||[roll.gateId]]);
    const saved=roll.roadToll?.replay||{};
    source.replace(next,ref,value,{optionIndex:slot,result:saved[replayKey]??(!roll.personalGateIds?roll.roadToll?.replacement:undefined),now});
    const replacement=next.victoryRoad.rolls.find(row=>row.id===roll.id);
    player.balance-=price;
    const gate=replacement.personalGateIds?.[slot]??replacement.gateId;
    replacement.roadToll={paid:true,optionIndex:slot,replay:{...saved,[replayKey]:gate},original:roll.personalGateIds?.[slot]??roll.gateId,replacement:gate,revision:replacement.gateRevision,balanceAfter:player.balance,at:now};
    if(!roll.personalGateIds)replacement.gateAcceptedAt=now;
    window.revision=replacement.gateRevision;
    window.status=roll.personalGateIds?'decision':'accepted';
  }else{
    const restored=next.victoryRoad.rolls.find(row=>row.id===roll.id);
    if(restored.personalGateIds)restored.personalGateIds[roll.roadToll.optionIndex]=roll.roadToll.original;
    restored.gateId=restored.personalGateIds?.[0]??roll.roadToll.original;
    restored.gateRevision=value.revision+1;
    delete restored.gateAcceptedAt;
    restored.roadToll.paid=false;
    player.balance+=price;
    window.revision=restored.gateRevision;
    window.status='decision';
  }
  const entry={id:'road-toll:'+command.requestId,sourceType:'road-toll',sourceLabel:'Road Toll',rollId:roll.id,playerId:roll.playerId,
    series:roll.series,gym:roll.gym,amount:player.balance-before,balanceBefore:before,balanceAfter:player.balance,timestamp:now};
  (next.state.moneyLedger||=[]).unshift(entry);
  next.victoryRoad.events.push({id:entry.id,type:undo?'road-toll-undone':'road-toll-paid',rollId:roll.id,playerId:roll.playerId,
    ...(roll.personalGateIds?{optionIndex:undo?roll.roadToll.optionIndex:command.optionIndex}:{}),
    gateId:undo?roll.roadToll.original:next.victoryRoad.rolls.find(row=>row.id===roll.id).roadToll.replacement,createdAt:now});
  return next;
}
module.exports={available,reversible,apply};
