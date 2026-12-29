'use strict';
const privateTasks=['family-archive','partner-pokemon','unban','higher-tier-pokemon','rental-stable','best-friend','battle-box-rebuild'];
function currentTask(game,s,kinds=privateTasks){
 const origin=game.rebrandOrigins?.[s?.id];
 if(!origin||s.status!=='awaiting-on-obtain'||origin.targetPlayerId!==s.targetPlayerId||
    origin.sourceEventId!==s.sourceEventId||!game.state.players.some(p=>p.id===s.targetPlayerId&&p.trainerClassInstanceId===s.classInstanceId))return;
 return s.requiredEffects?.find(t=>kinds.includes(t.kind)&&t.status==='pending');
}
function view(game,userId){
 const controlled=require('./room-authority').gameplayTrainerIds(game,userId);
 const sessions=(game.state.classAcquisitions||[]).filter(s=>s.status==='awaiting-on-obtain'&&controlled.includes(s.targetPlayerId));
 const career=(game.state.classAcquisitions||[]).filter(s=>controlled.includes(s.targetPlayerId))
   .map(s=>require('./perk-career-counselor').choices(game,s)).filter(Boolean);
 const roulette=game.state.interactionEvents?.find(e=>e.status==='open'&&e.payload?.careerPending);
 if(roulette&&controlled.includes(roulette.payload.careerPending.playerId)){
   const offer=require('./modifier-roulette-commands').careerOffer(game,roulette);
   if(offer)career.push(offer);
 }
 const draft=game.victoryRoad?.careerShuffle;
 if(draft){
   const event=game.state.interactionEvents?.find(e=>e.id===draft.eventId);
   if(controlled.includes(event?.payload?.chairsPending?.playerId)){
     const offer=require('./victory-road-class-shuffle').careerChoice(game,event);
     if(offer)career.push(offer);
   }
 }
 const opening=game.state.openingFlow?.identityEvent;
 if(opening?.careerPlayerId && controlled.includes(opening.careerPlayerId)){
   const row=require('./event-identity').correctable(game),s=row?.identityEvent;
   if(row?.id===opening.sourceId && s.careerPlayerId===opening.careerPlayerId)
     career.push({kind:'career-shuffle',sessionId:row.id,options:[...s.careerOffers[s.careerPlayerId]]});
 }
 return {version:game.version,choices:career.concat(sessions.flatMap(s=>{
  const task=currentTask(game,s);
  if(!task)return [];
  if(['unban','higher-tier-pokemon'].includes(task.kind))return [{sessionId:s.id,kind:task.kind,options:require('./class-ace-acquisition').options(game.state,s.targetPlayerId,task.kind)}];
  if(task.kind==='best-friend')return [{sessionId:s.id,kind:task.kind,options:require('./class-veteran-acquisition').options(game.state)}];
  if(task.kind==='battle-box-rebuild'){try{return [{sessionId:s.id,kind:task.kind,...require('./class-acquisition-legacy').rebuildChoices(game,s.targetPlayerId)}];}catch(error){return [{sessionId:s.id,kind:task.kind,stage:'rebuild',blocked:true,count:0,outgoingCount:0,incoming:[],outgoing:[]}];}}
  if(task.kind==='rental-stable')return [{sessionId:s.id,kind:task.kind,...require('./class-rental-acquisition').options(game.state,task)}];
  if(task.kind==='partner-pokemon')return [{sessionId:s.id,kind:task.kind,options:require('./class-partner-acquisition').options()}];
  try{return [{sessionId:s.id,...require('./class-acquisition-legacy').archiveChoices(game,s.targetPlayerId,task.stage)}];}
  catch(error){return [{sessionId:s.id,error:error.message}];}
 }))};
}
module.exports={view,currentTask};
