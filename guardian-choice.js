'use strict';
function execute(game,userId,input,now=new Date().toISOString()){
 const fail=(status,error)=>({ok:false,status,error});
 if(!userId)return fail(401,'Sign in to choose your protected Pokémon.');
 if(!require('./room-authority').gameplayTrainerIds(game,userId).includes(input.playerId))return fail(403,'Only the threatened Pokémon’s Trainer may choose.');
 if(Object.keys(input).some(k=>!['playerId','activityId','pokemonIds','requestId','expectedVersion','clientId'].includes(k))||![input.playerId,input.activityId,input.requestId].every(s=>typeof s==='string'&&s.length>0&&s.length<=200)||!Array.isArray(input.pokemonIds)||input.pokemonIds.some(s=>typeof s!=='string'))return fail(400,'Invalid Guardian Angel choice.');
 const fingerprint=JSON.stringify([userId,input.playerId,input.activityId,input.pokemonIds]);
 const receipt=(game.guardianChoiceReceipts||[]).find(r=>r.id===input.requestId);
 if(receipt)return receipt.fingerprint===fingerprint?{ok:true,duplicate:true,game}:fail(409,'This request belongs to another choice.');
 if(!Number.isInteger(input.expectedVersion)||input.expectedVersion!==game.version)return fail(409,'The game changed. Review the current choice.');
 const next={...game,state:{...game.state,interactionEvents:(game.state.interactionEvents||[]).map(e=>e.id===input.activityId?structuredClone(e):e)}},event=next.state.interactionEvents?.find(e=>e.id===input.activityId),pending=event?.payload?.guardianPending;
 if(event?.status!=='open'||!pending||pending.playerId!==input.playerId||(pending.optional?input.pokemonIds.length>pending.count:input.pokemonIds.length!==pending.count)||new Set(input.pokemonIds).size!==input.pokemonIds.length||input.pokemonIds.some(id=>!pending.pokemonIds.includes(id)))return fail(409,'Choose the required threatened Pokémon.');
 // Pre-ruling saves can only resume a direct Action without spending a charge.
 if(event.sourceType==='guardian-choice' && ['visit','remove-token','resolve-rite'].includes(event.payload.guardianResume?.command) && input.pokemonIds.length)
   return fail(409,'Guardian Angel cannot respond to an Action. Continue without spending it.');
 (event.payload[pending.stage==='cursed-mark'?'cursedMarkGuardianChoices':'guardianChoices']||={})[input.playerId]=input.pokemonIds;
 const result=event.sourceType==='emergency-exit'?require('./perk-emergency-exit').resume(next,event,input,now,game):
   event.sourceType==='iron-barbs'?require('./perk-iron-barbs').resume(next,event,input,now,game):
   event.sourceType==='heist'?require('./perk-heist').resume(next,event,input,now,game):
   ['street-performance','grudge-match'].includes(event.sourceType)?require('./class-street-performance').resume(next,event,input,now,game):event.sourceType==='opening-class-presence'?require('./opening-class-presence').resume(next,event,input,now,'guardian'):['inventory-purge-choice','trade-deadline-choice'].includes(event.sourceType)?require('./gym-end-presence').resume(next,event,input,now,'guardian'):['badge-bandit-choice','final-gambit'].includes(event.sourceType)?require('./perk-badge-bandit').resume(next,event,input,now):event.sourceType==='momentum-wheel-presence'?require('./momentum-wheel').resume(next,event,input,now,'guardian'):
   event.sourceType==='guardian-choice'?require('./guardian-direct-choice').resume(next,event,input,now):require('./referee-resolution-command').apply(next,{activityId:event.id,promptId:'event:'+event.id,playerId:event.actorPlayerId,requestId:'guardian:'+input.requestId,expectedVersion:next.version},now);
 if(!result.ok)return result;
 
 result.game.guardianChoiceReceipts=[...(result.game.guardianChoiceReceipts||[]),{id:input.requestId,fingerprint}];
 return result;
}
module.exports={execute};
