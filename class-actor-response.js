'use strict';
const {isDeepStrictEqual:equal}=require('node:util');
const registry=require('./class-copy-registry');
const classes=require('./class-ability-source');
const roles=require('./class-actor-roles');
const spotlight=require('./class-actor-spotlight');
const timing=require('./provisional-declaration-runtime');
const priority=require('./referee-priority');
const key=s=>s.series+':G'+Number(s.gym);
const fail=(error,status=409)=>({ok:false,status,error});

// Resolver bindings, not an eligibility policy. The registry must independently authorize the use.
const bindings={
  seasonal:['ranger.seasonal','seasonal'],
  'appraise-collection':['collector.appraise-collection','appraisal'],
  'maroon':['sailor.maroon','maroon'],
  'shared-reward':['protagonist.shared-reward','sharedReward'],
  'stick-up':['rocket-grunt.stick-up','stickUp'],
  'vow-of-silence':['fairy-tale-girl.vow-of-silence','fairySilence'],
  'silencing-aura':['fairy-tale-girl.silencing-aura','fairySilence'],
  'dragons-presence':['dragon-tamer.dragons-presence','dragonPresence'],
  'ability-hex':['hex-maniac.ability-hex','hex'],
  'catch-juggle':['juggler.catch-juggle','juggle'],
  'prop-juggle':['juggler.prop-juggle','juggle'],
  'roster-juggle':['juggler.roster-juggle','juggle'],
  'encore-training':['guitarist.encore-training','encoreTrainingUses'],
  'scrap-metal':['mechanic.scrap-metal','massLiberationDeclarations'],
  'scientist-lab':['scientist.fusion-lab','lab'],
  'venom-seal':['ninja.venom-seal','venomSealDeclarations'],
  'bitter-fragrance':['aroma-lady.bitter-fragrance','bitterFragranceDeclarations'],
  'mass-liberation':['plasma-grunt.mass-liberation','massLiberationDeclarations']
};
function followUps(id){
  return Object.values(registry).filter(a=>a.actorRoleEligible&&a.className===registry[id].className&&a.id!==id).map(a=>a.id);
}
function used(game,id,support){
  // Opening corrections restore the locked pair, never an unused roll.
  const f=game.openingFlowLedger?.forecast;
  const spent=copy=>copy?.playerId===id&&copy.gymKey===key(game.state)&&(copy.mode==='support')===Boolean(support);
  if(f&&(spent(f.offer?.copy)||f.decisions.some(d=>spent(d.offer?.copy))))return true;
  return game.undoFoundation?.decisions.some(d=>d.status==='available'&&d.quickChange?.gymKey===key(game.state)&&d.playerId===id&&
    (d.quickChange.mode==='support')===Boolean(support));
}
// Instant resolutions have a native undo decision instead of a Referee Root.
function direct(game,id,actor,latest,support){
  const s=game.state;
  if(!latest||!['class-loan','blackbelt-training','bug-net','encore-training','old-friends','shared-technique'].includes(latest.type)||used(game,id,support)||timing.blockingActivity(s))return [];
  const d=game.undoFoundation?.decisions.find(r=>r.id===latest.id&&r.status==='available');
  if(!d||d.playerId===id||d.quickChange||d.actorPatch||d.masterAbilityId||key(d)!==key(s))return [];
  const base={playerId:id,eventId:d.id,originalPlayerId:d.playerId,mode:'quick',direct:true,followUps:[]};
  if(d.type==='undoOldFriends'&&latest.type==='old-friends'&&registry['veteran.old-friends'].performable){
    if(!s.oldFriendsSelections?.[d.id]||!equal(s.oldFriendsSelections[d.id],d.after.selections[d.id]))return [];
    const legacy=require('./class-old-friends').copyOptions(game,id,actor);
    return legacy?[{...base,abilityId:'veteran.old-friends',legacy}]:[];
  }
  if(d.type==='undoSharedTechnique'&&latest.type==='shared-technique'&&registry['snowboarder-skier.shared-technique'].performable){
    // Editing an existing selection is not another performance.
    if(!d.after.pokemonIds.length||!equal(s.sharedTechniqueSelections?.[d.playerId],d.after)||
      d.before?.gymId===key(s)&&d.before.instanceId===d.instanceId||
      s.sharedTechniqueSelections?.[id]?.gymId===key(s))return [];
    const technique=require('./class-shared-technique').view(game,id,actor);
    return technique?.count?[{...base,abilityId:'snowboarder-skier.shared-technique',technique}]:[];
  }
  if(d.type==='undoEncoreTraining'&&d.changes.length&&!d.use.trigger&&registry['guitarist.encore-training'].performable){
    const encore=require('./class-encore-training').view(game,id,actor);
    return encore?[{...base,abilityId:'guitarist.encore-training',encore}]:[];
  }
  if(d.type==='undoRouteBugClass'&&latest.type==='bug-net'&&registry['bug-catcher.bug-net'].performable){
    try{
      const net=require('./bug-route-commands').quickNet(game,id,d);
      return net?[{...base,abilityId:'bug-catcher.bug-net',...net}]:[];
    }catch{return [];}
  }
  if(d.type==='undoClassLoan'&&d.after.debt?.id===d.id){
    const option=require('./class-loan-commands').view(game,id,actor);
    if(!registry['rich-kid.loan'].performable||!option?.borrow||s.players.find(p=>p.id===id).balance<option.paydayCost)return [];
    return [{...base,abilityId:'rich-kid.loan',cost:option.paydayCost}];
  }
  if(d.type!=='undoBlackbeltTraining')return [];
  const row=s.blackbeltTrainingUses?.find(r=>r.id===d.id&&r.choice==='train');
  if(!row||row.classSourceKind==='master-class'||!registry['blackbelt.'+row.kind]?.performable||s.blackbeltTrainingUses.some(r=>r.playerId===id&&r.kind===row.kind&&key(r)===key(s)))return [];
  // Only Actor has an approved tenure for a copied Limit Break Contract.
  if(row.kind==='limit-break-training'&&actor.className!=='Actor')return [];
  const native=require('./class-blackbelt-training'),context=native.context(game,id,row.kind,actor);
  const training=context?.pokemon.flatMap(p=>row.kind==='priority-training'
    ?native.priorityMoves(s,p).map(m=>({pokemonId:p.id,name:p.name,move:m.name}))
    :native.limitReason(s,p)?[]:[{pokemonId:p.id,name:p.name}]);
  return training?.length?[{...base,abilityId:'blackbelt.'+row.kind,training}]:[];
}
function declarationSource(game,field,eventId,takeover=false){
  if(field==='sharedReward'||field==='maroon'||field==='appraisal'||field==='seasonal'){
    const native=field==='sharedReward'?require('./class-shared-reward'):require('./class-'+field);
    const d=native.declaration(game,eventId);
    if(!d||!takeover)return d;
    return d.takeover={};
  }
  if(field==='hex'||field==='dragonPresence'||field==='fairySilence'){
    const native=field==='hex'?require('./ability-hex-command'):field==='fairySilence'?require('./class-fairy-tale'):require('./class-dragons-presence');
    const d=native.declaration(game,eventId);
    if(!d||!takeover)return d;
    return d.takeover={};
  }
  if(field==='juggle'||field==='lab'||field==='stickUp'){
    const decision=field==='stickUp'?require('./class-stick-up').declaration(game,eventId):field==='juggle'?require('./class-juggle').declaration(game,eventId):labDecision(game,eventId);
    if(!decision||!takeover)return decision;
    decision.takeover={};
    return decision.takeover;
  }
  if(field==='encoreTrainingUses')return game[field]?.find(r=>r.id===eventId);
  return game[field]?.[eventId];
}
function offers(game,id){
  const actor=classes.forClass(game.state,id,'Actor');
  // Active Roles are stamped on their original decision. Triggered Roles
  // stay unspent, so also exclude their individual access at the live trigger.
  const nativeUse=row=>{
    const source=classes.forAbility(game.state,row.originalPlayerId,row.abilityId);
    return !source?.masterAbilityId&&(registry[row.abilityId]?.copyMode!=='TRIGGERED'||!source?.roleId);
  };
  const own=actor?candidatesForResponse(game,id,actor).filter(row=>nativeUse(row)&&
    !classes.frozen(actor,row.mode==='steal'?'actor.steal-the-spotlight':'actor.quick-change')):[];
  const cast=require('./class-supporting-cast'),support=cast.choice(game,id);
  if(!support)return own;
  const copies=candidatesForResponse(game,id,cast.source(game,id),support).filter(row=>
    row.mode==='quick'&&row.originalPlayerId===support.targetPlayerId&&registry[row.abilityId]?.performable&&nativeUse(row));
  return own.concat(copies.map(row=>({...row,mode:'support'})));
}
function candidatesForResponse(game,id,actor,support){
  const s=game.state;
  if(!actor?.record)return [];
  const island=!support&&require('./class-sailor-island').takeoverOffer(game,id,actor);
  if(island)return [island];
  const fly=!support&&require('./class-birdkeeper-fly').takeoverOffer(game,id,actor);
  if(fly)return [fly];
  const latest=s.log?.find(l=>!l.undone&&l.type!=='undo-review');
  const open=s.liveTable?.currentPendingEventId;
  // Screech owns the exact revised wheel, including a pending Format review.
  if(['route-screech','rebrand-screech-select','rebrand-screech-owner'].includes(latest?.type)&&!used(game,id,support)){
    const option=require('./class-actor-performances').screechOffer(game,id,latest,support);
    if(option)return [option];
  }
  // A resolved Drag Under can return priority to the same still-unaccepted wheel.
  // No other copy can run inside that review, even if another roll also exists.
  if(open&&latest?.type==='interaction-resolved'&&!used(game,id,support)){
    const root=s.interactionEvents?.find(e=>e.id===latest.linkedEventId);
    if(root?.payload?.classAbility==='drag-under'&&
        (root.payload.rebrandSessionId===open||root.payload.formatReplacementId===open)){
      const offer=require('./class-actor-performances').offer(game,id,actor,latest,support);
      if(offer?.performance?.drag?.rolls.every(r=>r.sessionId===open||r.replacementId===open))return [offer];
    }
  }
  if(support&&open)return [];
  if(!open&&!used(game,id,support)&&!timing.blockingActivity(s)){
    const performance=require('./class-actor-performances').offer(game,id,actor,latest,support);
    if(performance)return [performance];
  }
  if(!open&&!latest?.linkedEventId)return direct(game,id,actor,latest,support);
  const event=s.interactionEvents?.find(e=>e.id===(open||latest?.linkedEventId));
  if(open&&event?.sourceType==='token-use'&&event.responses?.some(r=>r.classAbility==='hot-potato')&&
      (actor.record.spotlight??2)>0&&registry['juggler.hot-potato'].performable){
    const hot=require('./class-hot-potato').offer(game,event,id,actor);
    if(hot){
      const response=priority.currentInteractionPromptStep(event).response;
      return [{playerId:id,mode:'steal',eventId:response.id,rootId:event.id,originalPlayerId:response.playerId,
        abilityId:'juggler.hot-potato',hot,followUps:followUps('juggler.hot-potato')}];
    }
  }
  const ability=event?.payload?.classAbility,binding=bindings[ability];
  if(!binding||!registry[binding[0]]?.performable||event.sourceType!==(ability==='encore-training'?'class-trigger':'class-activation')||event.payload.teleportReturn||
    event.actorPlayerId===id||event.phase!==timing.phaseFor(s)||key(s)!==key(event)||event.payload.actorCopy)return [];
  const [abilityId,field]=binding,source=declarationSource(game,field,event.id);
  if(!source||source.playerId!==event.actorPlayerId||source.roleId||source.roleOrigin||source.actorPatch||source.quickChange)return [];
  // An Active Role spends on the native declaration. Its origin survives Role replacement.
  if(game.undoFoundation?.decisions?.findLast(d=>(d.actorPatch||d.masterAbilityId)&&
    (d.activityId===event.id||d.continuation?.hex?.id===event.id)))return [];
  const steal=event.status==='open';
  if(steal){
    if((actor.record.spotlight??2)<1||event.responses?.some(r=>r.type!=='pass')||open!==event.id||
      event.promptPriority?.['event:'+event.id]?.currentPriorityPlayerId!==id)return [];
  }else if(event.resolution!=='resolved'||event.status!=='resolved'||latest?.type!=='interaction-resolved'||
      latest.linkedEventId!==event.id||timing.blockingActivity(s)||
      used(game,id,support))return [];
  const option={playerId:id,eventId:event.id,originalPlayerId:event.actorPlayerId,abilityId,mode:steal?'steal':'quick',followUps:steal?followUps(abilityId):[]};
  const native=field==='fairySilence'?require('./class-fairy-tale'):field==='juggle'?require('./class-juggle'):require('./class-'+(field==='appraisal'?field:ability));
  try{
    if(field==='seasonal'){
      const seasonal=steal&&native.takeoverOffer(game,id,actor,event);
      return seasonal?[{...option,seasonal}]:[];
    }
    if(field==='appraisal'){
      const appraisal=steal&&native.takeoverOffer(game,id,actor,event);
      return appraisal?[{...option,appraisal}]:[];
    }
    if(field==='maroon'){
      const maroon=steal&&native.takeoverOffer(game,id,event);
      return maroon?[{...option,maroon}]:[];
    }
    if(field==='sharedReward'){
      const sharedReward=steal&&native.takeoverOffer(game,id,actor,event);
      return sharedReward?[{...option,sharedReward}]:[];
    }
    if(field==='stickUp'){
      const stickUp=steal&&native.takeoverOffer(game,id,actor,event);
      return stickUp?[{...option,stickUp}]:[];
    }
    if(field==='fairySilence'){
      const silence=native.copyOffer(game,id,actor,event,steal);
      return silence?[{...option,silence}]:[];
    }
    if(field==='dragonPresence'){
      // Completed performances go through the existing Quick Change / Supporting Cast path.
      const presence=steal&&native.takeoverOffer(game,id,actor,event);
      return presence?[{...option,presence}]:[];
    }
    if(field==='hex'){
      const hex=require('./ability-hex-command');
      hex.verify(game,event);
      const choice=hex.offer(game,id,true,steal);
      return choice?[{...option,hex:choice}]:[];
    }
    if(field==='juggle'){
      native.verify(game,event);
      const context=steal?{...game,state:{...s,interactionEvents:s.interactionEvents.filter(e=>e.id!==event.id)}}:game;
      const [choice]=native.options(context,id,ability,steal);
      if(!choice)return [];
      return [{...option,juggle:choice,cost:choice.cost+choice.fee}];
    }
    if(ability==='scrap-metal'){
      require('./class-mass-liberation').verify(game,event);
      const context=steal?{...game,state:{...s,interactionEvents:s.interactionEvents.filter(e=>e.id!==event.id)}}:game;
      const scrap=native.offer(context,id,actor);
      if(!scrap)return [];
      if(steal&&source.infamy){
        if(scrap.candidates.length<2)return [];
        option.scrapPair=true;
      }
      option.candidates=scrap.candidates;
      option.cost=steal?0:require('./payday-costs').quote(s,{payerId:id}).reduce((sum,r)=>sum+r.amount,0);
      if(!steal&&s.players.find(p=>p.id===id).balance<option.cost)return [];
      return [option];
    }
    native.verify(game,event);
    if(ability==='encore-training'){
      if(!steal&&!source.earned)return [];
      option.encore=native.view(game,id,actor);
      if(!option.encore)return [];
    }else if(field==='lab'){
      const context=steal?{...game,state:{...s,interactionEvents:s.interactionEvents.filter(e=>e.id!==event.id)}}:game;
      const lab=require('./class-scientist').labOptions(context,id,actor);
      if(!lab||lab.used||!lab.donors.length||(!steal&&!lab.affordable))return [];
      const names=ids=>ids.map(pokemonId=>({pokemonId,name:s.pokemonRecords.find(p=>p.id===pokemonId).name}));
      option.candidates=names(lab.hosts);
      option.donors=names(lab.donors);
      option.cost=steal?0:lab.cost+lab.paydayCost;
    }else if(ability==='venom-seal'){
      if(!native.eligibility(s,id,actor).source||Object.values(game[field]).some(r=>r.gymKey===key(s)&&[r.playerId,r.originalPlayerId].includes(id)))return [];
      option.types=native.types;
    }else if(ability==='bitter-fragrance'){
      const offer=native.options(game,id,actor);
      if(!offer||(!steal&&s.players.find(p=>p.id===id).balance<offer.cost))return [];
      if(steal&&source.infamy){
        if(offer.candidates.length<2)return [];
        option.berryPair=true;
      }
      option.candidates=offer.candidates;
      option.cost=steal?0:offer.cost;
    }else{
      if(Object.values(game[field]).some(r=>!r.ability&&r.series===s.series&&[r.playerId,r.originalPlayerId].includes(id)))return [];
      option.candidates=native.eligibleTargets(s,id);
      if(!option.candidates.length)return [];
    }
  }catch{return [];}
  return [option];
}

