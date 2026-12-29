'use strict';
const effects=require('./token-control-effects');
const roster=require('./team-rule-context');
const defense=require('./universal-defense');
const type='dragons-presence';
const ability='dragon-tamer.'+type;
const title="Dragon's Presence";
const declarations=require('./perk-referee-declaration');
const payday=require('./payday-costs');
const rival=require('./class-rival-infamy');
const timing=require('./provisional-declaration-runtime');
const {activeRosterRecords}=require('./token-declaration-legality');
const isRoot=e=>e?.sourceType==='class-activation'&&e.payload?.classAbility===type;
const uses=g=>(g.undoFoundation?.decisions||[]).filter(d=>d.type==='undoDragonsPresence'&&d.status!=='undone');
function candidates(game,playerId,pokemon,now){
  const s=game.state;
  if(!pokemon||pokemon.trainerId===playerId||pokemon.rental||s.pokemonRecords.filter(p=>p.id===pokemon.id).length!==1)return [];
  const statuses=roster.pokemonStatuses(s,pokemon.id,effects,require('./server-team-rules').ruleOptions(s));
  if(statuses.some(r=>r.payload?.negateBuffs))return [];
  return applications(s,pokemon,now).filter(b=>!require('./class-school-of-fish-privacy').hidden(b,game,new Set([playerId]))&&
    !statuses.some(r=>r.type===type&&r.payload?.buffId===b.id));
}
function label(b){
  return b.label||b.abilityName||b.moveNames?.join(', ')||
    (b.type==='levelBonus'?'+'+b.amount+' Levels':b.type==='evCapBonus'?'EV Cap +'+b.amount:b.sourceName||b.type);
}
function view(game,playerId,now=new Date().toISOString(),copySource){
  const s=game.state;
  if(!s||!(copySource||require('./class-ability-source').forAbility(s,playerId,ability))?.record||
     !require('./class-venom-seal').windowOpen(s)||timing.blockingActivity(s)||
     uses(game).some(d=>[d.playerId,d.takeover?.playerId].includes(playerId)&&d.series===s.series&&Number(d.gym)===Number(s.gym)))return;
  const rivals=[];
  for(const p of s.players){
    if(p.id===playerId)continue;
    const records=[];
    for(const pokemon of activeRosterRecords(s,p.id)){
      const buffs=candidates(game,playerId,pokemon,now).map(b=>({id:b.id,label:label(b),source:b.sourceName||''}));
      if(buffs.length)records.push({id:pokemon.id,name:pokemon.currentSpecies||pokemon.name,buffs});
    }
    if(records.length)rivals.push({id:p.id,name:p.name,records,
      fee:payday.quote(s,{payerId:playerId,affectedPlayerId:p.id}).reduce((sum,r)=>sum+r.amount,0)});
  }
  if(!rivals.length)return;
  const dirtyTricks=!copySource&&rivals.reduce((n,r)=>n+r.records.length,0)>1&&!!rival.payment(s,playerId,'dirty-tricks',2);
  return {playerId,rivals,...(dirtyTricks?{dirtyTricks:true}:{})};
}
function declaration(game,id){
  return uses(game).find(d=>d.activityId===id);
}
function select(game,playerId,offer,picks,now){
  return picks.map(({targetPlayerId,pokemonId,buffId})=>{
    const mon=offer?.rivals.find(r=>r.id===targetPlayerId)?.records.find(p=>p.id===pokemonId);
    if(!mon?.buffs.some(b=>b.id===buffId))throw Error('Choose an available public buff during Team Building.');
    const pokemon=activeRosterRecords(game.state,targetPlayerId).find(p=>p.id===pokemonId);
    const buff=candidates(game,playerId,pokemon,now).find(b=>b.id===buffId);
    return {targetPlayerId,pokemonId,buffId,buffType:buff.type};
  });
}
function describe(offer,targets){
  return targets.map(t=>{
    const mon=offer.rivals.find(r=>r.id===t.targetPlayerId).records.find(p=>p.id===t.pokemonId);
    return mon.name+' · '+mon.buffs.find(b=>b.id===t.buffId).label;
  }).join(' / ');
}
function selectionPayload(targets){
  const {buffId,buffType}=targets[0];
  const ids=targets.map(t=>t.pokemonId);
  return {classAbility:type,buffId,buffType,...(targets.length===2?{dirtyTricks:true,targetPokemonIds:ids,
    targetPlayerIds:targets.map(t=>t.targetPlayerId),selectedRosterInstanceIds:[...ids],secondBuffId:targets[1].buffId}:{})};
}
function takeoverOffer(game,id,actor,event){
  const original=verify(game,event);
  const state={...game.state,interactionEvents:game.state.interactionEvents.filter(e=>e.id!==event.id)};
  const offer=view({...game,state},id,undefined,actor);
  if(!offer)return;
  // A committed fee stays with the original user. Only newly owed costs transfer.
  const paid=game.paydayPaymentReceipts?.find(r=>r.id===original.paydayId&&r.status==='paid');
  const balance=Number(state.players.find(p=>p.id===id).balance||0),count=original.infamy?2:1;
  for(const r of offer.rivals)if(paid?.charges.some(c=>c.playerId===r.id))r.fee=0;
  const rivals=offer.rivals.filter(r=>!r.fee||r.fee<=balance);
  if(rivals.some(r=>r.records.length>=count||rivals.some(other=>other!==r&&r.fee+other.fee<=Math.max(balance,0))))
    return {rivals,count,balance};
}
function takeover(game,root,id,source,offer,picks,now,decision){
  if(!Array.isArray(picks)||picks.length!==offer.count||new Set(picks.map(p=>p?.pokemonId)).size!==offer.count||
    picks.some(p=>!p||Object.keys(p).some(k=>!['targetPlayerId','pokemonId','buffId'].includes(k))))
    throw Error('Choose one eligible public buff per distinct Pokémon.');
  const targets=select(game,id,offer,picks,now);
  const affectedPlayerIds=offer.rivals.filter(r=>r.fee&&targets.some(t=>t.targetPlayerId===r.id)).map(r=>r.id);
  if(affectedPlayerIds.length)decision.paydayId=payday.commit(game,{payerId:id,affectedPlayerIds,
    paymentId:decision.id,sourceEffectId:root.id},now).id;
  const first=targets[0],mon=activeRosterRecords(game.state,first.targetPlayerId).find(p=>p.id===first.pokemonId);
  Object.assign(source,first,targets.length===2?{targets}:{});
  root.targetPlayerId=first.targetPlayerId;
  Object.assign(root.payload,selectionPayload(targets),{targetPlayerId:first.targetPlayerId,
    targetPokemonId:mon.id,targetPokemonName:mon.name,speciesName:mon.name});
  root.message='Respond before '+title+' suppresses '+describe(offer,targets)+'.';
}
function execute(game,userId,c,now=new Date().toISOString(),copySource){
  const fail=(error,status=409)=>({ok:false,error,status});
  const {playerId,targetPlayerId,pokemonId,buffId,requestId}=c;
  if(!userId||!require('./room-authority').controlledTrainerIds(game,userId).includes(playerId))return fail('Only the declaring Trainer may choose.',403);
  if(![requestId,targetPlayerId,pokemonId,buffId].every(v=>typeof v==='string'&&v.length&&v.length<=500))
    return fail('Choose a rival, Pokémon and buff.',400);
  const pair=c.dirtyTricks===true,second=c.secondTarget;
  if(pair&&(![second?.targetPlayerId,second?.pokemonId,second?.buffId].every(v=>typeof v==='string'&&v.length&&v.length<=500)||
    second.pokemonId===pokemonId))return fail('Choose two different Pokémon and one buff on each.',400);
  const fingerprint=JSON.stringify([type,playerId,targetPlayerId,pokemonId,buffId,
    ...(pair?[second.targetPlayerId,second.pokemonId,second.buffId]:[])]);
  const prior=game.playerTeamReceipts?.find(r=>r.userId===userId&&r.requestId===requestId);
  if(prior)return prior.fingerprint===fingerprint?{ok:true,game,duplicate:true}:fail('Request already used.');
  if(c.expectedVersion!==game.version)return fail('Refresh before declaring.');
  try{
    const offer=view(game,playerId,now,copySource);
    if(pair&&!offer?.dirtyTricks)return fail('Dirty Tricks requires 2 Infamy and two eligible Pokémon.');
    const picks=pair?[c,second]:[c];
    const targets=select(game,playerId,offer,picks,now);
    const next=structuredClone(game),s=next.state,activityId=type+':'+require('node:crypto').randomUUID();
    const target=activeRosterRecords(s,targetPlayerId).find(p=>p.id===pokemonId);
    const owners=targets.map(t=>t.targetPlayerId);
    const infamy=pair?rival.payment(s,playerId,'dirty-tricks',2):null;
    if(pair&&!infamy)return fail('Dirty Tricks is no longer available.');
    if(infamy)rival.commit(s,infamy);
    const fee=payday.commit(next,{payerId:playerId,affectedPlayerIds:[...new Set(owners)],paymentId:activityId,sourceEffectId:activityId},now);
    const details=describe(offer,targets);
    declarations.publishInSourceWindow(next,{activityId,playerId},target,{title,tokenId:type,tokenName:title,
      logType:type,undoType:'undoDragonsPresence',sourceType:'class-activation',
      summary:title+' · '+details+(pair?' · Dirty Tricks · 2 Infamy':''),message:'Respond before '+title+' suppresses '+details+'.',
      payload:selectionPayload(targets)},now);
    const decision=next.undoFoundation.decisions.at(-1);
    Object.assign(decision,{targetPlayerId,pokemonId,buffId,buffType:targets[0].buffType,paydayId:fee?.id||'',...(pair?{targets,infamy}:{})});
    if(!copySource)require('./class-actor-roles').commit(game,next,playerId,ability,decision);
    (next.playerTeamReceipts||=[]).push({userId,requestId,fingerprint});
    next.updatedAt=now;next.version++;
    return {ok:true,game:next};
  }catch(e){return fail(e.message);}
}
function redirectBuffs(game,event,owner,id,now=new Date().toISOString()){
  const mon=activeRosterRecords(game.state,owner).find(p=>p.id===id);
  return candidates(game,event.actorPlayerId,mon,now);
}
function selection(game,id,responseId){
  return game.undoFoundation?.decisions?.find(d=>d.type==='undoDragonRedirect'&&d.rootId===id&&d.status!=='undone'&&(!responseId||d.responseId===responseId));
}
function verify(game,event){
  const origin=require('./referee-teleport').consumptionEventId(game,event);
  const original=declaration(game,origin),p=event.payload;
  const d=original?.takeover?{...original,...original.takeover}:original;
  if(!d||!isRoot(event)||p.tokenId!==type||d.playerId!==event.actorPlayerId||d.buffId!==p.buffId||d.buffType!==p.buffType)
    throw Error("Restore the original Dragon's Presence declaration.");
  if(Boolean(d.infamy)!==Boolean(p.dirtyTricks))throw Error('Restore the original Dirty Tricks payment.');
  // Only server response receipts may replace the declared targets.
  if(d.infamy&&(d.targets?.length!==2||d.targets[1].buffId!==p.secondBuffId))throw Error('Restore the two selected buffs.');
  const targets=(d.targets||[d]).map((t,slot)=>({...t,slot,playerId:d.playerId}));
  for(const response of event.responses||[]){
    let change=require('./class-rookie-response').confirmedReplacement(game,event,response);
    if(response.serverResolution?.kind==='smokescreen'&&response.resolutionStatus==='resolved'){
      const receipt=game.refereeResponseResolutionReceipts?.[response.serverResolution.requestId];
      const patch=receipt?.resolution?.smokescreenResult?.targetPatch;
      if(!patch)continue;
      if(d.infamy||receipt.identity!==JSON.stringify([event.id,response.promptStepId,response.playerId])||
        response.playerId!==targets[0].targetPlayerId)throw Error('The redirected target changed.');
      change={originalId:targets[0].pokemonId,replacementId:patch.targetPokemonId,targetPlayerId:patch.targetPlayerId};
    }
    if(!change)continue;
    const slot=targets.findIndex(t=>t.pokemonId===change.originalId);
    if(slot<0||!change.targetPlayerId||change.targetPlayerId===d.playerId)throw Error('Restore the original redirect.');
    const chosen=selection(game,event.id,response.id);
    if(chosen&&(chosen.pokemonId!==change.replacementId||chosen.targetPlayerId!==change.targetPlayerId||
       chosen.playerId!==d.playerId))throw Error('Restore the redirected buff choice.');
    targets[slot]={slot,playerId:d.playerId,responseId:response.id,pokemonId:change.replacementId,
      targetPlayerId:change.targetPlayerId,buffId:chosen?.buffId,buffType:chosen?.buffType};
  }
  if(p.targetPokemonId!==targets[0].pokemonId||p.targetPlayerId!==targets[0].targetPlayerId)
    throw Error('The original target changed.');
  if(!d.infamy)return {...d,...targets[0]};
  if(p.targetPokemonIds?.length!==2||p.targetPlayerIds?.length!==2||targets.some((t,i)=>t.pokemonId!==p.targetPokemonIds[i]||
    t.pokemonId!==p.selectedRosterInstanceIds?.[i]||t.targetPlayerId!==p.targetPlayerIds[i]))
    throw Error('Restore both confirmed Pokémon and their owners.');
  return {...d,targets};
}
function pending(game,event,now){
  if(!isRoot(event)||event.status!=='open'||!event.responses?.some(r=>['smokescreen','rookie-interference','magician','dark-magician'].includes(r.serverResolution?.kind)))return;
  const source=verify(game,event);
  for(const dest of source.targets||[source]){
    if(!dest.responseId||dest.buffId)continue;
    const buffs=redirectBuffs(game,event,dest.targetPlayerId,dest.pokemonId,now);
    if(buffs.length)return {dest,buffs};
  }
}
function redirectView(game,controlled,now=new Date().toISOString()){
  const priority=require('./referee-priority');
  for(const e of game.state.interactionEvents||[]){
    if(e.status!=='open'||!isRoot(e)||!e.responses?.length||e.paydayRedirect)continue;
    const event=structuredClone(e),step=priority.currentInteractionPromptStep(event);
    if(step.kind==='response'&&(step.response?.tokenDefinitionId==='smokescreen'||step.response?.tokenName==='Smokescreen')){
      if(!controlled.includes(step.actorPlayerId))continue;
      const owner=step.response.smokescreenWheelResultPlayerId;
      return {activityId:e.id,ids:activeRosterRecords(game.state,owner).filter(p=>redirectBuffs(game,e,owner,p.id,now).length).map(p=>p.id)};
    }
    if(step.kind!=='event'||!controlled.includes(e.actorPlayerId)||!priority.ensureInteractionPromptPriority(event,step,game.state).complete)continue;
    const offer=pending(game,e,now);
    if(offer)return {activityId:e.id,playerId:e.actorPlayerId,pokemonId:offer.dest.pokemonId,
      pokemonName:game.state.pokemonRecords.find(p=>p.id===offer.dest.pokemonId)?.name,
      buffs:offer.buffs.map(b=>({id:b.id,label:label(b),source:b.sourceName||''}))};
  }
}
function chooseRedirect(game,user,c,now=new Date().toISOString()){
  const fail=(error,status=409)=>({ok:false,error,status});
  const {playerId,activityId,pokemonId,buffId,requestId}=c;
  if(!user||!require('./room-authority').controlledTrainerIds(game,user).includes(playerId))return fail('Only the Dragon Tamer may choose.',403);
  if(typeof requestId!=='string'||!requestId.trim()||requestId.length>160)return fail('Missing request ID.',400);
  const fingerprint=JSON.stringify([c.command,playerId,activityId,pokemonId,buffId]);
  const old=game.playerTeamReceipts?.find(r=>r.userId===user&&r.requestId===requestId);
  if(old)return old.fingerprint===fingerprint?{ok:true,duplicate:true,game}:fail('Request already used.');
  if(c.expectedVersion!==game.version)return fail('Refresh before choosing.');
  const view=redirectView(game,[playerId],now);
  if(!view?.buffs||view.activityId!==activityId||view.pokemonId!==pokemonId||!view.buffs.some(b=>b.id===buffId))
    return fail('Choose an eligible public buff on the redirected Pokémon.');
  const event=game.state.interactionEvents.find(e=>e.id===activityId),{dest,buffs}=pending(game,event,now);
  const buff=buffs.find(b=>b.id===buffId);
  const next=structuredClone(game),s=next.state,id=require('node:crypto').randomUUID();
  next.undoFoundation.decisions.push({type:'undoDragonRedirect',id,rootId:activityId,responseId:dest.responseId,status:'available',
    playerId,pokemonId,targetPlayerId:dest.targetPlayerId,buffId,buffType:buff.type,series:s.series,gym:s.gym});
  s.log.unshift({id,playerId,playerIds:[playerId],type:'dragon-redirect',category:'classes',action:'class',phase:'battle',
    series:s.series,gym:s.gym,timestamp:now,undoable:true,item:title+' · '+view.pokemonName+' · '+label(buff)});
  (next.playerTeamReceipts||=[]).push({userId:user,requestId,fingerprint});
  next.updatedAt=now;next.version++;
  return {ok:true,game:next};
}
function reason(game,d){
  const event=game.state.interactionEvents?.find(e=>e.id===d.activityId);
  if(!require('./class-venom-seal').windowOpen(game.state)||event?.status!=='open'||event.responses?.length)
    return 'Undo responses and resolution before correcting the declaration.';
  if(d.infamy){
    const conflict=rival.reason(game.state,[d.infamy]);
    if(conflict)return conflict;
  }
  return d.paydayId?payday.undoReason(game,d.paydayId):'';
}
function reverse(game,d){
  declarations.remove(game,d.activityId);
  if(d.infamy)rival.restore(game.state,[d.infamy]);
  if(d.paydayId){
    const reversed=payday.reverse(game,d.paydayId);
    game.state=reversed.state;
    game.paydayPaymentReceipts=reversed.paydayPaymentReceipts;
  }
}

