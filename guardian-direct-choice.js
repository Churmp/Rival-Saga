'use strict';
// Direct Actions retain their transaction while the affected owner chooses.
function open(game,command,pending,now,previous,kind='guardian'){
 const id=previous?.id||'guardian-rite:'+command.requestId;
 const event={responses:[],transactions:[],promptPriority:{},promptResolutions:{},...(previous||{}),id,sourceType:'guardian-choice',actorPlayerId:command.playerId,status:'open',series:game.state.series,gym:game.state.gym,title:'Guardian Angel',updatedAt:now,
  payload:{...(previous?.payload||{}),guardianPending:kind==='guardian'?pending:undefined,insurancePending:kind==='insurance'?pending:undefined,presencePending:kind==='presence'?pending:undefined,guardianResume:structuredClone(command),responsesAllowed:false}};
 if(kind==='insurance')event.title='Insurance Policy';
 if(kind==='presence')event.title='Untouchable';
 const rite=game.state.actionServiceSessions?.flatMap(s=>s.rites||[]).find(r=>r.id===command.riteId);if(rite?.choice?.name)event.payload.tokenName=rite.choice.name;
 const next={...game,state:{...game.state,interactionEvents:[...(game.state.interactionEvents||[]).filter(e=>e.id!==id),event],liveTable:{...game.state.liveTable,currentPendingEventId:id}},version:game.version+1,updatedAt:now};
 return {ok:true,game:next,resolution:{result:kind+'Choice'}};
}
function resume(game,event,input,now,kind='guardian'){
 const command=event.payload.guardianResume;
 if(command?.command==='maroon-defense')return require('./class-maroon').resume(game,event,now);
 if(command?.command==='current-transfer')return require('./class-current-transfer-curse').resume(game,event,input,now);
 if(command?.command==='visit')return require('./temporary-action-presence').resume(game,event,input,now);
 if(!['resolve-rite','remove-token'].includes(command?.command))return {ok:false,status:409,error:'This protection choice has no supported source.'};
 const state={...game.state};
 for(const key of ['players','classStateByPlayerId','classCompensationPayouts','moneyLedger','lingeringStatuses','actionServiceSessions','log','interactionEvents','liveTable'])if(state[key]!==undefined)state[key]=structuredClone(state[key]);
 const next={...game,state,undoFoundation:{...(game.undoFoundation||{}),decisions:[...(game.undoFoundation?.decisions||[])]},guardianChoiceReceipts:[...(game.guardianChoiceReceipts||[])]};
 const selected=state.interactionEvents.find(e=>e.id===event.id);
 if(kind==='guardian')(selected.payload.guardianChoices||={})[input.playerId]=input.pokemonIds;
 try{require(command.command==='remove-token'?'./graveyard-token-command':'./graveyard-rite-resolution').apply(next,{...command,guardianChoices:selected.payload.guardianChoices,presenceChoices:selected.payload.presenceChoices},now);require('./graveyard-commands').settleCompensation(game,next,command,now);}
 catch(error){if(error.guardianPending||error.presencePending)return open(game,command,error.guardianPending||error.presencePending,now,selected,error.presencePending?'presence':'guardian');return {ok:false,status:409,error:error.message};}
 selected.status='resolved';selected.resolution='resolved';selected.resolvedAt=now;delete selected.payload.guardianPending;
 delete selected.payload.presencePending;
 if(state.liveTable?.currentPendingEventId===event.id)state.liveTable.currentPendingEventId='';
 next.version=game.version+1;next.updatedAt=now;return {ok:true,game:next};
}
module.exports={open,resume};