function labDecision(game,eventId){
  return game.undoFoundation?.decisions.find(d=>d.type==='undoScientistLab'&&d.activityId===eventId&&d.status==='available');
}
function startTakeover(state,offer,c,field,provenance){
  const {playerId,followUp,retain=false,additional=false}=c;
  if(typeof retain!=='boolean'||typeof additional!=='boolean'||
    (offer.followUps.length?!offer.followUps.includes(followUp):!!followUp))throw Error('Choose a different eligible Role from the originating Class.');
  const id='spotlight:'+require('node:crypto').randomUUID();
  const payment=spotlight.change(state,playerId,-1);
  const d={type:'undoActorTakeover',id,status:'available',playerId,series:state.series,gym:state.gym,
    field,eventId:offer.rootId||offer.eventId,provenance,payment};
  if(followUp)d.actorPatch=roles.replace(state,playerId,followUp,retain,id,additional);
  return d;
}
function recordTakeover(next,d,now,followUp){
  const s=next.state;
  next.undoFoundation.decisions.push(d);
  s.log.unshift({id:d.id,type:'actor-takeover',action:'class',category:'classes',playerId:d.playerId,playerIds:[d.playerId],timestamp:now,
    series:s.series,gym:s.gym,undoable:true,item:'Steal the Spotlight · '+registry[d.provenance.abilityId].name+' · 1 Spotlight'+
      (d.money?' · Paid $'+d.money.amount.toLocaleString('en-US'):'')+(followUp?' · '+registry[followUp].name:'')});
  next.version++;next.updatedAt=now;
}
function execute(game,userId,c,now){
  const {playerId:id,eventId,mode,requestId}=c;
  if(!userId||!require('./room-authority').controlledTrainerIds(game,userId).includes(id))return fail('Only the assigned Trainer may copy this ability.',403);
  if(typeof requestId!=='string'||!requestId.trim()||requestId.length>160)return fail('Invalid copy request.',400);
  const identity=[id,eventId,mode,c.type,c.targetPokemonId,c.pokemonIds,c.hostId,c.donorId,c.followUp,c.retain,c.additional,c.trainingIndex];
  // Preserve receipts issued before Encore Training had its own choice fields.
  if(c.usedMove!==undefined||c.rewardKind!==undefined||c.reward!==undefined)
    identity.push(c.pokemonId,c.usedMove,c.rewardKind,c.reward);
  if(c.speciesName!==undefined||c.forcedAbility!==undefined||c.materialIds!==undefined)identity.push('hex',c.speciesName,c.forcedAbility,c.materialIds);
  if(c.auraCost!==undefined)identity.push('auraCost',c.auraCost);
  if(c.stickTarget!==undefined)identity.push('stick-up',c.stickTarget);
  if(c.presenceTargets!==undefined)identity.push('presence',c.presenceTargets);
  if(c.slotIds!==undefined)identity.push('prop-juggle',c.slotIds);
  if(c.replacementId!==undefined)identity.push('hot-potato',c.originalId,c.replacementId);
  if(c.move!==undefined)identity.push('old-friends',c.pokemonId,c.move);
  if(c.performance!==undefined){
    const p=c.performance;
    const releases=p&&Object.keys(p).length===2&&[p.materialIds,p.chosenTypes].every(rows=>
      Array.isArray(rows)&&rows.length===5&&rows.every(v=>typeof v==='string'&&v.length<=160));
    if(!p||typeof p!=='object'||Array.isArray(p)||Object.keys(p).length>3||
      !releases&&Object.entries(p).some(([k,v])=>k.length>25||!(Number.isSafeInteger(v)||typeof v==='string'&&v.length<=(k==='buffId'||k==='pokemonId'||k==='targetPlayerId'?500:225))))
      return fail('Invalid performance choice.',400);
    identity.push('performance',p);
  }
  if(c.incomingSet!==undefined)identity.push('incomingSet',c.incomingSet);
  if(c.changes!==undefined)identity.push('plot-twist',c.changes);
  const fingerprint=JSON.stringify(identity);
  const prior=game.actorCopyReceipts?.find(r=>r.requestId===requestId&&r.userId===userId);
  if(prior)return prior.fingerprint===fingerprint?{ok:true,duplicate:true,game}:fail('Copy request changed.');
  if(game.version!==c.expectedVersion)return fail('Refresh before responding.');
  const offer=offers(game,id).find(o=>o.eventId===eventId&&o.mode===mode);
  if(!offer)return fail('This performance is no longer available.');
  if(c.stickTarget!==undefined&&!offer.stickUp)return fail('Unexpected Stick-Up target.',400);
  if(c.presenceTargets!==undefined&&!offer.presence)return fail('Unexpected buff choices.',400);
  if(c.incomingSet!==undefined&&!offer.performance?.swap)return fail('Unexpected party set.',400);
  if(c.changes!==undefined&&!offer.performance?.plot)return fail('Unexpected set changes.',400);
  if(c.performance?.chosenTypes!==undefined&&!offer.performance?.maroon)return fail('Unexpected release choices.',400);
  const supporting=mode==='support';
  const actor=supporting?require('./class-supporting-cast').source(game,id):classes.forClass(game.state,id,'Actor');
  const label=supporting?'Supporting Cast':'Quick Change';
  if(offer.performance){
    const result=require('./class-actor-performances').execute(game,userId,c,now,actor,offer);
    if(result.ok)result.game.actorCopyReceipts=[...(game.actorCopyReceipts||[]),{userId,requestId,fingerprint}];
    return result;
  }
  if((offer.encore||offer.legacy||offer.technique)&&mode!=='steal'){
    const command=offer.legacy?'old-friends':offer.technique?'shared-technique':'encore-training';
    const native=require('./class-'+command);
    const input={...c,command,gymId:key(game.state),requestId:'quick:'+require('node:crypto').randomUUID()};
    const result=native.execute(game,userId,input,now,actor);
    if(!result.ok)return result;
    const next=result.game,d=next.undoFoundation.decisions.at(-1);
    d.quickChange={mode,eventId,abilityId:offer.abilityId,originalPlayerId:offer.originalPlayerId,playerId:id,gymKey:key(game.state)};
    if(d.activityId)for(const list of [next.state.interactionEvents,next.activity])list.find(e=>e.id===d.activityId).payload.actorCopy=d.quickChange;
    next.state.log[0].item+=' · '+label;
    next.actorCopyReceipts=[...(game.actorCopyReceipts||[]),{userId,requestId,fingerprint}];
    return result;
  }
  if(offer.direct){
    const choice=offer.training?.[c.trainingIndex];
    if(offer.training&&(!Number.isInteger(c.trainingIndex)||!choice))return fail('Choose a legal training reward.');
    const input={playerId:id,expectedVersion:game.version,requestId:require('node:crypto').randomUUID()};
    const net=offer.abilityId==='bug-catcher.bug-net';
    const result=net?require('./bug-route-commands').copyNet(game,userId,{...input,command:'bug-net',resultId:offer.resultId},now,actor)
      :choice?require('./class-blackbelt-training').execute(game,userId,{...input,command:'blackbelt-training',
      choice:'train',kind:offer.abilityId.split('.')[1],pokemonId:choice.pokemonId,move:choice.move},now,actor)
      :require('./class-loan-commands').execute(game,userId,{...input,command:'class-loan',choice:'borrow'},now,actor);
    if(!result.ok)return result;
    const next=result.game,d=next.undoFoundation.decisions.find(r=>r.playerId===id&&r.id===next.state.log.find(l=>l.type===(net?'bug-net':choice?'blackbelt-training':'class-loan'))?.id);
    if(!d)return fail('Missing original copy receipt.');
    d.quickChange={mode,eventId,abilityId:offer.abilityId,originalPlayerId:offer.originalPlayerId,playerId:id,gymKey:key(game.state)};
    next.state.log.find(l=>l.id===d.id).item+=' · '+label;
    next.actorCopyReceipts=[...(game.actorCopyReceipts||[]),{userId,requestId,fingerprint}];
    return result;
  }
  if(offer.island||offer.flyVisit){
    if(c.performance||c.dirtyTricks)return fail('Take the saved reveal without changing its choices.');
    const next=structuredClone(game);
    try{
      const d=startTakeover(next.state,offer,c,offer.flyVisit?'fly':'treasureIsland',{mode,eventId,abilityId:offer.abilityId,
        originalPlayerId:offer.originalPlayerId,playerId:id,gymKey:key(game.state)});
      if(offer.flyVisit)require('./class-birdkeeper-fly').takeControl(next,d);
      recordTakeover(next,d,now,c.followUp);
    }catch(e){return fail(e.message);}
    (next.actorCopyReceipts||=[]).push({userId,requestId,fingerprint});
    return {ok:true,game:next};
  }
  const rootId=offer.rootId||eventId;
  const event=game.state.interactionEvents.find(e=>e.id===rootId);
  const ability=offer.hot?'hot-potato':event.payload.classAbility;
  const native=offer.appraisal?require('./class-appraisal'):offer.silence?require('./class-fairy-tale'):offer.hex?require('./ability-hex-command'):offer.juggle?require('./class-juggle'):require('./class-'+ability);
  const provenance={mode,eventId,abilityId:offer.abilityId,originalPlayerId:offer.originalPlayerId||event.actorPlayerId,playerId:id,gymKey:key(game.state)};
  let next;
  if(mode==='quick'||supporting){
    // Quick Change starts a fresh activation. Only Spotlight carries committed targeting modifiers.
    if(['bitter-fragrance','scrap-metal'].includes(ability) && (c.dirtyTricks || [c.pokemonIds,c.targetPokemonIds].some(ids=>
      ids!==undefined && (!Array.isArray(ids)||ids.length!==1||ids[0]!==c.targetPokemonId))))
      return fail(ability==='scrap-metal'?'Choose one Steel type for '+label+'.':'Choose one Berry holder for '+label+'.');
    const input=offer.juggle?{playerId:id,ability,pokemonIds:c.pokemonIds,slotIds:c.slotIds,expectedVersion:c.expectedVersion}:ability==='scrap-metal'?{playerId:id,pokemonIds:[c.targetPokemonId],expectedVersion:c.expectedVersion}:c;
    if(offer.silence){
      try{next=native.copyAura(game,c,offer.silence,now);}catch(error){return fail(error.message);}
    }else{
      const result=(native.execute||native.declare)(game,userId,{...input,requestId:'quick:'+require('node:crypto').randomUUID()},now,actor);
      if(!result.ok)return result;
      next=result.game;
    }
    const d=offer.hex?next.undoFoundation.decisions[game.undoFoundation.decisions.length]:next.undoFoundation.decisions.at(-1);
    if(offer.hex&&d.continuation?.hex){
      d.continuation.hex.quick=provenance;
      d.quickChange=provenance;
      next.state.log[0].item+=' · '+label;
      (next.actorCopyReceipts||=[]).push({userId,requestId,fingerprint});
      return {ok:true,game:next};
    }
    d.quickChange=provenance;
    for(const list of [next.state.interactionEvents,next.activity])list.find(e=>e.id===d.activityId).payload.actorCopy=provenance;
    next.state.log[0].item+=' · '+label;
  }else{
    next=structuredClone(game);
    const s=next.state,root=s.interactionEvents.find(e=>e.id===rootId);
    const field=offer.hot?'hotPotato':bindings[ability][1];
    const source=offer.hot?root.responses.find(r=>r.id===eventId):declarationSource(next,field,eventId,true);
    let d;
    try{
      d=startTakeover(s,offer,c,field,provenance);
      d.original=event;
      d.source=game[field]?.[eventId]||null;
      if(offer.hot){
        const pick=offer.hot.options.find(t=>t.id===c.replacementId&&t.originalId===c.originalId);
        if(!pick)return fail('Choose your own threatened Pokémon and an eligible replacement.');
        Object.assign(source,{originalId:pick.originalId,replacementId:pick.id,playerId:id,classInstanceId:actor.instanceId,actorCopy:provenance});
      }else if(offer.seasonal){
        if(c.dirtyTricks||c.targetPokemonId||c.move)return fail('Choose a Seasonal form only.');
        native.takeover(next,root,source,id,actor,c.performance);
      }else if(offer.appraisal){
        if(Object.keys(c).some(k=>!['command','requestId','expectedVersion','clientId','buildId','windowId','gymId',
          'playerId','eventId','mode','followUp','retain','additional'].includes(k)))
          return fail('The appraised Pokémon and rival effect are fixed.',400);
        source.instanceId=actor.instanceId;
      }else if(offer.maroon){
        if(c.performance||c.dirtyTricks||c.chosenTypes||c.materialIds)return fail('The five Maroon types are already fixed.');
        source.instanceId=actor.instanceId;
      }else if(offer.sharedReward){
        native.takeover(root,source,offer.sharedReward,c.performance,s.players.find(p=>p.id===id).name);
      }else if(offer.stickUp){
        native.takeover(next,root,id,source,offer.stickUp,c,now,d);
      }else if(offer.silence){
        native.takeover(next,root,source,offer.silence,c,now,d);
      }else if(offer.presence){
        native.takeover(next,root,id,source,offer.presence,c.presenceTargets,now,d);
      }else if(offer.hex){
        const pick=native.selection(c);
        source.pick=pick;
        Object.assign(root.payload,pick);
        root.message=native.message(pick);
      }else if(offer.juggle){
        const selection=offer.juggle.blind?require('./class-prop-juggle').pair(s,offer.juggle,c.slotIds):native.pair(offer.juggle,c.pokemonIds);
        if(!selection)return fail('Choose Pokémon from two different rivals.');
        source.targets=selection.targets;
        Object.assign(root.payload,selection.payload);
        root.message=selection.message;
      }else if(offer.encore){
        const plan=native.prepare(game,c,eventId,now,actor);
        if(!plan.ok)return plan;
        const declaration=next.undoFoundation.decisions.find(r=>r.id==='declare:'+eventId&&r.status==='available');
        if(!declaration)return fail('Missing Encore Training declaration.');
        d.source=structuredClone(source);
        d.originalChanges=declaration.changes;
        declaration.changes=plan.changes;
        Object.assign(source,plan.use);
        root.targetPlayerId=id;
        Object.assign(root.payload,{targetPokemonId:c.pokemonId,targetPlayerId:id,targetPokemonName:plan.recipient.name,speciesName:plan.recipient.name});
        root.message='Respond before '+plan.recipient.name+' learns '+c.reward+'.';
      }else if(field==='lab'){
        const {host,donor}=require('./temporary-action-fusion').participants(next,s.players.find(p=>p.id===id),
          {targetPokemonId:c.hostId,pokemonId:c.donorId},{shopping:labDecision(next,eventId).shopping});
        source.hostId=root.payload.hostId=host.id;
        source.donorId=root.payload.donorId=donor.id;
        root.message='Respond before '+host.name+' fuses with '+donor.name+'.';
      }else if(ability==='venom-seal'){
        if(!offer.types.includes(c.type))return fail('Choose a legal Type.');
        source.type=root.payload.sealedType=c.type;
        root.message='Respond before Venom Seal seals '+c.type+'.';
      }else{
        let target;
        if(ability==='scrap-metal'){
          source.targets=native.select(offer.candidates,offer.scrapPair?c.pokemonIds:[c.targetPokemonId],offer.scrapPair);
          root.payload.targetPokemonIds=source.targets.map(t=>t.pokemonId);
          if(!offer.scrapPair)target=source.targets[0].pokemonId;
        }else if(ability==='mass-liberation'){
          source.targets=native.select(s,id,c.pokemonIds);
          root.payload.targetPokemonIds=source.targets.map(t=>t.pokemonId);
          if(source.targets.length===1)target=source.targets[0].pokemonId;
        }else{
          const ids=offer.berryPair?c.pokemonIds:[c.targetPokemonId];
          if(!Array.isArray(ids)||ids.length!==(offer.berryPair?2:1)||new Set(ids).size!==ids.length||
            !ids.every(key=>offer.candidates.some(p=>p.pokemonId===key)))return fail('Choose distinct eligible Berry holders.');
          if(offer.berryPair)Object.assign(root.payload,{targetPokemonIds:[...ids],selectedRosterInstanceIds:[...ids],
            targetPlayerIds:ids.map(key=>offer.candidates.find(p=>p.pokemonId===key).playerId)});
          target=source.targetPokemonId=ids[0];
          source.targetIds=offer.candidates.map(p=>p.pokemonId);
        }
        const pokemon=s.pokemonRecords.find(p=>p.id===target);
        root.targetPlayerId=pokemon?.trainerId||'';
        for(const k of ['targetPokemonId','targetPokemonName','targetPlayerId','speciesName','targetScope'])delete root.payload[k];
        Object.assign(root.payload,pokemon?{targetType:'pokemon',targetScope:'rosterInstance',targetPokemonId:target,
          targetPokemonName:pokemon.name,speciesName:pokemon.name,targetPlayerId:pokemon.trainerId}:{targetType:'none'});
        root.message=offer.berryPair||offer.scrapPair?(offer.scrapPair?'Respond before Scrap Metal resolves on ':'Respond before Bitter Fragrance restricts ')+root.payload.targetPokemonIds.map(key=>offer.candidates.find(p=>p.pokemonId===key).name).join(' and ')+'.':
          'Respond before '+root.title+' resolves'+(pokemon?' on '+pokemon.name:'')+'.';
      }
    }catch(e){return fail(e.message);}
    if(offer.hot){
      delete root.promptPriority[source.promptStepId];
    }else{
      source.originalPlayerId=root.actorPlayerId;
      source.playerId=root.actorPlayerId=id;
      root.payload.actorCopy=provenance;
      root.promptPriority={};
    }
    const order=priority.ensureInteractionPromptPriority(root,priority.currentInteractionPromptStep(root),s);
    require('./interaction-situation-lifecycle').syncActivity(root,{status:'awaitingResponse',actingPlayerId:order.currentPriorityPlayerId,
      requiredAction:'Respond or choose No Response.',blockingReason:'Finish '+root.title+' before continuing.'},{now});
    next.activity=next.activity.map(e=>e.id===rootId?structuredClone(root):e);
    d.after=structuredClone(root);
    recordTakeover(next,d,now,c.followUp);
  }
  (next.actorCopyReceipts||=[]).push({userId,requestId,fingerprint});
  return {ok:true,game:next};
}
function reason(game,d){
  if(d.field==='fly'){
    const blocked=require('./class-birdkeeper-fly').takeoverReason(game,d);
    if(blocked)return blocked;
  }else if(d.field==='treasureIsland'){
    if(require('./class-sailor-island').pending(game,d.playerId)?.takeover!==d.id)return 'Undo the Treasure Island claim first.';
  }else if(!equal(game.state.interactionEvents.find(e=>e.id===d.eventId),d.after))return 'Undo later responses first.';
  if(d.field==='stickUp'&&d.money){
    const blocked=require('./class-stick-up').paymentReason(game,d);
    if(blocked)return blocked;
  }else if(d.paydayId||d.sageRows){
    const blocked=d.field==='fairySilence'?require('./class-silencing-aura').paymentReason(game,d):
      require('./payday-costs').undoReason(game,d.paydayId);
    if(blocked)return blocked;
  }
  if(d.actorPatch?.payment)return '';
  return spotlight.reason(game.state,d.payment);
}
function reverse(game,d){
  if(d.field==='stickUp'&&d.money)require('./class-stick-up').reverse(game,d);
  else if(d.field==='fairySilence')require('./class-silencing-aura').reversePayment(game,d);
  else if(d.paydayId){
    const reversed=require('./payday-costs').reverse(game,d.paydayId);
    game.state=reversed.state;
    game.paydayPaymentReceipts=reversed.paydayPaymentReceipts;
  }
  if(d.field==='fairySilence')delete require('./class-fairy-tale').declaration(game,d.eventId).takeover;
  else if(d.field==='stickUp')delete require('./class-stick-up').declaration(game,d.eventId).takeover;
  else if(d.field==='fly')game.flyVisits[d.original.opportunityId]=structuredClone(d.original);
  else if(d.field==='seasonal')delete require('./class-seasonal').declaration(game,d.eventId).takeover;
  else if(d.field==='appraisal')delete require('./class-appraisal').declaration(game,d.eventId).takeover;
  else if(d.field==='maroon')delete require('./class-maroon').declaration(game,d.eventId).takeover;
  else if(d.field==='sharedReward')delete require('./class-shared-reward').declaration(game,d.eventId).takeover;
  else if(d.field==='dragonPresence')delete require('./class-dragons-presence').declaration(game,d.eventId).takeover;
  else if(d.field==='hex')delete require('./ability-hex-command').declaration(game,d.eventId).takeover;
  else if(d.field==='juggle')delete require('./class-juggle').declaration(game,d.eventId).takeover;
  else if(d.field==='lab')delete labDecision(game,d.eventId).takeover;
  else if(d.field==='encoreTrainingUses'){
    game.encoreTrainingUses[game.encoreTrainingUses.findIndex(r=>r.id===d.eventId)]=structuredClone(d.source);
    game.undoFoundation.decisions.find(r=>r.id==='declare:'+d.eventId).changes=d.originalChanges;
  }else if(d.field!=='hotPotato'&&d.field!=='treasureIsland')game[d.field][d.eventId]=structuredClone(d.source);
  // Island control follows the available decision. Its paid discovery never changes.
  if(d.field!=='treasureIsland'&&d.field!=='fly'){
    for(const list of [game.state.interactionEvents,game.activity])list[list.findIndex(e=>e.id===d.eventId)]=structuredClone(d.original);
  }
  if(d.actorPatch)roles.reverse(game.state,d.actorPatch);
  spotlight.restore(game.state,d.payment);
}
module.exports={offers,execute,reason,reverse,followUps,used};