// Only persisted applications with an unambiguous identity can be selected.
// Do not derive private grants from a rival's draft or its submitted moves.
function applications(state,pokemon,now){
  const entries=pokemon.effectBuffs||[];
  return entries.filter(b=>b.id&&entries.filter(other=>other.id===b.id).length===1&&
    b.type!=='badgeReduction'&&(b.amount==null||Number(b.amount)>0)&&
    roster.grantIsActive(state,b,Date.parse(now)));
}

// Run inside the source transaction after the Referee has settled responses.
// The caller supplies the exact original selection and owns the inverse.
function resolve(state,source,now,choices={},refereeHandled=false){
  const {id,playerId,targetPlayerId,pokemonId,buffId,buffType}=source;
  const noEffect=reason=>({result:'noEffect',reason,statusIds:[]});
  const pokemon=activeRosterRecords(state,targetPlayerId).find(p=>p.id===pokemonId);
  if(!id||!pokemon||pokemon.rental||state.pokemonRecords.filter(p=>p.id===pokemonId).length!==1||
     playerId===targetPlayerId||!state.players.some(p=>p.id===playerId)||!state.players.some(p=>p.id===targetPlayerId))
    return noEffect('The original opposing Pokémon is unavailable.');
  const options={...require('./server-team-rules').ruleOptions(state),now};
  if(options.phase!=='battle'||!applications(state,pokemon,now).some(b=>b.id===buffId&&b.type===buffType))
    return noEffect('The original buff is unavailable.');
  const statuses=roster.pokemonStatuses(state,pokemonId,effects,options);
  if(statuses.some(s=>s.payload?.negateBuffs||s.type===type&&s.payload?.buffId===buffId))
    return noEffect('This buff is already suppressed.');
  if(effects.experimentalStability(state,pokemon)||effects.pokemonHasVeteranProtection(state,pokemon))
    return noEffect('The Pokémon is protected against Haze.');
  const protection=!refereeHandled&&defense.resolve(state,{options,choices,offerRosterPresence:true,
    effect:{effectType:type,altersBuffs:true,sourceEffectId:id,sourcePlayerId:playerId},
    threats:[{trainerId:targetPlayerId,pokemonId}]});
  if(protection.pending)return protection;
  if(protection&&!protection.remaining.length)return {...noEffect('Protection prevented the suppression.'),protection};
  const statusId=type+':'+id+(source.slot===1?':second':'');
  (state.lingeringStatuses||=[]).push({id:statusId,type,name:"Dragon's Presence",status:'active',sourceEffectId:id,
    actorPlayerId:playerId,targetPlayerId,targetPokemonId:pokemonId,series:state.series,gym:Number(state.gym),
    applicationScope:'selectedRosterInstances',affectedRosterInstanceIds:[pokemonId],createdAt:now,
    payload:{buffId,buffType,phaseScope:{series:state.series,gym:Number(state.gym),phase:'battle'}}});
  return {result:'resolved',statusIds:[statusId],reason:'One buff is suppressed for this Battle Phase.'};
}
function snapshotConflict(game,incoming){
  const rows=s=>(s?.lingeringStatuses||[]).filter(r=>r.type===type);
  return require('node:util').isDeepStrictEqual(rows(game.state),rows(incoming))
    ? '' : "Dragon's Presence requires a server resolution.";
}
module.exports={declaration,takeoverOffer,takeover,applications,resolve,snapshotConflict,isRoot,execute,verify,view,reason,reverse,
  redirectBuffs,redirectView,pending,chooseRedirect,selection};
