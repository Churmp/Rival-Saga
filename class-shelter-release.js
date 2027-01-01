'use strict';
const {randomUUID}=require('node:crypto');
const equal=require('node:util').isDeepStrictEqual;
const shelter=require('./class-rescue-shelter');
const replacement=require('./shelter-replacement');
const inverse=require('./victory-road-all-in-consequences');
const kind='rescue-shelter-choice';
function sync(game,event,now){
  require('./interaction-situation-lifecycle').syncActivity(event,{
    status:event.status==='open'?'awaitingChoice':'resolved',actingPlayerId:event.payload.playerId,
    requiredAction:event.status==='open'?(event.payload.replacement?'Choose another release or abandon the effect.':'Respond to Rescue Shelter.'):''
  },{now});
  game.activity=[structuredClone(event),...(game.activity||[]).filter(row=>row.id!==event.id)];
}
function record(game,event,before,playerId,label,now,fields={}){
  const id=randomUUID(),state=game.state,type='undoShelterChoice';
  const decision={id,type,series:state.series,gym:state.gym,phaseState:structuredClone(state.phaseState),
    status:'available',playerId,before,after:structuredClone(event),...fields};
  (game.undoFoundation||={requests:[],receipts:[],decisions:[]}).decisions.push(decision);
  (state.log||=[]).unshift({id,playerId,item:label,category:'classes',action:'class',series:state.series,gym:state.gym,timestamp:now,
    undoable:true,undoData:{actionType:type,playerId}});
  return decision;
}
function canOffer(state,pokemon,kind){
  return !pokemon.unrecoverable&&((pokemon.rosterType||'Active')==='Active'||kind==='family-memory'&&pokemon.rosterType==='Legacy')&&state.players.some(p=>p.id!==pokemon.trainerId&&shelter.available(state,p.id));
}
function open(game,command,pokemon,userId,fingerprint,now,continuation){
  const state=game.state;
  if(!canOffer(state,pokemon,command.command))return false;
  const id='shelter:'+randomUUID(),source={id,kind:command.command==='spider-web-end'?'spider-web':command.command,playerId:pokemon.trainerId,pokemonId:pokemon.id,
    ...(command.command==='contingency-protocol'?{effectId:state.liveTable?.currentPendingEventId,fusionId:continuation?.fusionId,
      ...(continuation?.copy?{copyMode:continuation.copy.mode}:{})}:{}),
    ...(command.command==='family-memory'?{substituteId:continuation.substituteId}:{}),recoverable:true,voluntary:true,series:state.series,gym:state.gym};
  const boundary=shelter.prepare(state,source),priority=require('./referee-priority');
  const window={id,actorPlayerId:source.playerId,series:state.series,gym:state.gym,eligiblePlayerIds:boundary.eligiblePlayerIds,payload:{}};
  const owners=boundary.eligiblePlayerIds.length>1?priority.ensureInteractionPromptPriority(window,priority.currentInteractionPromptStep(window),state).priorityOrderPlayerIds:boundary.eligiblePlayerIds;
  const event={id,title:'Rescue Shelter',sourceType:kind,status:'open',actorPlayerId:owners[0],series:state.series,gym:state.gym,
    createdAt:now,updatedAt:now,payload:{serverRefereeOwned:true,responsesAllowed:false,pokemonId:pokemon.id,playerId:owners[0]}};
  const previousPending=state.liveTable?.currentPendingEventId;
  state.liveTable={...state.liveTable,currentPendingEventId:id};
  state.interactionEvents=[event,...(state.interactionEvents||[])];sync(game,event,now);
  record(game,event,null,source.playerId,'Release offered: '+pokemon.name,now,{boundary,owners,previousPending,...(continuation?{continuation}: {})});
  if(source.kind==='quick-ball')(game.encounterTokenReceipts||=[]).push({id:command.requestId,userId,fingerprint});
  else if(source.kind==='spider-web')(game.arenaTrapChoiceReceipts||=[]).push({requestId:command.requestId,userId,fingerprint});
  else if(continuation?.flyCommand||continuation?.laterCommand){
    (game.routeActionReceipts||=[]).push({id:command.requestId,userId,fingerprint,outcome:{pendingShelter:true}});
  }else if(continuation?.temporaryVisitKey){
    const receipts=source.kind==='estate-office'?'temporaryActionReceipts':'temporaryOfferReceipts';
    (game[receipts]||=[]).push({id:command.requestId,userId,fingerprint,outcome:{pending:true,summary:'Waiting for Rescue Shelter.'}});
  }else if(continuation?.masteryRollId)(game.victoryRoad.rewardReceipts||=[]).push({requestId:command.requestId,userId,identity:fingerprint,at:now});
  else if(continuation?.birthright||continuation?.forecast||continuation?.maroon){ /* The team command owns its retry receipt across releases. */ }
  else if(source.kind!=='type-package-training'||!(game.rosterReceipts||[]).some(r=>r.userId===userId&&r.id===command.requestId))
    (game.rosterReceipts||=[]).push({id:command.requestId,userId,fingerprint});
  game.version++;game.updatedAt=now;return true;
}
// The Shelter's own mandatory responses do not constitute a later gameplay
// decision by the seller. Keep all unrelated history in release validation.
function releaseContext(game,sourceId){
  const ids=new Set((game.undoFoundation?.decisions||[]).filter(d=>d.after?.id===sourceId&&d.type==='undoShelterChoice').map(d=>d.id));
  return {...game.state,log:(game.state.log||[]).filter(row=>!ids.has(row.id))};
}
// A reopened Shelter prompt keeps the paid materials, but replaying a
// reversed declaration must not reuse its log, response or undo identity.
function resumeCost(game,saved,ability){
  const cost=structuredClone(saved);
  if(game.undoFoundation.decisions.some(d=>d.id==='declare:'+cost.id&&d.status==='undone')){
    cost.id=ability+':'+randomUUID();
  }
  return cost;
}
function respond(game,userId,c,now,resumeRelease){
  const fail=(status,error)=>({ok:false,status,error});
  if(!userId||!require('./trainer-control').openingTrainerIds(game,userId).includes(c.playerId))return fail(403,'Only the responding Trainer may choose.');
  if(![c.requestId,c.activityId].every(x=>typeof x==='string'&&x.length&&x.length<=200))return fail(400,'Invalid response.');
  const fingerprint=JSON.stringify([c.command,c.activityId,c.playerId,c.choice,...(c.choice==='replace'?[c.replacement]:[])]);
  const prior=game.rosterReceipts?.find(r=>r.id===c.requestId&&r.userId===userId);
  if(prior)return prior.fingerprint===fingerprint?{ok:true,duplicate:true,game}:fail(409,'Request already used.');
  const next=structuredClone(game),s=next.state,event=s.interactionEvents?.find(e=>e.id===c.activityId);
  if(game.version!==c.expectedVersion||event?.sourceType!==kind||event.status!=='open'||s.liveTable?.currentPendingEventId!==event.id||
    event.payload.playerId!==c.playerId||event.series!==s.series||Number(event.gym)!==Number(s.gym))return fail(409,'Refresh the current release response.');
  const original=next.undoFoundation.decisions.find(d=>d.boundary?.source.id===event.id&&d.status==='available');
  if(!original)return fail(409,'Missing release decision.');
  const before=structuredClone(event),p=event.payload;
  let output=next,patch,release,protection,finished=false,negated=false;
  try{
    const replacing=p.replacement===true;
    if(replacing){
      if(!['replace','abandon'].includes(c.choice)||original.playerId!==c.playerId||
        !s.effectOperations?.some(op=>op.operationType==='rescueShelter'&&op.releaseSource?.id===event.id&&op.pokemonId===p.pokemonId))
        throw Error('Restore the pending Rescue Shelter replacement.');
      finished=true;
      negated=c.choice==='abandon';
    }
    const start=replacing&&!negated?replacement.select(next,original,c.replacement,now):original;
    const boundary=start.boundary,source=boundary.source;
    const route=source.kind==='quick-ball',web=source.kind==='spider-web';
    const mastery=start.continuation?.masteryRollId;
    const temporary=start.continuation?.temporaryVisitKey;
    const mon=negated?boundary.pokemon:route||web||mastery||temporary||source.kind==='forecast-transfer'||source.kind==='family-memory'?s.pokemonRecords.find(p=>p.id===source.pokemonId):require('./roster-commands').releaseTarget(next,source.playerId,source.pokemonId);
    const drag=source.kind==='drag-under';
    const training=start.continuation?.training;
    let copySource;
    if(start.quickChange&&['family-memory','graduate-research'].includes(source.kind)){
      const ability=source.kind==='family-memory'?'winstrate-family.family-memory':'professor.graduate-research';
      copySource=require('./class-actor-performances').pendingSource(next,start.quickChange,source.playerId,ability);
      if(!copySource)throw Error('The copied release is no longer available. Undo its declaration first.');
    }
    if(negated){
      // The donor already belongs to the Breeder. Settle the existing cost only.
    }else if(start.continuation?.birthright){
      const parent=s.interactionEvents.find(e=>e.id===start.continuation.birthright&&e.status==='open');
      if(!parent||require('./perk-birthright').verify(next,parent).pokemonId!==original.boundary.source.pokemonId)throw Error('Restore the pending Birthright release.');
    }else if(start.continuation?.forecast)require('./class-forecast-transfer').validate(next,start.continuation.forecast,true);
    else if(start.continuation?.maroon)require('./class-maroon').material(next,source.playerId,source.pokemonId);
    else if(start.continuation?.hex)require('./ability-hex-command').material(next,source.playerId,source.pokemonId);
    else if(start.continuation?.laterCommand)require('./class-later-loser').validate(next,start.continuation.laterCommand);
    else if(start.continuation?.flyCommand)require('./class-birdkeeper-fly').checkMaterials(next,start.continuation.flyCommand,start.continuation.flyCopy);
    else if(source.kind==='contingency-protocol'){
      if(!s.interactionEvents.some(e=>e.id===source.effectId&&e.status==='open'))throw Error('Restore the pending effect first.');
      require('./class-scientist').validateContingency(s,source,mon);
    }else if(training)require('./type-package-training').validate(next,training,now);
    else if(drag)require('./class-drag-under-command').checkShelter(next,start);
    else if(route)require('./route-encounter-commands').checkShelter(next,start);
    else if(web)require('./spider-web-end-commands').checkShelter(next,start);
    else if(temporary)require('./temporary-action-shelter').check(next,start);
    else if(mastery){
      const roll=next.victoryRoad?.rolls.find(r=>r.id===mastery&&r.playerId===source.playerId&&r.gateId==='mastery'&&r.sliceId===source.kind);
      if(!roll||roll.stage!=='reward-pending'||roll.rewardStatus==='completed')throw Error('Restore the pending Mastery reward first.');
    }else if(source.kind==='family-memory'){
      const choice=require('./class-family-memory').validate(next,source.playerId,source.pokemonId,start.continuation.recipientId,source.id,copySource);
      if(choice.substituteId!==source.substituteId)throw Error('Restore the original Legacy Substitute first.');
    }else if(source.kind==='graduate-research')require('./class-graduate-research').validate(s,mon,source.id,copySource);
    else require('./modifier-roster-market').releaseTerms(releaseContext(next,source.id),mon,source.kind);
    if(!equal(mon,boundary.pokemon))throw Error('The selected Pokémon changed.');
    if(!replacing){
      const claim=p.protection&&next.undoFoundation.decisions.findLast(d=>d.after?.id===event.id&&d.protection&&d.status==='available');
      const breeder=p.breederId||claim?.playerId||c.playerId;
      if(p.protection&&(!claim||(!p.defenseKind||p.defenseKind==='presence')&&!require('./class-presence-counter').pendingSource(s,claim.protection)))throw Error('Presence availability changed. Undo the pending claim first.');
      if(p.protection?!['protect','allow'].includes(c.choice):!['claim','pass'].includes(c.choice))throw Error('Choose an available response.');
      if(c.choice==='pass'){
        p.playerId=start.owners.slice(start.owners.indexOf(c.playerId)+1).find(id=>shelter.available(s,id));
        finished=!p.playerId;
      }else{
        const result=shelter.commitResolved(s,boundary,breeder,now);
        finished=true;
        if(!result.blocked){
          const id=mon.id;
          const answers=p.defenseAnswers||{};
          if(p.protection){
            const kind=p.defenseKind||'presence',protect=c.choice==='protect';
            (answers[kind]||={})[source.playerId]=kind==='presence'
              ?{target:claim.protection,protect,pokemonIds:protect?[id]:[]}:protect?[id]:[];
          }
          const defense=require('./universal-defense').resolve(s,{
            effect:{effectType:'steal',sourceEffectId:event.id,sourcePlayerId:breeder},
            threats:[{trainerId:source.playerId,pokemonId:id}],insuranceEligible:true,offerRosterPresence:true,choices:answers,
            options:{series:s.series,gym:s.gym,now,makeId:randomUUID}
          });
          if(defense.pending){
            if(p.protection&&p.defenseKind===defense.kind)throw Error('The protection offer changed. Review the pending claim.');
            protection=defense.pending;p.protection=true;p.playerId=source.playerId;p.breederId=breeder;
            p.defenseKind=defense.kind;p.defenseAnswers=answers;finished=false;
          }else if(defense.remaining.length){next.state=result.state;negated=true;}
        }
        if(web&&negated){
          const status=next.state.lingeringStatuses.find(row=>row.id===start.continuation.sourceStatusId);
          status.payload.endChoice={choice:'release',playerId:source.playerId,decidedAt:now,tokenId:'',negatedBy:event.id};
        }
        patch=inverse.diff(game.state,next.state);
        if(!equal(game.state.doubleMajor,next.state.doubleMajor))patch.changes.push({field:'doubleMajor',whole:true,before:game.state.doubleMajor,after:structuredClone(next.state.doubleMajor)});
        if(negated&&replacement.options(next,start,now).donors.length){
          // The rescue is committed independently. Only the release owner may
          // finish this same event. No new priority cycle or second rescue.
          event.payload={serverRefereeOwned:true,responsesAllowed:false,playerId:source.playerId,pokemonId:mon.id,replacement:true};
          event.actorPlayerId=source.playerId;
          event.updatedAt=now;
          sync(next,event,now);
          record(next,event,before,c.playerId,'Rescue Shelter: '+mon.name+' entered Daycare. Waiting for a replacement.',now,{patch});
          (next.rosterReceipts||=[]).push({id:c.requestId,userId,fingerprint});
          next.version++;next.updatedAt=now;
          return {ok:true,game:next};
        }
      }
    }
    if(negated && source.kind==='graduate-research'){
      patch||=inverse.diff(game.state,next.state);
      const prior=next.state.graduateResearchUses;
      require('./class-graduate-research').record(next.state,boundary.pokemon,event.id,false);
      patch.changes.push({field:'graduateResearchUses',whole:true,before:prior,after:structuredClone(next.state.graduateResearchUses)});
    }
    event.updatedAt=now;
    if(finished){event.status='resolved';next.state.liveTable.currentPendingEventId=start.previousPending||'';}
    else event.actorPlayerId=p.playerId;
    sync(next,event,now);
    const resumeOriginal=finished&&!negated;
    if(start.continuation?.birthright){
      record(next,event,before,c.playerId,negated?'Rescue Shelter intercepted Birthright.':'Rescue Shelter response for Birthright.',now,
        {patch,protection,...(finished?{birthrightResult:negated?'claimed':replacing?
          {pokemonId:mon.id,targetPokemonId:c.replacement.recipientId}:'passed'}:{})});
    }else if(finished&&source.kind==='contingency-protocol'){
      if(!negated){
        require('./class-contingency-protocol').pay(next.state,source,mon,event.id,now);
      }
      patch=inverse.diff(game.state,next.state);
      const response=record(next,event,before,c.playerId,negated?'Rescue Shelter intercepted Contingency Protocol. One use spent; the Fusion remains exposed.':
        'Contingency Protocol spent one use and released '+mon.name+'.',now,{patch,protection});
      const parent=next.state.interactionEvents.find(row=>row.id===source.effectId);
      if(parent?.payload?.protocolPending){
        response.parentProtocol={id:parent.id,pending:structuredClone(parent.payload.protocolPending)};
        delete parent.payload.protocolPending;
      }
      if(!negated){
        response.protocolRecovery=require('./perk-vulture').openForOwner(next,event.id,source.playerId,mon.id,now);
        require('./class-cold-storage').attach(next,response,[boundary.pokemon],now);
      }
    }else if(finished&&start.continuation?.laterCommand){
      const saved=start.continuation;
      const response=record(next,event,before,c.playerId,negated?'Rescue Shelter intercepted Later, Loser.':'Later, Loser release cleared.',now,{patch,protection});
      if(negated){
        // Shelter replaces the intercepted release. The other declaration costs stand.
        const command=saved.laterCommand;
        response.laterCost={id:response.id,playerId:command.playerId};
        require('./class-later-loser').charge(next,command,response.laterCost,now,command.releaseIds.filter(id=>id!==mon.id));
      }else{
        const continued=require('./route-action-commands').resumeFly(next,saved.userId,{...saved.laterCommand,requestId:randomUUID(),expectedVersion:next.version},now,saved.nextMaterial);
        if(!continued.ok)return continued;
        output=continued.game;
        output.undoFoundation.decisions.find(d=>d.id===response.id).childId=output.undoFoundation.decisions.at(-1).id;
      }
    }else if(finished&&start.continuation?.flyCommand){
      const response=record(next,event,before,c.playerId,negated?'Rescue Shelter intercepted the Fly release.':'Fly material cleared for release.',now,{patch,protection});
      if(!negated){
        const saved=start.continuation;
        const continued=require('./route-action-commands').resumeFly(next,saved.userId,{...saved.flyCommand,requestId:randomUUID(),expectedVersion:next.version},now,saved.nextMaterial,saved.flyCopy);
        if(!continued.ok)return continued;
        output=continued.game;
        output.undoFoundation.decisions.find(d=>d.id===response.id).childId=output.undoFoundation.decisions.at(-1).id;
      }
    }else if(finished&&start.continuation?.maroon){
      const saved=start.continuation,cost=resumeCost(next,saved.maroon,'maroon');
      if(negated)cost.rescued.push(source.pokemonId);
      const response=record(next,event,before,c.playerId,negated?'Rescue Shelter interrupted Maroon.':'Maroon material cleared for Release.',now,{patch,protection});
      require('./class-maroon').proceed(next,cost,saved.nextMaterial,saved.userId,now);
      response.childId=next.undoFoundation.decisions.at(-1).id;
    }else if(finished&&start.continuation?.hex){
      const saved=start.continuation,cost=resumeCost(next,saved.hex,'ability-hex');
      if(negated)cost.rescued.push(source.pokemonId);
      const response=record(next,event,before,c.playerId,negated?'Rescue Shelter interrupted Ability Hex.':'Ability Hex material cleared for Release.',now,{patch,protection});
      require('./ability-hex-command').proceed(next,cost,saved.nextMaterial,saved.userId,now);
      response.childId=next.undoFoundation.decisions.at(-1).id;
    }else if(finished&&start.continuation?.forecast){
      const response=record(next,event,before,c.playerId,negated?'Rescue Shelter intercepted Forecast Transfer.':'Forecast recipient cleared for release.',now,{patch,protection});
      if(!negated){
        const saved=start.continuation;
        require('./class-forecast-transfer').proceed(next,saved.forecast,saved.nextMaterial,saved.userId,saved.fingerprint,now);
        response.childId=next.undoFoundation.decisions.at(-1).id;
      }
    }else if(finished&&training){
      const response=record(next,event,before,c.playerId,negated?'Rescue Shelter intercepted a Type Package material.':'Type Package material cleared for release.',now,{patch,protection});
      if(!negated){
        const saved=start.continuation;
        require('./type-package-training').proceed(next,training,saved.nextMaterial,saved.userId,saved.fingerprint,now);
        response.childId=next.undoFoundation.decisions.at(-1).id;
      }
    }else if(finished&&mastery){
      const saved=start.continuation;
      const command={command:'claim',rollId:mastery,playerId:source.playerId,choices:saved.choices,requestId:randomUUID(),expectedVersion:next.version};
      const resolved=require('./victory-road-rewards').execute(next,saved.userId,command,now,{eventId:event.id,negated});
      if(!resolved.ok)return fail(resolved.status,resolved.reason);
      output=resolved.game;
      const grant=output.victoryRoad.grants.find(g=>g.rollId===mastery&&!g.reversedAt);
      record(output,event,before,c.playerId,negated?'Rescue Shelter: '+mon.name+' entered Daycare.':'Rescue Shelter: donor release proceeds.',now,{patch,masteryGrantId:grant.id});
    }else if((finished&&temporary)||(resumeOriginal&&(route||web||drag))){
      const responseDecision=record(next,event,before,c.playerId,negated?'Rescue Shelter: '+mon.name+' entered Daycare.':'Rescue Shelter: original release proceeds.',now,{patch,protection});
      const continued=temporary?require('./temporary-action-shelter').resume(next,start,negated,now)
        :drag?require('./class-drag-under-command').publish(next,start.continuation.declaration,now,start.continuation.optionIndex)
        :route?require('./route-encounter-commands').resumeShelter(next,start,now):require('./spider-web-end-commands').resumeShelter(next,start,now);
      if(!continued.ok)return continued;
      output=continued.game;
      output.undoFoundation.decisions.find(d=>d.id===responseDecision.id).childId=output.undoFoundation.decisions.at(-1).id;
    }else{
      if(resumeOriginal){
        const r=resumeRelease(next,userId,{command:source.kind,playerId:source.playerId,pokemonId:source.pokemonId,...(source.kind==='family-memory'?{recipientId:start.continuation.recipientId}:{}),requestId:randomUUID(),expectedVersion:next.version},now,{shelterSourceId:source.id},copySource);
        if(!r.ok)return r;
        output=r.game;release=output.undoFoundation.decisions.pop();
        output.state.log=output.state.log.filter(row=>row.id!==release.id);
        output.rosterReceipts.pop();
      }
      let label='Rescue Shelter response: '+c.choice;
      if(negated)label='Rescue Shelter: '+mon.name+' entered Daycare.';
      if(release)label=release.memoryPatch?'Family Memory: released '+mon.name+' and passed on its move and Ability access.':release.graduateUse?'Graduate Research: released '+mon.name+' for next Gym’s first-slot move.':'Released '+mon.name+' · '+release.cash.sourceLabel+' $'+release.cash.amount;
      // A resumed release shares the Shelter decision's undo entry.
      const taxCollector=release?.taxCollector;
      if(taxCollector)delete release.taxCollector;
      record(output,event,before,c.playerId,label,now,{patch,release,protection,...(taxCollector?{taxCollector}:{})});
    }
    if(replacing){
      const decision=output.undoFoundation.decisions.findLast(d=>d.after?.id===event.id&&d.status==='available');
      const row=output.state.log.find(r=>r.id===decision.id);
      if(row)row.item=negated?'Rescue Shelter: abandoned the effect after losing '+mon.name+'.':
        'Rescue Shelter: chose '+mon.name+' in place of '+original.boundary.pokemon.name+'.';
    }
    (output.rosterReceipts||=[]).push({id:c.requestId,userId,fingerprint});output.version=game.version+1;output.updatedAt=now;
    return {ok:true,game:output};
  }catch(error){return fail(409,error.message);}
}
function reason(game,d){
  if((d.type==='undoContingency'||d.parentProtocol)&&game.undoFoundation.decisions.some(r=>
    r.status==='available'&&r.quickChange?.eventId===d.id))return 'Undo the copied Contingency Protocol first.';
  if(d.laterCost){
    const later=require('./class-later-loser'),blocked=later.reason(game,d.laterCost);
    if(blocked)return blocked;
    game={...game,state:{...game.state},laterLoserUses:{...game.laterLoserUses}};
    later.reverse(game,d.laterCost);
  }
  if(d.parentProtocol&&!game.state.interactionEvents.some(e=>e.id===d.parentProtocol.id&&e.status==='open'&&!e.payload?.protocolPending))return 'Undo the original effect before reopening Contingency Protocol.';
  if(d.coldStorageAwards?.length){const blocked=require('./class-cold-storage').sourceReason(game,d);if(blocked)return blocked;}
  if(d.protocolRecovery){try{require('./perk-vulture').withoutOffer(game,d.protocolRecovery);}catch(error){return error.message;}}
  if(d.masteryGrantId&&game.victoryRoad?.grants.some(g=>g.id===d.masteryGrantId&&!g.reversedAt))return 'Undo the Victory Road reward before reopening Rescue Shelter.';
  if(d.childId&&game.undoFoundation.decisions.find(row=>row.id===d.childId)?.status!=='undone')return 'Undo the completed release before reopening Rescue Shelter.';
  if(d.quickCost){
    const why=require('./payday-costs').directUndoReason(game,d);
    if(why)return why;
    if(!equal(game.state.players.find(p=>p.id===d.playerId)?.inventory,d.quickCost.after))return 'Undo later inventory changes before refunding Quick Ball.';
  }
  const pending=game.state.liveTable?.currentPendingEventId;
  const original=game.undoFoundation.decisions.find(row=>row.boundary?.source?.kind==='drag-under' && row.after.id===d.after.id && row.status==='available');
  const wheel=original && game.postRollWindows?.find(w=>w.id===original.continuation?.declaration?.windowId);
  const protocol=game.undoFoundation.decisions.find(row=>row.boundary?.source?.kind==='contingency-protocol'&&row.after.id===d.after.id&&row.status==='available');
  const restoredReview=pending && (game.undoFoundation.decisions.some(row=>row.continuation?.birthright===pending&&row.after.id===d.after.id&&row.status==='available')||pending===original?.previousPending && [wheel?.source.sessionId,wheel?.source.replacementId].includes(pending)
    ||pending===protocol?.previousPending&&game.state.interactionEvents.some(e=>e.id===pending&&e.status==='open'));
  if(pending&&!restoredReview&&pending!==d.after.id&&pending!==d.release?.vultureOffer?.id&&pending!==d.protocolRecovery?.id
    &&!d.release?.coldStorageAwards?.includes(pending)&&!d.coldStorageAwards?.includes(pending)
    &&game.state.interactionEvents?.some(e=>e.id===pending&&e.status==='open'))return 'Finish or undo the later Referee choice first.';
  const live=game.state.interactionEvents?.find(e=>e.id===d.after.id);
  let comparable=live;
  // Resolution can stage the next Scientist or a Presence / Save the Day
  // prompt without a decision. Keep all committed answers in the comparison.
  if(d.type==='undoContingency'&&live?.status==='open'&&
      (live.payload.protocolPending||live.payload.presencePending)&&
      !d.after.payload.protocolPending&&!d.after.payload.presencePending){
    comparable={...live,payload:{...live.payload},updatedAt:d.after.updatedAt};
    if(!Object.hasOwn(d.after,'updatedAt'))delete comparable.updatedAt;
    delete comparable.payload.protocolPending;
    delete comparable.payload.presencePending;
  }
  if(!equal(comparable,d.after))return 'Undo later release responses first.';
  if(d.release){const why=require('./roster-commands').reason(game,d.release);if(why)return why;}
  if(d.patch){
    const check=d.release?structuredClone(game):game;
    if(d.release)require('./roster-commands').reverse(check,d.release);
    return inverse.reason(check.state,d.patch);
  }
  return '';
}
function reverse(game,d){
  if(d.laterCost)require('./class-later-loser').reverse(game,d.laterCost);
  if(d.parentProtocol)game.state.interactionEvents.find(e=>e.id===d.parentProtocol.id).payload.protocolPending=structuredClone(d.parentProtocol.pending);
  if(d.coldStorageAwards?.length)require('./class-cold-storage').reverseSource(game,d);
  if(d.protocolRecovery)Object.assign(game,require('./perk-vulture').withoutOffer(game,d.protocolRecovery));
  if(d.quickCost)game.state.players.find(p=>p.id===d.playerId).inventory=structuredClone(d.quickCost.before);
  if(d.release)require('./roster-commands').reverse(game,d.release);
  if(d.patch)game.state=inverse.reverse(game.state,d.patch);
  for(const rows of [game.state.interactionEvents,game.activity]){
    if(!rows)continue;
    const i=rows.findIndex(e=>e.id===d.after.id);
    if(i>=0)rows.splice(i,1,...(d.before?[structuredClone(d.before)]:[]));
  }
  game.state.liveTable={...game.state.liveTable,currentPendingEventId:d.before?.id||d.previousPending||''};
}
module.exports={canOffer,open,respond,reason,reverse,releaseContext};
