'use strict';
// Persistent Curses reuse exact status scope, protection and scoped locked-set repairs.
// Destructive/transformation Curses need their own inverse.
const {randomUUID}=require('node:crypto'),equal=require('node:util').isDeepStrictEqual;
const effects=require('./token-control-effects'),counter=require('./class-presence-counter');
const types=new Set(Object.values(effects.STANDARD_CURSE_TYPES).map(r=>r.statusType));
const at=s=>({state:s,series:s.series,gym:Number(s.gym),phase:'battle',seriesOrder:s.seriesOrder||['Kanto','Johto','Hoenn','Sinnoh','Unova','Kalos','Alola','Galar','Paldea']});
const root=s=>s.currentTransferOriginStatusId||s.id;
function appliedTo(status,pokemon,context){
 if(status.type!=='curse-devolve')return effects.statusAffectsPokemon(status,pokemon,context);
 // Each Devolve stores the exact copies it transformed. The current form may
 // already differ from the species named in a later application.
 return !status.excludedRosterInstanceIds?.includes(pokemon.id)
   && (!status.contractRetainedRosterInstanceIds||status.contractRetainedRosterInstanceIds.includes(pokemon.id))
   && Boolean(require('./class-current-transfer-devolve').layers(context.state,pokemon,status.id));
}
function options(game,roster,context=at(game.state)){
 const s=game.state,allActive=effects.activeStatuses(s,context),active=allActive.filter(r=>!require('./current-transfer-contracts').reason(r)),rows=[];
 for(const curse of active.filter(r=>(types.has(r.type)||['curse-haze','curse-devolve'].includes(r.type)||context.emergencyExit&&r.type==='curse-ability-hex')&&r.isCurse&&r.id&&!r.identityBound&&!r.nontransferable&&!r.nonTransferable&&r.transferable!==false)){
  if((s.lingeringStatuses||[]).filter(r=>r.id===curse.id).length!==1)continue;
  for(const p of roster.filter(p=>appliedTo(curse,p,context))){
   const targets=roster.filter(q=>q.id!==p.id
    &&(curse.type!=='curse-devolve'||require('./devolve-authority').preEvolutionFor(require('./team-form-rules').committedSpecies(q)).ok)&&!allActive.some(other=>root(other)===root(curse)&&appliedTo(other,q,context))
    &&(!curse.payload?.forcedItem||!allActive.some(other=>other.payload?.forcedItem&&effects.statusAffectsPokemon(other,q,context))));
   if(targets.length)rows.push({kind:'curse',pokemonId:p.id,pokemonName:p.name,buffId:curse.id,label:curse.name||curse.type,...(curse.type==='curse-devolve'?{originGym:curse.gym,originSeries:curse.series,
    sourceTrainer:s.players.find(player=>player.id===(curse.sourcePlayerId||curse.actorPlayerId))?.name,expiryGym:curse.expiresAtGym,expirySeries:curse.expiresAtSeries}:{}),type:curse.type,targetIds:targets.map(q=>q.id)});
  }
 }
 const riteTypes=new Set(['graveyard-badge-hex','graveyard-move-seal','graveyard-ability-seal','graveyard-item-burial','instance-restrict']);
 for(const rite of active){
  if(!riteTypes.has(rite.type)||rite.sourceType!=='graveyard'||rite.applicationScope!=='selectedRosterInstances'||!rite.id)continue;
  const donor=roster.find(p=>p.id===rite.targetPokemonId);
  if(!donor||rite.affectedRosterInstanceIds?.length!==1||rite.affectedRosterInstanceIds[0]!==donor.id||!effects.statusAffectsPokemon(rite,donor,context))continue;
  if(s.lingeringStatuses.filter(r=>r.id===rite.id).length!==1)continue;
  const targetIds=roster.filter(p=>p.id!==donor.id).map(p=>p.id);
  if(targetIds.length&&!rite.identityBound&&!rite.nontransferable&&!rite.nonTransferable&&rite.transferable!==false)rows.push({kind:'rite',pokemonId:donor.id,pokemonName:donor.name,buffId:rite.id,label:rite.name,type:rite.type,targetIds});
 }
 for(const donor of roster){
  for(const grant of donor.effectBuffs||[]){
   if(grant.type!=='levelBonus'||grant.amount!==-1||grant.sourceDefinitionId!=='common-candy'||grant.duration!=='permanent'||grant.status!=='active')continue;
   if(!grant.id||grant.id!=='level-candy:'+(grant.sourceEventId||grant.sourceTokenId)||grant.identityBound||grant.nontransferable||grant.transferable===false||grant.sourceStatusId||grant.classInstanceId)continue;
   if(s.pokemonRecords.flatMap(p=>p.effectBuffs||[]).filter(b=>b.id===grant.id).length!==1||s.lingeringStatuses?.some(r=>r.id===grant.id))continue;
   const targetIds=roster.filter(p=>p.id!==donor.id).map(p=>p.id);
   if(targetIds.length)rows.push({kind:'level-penalty',pokemonId:donor.id,pokemonName:donor.name,buffId:grant.id,label:'Common Candy (−1 Level)',targetIds});
  }
 }
 return rows;
}
// Detachment and application are separate so immediate redirection can commit
// the former even when a recipient defense prevents the latter.
function detachCurse(s,curse,donor){
  curse.excludedRosterInstanceIds=[...new Set([...(curse.excludedRosterInstanceIds||[]),donor.id])];
  if(curse.type==='curse-devolve')return require('./class-current-transfer-devolve').remove(s,donor,curse.id);
}
function attachCurse(s,curse,recipient,id,now){
  const moved={...structuredClone(curse),id:'transferred-curse:'+randomUUID(),currentTransferOriginStatusId:root(curse),currentTransferId:id,
   targetPlayerId:recipient.trainerId,targetPokemonId:recipient.id,targetPokemonName:recipient.name,applicationScope:'selectedRosterInstances',selectedTargetType:'pokemon',selectedRosterInstanceId:recipient.id,selectedRosterInstanceIds:[recipient.id],affectedRosterInstanceIds:[recipient.id],excludedRosterInstanceIds:[]};
  if(moved.contractRetainedRosterInstanceIds)moved.contractRetainedRosterInstanceIds=[recipient.id];
  if(curse.type==='curse-devolve'){
   const parent=require('./devolve-authority').preEvolutionFor(require('./team-form-rules').committedSpecies(recipient));
   if(!parent.ok)throw Error(parent.reason);
   moved.payload={...moved.payload,devolvedSpeciesName:parent.speciesName,restorationSnapshots:[{rosterInstanceId:recipient.id,originalSpeciesName:recipient.currentSpecies||recipient.name,originalName:recipient.name,originalTemporarySpeciesOverlay:structuredClone(recipient.temporarySpeciesOverlay||null)}]};
   recipient.temporarySpeciesOverlay={status:'active',sourceStatusId:moved.id,speciesName:parent.speciesName,originalSpeciesName:recipient.currentSpecies||recipient.name,createdAt:now};
  }
  s.lingeringStatuses.push(moved);
  return moved;
}
function teamStamp(game,playerId,ids){const s=game.state,k=`${s.series}:G${s.gym}`;return structuredClone({phase:s.phaseState?.[k],pokemon:s.pokemonRecords.filter(p=>ids.includes(p.id)),builds:s.teambuilder?.buildsByPlayerId?.[playerId]||[],team:s.battleTeams?.[k]?.[playerId]||null,locked:game.serverLockedTeams?.[k]?.includes(playerId)||false});}
function changedRows(before,after){return [...new Set([...before,...after].map(r=>r.id))].flatMap(id=>{const b=before.find(r=>r.id===id),a=after.find(r=>r.id===id);return equal(b,a)?[]:[{id,before:b?structuredClone(b):null,after:a?structuredClone(a):null}];});}
function execute(game,userId,c,now,continuation,copySource){
 const fail=error=>({ok:false,status:409,error}),ctx=require('./class-current-transfer').context(game,c.playerId,copySource);
 const option=ctx&&options(game,ctx.roster).find(r=>r.pokemonId===c.pokemonId&&r.buffId===c.buffId&&r.targetIds.includes(c.targetPokemonId));
 if(!option)return fail('This effect can no longer transfer between those Pokémon.');
 if((game.state.phaseState?.[`${game.state.series}:G${game.state.gym}`]?.battlePhase?.revisionWindows||[]).some(w=>w.status==='open'&&w.affectedPlayerId===c.playerId))return fail('Finish your pending set repairs before another transfer.');
 const id=continuation?.id||'current-transfer:'+randomUUID(),ids=[c.pokemonId,c.targetPokemonId];
 const beforeStatuses=game.state.lingeringStatuses||[],beforePresence=counter.snapshots(game.state),beforeLocked=(ctx.locked||option.kind==='level-penalty')?require('./class-current-transfer-locked').capture(game.state,c.playerId):null;
 const next={...game,state:{...game.state,players:game.state.players.map(p=>({...p})),pokemonRecords:game.state.pokemonRecords.map(p=>ids.includes(p.id)?structuredClone(p):p),lingeringStatuses:structuredClone(beforeStatuses),log:[...(game.state.log||[])],currentTransferUses:[...(game.state.currentTransferUses||[])],interactionEvents:[...(game.state.interactionEvents||[])],liveTable:{...game.state.liveTable}},
  undoFoundation:{...(game.undoFoundation||{requests:[],receipts:[]}),decisions:[...(game.undoFoundation?.decisions||[])]},currentTransferReceipts:[...(game.currentTransferReceipts||[])]};
 const phaseKey=`${game.state.series}:G${game.state.gym}`;next.state.phaseState={...game.state.phaseState,[phaseKey]:structuredClone(game.state.phaseState[phaseKey])};
 const s=next.state,curse=s.lingeringStatuses.find(r=>r.id===c.buffId),recipient=s.pokemonRecords.find(p=>p.id===c.targetPokemonId),donor=s.pokemonRecords.find(p=>p.id===c.pokemonId);
 const penalty=option.kind==='level-penalty',effectName=penalty?'Common Candy (−1 Level)':curse.name;
 let payment,blocked,rebasedStatuses;
 try{
  payment=require('./payday-costs').commit(next,{affectedPlayerId:recipient.trainerId,payerId:c.playerId,paymentId:'payday:'+id,sourceEffectId:id},now);
  const intercept=deferSubstitute=>effects.interceptEffectWithSubstitute(s,{sourceEffectId:id,sourcePlayerId:c.playerId,effectType:penalty?'common-candy':curse.type,isCurse:option.kind==='curse',selectedTargetType:'pokemon',applicationScope:'selectedRosterInstances',selectedRosterInstanceIds:[recipient.id],affectedRosterInstanceIds:[recipient.id]}, {...at(s),now,deferSubstitute});
  blocked=intercept(true).excludedRosterInstanceIds.includes(recipient.id);
  if(!blocked)blocked=require('./class-presence-choice').protectRoster(s,[recipient.id],continuation?.payload.presenceChoices).includes(recipient.id);
  if(!blocked)blocked=intercept(false).excludedRosterInstanceIds.includes(recipient.id);
 }catch(error){
  if(!error.presencePending)return fail(error.message);
  const opened=require('./guardian-direct-choice').open(game,c,error.presencePending,now,continuation,'presence'),pending=opened.game;
  const event=pending.state.interactionEvents.find(e=>e.id===pending.state.liveTable.currentPendingEventId);
  event.id=id;pending.state.liveTable.currentPendingEventId=id;event.payload.tokenName='Current Transfer';
  event.payload.currentTransferSource={instanceId:ctx.source.instanceId,kind:ctx.source.kind};
  pending.currentTransferReceipts=[...(game.currentTransferReceipts||[]),{userId,requestId:c.requestId,fingerprint:JSON.stringify([c.playerId,c.pokemonId,c.targetPokemonId,c.buffId]),pendingEventId:id}];
  pending.undoFoundation={...(game.undoFoundation||{requests:[],receipts:[]}),decisions:[...(game.undoFoundation?.decisions||[]),{id,type:'undoCurrentTransfer',curseTransfer:true,pending:true,playerId:c.playerId,pokemonIds:ids,series:s.series,gym:Number(s.gym),status:'available',team:teamStamp(game,c.playerId,ids),event:structuredClone(event),statusPatches:[],presencePatches:[]}]};
  pending.state.log=[{id,type:'current-transfer',category:'classes',action:'class',playerId:c.playerId,series:s.series,gym:s.gym,timestamp:now,item:'Current Transfer: waiting for recipient protection.',undoable:true},...(game.state.log||[])];
  return opened;
 }
 if(!blocked&&penalty){
  const grant=donor.effectBuffs.find(b=>b.id===c.buffId);
  donor.effectBuffs=donor.effectBuffs.filter(b=>b.id!==grant.id);
  (recipient.effectBuffs||=[]).push(grant);
  const builds=structuredClone(s.teambuilder?.buildsByPlayerId?.[c.playerId]||[]);
  s.teambuilder={...s.teambuilder,buildsByPlayerId:{...s.teambuilder?.buildsByPlayerId,[c.playerId]:builds}};
  const sets=require('./team-set-rules').create(require('./server-team-rules').createValidationContext(s));
  const update=(slot,field)=>{const p=[donor,recipient].find(p=>p.id===slot.pokemonRecordId);if(p&&field)field.level=sets.teambuilderEffectiveLevelForPokemon(p,slot.slotIndex);};
  for(const build of builds)for(const slot of build.slots||[])update(slot,slot);
  if(ctx.locked){
   const teams=s.battleTeams[phaseKey],team=structuredClone(teams[c.playerId]);
   for(const slot of team.lockedSlots||[])update(slot,slot.setSnapshot);
   s.battleTeams={...s.battleTeams,[phaseKey]:{...teams,[c.playerId]:team}};
  }
 }else if(!blocked&&option.kind==='rite'){
  // Graveyard created one status per affected copy. Keep its original identity for expiry and undo.
  Object.assign(curse,{currentTransferId:id,targetPlayerId:recipient.trainerId,targetPokemonId:recipient.id,targetPokemonName:recipient.name,
   selectedRosterInstanceId:recipient.id,selectedRosterInstanceIds:[recipient.id],affectedRosterInstanceIds:[recipient.id]});
  if(ctx.locked){
   try{require('./class-current-transfer-rite-repair').open(s,c.playerId,recipient,curse,id,now);}
   catch(error){return fail(error.message);}
  }
 }else if(!blocked){
  let moved;
  try{
   rebasedStatuses=detachCurse(s,curse,donor);
   moved=attachCurse(s,curse,recipient,id,now);
  }catch(error){return fail(error.message);}
  try{require('./class-current-transfer-locked').apply(s,c.playerId,donor.id,recipient.id,curse,moved,now);}catch(error){return fail(error.message);}
 }
 const source=ctx.source;
 s.currentTransferUses.push({id,kind:option.kind,playerId:c.playerId,pokemonId:donor.id,targetPokemonId:recipient.id,buffId:c.buffId,...(rebasedStatuses?.length?{rebasedStatuses}:{}),blocked,classInstanceId:source.instanceId,classSourceKind:source.kind,series:s.series,gym:Number(s.gym),createdAt:now});
 if(continuation){s.interactionEvents=s.interactionEvents.filter(e=>e.id!==id);if(s.liveTable.currentPendingEventId===id)s.liveTable.currentPendingEventId='';}
 s.log=s.log.filter(r=>r.id!==id);s.log.unshift({id,type:'current-transfer',action:'class',category:'classes',playerId:c.playerId,series:s.series,gym:s.gym,phase:'battle',timestamp:now,undoable:true,item:blocked?`Current Transfer prevented: ${effectName} stays on ${donor.name}.`:`Current Transfer: ${effectName} · ${donor.name} → ${recipient.name}.`});
 let linkLoss;
 if(!blocked&&require('./perk-runtime').linkedAssignment(s,recipient.id)){
  const original=penalty?recipient.effectBuffs.find(b=>b.id===c.buffId):curse;
  const prior={...s};
  const removed=require('./perk-goated').applied(game.state,s,original.actorPlayerId||original.sourcePlayerId,
    original.sourceEffectId||original.sourceEventId||id,[recipient.id],now);
  if(removed.length){
   linkLoss=require('./victory-road-all-in-consequences').diff(prior,s);
   s.log[0].item+=' Call Of The Goated ended for '+recipient.name+'.';
  }
 }
 next.undoFoundation.decisions=next.undoFoundation.decisions.filter(d=>d.id!==id);
 next.undoFoundation.decisions.push({id,...(linkLoss?{linkLoss}:{}),type:'undoCurrentTransfer',curseTransfer:true,playerId:c.playerId,pokemonIds:ids,series:s.series,gym:Number(s.gym),status:'available',team:teamStamp(next,c.playerId,ids),statusPatches:changedRows(beforeStatuses,s.lingeringStatuses),presencePatches:counter.patches(s,beforePresence),paydayPaymentId:payment?.id||''});
 if((penalty||curse.type==='curse-devolve')&&!blocked)next.undoFoundation.decisions.at(-1).pokemonPatches=changedRows(game.state.pokemonRecords.filter(p=>ids.includes(p.id)),s.pokemonRecords.filter(p=>ids.includes(p.id)));
 if(!continuation)next.currentTransferReceipts.push({userId,requestId:c.requestId,fingerprint:JSON.stringify([c.playerId,c.pokemonId,c.targetPokemonId,c.buffId])});
 if(beforeLocked&&!blocked){const d=next.undoFoundation.decisions.at(-1);d.beforeLocked=beforeLocked;d.afterLocked=require('./class-current-transfer-locked').capture(s,c.playerId);}
 if(!blocked&&!penalty&&curse.type==='curse-silencing')require('./class-fairy-tale').capture(game.state,next,next.undoFoundation.decisions.at(-1),s.lingeringStatuses.filter(r=>r.type===curse.type).map(r=>r.id));
 next.version++;next.updatedAt=now;return {ok:true,game:next};
}
function resume(game,event,input,now){
 const receipt=game.currentTransferReceipts?.find(r=>r.pendingEventId===event.id);
 if(!receipt||!require('./room-authority').controlledTrainerIds(game,receipt.userId).includes(event.actorPlayerId))return {ok:false,status:409,error:'This transfer no longer has an authorized owner.'};
 const command=event.payload.guardianResume;
 const pending=game.undoFoundation?.decisions.find(d=>d.id===event.id&&d.type==='undoCurrentTransfer'&&d.pending&&d.status==='available');
 const copy=pending?.quickChange;
 const copySource=copy&&require('./class-actor-performances').pendingSource(game,copy,event.actorPlayerId,'engineer.current-transfer');
 const source=require('./class-current-transfer').context(game,event.actorPlayerId,copySource)?.source;
 if(!source||!pending||copy&&!copySource||!equal(command,pending.event.payload.guardianResume)||
    !equal({instanceId:source.instanceId,kind:source.kind},event.payload.currentTransferSource))return {ok:false,status:409,error:'The transfer source changed. Undo this pending transfer first.'};
 const result=execute(game,receipt.userId,command,now,event,copySource);
 // Resolution replaces the pending decision under the same ID.
 if(result.ok&&copy){
  result.game.undoFoundation.decisions.findLast(d=>d.id===event.id).quickChange=copy;
  result.game.state.log.find(l=>l.id===event.id).item+=copy.mode==='support'?' · Supporting Cast':' · Quick Change';
 }
 return result;
}
function reason(game,d){
 if(d.linkLoss&&require('./victory-road-all-in-consequences').reason(game.state,d.linkLoss))return 'Undo later changes to the linked Pokémon first.';
 if(d.afterLocked&&!require('./class-current-transfer-locked').matches(game.state,d.playerId,d.afterLocked))return 'Undo later locked-set or move choices before Current Transfer.';
 if(game.state.series!==d.series||Number(game.state.gym)!==d.gym||!equal(teamStamp(game,d.playerId,d.pokemonIds),d.team))return 'Undo later Pokémon or team changes before Current Transfer.';
 if(d.pending)return equal(game.state.interactionEvents?.find(e=>e.id===d.id),d.event)?'':'This protection choice changed.';
 if(!game.state.currentTransferUses?.some(r=>r.id===(d.parentTransferId||d.id))||(d.statusPatches||[]).some(p=>!equal(game.state.lingeringStatuses?.find(r=>r.id===p.id)||null,p.after))||(d.presencePatches||[]).some(p=>!counter.matches(game.state,p)))return 'Undo later Curse or protection changes before Current Transfer.';
 return d.paydayPaymentId?require('./payday-costs').undoReason(game,d.paydayPaymentId):'';
}
function reverse(game,d){
 if(d.linkLoss)game.state=require('./victory-road-all-in-consequences').reverse(game.state,d.linkLoss);
 for(const p of d.pokemonPatches||[]){const i=game.state.pokemonRecords.findIndex(r=>r.id===p.id);if(i>=0)game.state.pokemonRecords[i]=structuredClone(p.before);}
 if(d.beforeLocked)require('./class-current-transfer-locked').restore(game.state,d.playerId,d.beforeLocked);
 for(const p of d.statusPatches||[]){const i=game.state.lingeringStatuses.findIndex(r=>r.id===p.id);if(p.before){if(i<0)game.state.lingeringStatuses.push(structuredClone(p.before));else game.state.lingeringStatuses[i]=structuredClone(p.before);}else if(i>=0)game.state.lingeringStatuses.splice(i,1);}
 for(const p of d.presencePatches||[])counter.restore(game.state,p);
 game.state.currentTransferUses=(game.state.currentTransferUses||[]).filter(r=>r.id!==d.id);
 game.state.interactionEvents=(game.state.interactionEvents||[]).filter(e=>e.id!==d.id);if(game.state.liveTable?.currentPendingEventId===d.id)game.state.liveTable.currentPendingEventId='';
 if(d.paydayPaymentId){const restored=require('./payday-costs').reverse(game,d.paydayPaymentId);game.state.players=restored.state.players;game.state.moneyLedger=restored.state.moneyLedger;game.paydayPaymentReceipts=restored.paydayPaymentReceipts;}
}
function snapshotConflict(game,incoming){
 const ids=new Set((game.state?.currentTransferUses||[]).filter(r=>['curse','rite'].includes(r.kind)).flatMap(r=>[r.buffId,...(r.rebasedStatuses||[])]));
 const rows=s=>(s?.lingeringStatuses||[]).filter(r=>ids.has(r.id)||r.currentTransferOriginStatusId);
 if(!equal(rows(game.state),rows(incoming)))return 'Transferred Curses require authoritative commands.';
 const windows=state=>Object.entries(state?.phaseState||{}).flatMap(([key,p])=>(p.battlePhase?.revisionWindows||[]).filter(w=>w.requiredChange?.currentTransferId).map(w=>({key,id:w.id,status:w.status,playerId:w.affectedPlayerId,pokemonId:w.affectedPokemonRecordId,phase:w.phase,source:w.requiredChange,scope:w.allowedScope,baseline:w.scopeBaseline})));
 if(!equal(windows(game.state),windows(incoming)))return 'Current Transfer repairs require authoritative commands.';
 for(const [key,phase] of Object.entries(game.state?.phaseState||{}))if((phase.battlePhase?.revisionWindows||[]).some(w=>w.requiredChange?.currentTransferId&&w.status==='open')&&(incoming.series!==game.state.series||incoming.gym!==game.state.gym||incoming.phaseState?.[key]?.currentPhase!==phase.currentPhase||incoming.phaseState?.[key]?.battlePhase?.substep!==phase.battlePhase.substep))return 'Finish Current Transfer set repairs before advancing.';
 const devolved=new Set((game.state?.currentTransferUses||[]).filter(r=>game.state.lingeringStatuses?.some(s=>s.id===r.buffId&&s.type==='curse-devolve')).flatMap(r=>[r.pokemonId,r.targetPokemonId]));
 for(const id of devolved){
  const before=game.state.pokemonRecords?.find(p=>p.id===id),after=incoming?.pokemonRecords?.find(p=>p.id===id);
  if(!before||!after||!equal(before.temporarySpeciesOverlay||null,after.temporarySpeciesOverlay||null))return 'Transferred Devolve forms require authoritative commands.';
 }
 return '';
}
function captureChoice(before,after,entry,status){const playerId=entry.playerIds[0],ids=(after.state.pokemonRecords||[]).filter(p=>p.trainerId===playerId).map(p=>p.id),locked=require('./class-current-transfer-locked');return {id:entry.id,type:'undoCurrentTransfer',curseTransfer:true,parentTransferId:status.currentTransferId,playerId,pokemonIds:ids,series:after.state.series,gym:Number(after.state.gym),status:'available',team:teamStamp(after,playerId,ids),beforeLocked:locked.capture(before.state,playerId),afterLocked:locked.capture(after.state,playerId),statusPatches:changedRows(before.state.lingeringStatuses||[],after.state.lingeringStatuses||[]),presencePatches:[]};}
module.exports={options,detachCurse,attachCurse,execute,resume,reason,reverse,snapshotConflict,captureChoice};
