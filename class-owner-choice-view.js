'use strict';
function view(game,userId){
 const controlled=require('./room-authority').controlledTrainerIds(game,userId);
 const sessions=(game.state.classAcquisitions||[]).filter(s=>s.status==='awaiting-on-obtain'&&controlled.includes(s.targetPlayerId)
  &&game.rebrandOrigins?.[s.id]?.targetPlayerId===s.targetPlayerId
  &&game.rebrandOrigins[s.id].sourceEventId===s.sourceEventId
  &&game.state.players.some(p=>p.id===s.targetPlayerId&&p.trainerClassInstanceId===s.classInstanceId));
 return {version:game.version,choices:sessions.flatMap(s=>{
  const task=s.requiredEffects.find(t=>['family-archive','partner-pokemon','unban','higher-tier-pokemon','rental-stable','best-friend','battle-box-rebuild'].includes(t.kind)&&t.status==='pending');
  if(!task)return [];
  if(['unban','higher-tier-pokemon'].includes(task.kind))return [{sessionId:s.id,kind:task.kind,options:require('./class-ace-acquisition').options(game.state,s.targetPlayerId,task.kind)}];
  if(task.kind==='best-friend')return [{sessionId:s.id,kind:task.kind,options:require('./class-veteran-acquisition').options(game.state)}];
  if(task.kind==='battle-box-rebuild'){try{return [{sessionId:s.id,kind:task.kind,...require('./class-acquisition-legacy').rebuildChoices(game,s.targetPlayerId)}];}catch(error){return [{sessionId:s.id,kind:task.kind,stage:'rebuild',blocked:true,count:0,outgoingCount:0,incoming:[],outgoing:[]}];}}
  if(task.kind==='rental-stable')return [{sessionId:s.id,kind:task.kind,...require('./class-rental-acquisition').options(game.state,task)}];
  if(task.kind==='partner-pokemon')return [{sessionId:s.id,kind:task.kind,options:require('./class-partner-acquisition').options()}];
  try{return [{sessionId:s.id,...require('./class-acquisition-legacy').archiveChoices(game,s.targetPlayerId,task.stage)}];}
  catch(error){return [{sessionId:s.id,error:error.message}];}
 })};
}
module.exports={view};
