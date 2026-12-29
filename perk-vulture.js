'use strict';
const {randomUUID}=require('node:crypto');
const equal=require('node:util').isDeepStrictEqual;
const reversible=require('./victory-road-all-in-consequences');
const cost=2000;
function available(state,playerId){
  return require('./perk-runtime').has(state,playerId,'vulture') && !(state.effectOperations||[]).some(op=>
    op.operationType==='vulture' && op.targetPlayerId===playerId && op.series===state.series && Number(op.gym)===Number(state.gym));
}
function recoverable(state,payload,p){
  return payload.releasedIds.includes(p.id) && p.status==='Released' && !p.rental && !p.unrecoverable &&
    !['Purge','Graveyard'].includes(p.releaseReason) && p.releasedByEffectId===payload.releaseId &&
    p.releasedSeries===state.series && Number(p.releasedGym)===Number(state.gym);
}
function candidates(state,payload,playerId){
  return state.pokemonRecords.filter(p=>p.trainerId!==playerId && recoverable(state,payload,p));
}
function backupTarget(state,payload,playerId){
  if(!playerId||payload.backupSaveOwnerId!==playerId||!require('./perk-runtime').backupSaveAvailable(state,playerId))return;
  return state.pokemonRecords.find(p=>p.trainerId===playerId && recoverable(state,payload,p));
}
function openForOwner(game,id,playerId,pokemonId,now){
  return open(game,{id,playerId,backupSaveOwnerId:playerId},[pokemonId],now);
}
function professorAvailable(state,payload,id){
  return payload.releaseRecovery && require('./class-ability-source').forAbility(state,id,'professor.sent-to-the-professor');
}
function nextOwner(state,payload){
  return payload.owners.find(id=>!payload.answered.includes(id) && (backupTarget(state,payload,id) ||
    ((professorAvailable(state,payload,id) || available(state,id) && state.players.find(p=>p.id===id)?.balance>=cost) && candidates(state,payload,id).length)));
}
// Release resolvers supply only records that actually left a roster in this transaction.
function open(game,source,releasedIds,now,balanceFor=p=>p.balance){
  if(!releasedIds?.length)return;
  const state=game.state,id='vulture:'+source.id;
  const payload={serverRefereeOwned:true,releaseId:source.id,releasedIds:[...new Set(releasedIds)],answered:[],responsesAllowed:false,
    owners:[]};
  payload.owners=state.players.filter(p=>available(state,p.id) && candidates(state,payload,p.id).length && balanceFor(p)>=cost).map(p=>p.id);
  if(source.backupSaveOwnerId){
    payload.releaseRecovery=true;
    payload.backupSaveOwnerId=source.backupSaveOwnerId;
    if(backupTarget(state,payload,source.backupSaveOwnerId))payload.owners.push(source.backupSaveOwnerId);
    else delete payload.backupSaveOwnerId;
    const professors=state.players.filter(p=>p.id!==source.backupSaveOwnerId && candidates(state,payload,p.id).length &&
      professorAvailable(state,payload,p.id)).map(p=>p.id);
    payload.owners=[...new Set([...payload.owners,...professors])];
  }
  if(!payload.owners.length)return;
  if(payload.owners.length>1){
    const priority=require('./referee-priority'),window={id,actorPlayerId:source.actorPlayerId||source.playerId,series:state.series,gym:state.gym,eligiblePlayerIds:payload.owners,payload:{}};
    payload.owners=priority.ensureInteractionPromptPriority(window,priority.currentInteractionPromptStep(window),state).priorityOrderPlayerIds;
  }
  payload.playerId=payload.owners[0];
  const event={id,title:payload.releaseRecovery?'Release recovery':'Vulture',sourceType:'vulture-choice',status:'open',actorPlayerId:payload.playerId,
    series:state.series,gym:Number(state.gym),createdAt:now,updatedAt:now,payload};
  require('./interaction-situation-lifecycle').syncActivity(event,{status:'awaitingChoice',actingPlayerId:payload.playerId,requiredAction:recoveryPrompt(payload)},{now});
  state.interactionEvents=[event,...(state.interactionEvents||[])];
  game.activity=[structuredClone(event),...(game.activity||[])];
  const previousPendingId=state.liveTable?.currentPendingEventId,hadLiveTable=!!state.liveTable;
  state.liveTable={...state.liveTable,currentPendingEventId:id};
  return {id,previousPendingId,hadLiveTable};
}
function recoveryPrompt(payload){
  return payload.professorClaim?'Decide whether to pay Professor $1,000.':'Choose a release response or pass.';
}
// Source-specific correction may remove its untouched offer. A player decision is undone first.
function withoutOffer(game,offer){
  if(!offer)return game;
  const event=game.state.interactionEvents?.find(e=>e.id===offer.id);
  if(event?.status!=='open'||event.payload.answered.length)throw Error('Undo the release recovery choice before correcting its release.');
  const state={...game.state,interactionEvents:game.state.interactionEvents.filter(e=>e.id!==offer.id)};
  if(state.liveTable?.currentPendingEventId===offer.id){
    state.liveTable={...state.liveTable};
    if(offer.previousPendingId!==undefined)state.liveTable.currentPendingEventId=offer.previousPendingId;
    else delete state.liveTable.currentPendingEventId;
    if(!offer.hadLiveTable&&!Object.keys(state.liveTable).length)delete state.liveTable;
  }
  return {...game,state,activity:(game.activity||[]).filter(e=>e.id!==offer.id)};
}
function takePokemon(next,event,player,pokemon,now,professor=false,useFlockBonus=false){
  const s=next.state,old=pokemon.trainerId,id=randomUUID(),before=player.balance;
  if(!professor){
    player.balance-=cost;
    (s.moneyLedger||=[]).unshift({id,playerId:player.id,amount:cost,direction:'spend',sourceType:'vulture',sourceEffectId:event.id,
      sourceLabel:'Vulture',series:s.series,gym:s.gym,timestamp:now,balanceBefore:before,balanceAfter:player.balance});
  }
  require('./token-control-effects').attachTransferredMoveGrants(s,pokemon,s.players.find(p=>p.id===old),{makeId:randomUUID});
  require('./temporary-action-transfers').clearDraftReferences(s,pokemon);
  Object.assign(pokemon,{trainerId:player.id,status:'Active',rosterType:'Active',rosterStatus:'active'});
  if(Object.hasOwn(pokemon,'ownerId'))pokemon.ownerId=player.id;
  for(const k of ['releasedAt','releasedSeries','releasedGym','releasedByEffectId','releaseReason'])delete pokemon[k];
  for(const owner of [old,player.id])require('./team-rule-context').syncOwnershipLists(s,owner);
  const entry={id:randomUUID(),action:professor?'Sent To The Professor':'Vulture',pokemonId:pokemon.id,pokemonName:pokemon.name,trainerId:player.id,sourceEffectId:event.id,series:s.series,gym:s.gym,timestamp:now};
  (pokemon.log||=[]).push(entry);(s.pokemonLog||=[]).push(entry);
  (s.effectOperations||=[]).push({id:randomUUID(),operationType:professor?'sentToProfessor':'vulture',sourceEffectId:event.payload.releaseId,targetPlayerId:player.id,
    targetObjectId:pokemon.id,fromPlayerId:old,series:s.series,gym:s.gym,timestamp:now});
  require('./modifier-acquisition-rewards').awardRosterEntry(s,player,pokemon,id,now);
  const origin={sourceKey:JSON.stringify([event.id,pokemon.id,player.id]),sourceId:id,now};
  const {fightingDraw:draw,flockBonus:flock,offer}=require('./class-bonus-choice').start(next,pokemon,{...origin,useFlockBonus});
  for(const bonus of [draw,flock].filter(Boolean))(s.pokemonLog||=[]).push(...(bonus.pokemon.log||[]).map(entry=>({...entry,id:entry.id||randomUUID(),pokemonId:bonus.pokemon.id,pokemonName:bonus.pokemon.name,trainerId:player.id})));
  return {draw,flock,offer};
}
function payProfessor(state,payer,recipient,event,now){
  if(!Number.isSafeInteger(payer.balance)||payer.balance<1000)throw Error('You need $1,000 to prevent Professor from acquiring this Pokémon.');
  const balance=recipient.balance??0;
  const income=require('./cash-income').quote(state,recipient.id,1000);
  if(!Number.isSafeInteger(balance+income.amount))throw Error('Invalid Professor balance.');
  for(const [p,from,to,direction,entry] of [[payer,payer.balance,payer.balance-1000,'spend',{amount:1000}],
    [recipient,balance,balance+income.amount,'gain',income]]){
    p.balance=to;
    (state.moneyLedger||=[]).unshift({id:randomUUID(),playerId:p.id,...entry,direction,sourceType:'professor-release-payment',
      sourceLabel:'Sent To The Professor',sourceEffectId:event.id,series:state.series,gym:state.gym,timestamp:now,balanceBefore:from,balanceAfter:to});
  }
}
function execute(game,userId,input,now){
  const fail=(status,error)=>({ok:false,status,error});
  if(!userId)return fail(401,'Sign in to respond to the release.');
  if(!require('./room-authority').gameplayTrainerIds(game,userId).includes(input.playerId))return fail(403,'Only the trainer with this choice can respond.');
  if(![input.activityId,input.requestId,input.playerId].every(v=>typeof v==='string'&&v.length&&v.length<=220)||
    !['claim','archive','pass','professor','pay-professor','allow-professor'].includes(input.command)||
    (['pass','pay-professor','allow-professor'].includes(input.command)?input.pokemonId!==undefined:typeof input.pokemonId!=='string'||!input.pokemonId))return fail(400,'Choose an available release recovery action.');
  if(Object.hasOwn(input,'useFlockBonus')&&(input.useFlockBonus!==true||!['claim','professor'].includes(input.command)))return fail(400,'Flock Bonus must be chosen by the acquiring trainer.');
  const fingerprint=JSON.stringify([userId,input.playerId,input.activityId,input.command,input.pokemonId,...(input.useFlockBonus?[true]:[])]);
  const prior=game.vultureReceipts?.find(r=>r.id===input.requestId);
  if(prior)return prior.fingerprint===fingerprint?{ok:true,duplicate:true,game}:fail(409,'This request belongs to another choice.');
  if(!Number.isInteger(input.expectedVersion)||game.version!==input.expectedVersion)return fail(409,'Refresh the current release choice.');
  if(require('./class-bonus-choice').pending(game.state))return fail(409,'Finish the pending Pokémon bonus first.');
  const previous=game.state.interactionEvents?.find(e=>e.id===input.activityId);
  if(previous?.sourceType!=='vulture-choice'||previous.status!=='open'||previous.payload.playerId!==input.playerId||
    previous.series!==game.state.series||Number(previous.gym)!==Number(game.state.gym))return fail(409,'This release choice is unavailable.');
  const next=structuredClone(game),s=next.state,event=s.interactionEvents.find(e=>e.id===input.activityId),player=s.players.find(p=>p.id===input.playerId);
  let pokemon,draw,flock,offer,professorItem,recipientId;
  const pending=event.payload.professorClaim,archiving=input.command==='archive';
  if(!!pending!==['pay-professor','allow-professor'].includes(input.command))return fail(409,'Resolve the current release choice first.');
  if(archiving){
    pokemon=backupTarget(s,event.payload,player.id);
    if(!pokemon||pokemon.id!==input.pokemonId)return fail(409,'This Pokémon is no longer eligible for Backup Save.');
    require('./perk-backup-save').archive(s,pokemon,event.payload.releaseId,now);
    for(const key of ['releasedAt','releasedSeries','releasedGym','releasedByEffectId','releaseReason'])delete pokemon[key];
  }
  if(input.command==='claim'){
    pokemon=candidates(s,event.payload,player.id).find(p=>p.id===input.pokemonId);
    if(!pokemon||!available(s,player.id)||!Number.isSafeInteger(player.balance)||player.balance<cost)return fail(409,'Vulture requires an eligible released Pokémon, an available use and $2,000.');
    try{({draw,flock,offer}=takePokemon(next,event,player,pokemon,now,false,input.useFlockBonus));}catch(error){return fail(409,error.message);}
  }
  if(input.command==='professor'){
    const target=candidates(s,event.payload,player.id).find(p=>p.id===input.pokemonId);
    if(!target||!professorAvailable(s,event.payload,player.id))return fail(409,'Professor cannot acquire this Pokémon.');
    if(input.useFlockBonus&&(!require('./class-flock-bonus').available(next,player.id)||!require('./class-typed-acquisition-pool').matchesType(target.currentSpecies||target.name,'Flying')))return fail(409,'Flock Bonus is unavailable for this request.');
    event.payload.professorClaim={professorId:player.id,ownerId:target.trainerId,pokemonId:target.id,...(input.useFlockBonus?{useFlockBonus:true}:{})};
    professorItem='Professor requested '+target.name+'. The releasing trainer may pay $1,000.';
  }else if(pending){
    const professor=s.players.find(p=>p.id===pending.professorId);
    const target=candidates(s,event.payload,pending.professorId).find(p=>p.id===pending.pokemonId&&p.trainerId===player.id);
    if(!professor||!target||!professorAvailable(s,event.payload,professor.id))return fail(409,'The pending Professor claim has changed.');
    try{
      if(input.command==='pay-professor'){
        payProfessor(s,player,professor,event,now);
        professorItem=player.name+' paid Professor $1,000 to prevent the acquisition.';
      }else{
        pokemon=target;recipientId=professor.id;
        ({draw,flock,offer}=takePokemon(next,event,professor,pokemon,now,true,pending.useFlockBonus));
        professorItem=pokemon.name+' joined Professor’s Active Roster.';
      }
    }catch(error){return fail(409,error.message);}
    delete event.payload.professorClaim;
  }
  if(!pending)event.payload.answered.push(player.id);
  const owner=event.payload.professorClaim?.ownerId||nextOwner(s,event.payload);
  event.payload.playerId=owner||'';event.updatedAt=now;
  if(!owner){
    event.status='resolved';event.resolvedAt=now;
    if(s.liveTable?.currentPendingEventId===event.id){
      const root=s.interactionEvents.find(r=>r.id===event.payload.releaseId&&r.status==='open'&&r.payload?.classAbility==='ability-hex');
      s.liveTable.currentPendingEventId=root?.id||'';
    }
  }
  require('./interaction-situation-lifecycle').syncActivity(event,{status:owner?'awaitingChoice':'resolved',actingPlayerId:owner||'',requiredAction:owner?recoveryPrompt(event.payload):''},{now});
  next.activity=(next.activity||[]).map(e=>e.id===event.id?structuredClone(event):e);
  const id=randomUUID();
  const source=!owner&&next.undoFoundation?.decisions.find(d=>d.type==='undoEncounterToken'&&d.status==='available'&&d.id===event.payload.releaseId&&d.vultureOffer?.id===event.id);
  let quickBallEffect,item=professorItem||(archiving?'Backup Save moved '+pokemon.name+' to Legacy History.':pokemon?'Vulture: paid $2,000 for '+pokemon.name:'Passed release recovery');
  if(flock)item+='; Flock Bonus: '+flock.pokemon.name;
  if(draw)item+='; Fighting Draw: '+draw.pokemon.name;
  if(source){
    try{quickBallEffect=require('./route-encounter-commands').afterVulture(game.state,next,source,id,now,offer);}catch(error){return fail(409,error.message);}
    // Finish the original target's Presence decision before offering Class rewards.
    offer=quickBallEffect.presenceEventId?undefined:quickBallEffect.pendingBonus;
    if(!quickBallEffect.presenceEventId)delete quickBallEffect.pendingBonus;
    item+=quickBallEffect.presenceEventId?'. Quick Ball awaits the target trainer’s Presence choice.':quickBallEffect.promiseMark?'. Partner Promise prevented the Quick Ball theft.':'. Quick Ball completed the theft.';
  }
  (s.log||=[]).unshift({id,playerId:player.id,player:player.name,action:professorItem?'class':'perk',type:professorItem?'professor-release':archiving?'perk-backup-save':'perk-vulture',item,
    series:s.series,gym:s.gym,timestamp:now,undoable:true,undoData:{actionType:'undoVulture'}});
  (next.undoFoundation||={decisions:[],requests:[],receipts:[]}).decisions.push({id,type:'undoVulture',status:'available',series:s.series,gym:s.gym,
    phaseState:structuredClone(s.phaseState),playerId:player.id,pokemonId:pokemon?.id,...(recipientId?{recipientId}:{}),before:structuredClone(previous),after:structuredClone(event),patch:reversible.diff(game.state,s),draw,...(flock?{flock}:{}),...(quickBallEffect?{quickBallEffect}:{})});
  (next.vultureReceipts||=[]).push({id:input.requestId,fingerprint});next.version++;next.updatedAt=now;
  if(offer)require('./class-bonus-choice').attach(next,next.undoFoundation.decisions.at(-1),offer,now);
  if(pokemon&&!archiving||quickBallEffect)require('./acquisition-history').record(game,next,'release-recovery',next.undoFoundation?.decisions.at(-1));
    return {ok:true,game:next};
}
function reason(game,d){
  if(d.acquisitionBatch){try{game={...game,state:require('./acquisition-history').peel(game,d)};}catch(error){return error.message;}}
  const effect=d.quickBallEffect;
  if(!equal(game.state.interactionEvents?.find(e=>e.id===d.after.id),d.after)||
    (game.state.liveTable?.currentPendingEventId && ![d.after.id,effect?.presenceEventId].includes(game.state.liveTable.currentPendingEventId)))return 'Resolve or undo the later Referee choice first.';
  if(effect){
    const target=game.state.pokemonRecords.find(p=>p.id===effect.targetId),uses=require('./team-rule-context').selectionReferencesPokemon;
    if((effect.pendingTarget&&!effect.presencePatch&&!equal(target,effect.pendingTarget))||
      uses(game.state.teambuilder,effect.targetId)||uses(game.state.battleTeams,effect.targetId))return 'Restore the Quick Ball target before correcting Vulture.';
    const drawConflict=require('./class-fighting-draw').reason(game,effect.fightingDraw,{payments:false});
    if(drawConflict)return drawConflict;
    if(effect.presencePatch){
      if(reversible.reason(game.state,effect.presencePatch))return 'Undo later Quick Ball changes first.';
      game={...game,state:reversible.reverse(game.state,effect.presencePatch)};
    }
  }
  if(d.pokemonId){
    const state=game.state,uses=require('./team-rule-context').selectionReferencesPokemon;
    const recipient=d.recipientId||d.playerId;
    if(uses(state.teambuilder?.buildsByPlayerId?.[recipient],d.pokemonId)||
      uses(state.battleTeams?.[state.series+':G'+Number(state.gym)]?.[recipient],d.pokemonId))return 'Remove the claimed Pokémon from the new trainer’s team first.';
  }
  return require('./class-fighting-draw').reason(game,d.draw,{payments:false}) || require('./class-flock-bonus').reason(game,d.flock) || (reversible.reason(game.state,d.patch)?'Undo later roster or balance changes first.':'');
}
function reverse(game,d){
  if(d.acquisitionBatch)game.state=require('./acquisition-history').peel(game,d);
  const effect=d.quickBallEffect;
  if(effect?.presencePatch)game.state=reversible.reverse(game.state,effect.presencePatch);
  if(effect?.presenceEventId){
    game.state.interactionEvents=game.state.interactionEvents.filter(e=>e.id!==effect.presenceEventId);
    game.activity=(game.activity||[]).filter(e=>e.id!==effect.presenceEventId);
  }
  game.state=reversible.reverse(game.state,d.patch);
  if(d.flock)delete game.flockBonusUses[d.flock.useKey];
  game.state.interactionEvents=game.state.interactionEvents.map(e=>e.id===d.before.id?structuredClone(d.before):e);
  game.activity=(game.activity||[]).map(e=>e.id===d.before.id?structuredClone(d.before):e);
  game.state.liveTable={...game.state.liveTable,currentPendingEventId:d.before.id};
}
module.exports={open,openForOwner,withoutOffer,execute,reason,reverse};
