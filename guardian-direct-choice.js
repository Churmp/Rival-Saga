'use strict';
// Direct Graveyard Rites retain their transaction while the affected owner chooses.
function open(game,command,pending,now,previous){
 const id=previous?.id||'guardian-rite:'+command.requestId;
 const event={...(previous||{}),id,sourceType:'guardian-choice',actorPlayerId:command.playerId,status:'open',series:game.state.series,gym:game.state.gym,title:'Guardian Angel',updatedAt:now,
  payload:{...(previous?.payload||{}),guardianPending:pending,guardianResume:structuredClone(command),responsesAllowed:false}};
 const next={...game,state:{...game.state,interactionEvents:[...(game.state.interactionEvents||[]).filter(e=>e.id!==id),event],liveTable:{...game.state.liveTable,currentPendingEventId:id}},version:game.version+1,updatedAt:now};
 return {ok:true,game:next};
}
function resume(game,event,input,now){
 const command=event.payload.guardianResume;
 if(command?.command!=='resolve-rite')return {ok:false,status:409,error:'This protection choice has no supported source.'};
 const state={...game.state};
 for(const key of ['lingeringStatuses','actionServiceSessions','log','interactionEvents','liveTable'])if(state[key]!==undefined)state[key]=structuredClone(state[key]);
 const next={...game,state,undoFoundation:{...(game.undoFoundation||{}),decisions:[...(game.undoFoundation?.decisions||[])]},guardianChoiceReceipts:[...(game.guardianChoiceReceipts||[])]};
 const selected=state.interactionEvents.find(e=>e.id===event.id);
 (selected.payload.guardianChoices||={})[input.playerId]=input.pokemonIds;
 try{require('./graveyard-rite-resolution').apply(next,{...command,guardianChoices:selected.payload.guardianChoices},now);}
 catch(error){if(error.guardianPending)return open(game,command,error.guardianPending,now,selected);return {ok:false,status:409,error:error.message};}
 selected.status='resolved';selected.resolution='resolved';selected.resolvedAt=now;delete selected.payload.guardianPending;
 if(state.liveTable?.currentPendingEventId===event.id)state.liveTable.currentPendingEventId='';
 next.version=game.version+1;next.updatedAt=now;return {ok:true,game:next};
}
module.exports={open,resume};
