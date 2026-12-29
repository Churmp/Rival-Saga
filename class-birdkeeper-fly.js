'use strict';
const {randomUUID}=require('node:crypto');
const equal=require('node:util').isDeepStrictEqual;
const {Dex}=require('pokemon-showdown');
const engine=require('./versions/next-action-phase/implementation/route-encounter-engine');
const timing=require('./provisional-declaration-runtime');
const hazards=require('./infestation-runtime');
const lucky=require('./perk-lucky-break');
const inverse=require('./victory-road-all-in-consequences');
const roster=require('./team-rule-context');
const ability='birdkeeper.fly';
const activeClass=(s,id,declaration)=>require('./class-ability-source').forAbility(s,id,ability,undefined,declaration);
const population=s=>s.v2.routeEncounterBySeriesId[s.series];
const actions=s=>s.v2.actionPhaseBySeriesId[s.series].actions;
const visit=(g,op)=>g.flyVisits?.[op];
function material(game,id,pokemonId){
  const p=require('./roster-commands').releaseTarget(game,id,pokemonId);
  if((p.rosterType||'Active')!=='Active'||p.rental||p.classLease||require('./roster-loans').active(game.state,p.id)||
     !Dex.species.get(require('./pokemon-identity').normalizePokemonApiName(p.currentSpecies||p.name)).types.includes('Flying'))
    throw Error('Choose an owned, releasable Flying Pokémon.');
  return p;
}
// A copied Route authorizes one reroll only on that same open visit.
function flySource(game,id,visitId,copy){
  if(visitId){
    const v=visit(game,visitId);
    if(v?.takeover){
      const actor=require('./class-ability-source').forNative(game.state,id,'actor.steal-the-spotlight');
      if(actor?.instanceId===v.takeover.instanceId&&v.playerId===id)return actor;
      return;
    }
    const start=game.undoFoundation?.decisions?.findLast(d=>d.status==='available'&&d.type==='undoRouteStart'&&
      d.playerId===id&&d.opportunityId===visitId&&d.flyPatch);
    copy=start?.quickChange||start?.flyRole;
  }
  if(copy?.roleDeclarationId){
    const role=activeClass(game.state,id,copy.roleDeclarationId);
    if(role?.roleId&&role.record.actorRoles.current.declarationId===copy.roleDeclarationId)return role;
    return;
  }
  return copy?require('./class-actor-performances').pendingSource(game,copy,id,ability):activeClass(game.state,id);
}
function takeoverOffer(game,id,actor){
  const s=game.state;
  if(!game.flyVisits||(actor.record.spotlight??2)<1||!require('./class-copy-registry')[ability]?.performable||
      timing.phaseFor(s)!=='action'||timing.blockingActivity(s))return;
  const v=Object.values(game.flyVisits).find(v=>v.playerId!==id&&v.status==='choosing'&&!v.copied&&!v.luckyComparison&&
    v.series===s.series&&v.gym===Number(s.gym));
  if(!v)return;
  const start=game.undoFoundation?.decisions.findLast(d=>d.type==='undoRouteStart'&&d.status==='available'&&
    d.opportunityId===v.opportunityId&&d.playerId===v.playerId&&d.flyPatch);
  if(!start||start.quickChange||start.flyRole||!require('./class-ability-source').forNative(s,v.playerId,ability)?.record)return;
  const {op,action}=context(game,v);
  if(op?.status!=='pending'||op.playerId!==v.playerId||action?.playerId!==v.playerId||action.opportunityId!==op.opportunityId)return;
  return {mode:'steal',playerId:id,originalPlayerId:v.playerId,eventId:start.id,abilityId:ability,
    flyVisit:{routeNumber:v.routeNumber,rerolled:v.rerolled},followUps:require('./class-actor-response').followUps(ability)};
}
function takeControl(game,d){
  const start=game.undoFoundation.decisions.find(row=>row.id===d.eventId);
  const v=visit(game,start.opportunityId);
  d.original=structuredClone(v);
  // A takeover receives saved choices. A new full reveal belongs to its roller.
  delete v.luckyEligible;
  v.takeover={instanceId:d.payment.instanceId,originalPlayerId:v.playerId};
  v.playerId=d.playerId;
  v.copied=true;
}
function takeoverReason(game,d){
  const v=visit(game,d.original.opportunityId);
  if(timing.phaseFor(game.state)!=='action'||game.state.series!==d.series||Number(game.state.gym)!==Number(d.gym)||
    timing.blockingActivity(game.state)||v?.playerId!==d.playerId||v.status!=='choosing'||v.rerolled!==d.original.rerolled||
    v.takeover?.originalPlayerId!==d.original.playerId)return 'Undo later Fly choices first.';
  return '';
}
function options(game,id,copySource){
  if(timing.phaseFor(game.state)!=='action')return null;
  const pending=Object.values(game.flyVisits||{}).find(v=>v.playerId===id&&v.status==='choosing'&&v.series===game.state.series&&v.gym===Number(game.state.gym));
  const source=copySource||flySource(game,id,pending?.opportunityId);
  if(!source&&!pending)return null;
  const materials=source?roster.activeRoster(game.state,id).filter(p=>{try{return Boolean(material(game,id,p.id));}catch{return false;}}):[];
  return {playerId:id,...(pending&&game.undoFoundation?.decisions?.some(d=>d.status==='available'&&d.flyRole&&d.opportunityId===pending.opportunityId)?{actorRole:true}:{}),materials:materials.map(p=>({id:p.id,name:p.currentSpecies||p.name})),pending};
}
function release(game,id,ids,count,source,now){
  if(!Array.isArray(ids)||ids.length!==count||new Set(ids).size!==count)throw Error('Choose exactly '+count+' different Flying Pokémon.');
  const donors=ids.map(key=>material(game,id,key));
  for(const p of donors){
    require('./token-control-effects').releaseExactRosterInstance(game.state,p.id,{sourceEffectId:source,reason:'Fly',releasedAt:now});
    if(Object.hasOwn(p,'rosterStatus'))p.rosterStatus='released';
  }
  roster.syncOwnershipLists(game.state,id);
}
function checkMaterials(game,c,copy){
  if(!flySource(game,c.playerId,c.command==='fly-reroll'?c.opportunityId:null,copy))throw Error('Fly requires an active Birdkeeper.');
  const reroll=c.command==='fly-reroll';
  const ids=reroll?[c.materialId]:c.flyMaterialIds;
  if(!Array.isArray(ids)||ids.length!==(reroll?1:2)||new Set(ids).size!==ids.length)throw Error('Choose different Flying Pokémon for the release.');
  return ids.map(id=>material(game,c.playerId,id));
}
function offerShelter(game,userId,c,fingerprint,now,index,copy){
  const donors=checkMaterials(game,c,copy),shelter=require('./class-shelter-release');
  for(let i=index;i<donors.length;i++){
    if(!shelter.canOffer(game.state,donors[i],'fly'))continue;
    const next=structuredClone(game);
    shelter.open(next,{...c,command:'fly'},donors[i],userId,fingerprint,now,{flyCommand:c,nextMaterial:i+1,userId,...(copy?{flyCopy:copy}:{})});
    return {ok:true,game:next,outcome:{pendingShelter:true}};
  }
}
// Only the changed Route, its counters, the original Action, and Fly's own
// private visit are bound to this decision. Other Routes keep their state.
function context(game,v){
  const s=game.state,series=population(s),route=series.routes.find(r=>r.routeNumber===v.routeNumber);
  return {s,series,route,action:actions(s).find(a=>a.actionId===v.actionId),
    op:route.pendingEncounterOpportunities.find(o=>o.opportunityId===v.opportunityId)};
}
// Route replacements share the same opportunity, action and roster inverse.
const visitField=v=>v.dragonCalling?'dragonCallingVisits':'flyVisits';
function frame(game,v){
  const {s,route,series,action}=context(game,v);
  const {residents,...routeHistory}=route;
  return {route:routeHistory,revision:series.revision,counters:series.counters,action,visit:game[visitField(v)]?.[v.opportunityId],
    events:s.interactionEvents,liveTable:s.liveTable};
}
function patch(game,v,before,prior){
  const after=frame(game,v),fields={};
  for(const key of Object.keys(after))if(!equal(before[key],after[key]))fields[key]={before:before[key],after:structuredClone(after[key])};
  // Route acquisitions prepend Pokémon log entries. The shared inverse handles
  // append-only logs, so record the new entries by exact ID here.
  const changes=inverse.diff({...prior,pokemonLog:game.state.pokemonLog},game.state);
  // The common inverse tracks primary Classes. A secondary Rival can also earn Infamy.
  if(!equal(prior.doubleMajor,game.state.doubleMajor))changes.changes.push({field:'doubleMajor',whole:true,
    before:structuredClone(prior.doubleMajor),after:structuredClone(game.state.doubleMajor)});
  for(const row of (game.state.pokemonLog||[]).slice(0,(game.state.pokemonLog||[]).length-(prior.pokemonLog||[]).length)){
    changes.changes.push({field:'pokemonLog',id:row.id,after:structuredClone(row)});
  }
  if(!prior.pokemonLog&&game.state.pokemonLog)changes.absent.push('pokemonLog');
  return {visit:{...(v.dragonCalling?{dragonCalling:true}:{}),actionId:v.actionId,routeNumber:v.routeNumber,opportunityId:v.opportunityId},fields,changes};
}
function releaseRewards(game,decision,prior,ids,now){
  decision.flyRecovery=require('./perk-vulture').open(game,{id:decision.id,playerId:decision.playerId,backupSaveOwnerId:decision.playerId},ids,now);
  require('./class-cold-storage').attach(game,decision,prior.pokemonRecords.filter(p=>ids.includes(p.id)),now);
}
function restore(game,d){
  if(d.coldStorageAwards?.length){
    const storage=require('./class-cold-storage'),reason=storage.sourceReason(game,d);
    if(reason)throw Error(reason);
    game={...game,state:{...game.state}};
    storage.reverseSource(game,d);
  }
  game=require('./perk-vulture').withoutOffer(game,d.flyRecovery);
  const p=d.dragonCallingPatch||d.flyPatch,{s,series}=context(game,p.visit),current=frame(game,p.visit);
  for(const row of p.changes.changes.filter(c=>c.field==='pokemonRecords'&&!c.before&&c.after)){
    if([s.teambuilder,s.battleTeams?.[s.series+':G'+s.gym],game.serverLockedTeams?.[s.series+':G'+s.gym]].some(slots=>roster.selectionReferencesPokemon(slots,row.id)))throw Error('Remove the acquired Pokémon from team selections before undoing the Route visit.');
  }
  if(Object.entries(p.fields).some(([k,c])=>!equal(current[k],c.after))||inverse.reason(s,p.changes))throw Error('Undo later changes to this Route visit, its releases, or its acquired Pokémon first.');
  let restored=inverse.reverse(s,p.changes);
  if(d.flyLuckyUse)restored=lucky.restoreWheel(restored,d.flyLuckyUse);
  const changes=p.fields;
  const old=(key,fallback)=>changes[key]?structuredClone(changes[key].before):fallback;
  const routes=series.routes.map(r=>r.routeNumber===p.visit.routeNumber&&changes.route?{...old('route',r),residents:r.residents}:r);
  const phase=s.v2.actionPhaseBySeriesId[s.series];
  restored.v2={...s.v2,routeEncounterBySeriesId:{...s.v2.routeEncounterBySeriesId,[s.series]:{...series,routes,
    revision:old('revision',series.revision),counters:old('counters',series.counters)}},actionPhaseBySeriesId:{...s.v2.actionPhaseBySeriesId,[s.series]:{...phase,
    actions:phase.actions.map(a=>a.actionId===p.visit.actionId?old('action',a):a)}}};
  for(const [field,key] of [['interactionEvents','events'],['liveTable','liveTable']])if(changes[key]){
    if(changes[key].before===undefined)delete restored[field];else restored[field]=structuredClone(changes[key].before);
  }
  const field=visitField(p.visit),visits={...game[field]};
  if(changes.visit?.before)visits[p.visit.opportunityId]=structuredClone(changes.visit.before);else delete visits[p.visit.opportunityId];
  return {...game,state:restored,[field]:visits};
}
function residentPool(game,v){
  const {s,series,route,op}=context(game,v);
  const ownedPokemon=require('./random-acquisition-pool').owned(s,v.playerId);
  return engine.getEligibleRouteResidents(series,{routeId:route.routeId,opportunityId:op.opportunityId,playerId:v.playerId,ownedPokemon})
    .filter(r=>Number(r.encounterWeight??1)>0);
}
const option=r=>({id:r.residentId,name:r.displayName,tier:r.battleTier?.label||r.battleTier?.id});
function discover(game,v){
  const {series,route}=context(game,v);
  const ids=v.options.map(r=>r.id).filter(id=>route.residents.some(r=>r.residentId===id&&r.permanent!==false));
  route.publicDiscoveryResidentIds=[...new Set([...(route.publicDiscoveryResidentIds||[]),...ids])].sort();
  series.revision++;
}
function lose(game,v,pick,now){
  const {s,series,route,action,op}=context(game,v);
  const lost=require('./infestation-route').lose(s,series,route,op,pick,now);
  s.v2.routeEncounterBySeriesId[s.series]=lost.state;
  action.resultId=lost.result.resultId;action.causalChain.resultId=action.resultId;
  action.status=action.settlementStatus='settled';v.status='lost';v.options=[];
  require('./perk-route-cartographer').reveal(game,s,lost.state.routes.find(r=>r.routeId===route.routeId),lost.result);
}
function reveal(game,v,now){
  const {s,route}=context(game,v);
  let pool=residentPool(game,v);
  delete v.luckyEligible;
  const payer=v.takeover?.originalPlayerId||v.playerId;
  const ordinal=actions(s).filter(a=>a.playerId===payer&&Number(a.gym)===v.gym&&a.type==='route-exploration'&&!a.routePassParentId).length;
  const key=JSON.stringify([s.series,v.gym,v.playerId,route.routeId,ordinal,v.rerolled,...(v.takeover?[payer]:[])]);
  const signature=JSON.stringify([pool.map(r=>[r.residentId,r.encounterWeight??1]),hazards.active(s,v.playerId).map(h=>h.id)]);
  const replay=(game.flyReplay||={})[key];
  if(replay&&replay.signature!==signature)throw Error('Restore the original Fly pool before replaying this reveal.');
  const seed=replay?.seed||randomUUID();
  game.flyReplay[key]??={signature,seed};
  v.replayKey=key;
  v.options=[];
  for(let i=0;i<4&&(pool.length||hazards.active(s,v.playerId).length);i++){
    const pick=hazards.draw(s,v.playerId,pool,seed+':'+i);
    if(pick.kind==='infestation')return lose(game,v,pick,now);
    v.options.push(option(pool.find(r=>r.residentId===pick.id)));
    pool=pool.filter(r=>r.residentId!==pick.id);
    if(!pool.length)break;
  }
  discover(game,v);
  if(pool.length&&lucky.availableForPlayer(s,v.playerId))v.luckyEligible=true;
}
// The third release still rerolls the full offer. Lucky Break compares one
// resident from either reveal and uses neither a release nor a second Action.
function compare(game,v,c,id,now){
  const s=game.state,comparison=v.luckyComparison;
  const candidates=residentPool(game,v).filter(r=>!v.options.some(o=>o.id===r.residentId));
  if(c.command==='fly-lucky'){
    const index=v.options.findIndex(o=>o.id===c.residentId);
    if(index<0||comparison||!v.luckyEligible||!lucky.availableForPlayer(s,c.playerId))
      throw Error('Lucky Break needs an available Fly option and an unused charge.');
    if(!candidates.length)throw Error('No additional resident is available. Lucky Break remains unused.');
    const replay=game.flyReplay?.[v.replayKey];
    if(!replay)throw Error('Restore the saved Fly reveal before using Lucky Break.');
    const pick=replay.luckyDraw??=hazards.draw(s,c.playerId,candidates,replay.seed+':lucky');
    const use={id,playerId:c.playerId};
    s.luckyBreakWheelUses=lucky.spendWheel(s,use).luckyBreakWheelUses;
    delete v.luckyEligible;
    if(pick.kind==='infestation'){
      if(!hazards.active(s,c.playerId).some(h=>h.id===pick.id))throw Error('Restore the original Infestation first.');
      lose(game,v,pick,now);
    }else{
      const resident=candidates.find(r=>r.residentId===pick.id);
      if(!resident)throw Error('Restore the original Fly pool before replaying Lucky Break.');
      v.luckyComparison={index,reroll:option(resident)};
    }
    return use;
  }
  if(!comparison)throw Error('Choose a pending Lucky Break comparison.');
  const {index,reroll}=comparison;
  if(c.residentId===reroll.id){
    const resident=candidates.find(r=>r.residentId===reroll.id);
    if(!resident)throw Error('The Fly replacement is no longer eligible.');
    v.options[index]=option(resident);
    discover(game,v);
  }else if(c.residentId!==v.options[index]?.id)throw Error('Choose the original Fly option or its reroll.');
  delete v.luckyComparison;
}
function start(game,command,outcome,decision,now,copy){
  const s=game.state;
  if(!flySource(game,command.playerId,null,copy))throw Error('Fly requires an active Birdkeeper.');
  const v={...outcome,...(copy&&!copy.roleDeclarationId?{copied:true}:{}),series:s.series,gym:Number(s.gym),playerId:command.playerId,status:'choosing',rerolled:false};
  const before=structuredClone(frame(game,v)),prior=inverse.copy(s);
  release(game,v.playerId,command.flyMaterialIds,2,decision.id,now);
  (game.flyVisits||={})[v.opportunityId]=v;
  reveal(game,v,now);
  if(copy?.roleDeclarationId)decision.flyRole=copy;
  else if(copy)decision.quickChange=copy; // Includes delayed starts after Rescue Shelter passes.
  decision.flyPatch=patch(game,v,before,prior);
  releaseRewards(game,decision,prior,command.flyMaterialIds,now);
  const log=s.log.find(e=>e.id===decision.id);
  if(log)log.item='Fly on Route '+v.routeNumber+(v.status==='lost'?' · Infestation took the encounter':' · Released two Flying Pokémon');
  if(v.status==='lost'){
    Object.assign(outcome,{resultId:context(game,v).action.resultId,flyFinished:true,flyMessage:'Infestation took the Fly encounter.'});
    const child=actions(s).find(a=>a.routePassParentId===v.actionId&&a.settlementStatus!=='settled');
    if(child)Object.assign(outcome,{nextActionId:child.actionId,nextOpportunityId:child.opportunityId});
  }
}
// The first Shelter decision is already a commitment. Only its own continuation
// and the optional reroll on that same visit may use this spent Role.
function commit(game,next,id,decision){
  require('./class-actor-roles').commit(game,next,id,ability,decision);
  if(!decision.actorPatch)return;
  const role={roleDeclarationId:decision.actorPatch.after.current.declarationId};
  if(decision.continuation)decision.continuation.flyCopy=role;
  else decision.flyRole=role;
}
module.exports={takeoverOffer,takeControl,takeoverReason,commit,options,start,restore,visit,checkMaterials,offerShelter,frame,patch,context};
function claim(game,v,ids,now,bonuses){
  if(!Array.isArray(ids)||ids.length>2||new Set(ids).size!==ids.length||ids.some(id=>!v.options.some(o=>o.id===id)))throw Error('Choose up to two different revealed residents.');
  const {s,op,action}=context(game,v);
  const owner=s.players.find(p=>p.id===v.playerId);
  if(!ids.length){op.status='consumed';action.status=action.settlementStatus='settled';}
  const acquired=[];
  // Duplicate preferences filter the draw (including Actor's own reroll).
  // They cannot veto a saved pick when control changes after the reveal.
  const ownedPokemon=v.takeover?[]:require('./random-acquisition-pool').owned(s,v.playerId);
  for(const [index,residentId] of ids.entries()){
    let series=population(s),opportunityId=v.opportunityId;
    if(index){
      const opened=engine.createRouteEncounterOpportunity(series,{routeNumber:v.routeNumber,playerId:v.playerId,kind:'fly-choice',source:{kind:'fly',actionId:v.actionId}});
      series=opened.state;opportunityId=opened.opportunity.opportunityId;
      // Reuse this visit's injected and temporary residents on the second pick.
      const second=series.routes.find(r=>r.routeNumber===v.routeNumber).pendingEncounterOpportunities.find(o=>o.opportunityId===opportunityId);
      second.temporaryResidents=structuredClone(op.temporaryResidents||[]);
    }
    const rolled=engine.drawRouteEncounter(series,{opportunityId,residentId,ownedPokemon});
    s.v2.routeEncounterBySeriesId[s.series]=rolled.state;
    action.resultId=action.causalChain.resultId=rolled.result.resultId;
    action.settlementStatus='pending-acquisition';
    const fixedId='fly-'+require('node:crypto').createHash('sha256').update(JSON.stringify([v.replayKey,residentId])).digest('hex');
    const result=require('./route-acquisition-command').apply(s,rolled.state,owner,{actionId:v.actionId},now,game,[],fixedId,undefined,bonuses);
    acquired.push(result.pokemonRecordId);
    const settled=rolled.state.routes.find(r=>r.routeNumber===v.routeNumber).encounterResults.find(r=>r.resultId===result.resultId);
    delete settled.webHarvest;
  }
  v.status='completed';v.acquired=acquired;
}
function execute(game,userId,c,now,materialIndex=0){
  const fail=(status,error)=>({ok:false,status,error});
  if(!userId||!require('./room-authority').controlledTrainerIds(game,userId).includes(c.playerId))return fail(403,'Only the Birdkeeper may choose Fly.');
  const reroll=c.command==='fly-reroll',comparing=['fly-lucky','fly-keep'].includes(c.command);
  const field=comparing?'residentId':reroll?'materialId':'residentIds';
  if(comparing&&(typeof c.residentId!=='string'||!c.residentId||c.residentId.length>200))return fail(400,'Choose one Fly option.');
  if(Object.keys(c).some(k=>!['command','playerId','opportunityId','requestId','expectedVersion','clientId',field].includes(k))||
    ![c.opportunityId,c.requestId].every(id=>typeof id==='string'&&id.length&&id.length<=200))return fail(400,'Invalid Fly choice.');
  const fingerprint=JSON.stringify([c.command,c.playerId,c.opportunityId,c[field]]);
  const receipt=game.routeActionReceipts?.find(r=>r.id===c.requestId&&r.userId===userId);
  if(receipt)return receipt.fingerprint===fingerprint?{ok:true,duplicate:true,game,outcome:receipt.outcome}:fail(409,'This request already belongs to another choice.');
  const current=visit(game,c.opportunityId),s=game.state;
  if(c.expectedVersion!==game.version||!current||current.status!=='choosing'||current.playerId!==c.playerId||
     s.series!==current.series||Number(s.gym)!==current.gym||timing.phaseFor(s)!=='action'||timing.blockingActivity(s))return fail(409,'Refresh the current Fly visit.');
  if(current.luckyComparison&&c.command!=='fly-keep')return fail(409,'Finish the Lucky Break comparison first.');
  const next=structuredClone(game),v=visit(next,c.opportunityId),id=randomUUID();
  try{
    const before=frame(game,v);
    // Keep the Action on its payer. Only the encounter and acquisition belong to Actor.
    if(v.takeover)context(next,v).op.playerId=v.playerId;
    let flyLuckyUse,bonusOffer;
    if(comparing)flyLuckyUse=compare(next,v,c,id,now);
    else if(reroll){
      if(v.rerolled||!flySource(game,c.playerId,c.opportunityId))throw Error('The Fly reroll is unavailable.');
      const pending=offerShelter(game,userId,c,fingerprint,now,materialIndex);
      if(pending)return pending;
      release(next,c.playerId,[c.materialId],1,id,now);v.rerolled=true;reveal(next,v,now);
    }else{
      // Both retained residents count for duplicate exclusions on the first draw.
      const bonuses=require('./perk-lucky-break').availableForPlayer(next.state,v.playerId)?{queue:[]}:undefined;
      claim(next,v,c.residentIds,now,bonuses);
      if(bonuses?.queue.length)bonusOffer=require('./class-bonus-roll').start(next,bonuses.queue,now,[]);
    }
    const decision={id,type:'undoRouteFly',status:'available',series:s.series,gym:s.gym,phaseState:structuredClone(s.phaseState),
      playerId:c.playerId,opportunityId:c.opportunityId,flyPatch:patch(next,v,before,s)};
    if(flyLuckyUse)decision.flyLuckyUse=flyLuckyUse;
    if(reroll)releaseRewards(next,decision,s,[c.materialId],now);
    next.undoFoundation.decisions.push(decision);
    const names=(v.acquired||[]).map(key=>next.state.pokemonRecords.find(p=>p.id===key).name);
    next.state.log=[{id,playerId:c.playerId,action:'pokemon',category:'pokemon',type:c.command,item:comparing?
      (v.status==='lost'?'Lucky Break · Infestation took the Fly encounter':flyLuckyUse?'Lucky Break · Compared one Fly option.':'Lucky Break · Kept one Fly option.'):reroll?
      (v.status==='lost'?'Fly reroll: Infestation took the encounter':'Fly: released one Pokémon and rerolled the options'):
      (names.length?'Fly: obtained '+names.join(' and '):'Fly: finished without taking a Pokémon'),series:s.series,gym:s.gym,phase:'action',timestamp:now,undoable:true},...(s.log||[])];
    if(!comparing)require('./acquisition-history').record(game,next,'fly',decision,v.acquired);
    if(bonusOffer)require('./class-bonus-choice').attach(next,decision,bonusOffer,now);
    const outcome={routeNumber:v.routeNumber,actionId:v.actionId,opportunityId:v.opportunityId,resultId:context(next,v).action.resultId||'',flyFinished:v.status!=='choosing'};
    if(outcome.flyFinished){
      outcome.flyMessage=v.status==='lost'?'Infestation took the Fly encounter.':names.length?'Fly added '+names.join(' and ')+' to your roster.':'Fly finished without an acquisition.';
      const child=actions(next.state).find(a=>a.routePassParentId===v.actionId&&a.settlementStatus!=='settled');
      if(child)Object.assign(outcome,{nextActionId:child.actionId,nextOpportunityId:child.opportunityId});
    }
    (next.routeActionReceipts||=[]).push({id:c.requestId,userId,fingerprint,outcome});
    next.updatedAt=now;next.version++;return {ok:true,game:next,outcome};
  }catch(error){return fail(409,error.message);}
}
module.exports.execute=execute;
