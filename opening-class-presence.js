'use strict';
const equal=require('node:util').isDeepStrictEqual;
const timing=require('./provisional-declaration-runtime');
const key=s=>`${s.series}:G${Number(s.gym)}`;
function modifiers(state){return (state.modifierInstances||[]).filter(m=>['identity-crisis','classless-gym'].includes(m.modifierId)&&m.status==='active'&&!m.suppressed&&m.gymKey===key(state));}
function plan(game,now,stopId,beforeOpeningEvents=false){
  const original=game.state;
  if(game.openingClassPresenceCommitted===commitKey(original))return {state:original};
  // Only opening Classless suppression is deferred for this award/protection window.
  let state={...original,modifierInstances:(original.modifierInstances||[]).map(m=>m.modifierId==='classless-gym'&&m.gymKey===key(original)?{...m,suppressed:true}:m)};
  state=require('./class-ace-presence').beginGym(state,state,now,{beforeOpeningEvents});
  if(original.lingeringStatuses?.some(row=>row.type==='victory-road-guardian-angel'))state.lingeringStatuses=structuredClone(original.lingeringStatuses);
  const exemptions={...original.openingClassPresenceExemptions};
  for(const modifier of modifiers(original)){
    if(modifier.id===stopId)return {state,modifier};
    const ids=original.players.filter(p=>modifier.modifierId!=='identity-crisis'||!require('./class-lock').reason(original,p)).map(p=>p.id);
    const defense=require('./universal-defense').resolve(state,{
      effect:{effectType:modifier.modifierId,sourceEffectId:modifier.id},threats:ids.map(trainerId=>({trainerId})),
      choices:{guardian:game.openingClassGuardianChoices?.[modifier.id]},options:{now}
    });
    if(defense.pending)return {state,modifier,kind:'guardian',pending:defense.pending};
    const remaining=defense.remaining.map(row=>row.trainerId);
    try{exemptions[modifier.id]=ids.filter(id=>!remaining.includes(id)).concat(require('./class-presence-choice').protectPlayers(state,remaining,game.openingClassPresenceChoices?.[modifier.id]||{}));}
    catch(error){if(!error.presencePending)throw error;return {state,modifier,kind:'presence',pending:error.presencePending};}
  }
  return {state:{...state,modifierInstances:original.modifierInstances,openingClassPresenceExemptions:exemptions}};
}
function open(game,result,now,beforeOpeningEvents=false){
  const id='opening-class-presence:'+result.modifier.id;
  const event={id,sourceType:'opening-class-presence',actorPlayerId:result.pending.playerId,status:'open',series:game.state.series,gym:game.state.gym,title:result.modifier.modifierId==='identity-crisis'?'Identity Crisis':'Classless Gym',
    payload:{modifierId:result.modifier.id,[result.kind+'Pending']:result.pending,responsesAllowed:false,beforeOpeningEvents},updatedAt:now,
    responses:[],transactions:[],promptPriority:{},promptResolutions:{}};
  game.state={...game.state,interactionEvents:[...(game.state.interactionEvents||[]).filter(e=>e.id!==id),event],liveTable:{...game.state.liveTable,currentPendingEventId:id}};
}
function beforeEvents(game,now){
  if(game.openingEventPresenceGymKey===key(game.state))return false;
  const result=plan(game,now,undefined,true);
  if(result.pending){open(game,result,now,true);return true;}
  game.state=result.state;
  game.openingClassPresenceCommitted=commitKey(game.state);
  game.openingEventPresenceGymKey=key(game.state);
  return false;
}
function preflight(game,incoming,now){
  if(!game.state||!incoming||timing.phaseFor(game.state)!=='start'||timing.phaseFor(incoming)==='start'||!modifiers(game.state).length)return false;
  if(game.classWindowLedger?.status!=='complete'||game.classWindowLedger.gymKey!==key(game.state))return false;
  const result=plan(game,now);if(!result.pending)return false;open(game,result,now);return true;
}
function choiceState(game,event){
  const result=plan(game,event.updatedAt,event.payload.modifierId,event.payload.beforeOpeningEvents);
  if(!result.modifier||result.modifier.id!==event.payload.modifierId||result.pending)throw Error('Finish earlier opening protection choices first.');
  return result.state;
}
function resume(game,event,input,now,kind='presence'){
  if(timing.phaseFor(game.state)!=='start'||!modifiers(game.state).some(m=>m.id===event.payload.modifierId))return {ok:false,status:409,error:'This opening Modifier is no longer pending.'};
  const answers=kind==='guardian'?'openingClassGuardianChoices':'openingClassPresenceChoices';
  const next={...game,state:{...game.state},[answers]:structuredClone(game[answers]||{})};
  (next[answers][event.payload.modifierId]||={})[input.playerId]=event.payload[kind+'Choices'][input.playerId];
  next.state.interactionEvents=next.state.interactionEvents.map(e=>e.id===event.id?{responses:[],transactions:[],promptPriority:{},promptResolutions:{},...e,status:'resolved',payload:{...e.payload,presencePending:undefined,guardianPending:undefined},resolvedAt:now}:e);
  next.state.liveTable={...next.state.liveTable,currentPendingEventId:''};
  let restoredFields,restoredActivity,committedLogIds;
  try{
    const early=Boolean(event.payload.beforeOpeningEvents);
    const result=plan(next,now,undefined,early);
    if(result.pending)open(next,result,now,early);
    else {
      const targets=modifiers(result.state).filter(m=>m.modifierId==='classless-gym').map(m=>({modifierId:m.id,playerIds:result.state.openingClassPresenceExemptions?.[m.id]||[]}));
      const resumable=targets.some(t=>require('./modifier-classless').deferred(result.state,t.modifierId).some(s=>t.playerIds.includes(s.targetPlayerId)));
      if(resumable||early){
        const ids=targets.flatMap(t=>require('./modifier-classless').deferred(result.state,t.modifierId).filter(s=>t.playerIds.includes(s.targetPlayerId)).map(s=>s.id));
        restoredActivity={ids,before:structuredClone((game.activity||[]).filter(e=>ids.includes(e.id)))};
        const keys=['players','classStateByPlayerId','doubleMajor','classChangeRecords','classAcquisitions','interactionEvents','liveTable','pokemonRecords','moneyLedger','rosterAcquisitions','openingClassPresenceExemptions'];
        restoredFields=keys.map(key=>({key,existed:Object.hasOwn(game.state,key),before:structuredClone(game.state[key])}));
        next.state={...result.state};for(const key of keys)if(next.state[key]!==undefined)next.state[key]=structuredClone(next.state[key]);
        // Retain earned-Presence evidence, including after a corrected choice is replayed.
        const oldLogIds=new Set((game.state.log||[]).map(row=>row.id));
        const addedCount=(result.state.log||[]).length-(game.state.log||[]).length;
        next.state.log=(result.state.log||[]).map((row,index)=>index<addedCount&&oldLogIds.has(row.id)?{...row,id:row.id+':'+require('node:crypto').randomUUID()}:row);
        next.openingClassPresenceCommitted=commitKey(next.state);
        if(early)next.openingEventPresenceGymKey=key(next.state);
        for(const target of targets)require('./modifier-classless').resume(next,{},now,target);
        committedLogIds=(next.state.log||[]).filter(row=>!oldLogIds.has(row.id)).map(row=>row.id);
      }
    }
  }catch(error){return {ok:false,status:409,error:error.message};}
  const id='opening-presence-choice:'+require('node:crypto').randomUUID();
  const decision={id,type:'undoOpeningClassPresence',playerId:input.playerId,status:'available',series:game.state.series,gym:game.state.gym,
    beforeGuardianChoices:structuredClone(game.openingClassGuardianChoices),
    guardianUses:(next.state.lingeringStatuses||[]).filter(p=>p.type==='victory-road-guardian-angel'&&!equal(p,game.state.lingeringStatuses?.find(old=>old.id===p.id))).map(after=>({after:structuredClone(after),before:structuredClone(game.state.lingeringStatuses.find(p=>p.id===after.id))})),
    restoredFields,restoredActivity,committedLogIds,afterPresenceContext:presenceContext(next.state),beforeEventPresenceGymKey:game.openingEventPresenceGymKey,afterOpeningProgress:openingProgress(next),beforeCommitted:game.openingClassPresenceCommitted,beforeChoices:structuredClone(game.openingClassPresenceChoices),beforeEvents:structuredClone((game.state.interactionEvents||[]).filter(e=>e.sourceType==='opening-class-presence')),beforePending:game.state.liveTable?.currentPendingEventId,afterStamp:stamp(next)};
  next.undoFoundation={...(game.undoFoundation||{requests:[],receipts:[]}),decisions:[...(game.undoFoundation?.decisions||[]),decision]};
  next.state.log=[{id,playerId:input.playerId,action:'class',category:'classes',type:'opening-presence-choice',item:(kind==='guardian'?(input.pokemonIds.length?'Used Guardian Angel against ':'Saved Guardian Angel against '):input.protect?'Used Presence against ':'Saved Presence against ')+event.title,series:game.state.series,gym:game.state.gym,timestamp:now,undoable:true},...(next.state.log||[])];
  next.version=game.version+1;next.updatedAt=now;return {ok:true,game:next};
}
function prepare(game,now){
  if(!modifiers(game.state).length)return game;
  const result=plan(game,now);if(result.pending)throw Error('Finish opening Class Presence choices before beginning the Gym.');
  return {...game,state:result.state};
}
function snapshotConflict(game,incoming){return equal(game.state?.openingClassPresenceExemptions,incoming.openingClassPresenceExemptions)?'':'Opening Class protection requires server commands.';}
function commitKey(state){return JSON.stringify([key(state),modifiers(state).map(m=>m.id)]);}
function stamp(game){return require('./class-window-undo').stamp(game)+JSON.stringify(game.openingClassPresenceChoices||{});}
function legacyStamp(game){
  // Older decisions predate the server's addition of empty interaction metadata.
  // Strip only empty defaults on this source; real responses/transactions still block undo.
  const interactionEvents=(game.state.interactionEvents||[]).map(event=>{
    if(event.sourceType!=='opening-class-presence')return event;
    const copy={...event};
    for(const field of ['responses','transactions','promptPriority','promptResolutions'])
      if(copy[field]&&typeof copy[field]==='object'&&!Object.keys(copy[field]).length)delete copy[field];
    return copy;
  });
  return stamp({...game,state:{...game.state,interactionEvents}});
}
function presenceContext(state){return JSON.stringify([state.doubleMajor,state.openingClassPresenceExemptions,(state.modifierInstances||[]).filter(m=>['double-major','classless-gym','identity-crisis'].includes(m.modifierId))]);}
function openingProgress(game){return require('node:crypto').createHash('sha256').update(JSON.stringify([game.openingEventPresenceGymKey,game.openingFlowLedger,game.gymEventEngine])).digest('hex');}
function reason(game,d){
  const history=d.restoredFields?.find(c=>c.key==='rosterAcquisitions');
  if(history){const blocked=require('./acquisition-history').choiceRemovalReason(game,history.before,game.state.rosterAcquisitions);if(blocked)return blocked;}
  if(d.guardianUses?.some(c=>!equal(c.after,game.state.lingeringStatuses?.find(p=>p.id===c.after.id))))return 'Reverse later Guardian Angel changes first.';
  if(d.restoredFields&&game.state.doubleMajor&&!d.restoredFields.some(row=>row.key==='doubleMajor'))return 'This older opening choice lacks secondary Class rollback evidence; recover it before correction.';
  if(d.afterOpeningProgress&&openingProgress(game)!==d.afterOpeningProgress)return 'Opening Events have advanced; opening protection cannot reverse their progress.';
  return timing.phaseFor(game.state)==='start'&&(stamp(game)===d.afterStamp||legacyStamp(game)===d.afterStamp)&&(!d.afterPresenceContext||presenceContext(game.state)===d.afterPresenceContext)?'':'Opening protection cannot reverse Gym entry or later gameplay; undo later decisions first.';
}
function reverse(game,d,now=new Date().toISOString(),userId){const blocked=reason(game,d);if(blocked)throw Error(blocked);game.openingClassPresenceChoices=structuredClone(d.beforeChoices);game.openingClassPresenceCommitted=d.beforeCommitted;if(d.restoredActivity)game.activity=[...(game.activity||[]).filter(e=>!d.restoredActivity.ids.includes(e.id)),...structuredClone(d.restoredActivity.before)];for(const c of d.restoredFields||[]){if(c.existed)game.state[c.key]=structuredClone(c.before);else delete game.state[c.key];}game.state.interactionEvents=[...(game.state.interactionEvents||[]).filter(e=>e.sourceType!=='opening-class-presence'),...structuredClone(d.beforeEvents)];game.state.liveTable={...game.state.liveTable,currentPendingEventId:d.beforePending||''};
  if(Object.hasOwn(d,'beforeGuardianChoices')||d.guardianUses)game.openingClassGuardianChoices=structuredClone(d.beforeGuardianChoices);
  if(d.guardianUses?.length)game.state.lingeringStatuses=game.state.lingeringStatuses.map(p=>structuredClone(d.guardianUses.find(c=>c.after.id===p.id)?.before||p));
  if(d.afterOpeningProgress)game.openingEventPresenceGymKey=d.beforeEventPresenceGymKey;
  const ids=new Set(d.committedLogIds||[]);game.state.log=(game.state.log||[]).map(row=>ids.has(row.id)?{...row,undone:true,undoneAt:now,undoneBy:userId}:row);
}
module.exports={reason,reverse,preflight,prepare,beforeEvents,choiceState,resume,snapshotConflict};
