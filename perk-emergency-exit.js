'use strict';
const {randomUUID}=require('node:crypto');
const effects=require('./token-control-effects');
const transfers=require('./class-current-transfer-curse');
const perks=require('./perk-runtime');
const guardian=require('./guardian-angel');
const presence=require('./class-presence-counter');
const downgrade=require('./perk-downgrade');
const type='emergency-exit';
const fail=(error,status=409)=>({ok:false,status,error});
const context=s=>({state:s,series:s.series,gym:Number(s.gym),phase:require('./provisional-declaration-runtime').phaseFor(s),seriesOrder:s.seriesOrder||[]});
const current=(s,e)=>e?.sourceType===type&&e.status==='open'&&e.series===s.series&&Number(e.gym)===Number(s.gym);
const pending=(s,id)=>s.interactionEvents?.find(e=>e.id===id&&current(s,e)&&s.liveTable?.currentPendingEventId===id);
function available(s,id){
  return perks.has(s,id,type)&&!s.interactionEvents?.some(e=>e.sourceType===type&&e.actorPlayerId===id&&
    e.series===s.series&&Number(e.gym)===Number(s.gym)&&e.payload?.shift);
}
function roster(s,owner){
  return s.pokemonRecords.filter(p=>p.trainerId===owner&&effects.activeRosterEligibility(s,p).ok&&
    !p.rental&&s.pokemonRecords.filter(q=>q.id===p.id).length===1);
}
// Only applications created by this resolution are eligible. An existing Curse
// continuing on another record is not a new opportunity.
function choices(game,owner,rootId,statusIds){
  const s=game.state;
  if(!available(s,owner))return [];
  const mons=roster(s,owner);
  const rows=transfers.options(game,mons,{...context(s),emergencyExit:true}).filter(row=>{
    if(row.kind==='level-penalty')return mons.find(m=>m.id===row.pokemonId).effectBuffs.some(b=>b.id===row.buffId&&b.sourceEventId===rootId);
    if(row.kind!=='curse'||!statusIds.includes(row.buffId))return false;
    const status=s.lingeringStatuses.find(r=>r.id===row.buffId);
    return status.affectedRosterInstanceIds?.includes(row.pokemonId)&&!status.excludedRosterInstanceIds?.includes(row.pokemonId);
  });
  return rows.concat(require("./emergency-exit-arena").choices(s,owner,mons,rootId,statusIds));
}
function open(before,game,root,result,now,negativeIds=[]){
  const s=game.state;
  if(result.result!=='resolved'||result.duplicateResolution||result.refunded||root.payload.tokenId==='purge-curse'||
    !s.players.some(p=>perks.has(s,p.id,type)||perks.has(s,p.id,'downgrade'))||s.interactionEvents.some(e=>e.sourceType===type&&e.payload.rootId===root.id))return;
  const statusIds=(result.statusIds||[]).filter(id=>!before.state.lingeringStatuses?.some(r=>r.id===id));
  const hitIds=new Set(negativeIds);
  if(['common-candy','clear-smog','knock-off-curse'].includes(root.payload.tokenId))
    for(const id of result.appliedPokemonIds||[])hitIds.add(id);
  if(!statusIds.length&&!hitIds.size)return;
  const order=require('./referee-priority').interactionPriorityStandingsOrder(root,s),start=order.indexOf(root.actorPlayerId)+1;
  // Preserve any other assigned decision. Keep separate hits eligible for the other Perk.
  for(const owner of [...order.slice(start),...order.slice(0,start)].reverse()){
    const shifts=choices(game,owner,root.id,statusIds);
    const hits=[...new Set([...hitIds,...shifts.map(r=>r.pokemonId)])].filter(id=>
      before.state.pokemonRecords?.some(m=>m.id===id&&m.trainerId===owner)&&s.pokemonRecords.some(m=>m.id===id&&m.trainerId===owner&&m.status!=='Removed'));
    offer(game,owner,root,statusIds,hits,shifts,now);
  }
}
function offer(game,owner,root,statusIds,hits,shifts,now){
    const s=game.state,exchange=downgrade.options(s,owner,hits,now);
    if(!shifts.length&&!exchange.length)return;
    const title=exchange.length?(shifts.length?'Emergency Exit or Downgrade':'Downgrade'):'Emergency Exit';
    const id=type+':'+randomUUID();
    s.interactionEvents.push({id,sourceType:type,actorPlayerId:owner,targetPlayerId:owner,series:s.series,gym:s.gym,phase:root.phase,
      title,message:'Choose how to respond to the effect or pass.',status:'open',createdAt:now,updatedAt:now,
      responses:[],transactions:[],promptPriority:{},promptResolutions:{},
      payload:{serverRefereeOwned:true,responsesAllowed:false,transactionsAllowed:false,tokenName:root.payload.tokenName,
        rootId:root.id,sourcePlayerId:root.actorPlayerId,statusIds,...(hits.length?{hits}:{}),previous:s.liveTable?.currentPendingEventId||''}});
    (s.liveTable||={}).currentPendingEventId=id;
}
function remainingShifts(game,e){
  return choices(game,e.actorPlayerId,e.payload.rootId,e.payload.statusIds)
    .filter(row=>!e.payload.hits||e.payload.hits.includes(row.pokemonId));
}
function view(game,controlled){
  const s=game.state,e=pending(s,s.liveTable?.currentPendingEventId);
  if(!e||e.payload.shift||!controlled.includes(e.actorPlayerId))return null;
  if(e.payload.downgrade)return {activityId:e.id,choices:[],comparison:downgrade.comparison(game,e)};
  return {activityId:e.id,choices:remainingShifts(game,e),
    exchanges:downgrade.options(s,e.actorPlayerId,e.payload.hits,e.createdAt)};
}
function record(original,next,event,playerId,text,now,outcome){
  const s=next.state;
  event.updatedAt=now;event.message=text;
  if(outcome){
    Object.assign(event,{status:'resolved',resolution:outcome,resolvedAt:now});
    s.liveTable.currentPendingEventId=event.payload.previous;
    const p=event.payload;
    if(outcome==='resolved'&&p.hits?.length>1){
      const hits=p.hits.filter(id=>id!==(p.shift?.pokemonId||p.downgrade.from));
      const shifts=remainingShifts(next,event).filter(row=>hits.includes(row.pokemonId));
      const root=s.interactionEvents.find(r=>r.id===p.rootId);
      if(root)offer(next,playerId,root,p.statusIds,hits,shifts,now);
    }
  }
  const log={id:'shift:'+randomUUID(),type:event.payload.downgrade?'downgrade':type,action:'perk',category:'perks',playerIds:[playerId],
    linkedEventId:event.id,undoable:true,timestamp:now,item:text,summary:text};
  (s.log||=[]).unshift(log);
  const decision=require('./referee-resolution-undo').capture(original,next,log);
  const replacement=event.payload.downgrade?.to;
  if(replacement&&s.phaseState?.[s.series+':G'+s.gym]?.battlePhase?.revisionWindows?.some(w=>w.requiredChange?.downgradeId===event.id)){
    const draft=s.teambuilder.buildsByPlayerId[playerId].find(b=>b.id===s.teambuilder.activeBuildByPlayerId[playerId]);
    decision.downgradeRepair={eventId:event.id,draft:structuredClone(draft)};
  }
  (next.undoFoundation||={decisions:[],requests:[],receipts:[]}).decisions.push(decision);
  next.version++;next.updatedAt=now;
  return {ok:true,game:next,outcome:outcome||(event.payload.downgrade?'comparison':'defense')};
}
function updateSets(s,e,source,moved,now){
  const {pokemonId,targetPokemonId,kind}=e.payload.shift,owner=e.actorPlayerId,key=s.series+':G'+s.gym;
  const phase=s.phaseState?.[key];
  if(kind==='level-penalty'){
    const rules=require('./team-set-rules').create(require('./server-team-rules').createValidationContext(s));
    const update=(slot,set)=>{
      if(set&&[pokemonId,targetPokemonId].includes(slot.pokemonRecordId))
        set.level=rules.teambuilderEffectiveLevelForPokemon(s.pokemonRecords.find(p=>p.id===slot.pokemonRecordId),slot.slotIndex);
    };
    for(const build of s.teambuilder?.buildsByPlayerId?.[owner]||[]){
      if(build.series!==s.series||Number(build.gym)!==Number(s.gym))continue;
      for(const slot of build.slots||[])update(slot,slot);
    }
    if(phase?.currentPhase==='battle')for(const slot of s.battleTeams?.[key]?.[owner]?.lockedSlots||[])update(slot,slot.setSnapshot);
    return;
  }
  if(phase?.currentPhase!=='battle')return;
  const hex=source.type==='curse-ability-hex'&&require('./class-ability-hex');
  if(hex){
    const slot=hex.lockedSlot(s,owner,pokemonId);
    if(slot){
      const build=s.teambuilder?.buildsByPlayerId?.[owner]?.find(b=>b.id===s.teambuilder.activeBuildByPlayerId?.[owner]);
      const draft=build?.slots.find(r=>r.pokemonRecordId===pokemonId);
      if(!draft)throw Error('Restore the locked Ability Hex draft first.');
      hex.restore(s,source,slot,draft);
    }
  }
  const windows=phase.battlePhase?.revisionWindows;
  if(windows)phase.battlePhase.revisionWindows=windows.filter(w=>!(w.status==='open'&&w.sourceActivityId===e.payload.rootId&&
    w.affectedPlayerId===owner&&w.affectedPokemonRecordId===pokemonId));
  if(hex){
    if(moved)hex.revise(s,s.interactionEvents.find(r=>r.id===e.payload.rootId),now,moved);
    return;
  }
  require('./class-current-transfer-locked').apply(s,owner,pokemonId,moved?targetPokemonId:'',source,moved,now,{redirect:true});
  if(moved&&!['curse-haze','curse-devolve','curse-silencing'].includes(moved.type))
    require('./referee-curse-sets').openSabotageRevisions(s,e,[moved.id],now);
}
function settle(original,next,e,now,stage='initial',protectedId=''){
  const s=next.state,p=e.payload,owner=e.actorPlayerId,shift=p.shift;
  const donor=s.pokemonRecords.find(m=>m.id===shift.pokemonId);
  const recipient=roster(s,owner).find(m=>m.id===shift.targetPokemonId);
  if(!donor||donor.trainerId!==owner||!recipient)return fail('Restore the original Pokémon before resolving Emergency Exit.');
  const penalty=shift.kind==='level-penalty';
  const source=penalty?shift.grant:s.lingeringStatuses.find(r=>r.id===shift.buffId);
  if(!source)return fail('Restore the original effect.');
  // The shield intercepts the original hit. Never charge a new targeting cost,
  // open a second response chain or restore the donor on prevention.
  const effect={sourceEffectId:p.rootId,sourcePlayerId:source.sourcePlayerId||source.actorPlayerId||p.sourcePlayerId,
    effectType:penalty?'common-candy':source.type,isCurse:shift.kind==='curse',selectedTargetType:'pokemon',
    applicationScope:'selectedRosterInstances',selectedRosterInstanceIds:[recipient.id],affectedRosterInstanceIds:[recipient.id]};
  const intercept=deferSubstitute=>effects.interceptEffectWithSubstitute(s,effect,{...context(s),now,deferSubstitute});
  let blocked=!!protectedId||intercept(true).excludedRosterInstanceIds.includes(recipient.id);
  if(!blocked&&stage==='initial'){
    const defense=guardian.prevent(s,{actorPlayerId:effect.sourcePlayerId,pokemonIds:[recipient.id],sourceId:p.rootId,now});
    if(defense.pending){
      p.guardianPending=defense.pending;
      return record(original,next,e,owner,'Emergency Exit shifted '+shift.label+'. Choose Guardian Angel protection.',now);
    }
  }
  if(!blocked&&stage!=='presence'){
    const offer=presence.offer(s,owner);
    if(offer){
      p.presencePending={...offer,pokemonId:recipient.id};
      return record(original,next,e,owner,'Emergency Exit shifted '+shift.label+'. Choose Presence protection.',now);
    }
  }
  if(!blocked){
    const defense=intercept(false);
    blocked=defense.excludedRosterInstanceIds.includes(recipient.id);
    if(defense.consumedStatusIds?.length)p.consumedStatusIds=defense.consumedStatusIds;
  }
  let moved;
  if(!blocked){
    if(penalty)(recipient.effectBuffs||=[]).push(source);
    else if(shift.kind==='arena-trap')require('./emergency-exit-arena').attach(s,source,recipient,now);
    else{
      moved=transfers.attachCurse(s,source,recipient,e.id,now);
      moved.emergencyExitId=e.id;
      moved.appliedRoster=[{id:recipient.id,playerId:owner}];
      delete moved.currentTransferId;
      p.movedStatusId=moved.id;
    }
  }
  if(shift.kind!=='arena-trap')updateSets(s,e,source,moved,now);
  else if(blocked)source.status='prevented';
  const shield=s.lingeringStatuses?.find(r=>p.consumedStatusIds?.includes(r.id));
  const result=blocked?(shield?.name||'Protection')+' stopped it on '+recipient.name+'.':recipient.name+' now has it.';
  if(!blocked)require('./perk-goated').applied(original.state,s,p.sourcePlayerId,p.rootId,[recipient.id],now);
  p.prevented=blocked;
  return record(original,next,e,owner,'Emergency Exit removed '+shift.label+' from '+donor.name+'. '+result,now,'resolved');
}
function execute(game,userId,c,now){
  if(!['shift','pass','downgrade','compare','first','second'].includes(c.choice)||typeof c.requestId!=='string'||!c.requestId||c.requestId.length>200||
    Object.keys(c).some(k=>!['command','playerId','activityId','requestId','choice','expectedVersion','clientId','pokemonId','buffId','targetPokemonId'].includes(k)))
    return fail('Choose an application and recipient or pass.',400);
  const identity=JSON.stringify([userId,c.playerId,c.activityId,c.choice,c.pokemonId,c.buffId,c.targetPokemonId]);
  const prior=game.emergencyExitReceipts?.find(r=>r.id===c.requestId);
  if(prior)return prior.identity===identity?{ok:true,game,duplicate:true,outcome:prior.outcome}:fail('Request already used.');
  const event=pending(game.state,c.activityId);
  if(!event||event.actorPlayerId!==c.playerId||event.payload.shift||c.expectedVersion!==game.version)return fail('Review the current Emergency Exit choice.');
  if(event.payload.downgrade&&['shift','pass','downgrade'].includes(c.choice))return fail('Keep a Downgrade result.');
  if(!['shift','pass'].includes(c.choice)&&(c.buffId||c.targetPokemonId||c.choice!=='downgrade'&&c.pokemonId))return fail('Unexpected selection.');
  const row=remainingShifts(game,event).find(r=>r.pokemonId===c.pokemonId&&
    r.buffId===c.buffId&&r.targetIds.includes(c.targetPokemonId));
  if(c.choice==='shift'&&!row)return fail('Choose a legal Pokémon and a current effect.');
  try{
    const next=structuredClone(game),s=next.state,e=pending(s,c.activityId);
    let result;
    const receipt={id:c.requestId,identity};
    if(c.choice==='pass')result=record(game,next,e,c.playerId,'Passed on '+e.title+'.',now,'passed');
    else if(c.choice!=='shift'){
      const action=downgrade.act(game,next,e,c,now,receipt);
      result=record(game,next,e,c.playerId,action.text,now,action.outcome);
    }else{
      const donor=s.pokemonRecords.find(m=>m.id===row.pokemonId);
      const shift=e.payload.shift={kind:row.kind,buffId:row.buffId,label:row.label,pokemonId:row.pokemonId,targetPokemonId:c.targetPokemonId};
      if(row.kind==='level-penalty'){
        shift.grant=donor.effectBuffs.find(b=>b.id===row.buffId);
        donor.effectBuffs=donor.effectBuffs.filter(b=>b.id!==row.buffId);
      }else if(row.kind==='arena-trap')require('./emergency-exit-arena').detach(next,s.lingeringStatuses.find(r=>r.id===row.buffId),now);
      else transfers.detachCurse(s,s.lingeringStatuses.find(r=>r.id===row.buffId),donor);
      result=settle(game,next,e,now);
    }
    if(result.ok)(next.emergencyExitReceipts||=[]).push({...receipt,outcome:result.outcome});
    return result;
  }catch(error){return fail(error.message);}
}
function resume(game,event,input,now,original){
  const next=structuredClone(game),s=next.state,e=pending(s,event.id);
  if(!e?.payload.shift||e.actorPlayerId!==input.playerId)return fail('Review the original Emergency Exit decision.');
  const p=e.payload,id=p.shift.targetPokemonId;
  try{
    const policy=!!p.guardianPending;
    let protectedId='';
    if(policy){
      const result=guardian.prevent(s,{actorPlayerId:p.sourcePlayerId,pokemonIds:[id],sourceId:p.rootId,now,choices:p.guardianChoices});
      if(result.pending||!guardian.available(game.state,input.playerId).length)return fail('Review Guardian Angel protection.');
      if(result.protectedIds.includes(id))protectedId=id;
    }else if(input.protect){presence.spend(s,p.presencePending,1);protectedId=id;}
    delete p.guardianPending;delete p.presencePending;
    return settle(original,next,e,now,policy?'guardian':'presence',protectedId);
  }catch(error){return fail(error.message);}
}
module.exports={open,view,execute,resume,available};
