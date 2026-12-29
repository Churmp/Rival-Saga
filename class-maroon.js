'use strict';
const {randomUUID}=require('node:crypto');
const equal=require('node:util').isDeepStrictEqual;
const sage=require('./class-sage-sabotage');
const roster=require('./team-rule-context');
const declarations=require('./perk-referee-declaration');
const releases=require('./ability-hex-command');
const key='sailor.maroon';
const isRoot=e=>e?.sourceType==='class-activation'&&e.payload?.classAbility==='maroon';
const history=game=>game.undoFoundation?.decisions||[];
function material(game,id,pid){
  const p=require('./roster-commands').releaseTarget(game,id,pid);
  if(p.classLease||!require('./token-control-effects').activeRosterEligibility(game.state,p).ok)
    throw Error('Choose a releasable Pokémon from your Active Roster.');
  return p;
}
const types=roster.naturalTypes;
function used(game,id){
  return history(game).some(d=>d.status==='available'&&sage.key(d)===sage.key(game.state)&&
    ((d.maroonUse||d.type==='undoMaroon')&&d.playerId===id||d.type==='undoMaroon'&&d.takeover?.playerId===id));
}
function offer(game,id,copySource){
  const s=game.state;
  if(!sage.sabotage(s)||game.martyrdomWindow||sage.pending(game)||
    require('./provisional-declaration-runtime').blockingActivity(s,require('./interaction-situation-lifecycle').isBlocking))return;
  const src=copySource||require('./class-ability-source').forAbility(s,id,key);
  if(!src?.record||used(game,id))return;
  const materials=roster.activeRoster(s,id).flatMap(p=>{
    try{material(game,id,p.id);}catch{return [];}
    return [{id:p.id,name:p.nickname||p.currentSpecies||p.name,types:types(p)}];
  });
  return {playerId:id,gymId:sage.key(s),instanceId:src.instanceId,materials};
}
function execute(game,userId,c,now=new Date().toISOString(),copySource,copy){
  const {playerId,requestId,materialIds,chosenTypes,gymId,instanceId}=c;
  const fail=(error,status=409)=>({ok:false,error,status});
  if(!userId||!require('./room-authority').controlledTrainerIds(game,userId).includes(playerId))return fail('Only the Sailor may declare Maroon.',403);
  if(c.command!=='maroon'||Object.keys(c).some(k=>!['command','playerId','gymId','instanceId','requestId','expectedVersion','materialIds','chosenTypes','clientId','buildId','windowId'].includes(k))||
    typeof requestId!=='string'||!requestId.trim()||requestId.length>160||
    [materialIds,chosenTypes].some(rows=>!Array.isArray(rows)||rows.length!==5||new Set(rows).size!==5||
      rows.some(v=>typeof v!=='string'||!v||v.length>160)))return fail('Choose five different Pokémon and five different natural types.',400);
  const fingerprint=JSON.stringify(['maroon',playerId,gymId,instanceId,materialIds,chosenTypes]);
  const receipt=game.playerTeamReceipts?.find(r=>r.userId===userId&&r.requestId===requestId);
  if(receipt)return receipt.fingerprint===fingerprint?{ok:true,duplicate:true,game}:fail('Request already used.');
  const choice=offer(game,playerId,copySource);
  if(c.expectedVersion!==game.version||!choice||choice.gymId!==gymId||choice.instanceId!==instanceId||
    !materialIds.every((id,i)=>choice.materials.some(m=>m.id===id&&m.types.includes(chosenTypes[i]))))
    return fail('Choose five eligible releases with matching natural types during Sabotage.');
  try{
    const next=structuredClone(game);
    const cost={id:'maroon:'+randomUUID(),playerId,instanceId,materialIds:[...materialIds],chosenTypes:[...chosenTypes],rescued:[]};
    // Keep provenance across any number of intervening Rescue Shelter decisions.
    if(copy)cost.copy=copy;
    else if(require('./class-ability-source').forAbility(game.state,playerId,key)?.roleId)cost.role=true;
    proceed(next,cost,0,userId,now);
    history(next)[history(game).length].maroonUse=true;
    (next.playerTeamReceipts||=[]).push({userId,requestId,fingerprint});
    next.version=game.version+1;next.updatedAt=now;
    return {ok:true,game:next};
  }catch(e){return fail(e.message);}
}
function proceed(game,cost,index,userId,now){
  const s=game.state,{id,playerId,materialIds,chosenTypes,rescued}=cost;
  if(!sage.sabotage(s))throw Error('Return to Sabotage first.');
  const donors=[];
  for(const [i,pid] of materialIds.entries()){
    if(rescued.includes(pid))continue;
    const p=material(game,playerId,pid);
    if(!types(p).includes(chosenTypes[i]))throw Error('Restore the selected natural types first.');
    if(i>=index&&require('./class-shelter-release').open(game,{command:'maroon',requestId:randomUUID()},p,userId,id,now,
      {maroon:structuredClone(cost),nextMaterial:i+1,userId}))return;
    donors.push(p);
  }
  const paid=releases.releaseMaterials(s,cost,donors,'Maroon',now);
  const summary='Maroon · Released '+donors.map(p=>p.name).join(', ')+' · '+chosenTypes.join(', ');
  if(donors.length===5){
    declarations.publishInSourceWindow(game,{activityId:id,playerId},null,{title:'Maroon',tokenId:'maroon',tokenName:'Maroon',
      sourceType:'class-activation',logType:'maroon',undoType:'undoMaroon',summary,
      message:'Maroon · Zero effective EVs for '+chosenTypes.join(', ')+' Pokémon this Battle Phase.',
      payload:{classAbility:'maroon',chosenTypes:[...chosenTypes],...(cost.copy?{actorCopy:cost.copy}:cost.role?{actorCopy:{mode:'role',abilityId:key,playerId}}:{})}},now);
  }else{
    const entry={id:'declare:'+id,playerIds:[playerId],action:'class',category:'classes',type:'maroon',
      item:summary+' · Rescue Shelter interrupted Maroon. Gym use spent.',undoable:true,timestamp:now};
    (s.log||=[]).unshift(entry);
    history(game).push({id:entry.id,type:'undoMaroon',status:'available',series:s.series,gym:s.gym,playerId,activityId:id});
  }
  releases.attachMaterials(game,cost,paid,now);
}
function declaration(game,id){
  return history(game).find(row=>row.type==='undoMaroon'&&row.activityId===id&&row.status==='available');
}
function takeoverOffer(game,id,event){
  const d=verify(game,event);
  if(d.cost.role||d.cost.copy||d.takeover||used(game,id)||!sage.sabotage(game.state))return;
  return {chosenTypes:d.cost.chosenTypes.slice()};
}
function verify(game,event){
  const id=require('./referee-teleport').consumptionEventId(game,event);
  const d=declaration(game,id);
  if(!d||!isRoot(event)||event.payload.tokenId!=='maroon'||event.actorPlayerId!==(d.takeover||d).playerId||event.payload.consumptionRecordId||
    d.cost.rescued.length||d.after.length!==5||!equal(event.payload.chosenTypes,d.cost.chosenTypes))
    throw Error('Restore the original five Maroon releases and types.');
  return d;
}
function snapshotConflict(game,incoming){
  const rows=s=>(s?.lingeringStatuses||[]).filter(r=>r.type==='maroon');
  return equal(rows(game.state),rows(incoming))?'':'Maroon requires a server resolution.';
}
function applyOverride(state,event,now,ids){
  const id='maroon:'+event.id;
  (state.lingeringStatuses||=[]).push({id,type:'maroon',name:'Maroon',status:'active',sourceEffectId:event.id,
    actorPlayerId:event.actorPlayerId,series:state.series,gym:Number(state.gym),createdAt:now,
    affectedRosterInstanceIds:ids,applicationScope:'selectedRosterInstances',
    payload:{chosenTypes:[...event.payload.chosenTypes],exemptIds:[...(event.payload.excludedRosterInstanceIds||[])],
      phaseScope:{series:state.series,gym:Number(state.gym),phase:'battle'}}});
  return {result:'resolved',statusIds:[id],reason:'Maroon · Zero effective EVs this Battle Phase for '+event.payload.chosenTypes.join(', ')+'.',
    resultData:{affectedRosterInstanceIds:ids}};
}
function resolve(state,event,now){
  const chosen=new Set(event.payload.chosenTypes);
  const ids=state.players.flatMap(player=>roster.battleRoster(state,player.id))
    .filter(p=>types(p).some(t=>chosen.has(t))).map(p=>p.id);
  const excluded=new Set(event.payload.excludedRosterInstanceIds||[]);
  const result=applyOverride(state,event,now,ids.filter(id=>!excluded.has(id)));
  result.resultData.consideredRosterInstanceIds=ids;
  return result;
}
const counter=require('./class-presence-counter');
const effects=require('./token-control-effects');
function active(s){
  if(!s?.lingeringStatuses?.some(t=>t.type==='maroon'&&t.status==='active'))return [];
  const options=require('./server-team-rules').ruleOptions(s);
  return roster.activeStatuses(s,{type:'maroon'},effects,options);
}
function entrants(s,status){
  const checked=new Set([...status.affectedRosterInstanceIds,...status.payload.exemptIds]);
  return s.players.flatMap(player=>roster.battleRoster(s,player.id))
    .filter(p=>!checked.has(p.id)&&roster.maroonMatches(p,status.payload.chosenTypes)).map(p=>p.id);
}
// A new recipient can defend the consequence, never reopen the original Immunity window.
function defend(game,status,ids,now,event){
  const s=game.state,command=event?.payload.guardianResume||{command:'maroon-defense',requestId:randomUUID(),
    playerId:status.actorPlayerId,statusId:status.id,ids};
  const state={...s,lingeringStatuses:structuredClone(s.lingeringStatuses),
    classStateByPlayerId:structuredClone(s.classStateByPlayerId),doubleMajor:structuredClone(s.doubleMajor)};
  const before=counter.snapshots(s);
  const effect={effectType:'maroon',sourceEffectId:status.sourceEffectId,sourcePlayerId:status.actorPlayerId,
    applicationScope:'selectedRosterInstances',selectedRosterInstanceIds:ids};
  const options={...require('./server-team-rules').ruleOptions(state),now};
  const excluded=effects.interceptEffectWithSubstitute(state,effect,{...options,deferSubstitute:true}).excludedRosterInstanceIds;
  const remaining=()=>ids.filter(id=>!excluded.includes(id));
  function prompt(pending,kind){
    const opened=require('./guardian-direct-choice').open(game,command,pending,now,event,kind);
    const row=opened.game.state.interactionEvents.at(-1);
    row.payload.tokenName='Maroon';
    row.message='Maroon would suppress effective EVs for the matching Pokémon.';
    return opened;
  }
  const angel=require('./guardian-angel').prevent(state,{actorPlayerId:status.actorPlayerId,pokemonIds:remaining(),
    choices:event?.payload.guardianChoices,sourceId:status.sourceEffectId,now,optional:true});
  if(angel.pending)return prompt(angel.pending,'guardian');
  excluded.push(...angel.protectedIds);
  try{
    excluded.push(...require('./class-presence-choice').protectRoster(state,remaining(),event?.payload.presenceChoices));
  }catch(e){
    if(e.presencePending)return prompt(e.presencePending,'presence');
    throw e;
  }
  const blocked=effects.interceptEffectWithSubstitute(state,{...effect,excludedRosterInstanceIds:excluded},options);
  const row=state.lingeringStatuses.find(t=>t.id===status.id);
  for(const id of ids)(blocked.excludedRosterInstanceIds.includes(id)?row.payload.exemptIds:row.affectedRosterInstanceIds).push(id);
  const changes=state.lingeringStatuses.flatMap((after,i)=>equal(s.lingeringStatuses[i],after)?[]:
    [{before:s.lingeringStatuses[i],after:structuredClone(after)}]);
  const patch={changes,counters:counter.patches(state,before)};
  if(!event)return {state,patch};
  state.interactionEvents=s.interactionEvents.filter(e=>e.id!==event.id);
  state.liveTable={...s.liveTable,currentPendingEventId:''};
  const decision={id:'maroon-defense:'+randomUUID(),type:'undoMaroonDefense',status:'available',playerId:event.payload.guardianPending?.playerId||
    event.payload.presencePending.playerId,series:s.series,gym:s.gym,...patch};
  state.log=[{id:decision.id,type:'maroon-defense',action:'class',category:'classes',playerIds:[decision.playerId],
    item:'Maroon · Resolved protection for new matching Pokémon.',timestamp:now,undoable:true},...s.log];
  const next={...game,state,version:game.version+1,updatedAt:now,activity:(game.activity||[]).filter(e=>e.id!==event.id),
    undoFoundation:{...game.undoFoundation,decisions:[...history(game),decision]}};
  return {ok:true,game:next,resolution:{result:'resolved'}};
}
function resume(game,event,now){
  const c=event.payload.guardianResume;
  const status=active(game.state).find(t=>t.id===c.statusId);
  if(!status||status.actorPlayerId!==c.playerId||!equal(entrants(game.state,status),c.ids))
    return {ok:false,status:409,error:'Review the current Maroon targets.'};
  try{return defend(game,status,c.ids,now,event);}
  catch(e){return {ok:false,status:409,error:e.message};}
}
function collect(game,now=new Date().toISOString()){
  const s=game.state,rows=active(s);
  if(!s||(!rows.length&&!s.liveTable?.currentPendingEventId?.startsWith('guardian-rite:')))return;
  // A host reversal may remove the form or the original effect while a choice is pending.
  const pending=s.interactionEvents?.find(e=>e.status==='open'&&e.payload?.guardianResume?.command==='maroon-defense');
  if(pending){
    const c=pending.payload.guardianResume,status=rows.find(r=>r.id===c.statusId);
    if(status&&equal(entrants(s,status),c.ids))return;
    s.interactionEvents=s.interactionEvents.filter(e=>e.id!==pending.id);
    game.activity=(game.activity||[]).filter(e=>e.id!==pending.id);
    if(s.liveTable?.currentPendingEventId===pending.id)s.liveTable.currentPendingEventId='';
  }
  if(!rows.length||s.interactionEvents?.some(e=>e.status==='open'))return;
  for(const status of rows){
    const ids=entrants(s,status);
    if(!ids.length)continue;
    const result=defend(game,status,ids,now);
    if(result.game){
      s.interactionEvents=result.game.state.interactionEvents;
      s.liveTable=result.game.state.liveTable;
      return;
    }
    s.lingeringStatuses=result.state.lingeringStatuses;
    // Automatic effects belong to the swap/form decision, with no new player decision.
    const origin=history(game).findLast(d=>d.status==='available'&&sage.key(d)===sage.key(s));
    if(origin)(origin.maroonAutomatic||=[]).push(result.patch);
  }
}
function reason(game,d){
  if(d.type==='undoMaroonDefense'&&(sage.key(game.state)!==sage.key(d)||require('./server-team-rules').ruleOptions(game.state).phase!=='battle'))
    return 'Maroon protection belongs to the original Battle Phase.';
  if(d.changes.some(p=>!equal(game.state.lingeringStatuses.find(t=>t.id===p.after.id),p.after))||
    d.counters.some(p=>!counter.matches(game.state,p)))return 'Undo later Maroon or protection changes first.';
  return '';
}
function reverse(game,d){
  for(const row of d.changes)game.state.lingeringStatuses[game.state.lingeringStatuses.findIndex(t=>t.id===row.after.id)]=structuredClone(row.before);
  for(const patch of d.counters)counter.restore(game.state,patch);
}
function peel(game,d){
  const state={...game.state,lingeringStatuses:[...game.state.lingeringStatuses]};
  const copy={...game,state};
  for(const patch of [...d.maroonAutomatic].reverse()){
    if(reason(copy,patch))return;
    reverse(copy,patch);
  }
  return state;
}
module.exports={declaration,takeoverOffer,isRoot,offer,execute,proceed,verify,material,snapshotConflict,applyOverride,resolve,collect,resume,reason,reverse,peel};
