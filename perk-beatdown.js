'use strict';
const perks=require('./perk-runtime');
const timing=require('./provisional-declaration-runtime');
const payday=require('./payday-costs');

function choose(game,userId,command,selection,now){
  const s=game.state,{playerId,targetPlayerId}=selection;
  if(!perks.beatdownTargets(s,playerId).some(p=>p.id===targetPlayerId))throw Error('Choose a lower-Badge rival before your matchup begins.');
  if(timing.blockingActivity(s))throw Error('Resolve the pending interaction before choosing a Beatdown opponent.');
  const next=structuredClone(game),state=next.state,key=state.series+':G'+state.gym,id=require('node:crypto').randomUUID();
  const payment=payday.commit(next,{payerId:playerId,sourceEffectId:id,paymentId:'payday:'+id},now);
  ((state.beatdownChoices||={})[key]||={})[playerId]={id,targetPlayerId};
  const trainer=state.players.find(p=>p.id===playerId),rival=state.players.find(p=>p.id===targetPlayerId);
  (state.log||=[]).unshift({id,playerId,player:trainer.name,series:state.series,gym:state.gym,phase:'battle',type:'beatdown-choice',action:'perk',category:'perks',item:trainer.name+' chose '+rival.name+' for Beatdown.',timestamp:now,undoable:true,undoData:{actionType:'undoBeatdown',playerId}});
  (next.undoFoundation||={decisions:[],requests:[],receipts:[]}).decisions.push({id,type:'undoBeatdown',playerId,targetPlayerId,key,status:'available',...(payment?{directPaydayPaymentIds:[payment.id]}:{})});
  (next.perkCommandReceipts||=[]).push({userId,requestId:command.requestId,selection,outcome:'chosen',createdAt:now});
  next.version++;next.updatedAt=now;return {ok:true,game:next,outcome:'chosen'};
}
function undoReason(game,d){
  const s=game.state;
  return d.key!==s.series+':G'+s.gym || s.phaseState?.[d.key]?.currentPhase!=='battle' || s.beatdownChoices?.[d.key]?.[d.playerId]?.id!==d.id || perks.beatdownMatchStarted(s,d.playerId,d.targetPlayerId)
    ? 'Reverse the dependent battle or phase before changing Beatdown.' : '';
}
function reverse(game,d){
  const choices=game.state.beatdownChoices;delete choices[d.key][d.playerId];
  if(!Object.keys(choices[d.key]).length)delete choices[d.key];
  if(!Object.keys(choices).length)delete game.state.beatdownChoices;
}
module.exports={choose,undoReason,reverse};
