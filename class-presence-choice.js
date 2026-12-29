'use strict';
const equal=require('node:util').isDeepStrictEqual;
const counter=require('./class-presence-counter');
function recipients(state,event,preview,{restored=false,guardianNegation=false,excludedPlayerIds=[],excludedPokemonIds=[]}={}){
 if(restored||guardianNegation||preview?.resolution?.result!=='resolved'||event.substituteInterception?.negateEntireEffect)return [];
 const bitter=require('./class-bitter-fragrance').isRoot(event);
 const scope=require('./effect-protection-matrix').tokenScope(event);
 const groups=new Map();
 let pokemonId='',playerId='';
 const multi=['roster','resolvedRoster'].includes(scope);
 if(scope==='players'){
  for(const id of preview.resolution.affectedPlayerIds||[])if(!(excludedPlayerIds).includes(id))groups.set(id,[]);
 }else if(multi){
  const excluded=new Set([...(event.substituteInterception?.excludedRosterInstanceIds||[]),...excludedPokemonIds]);
  const ids=scope==='resolvedRoster'?preview.resolution.resultData?.affectedRosterInstanceIds:event.payload.choiceKind==='spider-web'?event.payload.targetPokemonIds:event.substituteInterception?.affectedRosterInstanceIds;
  for(const id of new Set(ids||[])){
   const mon=state.pokemonRecords.find(p=>p.id===id);if(!mon||excluded.has(id)||(bitter&&mon.trainerId===event.actorPlayerId))continue;
   if(!groups.has(mon.trainerId))groups.set(mon.trainerId,[]);groups.get(mon.trainerId).push(id);
  }
 }else{
 if(scope==='pokemon'){
  pokemonId=event.payload.targetPokemonId;playerId=state.pokemonRecords.find(p=>p.id===pokemonId)?.trainerId;
 }else if(scope==='player')playerId=event.payload.targetPlayerId;
 else return [];
 if(!bitter||playerId!==event.actorPlayerId)groups.set(playerId,pokemonId?[pokemonId]:[]);
 }
 return [...groups].map(([playerId,ids])=>({playerId,pokemonId:multi?'':pokemonId,...(multi?{pokemonIds:ids}:{})}));
}
function offers(state,event,preview,options){
 return recipients(state,event,preview,options).flatMap(row=>{
  const pending=counter.offer(state,row.playerId);
  return pending?[{...pending,...row}]:[];
 });
}
function groupedOffers(state,groups,multi,pokemonId=''){
 const result=[];
 for(const [playerId,ids] of groups){
  const pending=counter.offer(state,playerId);
  if(pending)result.push({...pending,pokemonId:multi?'':pokemonId,...(multi?{pokemonIds:ids}:{})});
 }
 return result;
}
// A verified response can extend this particular defense pass. The hook
// belongs to this request only and cannot come from a saved/client payload.
const afterPresence=new WeakMap();
function withRecipientDefense(choices,defend){
 const scoped={...choices};
 afterPresence.set(scoped,defend);
 return scoped;
}
function finishDefense(choices,groups,protectedIds,roster){
 const defend=afterPresence.get(choices);
 if(!defend)return protectedIds;
 const blocked=new Set(protectedIds),remaining=[];
 for(const [playerId,ids] of groups){
  if(roster){
   const pokemonIds=ids.filter(id=>!blocked.has(id));
   if(pokemonIds.length)remaining.push({playerId,pokemonIds});
  }else if(!blocked.has(playerId))remaining.push({playerId,byTrainer:true});
 }
 return protectedIds.concat(defend(remaining).flatMap(row=>roster?row.pokemonIds:row.playerId));
}
function protectRoster(state,ids,choices={}){
 const groups=new Map();for(const id of new Set(ids)){const p=state.pokemonRecords.find(p=>p.id===id);if(!p)continue;if(!groups.has(p.trainerId))groups.set(p.trainerId,[]);groups.get(p.trainerId).push(id);}
 const picked=[];
 for(const pending of groupedOffers(state,groups,true)){
  const selected=choices[pending.playerId];
  if(!equal(selected?.target,pending)){const error=Error('The threatened Trainer must choose Presence protection.');error.presencePending=pending;throw error;}
  const chosen=selected.protect?selected.pokemonIds:[];
  if(!Array.isArray(chosen)||chosen.length>pending.count||new Set(chosen).size!==chosen.length||chosen.some(id=>!pending.pokemonIds.includes(id)))throw Error('The saved Presence selection is no longer valid.');
  picked.push({pending,chosen});
 }
 for(const {pending,chosen} of picked)counter.spend(state,pending,chosen.length);
 return finishDefense(choices,groups,picked.flatMap(row=>row.chosen),true);
}
function protectPlayers(state,ids,choices={}){
 const groups=new Map([...new Set(ids)].map(id=>[id,[]]));
 const pendingOffers=groupedOffers(state,groups,false),picked=[];
 for(const pending of pendingOffers){
  const selected=choices[pending.playerId];
  if(!equal(selected?.target,pending)){const error=Error('The threatened Trainer must choose Presence protection.');error.presencePending=pending;throw error;}
  if(typeof selected.protect!=='boolean'||selected.pokemonIds!==undefined)throw Error('The saved player protection choice is invalid.');
  if(selected.protect)picked.push(pending);
 }
 for(const pending of picked)counter.spend(state,pending,1);
 return finishDefense(choices,groups,picked.map(pending=>pending.playerId),false);
}
function pendingSource(game,event){
 const pending=event?.payload?.presencePending;
 if(event?.status!=='open'||!pending)return;
 // Scoped offers reserve earlier choices before committing the counter.
 const live=pending.presenceScope?{...pending,count:pending.initialCount}:pending;
 const provider=event.sourceType==='modifier-roulette-presence'?require('./modifier-roulette-commands'):
   event.sourceType==='opening-class-presence'?require('./opening-class-presence'):
   ['inventory-purge-choice','trade-deadline-choice'].includes(event.sourceType)?require('./gym-end-presence'):null;
 return counter.pendingSource(provider?provider.choiceState(game,event):game.state,live);
}
function execute(game,userId,input,now=new Date().toISOString()){
 if(input.kind==='save-the-day')return require('./class-save-the-day').execute(game,userId,input,now);
 const fail=(status,error)=>({ok:false,status,error});
 if(!userId)return fail(401,'Sign in to choose Presence protection.');
 if(!require('./room-authority').gameplayTrainerIds(game,userId).includes(input.playerId))return fail(403,'Only the threatened Trainer may spend Presence.');
 if(Object.keys(input).some(k=>!['playerId','activityId','protect','pokemonIds','requestId','expectedVersion','clientId'].includes(k))||![input.playerId,input.activityId,input.requestId].every(s=>typeof s==='string'&&s.length>0&&s.length<=200)||typeof input.protect!=='boolean'||(input.pokemonIds!==undefined&&(!Array.isArray(input.pokemonIds)||input.pokemonIds.some(id=>typeof id!=='string'))))return fail(400,'Choose whether to spend Presence.');
 const fingerprint=JSON.stringify([userId,input.playerId,input.activityId,input.protect,...(input.pokemonIds!==undefined?[input.pokemonIds]:[])]),receipt=game.presenceChoiceReceipts?.find(r=>r.id===input.requestId);
 if(receipt)return receipt.fingerprint===fingerprint?{ok:true,duplicate:true,game}:fail(409,'This request belongs to another Presence choice.');
 if(!Number.isInteger(input.expectedVersion)||input.expectedVersion!==game.version)return fail(409,'The game changed. Review the current choice.');
 const next={...game,state:{...game.state,interactionEvents:game.state.interactionEvents.map(e=>e.id===input.activityId?structuredClone(e):e)}},event=next.state.interactionEvents.find(e=>e.id===input.activityId),pending=event?.payload?.presencePending;
 if(event?.status!=='open'||pending?.playerId!==input.playerId||pending.kind==='save-the-day')return fail(409,'No Presence choice is waiting for this Trainer.');
 const modifierRoulette=event.sourceType==='modifier-roulette-presence'?require('./modifier-roulette-commands'):null;
 try{if(!pendingSource(next,event))return fail(409,'The Presence source or available count changed.');}
 catch(error){return fail(409,error.message);}
 const ids=input.pokemonIds||[];
 if(pending.pokemonIds){
  if((input.protect?ids.length<1:ids.length!==0)||ids.length>pending.count||new Set(ids).size!==ids.length||ids.some(id=>!pending.pokemonIds.includes(id)))return fail(409,'Choose only your threatened Pokémon, up to your available Presence.');
 }else if(input.pokemonIds!==undefined)return fail(400,'This choice protects one fixed target.');
 const selected={target:structuredClone(pending),protect:input.protect,...(pending.pokemonIds?{pokemonIds:ids}: {})};
 if(pending.presenceScope){
  const answers=(event.payload.scopedPresenceChoices||={});
  const ownerAnswers=(answers[input.playerId]||={});
  delete selected.target.presenceScope;
  delete selected.target.initialCount;
  ownerAnswers[pending.presenceScope]=selected;
 }else if(event.payload.cursedMarkPresencePending)(event.payload.cursedMarkPresenceChoices||={})[input.playerId]=selected;
 else {
  (event.payload.presenceChoices||={})[input.playerId]=selected;
  event.payload.presenceChoice=selected;
 }
 const result=event.sourceType==='emergency-exit'?require('./perk-emergency-exit').resume(next,event,input,now,game):
   event.sourceType==='iron-barbs'?require('./perk-iron-barbs').resume(next,event,input,now,game):
   event.sourceType==='heist'?require('./perk-heist').resume(next,event,input,now,game):
   ['street-performance','grudge-match'].includes(event.sourceType)?require('./class-street-performance').resume(next,event,input,now,game):event.sourceType==='momentum-wheel-presence'?require('./momentum-wheel').resume(next,event,input,now):['badge-bandit-choice','final-gambit'].includes(event.sourceType)?require('./perk-badge-bandit').resume(next,event,input,now):
   modifierRoulette?modifierRoulette.resume(next,event,input,now):event.sourceType==='opening-class-presence'?require('./opening-class-presence').resume(next,event,input,now):event.sourceType==='quick-ball-choice'?require('./route-encounter-commands').resume(next,event,input,now):['inventory-purge-choice','trade-deadline-choice'].includes(event.sourceType)?require('./gym-end-presence').resume(next,event,input,now):event.sourceType==='guardian-choice'?require('./guardian-direct-choice').resume(next,event,input,now,'presence'):require('./referee-resolution-command').apply(next,{activityId:event.id,promptId:'event:'+event.id,playerId:event.actorPlayerId,requestId:'presence:'+input.requestId,expectedVersion:next.version},now);
 if(!result.ok)return result;
 if(result.resolution?.result==='presenceChoice'&&equal(result.game.state.interactionEvents.find(e=>e.id===event.id)?.payload?.presencePending,pending))return fail(409,'The threatened target or Presence changed. Refresh the choice.');
 // Settlement receives a working event containing this submission. Its undo
 // must reopen the prompt as it stood before the owner answered.
 if(pending.presenceScope && result.game.state.interactionEvents.find(e=>e.id===event.id)?.status==='resolved'){
  const decision=result.game.undoFoundation?.decisions.at(-1);
  const prior=decision?.activityId===event.id && decision.changes?.find(change=>change.key==='interactionEvents')?.before?.find(e=>e.id===event.id);
  if(prior){
   const original=game.state.interactionEvents.find(e=>e.id===event.id).payload;
   if(original.scopedPresenceChoices)prior.payload.scopedPresenceChoices=structuredClone(original.scopedPresenceChoices);
   else delete prior.payload.scopedPresenceChoices;
  }
 }
 result.game.presenceChoiceReceipts=[...(result.game.presenceChoiceReceipts||[]),{id:input.requestId,fingerprint}];
 return result;
}
function selection(event,pending){const c=event.payload.presenceChoices?.[pending.playerId]||event.payload.presenceChoice;return equal(c?.target,pending)?c:undefined;}
module.exports={offer:(...args)=>offers(...args)[0]||null,offers,recipients,selection,pendingSource,execute,protectRoster,protectPlayers,withRecipientDefense};
