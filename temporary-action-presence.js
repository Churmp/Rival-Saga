'use strict';
const timing=require('./provisional-declaration-runtime');
const fields=['players','temporaryActionGrants','globalPokemonRules','lingeringStatuses','banlistHistory','moneyLedger','classStateByPlayerId','doubleMajor','interactionEvents','liveTable'];
function open(game,userId,command,fingerprint,pending,now,kind,previous){
 const commands=require('./temporary-action-commands'),before=commands.snapshot(game.state,fields);
 const result=require('./guardian-direct-choice').open(game,command,pending,now,previous,kind);
 const next=result.game,event=next.state.interactionEvents.find(e=>e.id===next.state.liveTable.currentPendingEventId);
 if(previous){
  next.undoFoundation={...game.undoFoundation,decisions:game.undoFoundation.decisions.map(d=>d.id===event.id?{...d,after:commands.snapshot(next.state,fields)}:d)};
  return result;
 }
 event.payload.tokenName=command.inventoryId?'Repo Office':'Swap Meet';
 const gym=timing.actionGymState(next.state);
 next.temporaryActionReceipts=[...(game.temporaryActionReceipts||[]),{id:command.requestId,userId,fingerprint,pendingEventId:event.id,outcome:{pending:true}}];
 next.undoFoundation={...(game.undoFoundation||{requests:[],receipts:[]}),decisions:[...(game.undoFoundation?.decisions||[]),{
  id:event.id,type:'undoTemporaryAction',playerId:command.playerId,series:next.state.series,gym:next.state.gym,phaseState:structuredClone(next.state.phaseState),status:'available',before,after:commands.snapshot(next.state,fields),
  visitIds:Object.values(gym.playerVisits||{}).flat().map(v=>v.id),commitId:gym.destinationCommit?.id}]};
 next.state.log=[{id:event.id,type:'temporary-action-presence',category:'action',action:'action',playerId:command.playerId,series:next.state.series,gym:next.state.gym,timestamp:now,item:event.payload.tokenName+' is waiting for the affected Trainer.',undoable:true},...(next.state.log||[])];
 return result;
}
function resume(game,event,input,now){
 const receipt=game.temporaryActionReceipts?.find(r=>r.pendingEventId===event.id);
 if(!receipt)return {ok:false,status:409,error:'This visit is no longer waiting for protection.'};
 const next={...game,state:{...game.state,interactionEvents:game.state.interactionEvents.filter(e=>e.id!==event.id),liveTable:{...game.state.liveTable,currentPendingEventId:''}}};
 return require('./temporary-action-commands').execute(next,receipt.userId,{...event.payload.guardianResume,expectedVersion:game.version},now,{presenceEvent:event});
}
module.exports={open,resume};
