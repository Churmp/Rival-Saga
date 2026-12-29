'use strict';
// Development before Team Lock; standard persistent Curses through Team Preview.
// Other status families retain their separate source-preserving integrations.
const {randomUUID}=require('node:crypto'),equal=require('node:util').isDeepStrictEqual;
const transferRules=require('./current-transfer-contracts');
const key=s=>`${s.series}:G${Number(s.gym)}`;
function context(game,playerId,copySource){
 const s=game.state,phase=s.phaseState?.[key(s)],source=copySource||require('./class-ability-source').forAbility(s,playerId,'engineer.current-transfer');
 const locked=Boolean(s.battleTeams?.[key(s)]?.[playerId]?.locked||game.serverLockedTeams?.[key(s)]?.includes(playerId));
 if(!source?.record||phase?.currentPhase!=='battle'||!['teamPreparation','teamSubmissionLock','teamLock','sabotage','teamPreview'].includes(phase.battlePhase?.substep))return null;
 if(locked&&!s.battleTeams?.[key(s)]?.[playerId]?.locked)return null;
 const dex=require('pokemon-showdown').Dex,forms=require('./team-form-rules');
 const pool=locked?(s.pokemonRecords||[]).filter(p=>p.trainerId===playerId&&!['Released','Removed'].includes(p.status)&&!p.rental&&!p.reserved&&!p.breederStatus?.status&&!p.dragonDenStatus?.status&&!p.silphCoStatus?.status):require('./temporary-action-options').reassignmentPokemon(s,playerId);
 const roster=pool.filter(p=>require('./team-build-validation').permanentlyOwned(s,p,playerId)&&(p.rosterType||'Active')==='Active'
   &&(s.pokemonRecords||[]).filter(q=>q.id===p.id).length===1
   &&dex.species.get(forms.committedSpecies(p)).types.some(t=>['Electric','Steel'].includes(t)));
 return {source,roster,locked,developmentAllowed:!locked&&phase.battlePhase?.substep==='teamPreparation'};
}
function view(game,playerId,copySource){
 const ctx=context(game,playerId,copySource);if(!ctx)return null;
 const s=game.state,ids=new Set(ctx.roster.map(p=>p.id));
 const legality=require('./reassignment-legality');
 const temporary=ctx.roster.flatMap(p=>(p.effectBuffs||[]).filter(b=>b.id&&b.status==='active'&&b.duration==='gym'
   &&b.series===s.series&&Number(b.gym)===Number(s.gym)&&legality.frontierOffer(b,true)?.temporary
   &&!b.identityBound&&!b.nontransferable&&!b.nonTransferable&&b.transferable!==false&&b.reassignable!==false
   &&!b.sourceStatusId&&!b.targetPokemonId&&!b.rosterInstanceId&&!b.expiresAt&&!b.durationGyms&&!b.eligibility&&!b.constraints
   &&(!b.pokemonRecordId||b.type==='moveGrant'&&b.pokemonRecordId===p.id))
  .map(b=>({pokemonId:p.id,pokemonName:p.name,buffId:b.id,label:b.label||b.type,type:b.type,duration:'gym',
   targetIds:ctx.roster.filter(target=>target.id!==p.id&&legality.targetAllowed(s,b,target,{allowTemporary:true})).map(target=>target.id)})));
 const evCaps=ctx.roster.flatMap(p=>(p.effectBuffs||[]).filter(b=>b.id&&b.type==='evCapBonus'&&Number.isSafeInteger(b.amount)&&b.amount>0
   &&b.duration==='permanent'&&(!b.status||b.status==='active')&&b.permanent!==false
   &&!b.identityBound&&!b.nontransferable&&!b.nonTransferable&&b.transferable!==false&&b.reassignable!==false
   &&!b.sourceStatusId&&!b.targetPokemonId&&!b.pokemonRecordId&&!b.rosterInstanceId
   &&!b.expiresAt&&!b.expiresAtSeries&&!b.expiresAtGym&&!b.expiresAtPhase&&!b.durationGyms&&!b.eligibility&&!b.constraints)
  .map(b=>({pokemonId:p.id,pokemonName:p.name,buffId:b.id,label:b.label||`EV Cap +${b.amount}`,type:b.type,amount:b.amount,
   targetIds:ctx.roster.filter(q=>q.id!==p.id).map(q=>q.id)})));
 const inheritance=ctx.developmentAllowed?ctx.roster.flatMap(p=>{
  const active=require('./inheritance-capture').currentGrants(p);
  if(active.length!==1)return [];
  const [buff]=active;
  if(!buff.id||buff.status!=='active'||buff.duration!=='permanent'||buff.identityBound||buff.transferable===false||
    buff.expiresAt||buff.durationGyms||buff.sourceStatusId||!require('./team-rule-context').grantIsActive(s,buff)||
    buff.nontransferable||buff.nonTransferable||buff.reassignable===false||!buff.sourceEffectId||!buff.donorId||
    !buff.moveNames?.length||!buff.abilityNames?.length)return [];
  const targets=ctx.roster.filter(q=>q.id!==p.id);
  return [{pokemonId:p.id,pokemonName:p.name,buffId:buff.id,type:'inheritance',label:buff.label||'Inheritance',
    targetIds:targets.map(q=>q.id),replacementIds:targets.filter(q=>require('./inheritance-capture').currentGrants(q).length).map(q=>q.id)}];
 }):[];
 const rows=[...inheritance,...require('./temporary-action-options').reassignmentOptions(s,playerId,{allowEncounterBall:true,allowTypePackage:true}),...temporary,...evCaps].filter(row=>ids.has(row.pokemonId)).filter(row=>{
  const buff=ctx.roster.find(p=>p.id===row.pokemonId).effectBuffs.find(b=>b.id===row.buffId);
  return !transferRules.reason(buff)&&!buff.requiresClass&&(!buff.classInstanceId||legality.typePackageGrant(buff))&&!buff.perkId&&!buff.sourceRefId
    &&(s.pokemonRecords||[]).flatMap(p=>p.effectBuffs||[]).filter(b=>b.id===buff.id).length===1;
 }).map(row=>({...row,targetIds:row.targetIds.filter(id=>ids.has(id))})).filter(row=>row.targetIds.length);
 return {playerId,kind:'development',locked:ctx.locked,rosterIds:[...ids],boundEffects:transferRules.inspect(s,ctx.roster,playerId),effects:[...(ctx.developmentAllowed?[...rows,...require('./class-current-transfer-rage').options(s,ctx.roster)]:[]),...require('./class-current-transfer-curse').options(game,ctx.roster)],
  paydayCost:require('./payday-costs').quote(s,{payerId:playerId}).reduce((sum,r)=>sum+r.amount,0)};
}
function checkpoint(game,ids,playerId){
 const s=game.state;
 return structuredClone({pokemon:(s.pokemonRecords||[]).filter(p=>ids.includes(p.id)),phase:s.phaseState?.[key(s)],
  builds:s.teambuilder?.buildsByPlayerId?.[playerId]||[],team:s.battleTeams?.[key(s)]?.[playerId]||null,
  serverLocked:game.serverLockedTeams?.[key(s)]?.includes(playerId)||false});
}
function execute(game,userId,c,now=new Date().toISOString(),copySource){
 const fail=(error,status=409)=>({ok:false,status,error});
 if(!userId)return fail('Sign in before transferring development.',401);
 if(!require('./room-authority').controlledTrainerIds(game,userId).includes(c.playerId))return fail('Only this Trainer may use Current Transfer.',403);
 if(c.command!=='current-transfer'||Object.keys(c).some(k=>!['command','playerId','pokemonId','targetPokemonId','buffId','requestId','expectedVersion','clientId','buildId','windowId','gymId'].includes(k))
   ||![c.playerId,c.pokemonId,c.targetPokemonId,c.buffId,c.requestId].every(v=>typeof v==='string'&&v.trim()&&v.length<=160))return fail('Choose a development effect and a different Electric- or Steel-type Pokémon.',400);
 const fingerprint=JSON.stringify([c.playerId,c.pokemonId,c.targetPokemonId,c.buffId]);
 const prior=game.currentTransferReceipts?.find(r=>r.userId===userId&&r.requestId===c.requestId);
 if(prior)return prior.fingerprint===fingerprint?{ok:true,duplicate:true,game}:fail('This request belongs to another transfer.');
 if(!Number.isInteger(c.expectedVersion)||c.expectedVersion!==game.version)return fail('Refresh before transferring development.');
 if(c.gymId&&c.gymId!==key(game.state))return fail('This transfer belongs to another Gym.');
 if(require('./provisional-declaration-runtime').blockingActivity(game.state))return fail('Finish the pending interaction first.');
 const option=view(game,c.playerId,copySource)?.effects.find(row=>row.pokemonId===c.pokemonId&&row.buffId===c.buffId);
 if(!option?.targetIds.includes(c.targetPokemonId))return fail('This development cannot transfer between those Pokémon now.');
 if(['curse','level-penalty','rite'].includes(option.kind))return require('./class-current-transfer-curse').execute(game,userId,c,now,undefined,copySource);
 const ids=[c.pokemonId,c.targetPokemonId],before=checkpoint(game,ids,c.playerId),id='current-transfer:'+randomUUID();
 const next={...game,state:{...game.state,players:game.state.players.map(p=>({...p})),
  pokemonRecords:game.state.pokemonRecords.map(p=>ids.includes(p.id)?structuredClone(p):p),log:[...(game.state.log||[])],
  currentTransferUses:[...(game.state.currentTransferUses||[])]},currentTransferReceipts:[...(game.currentTransferReceipts||[])],
  undoFoundation:{...(game.undoFoundation||{requests:[],receipts:[]}),decisions:[...(game.undoFoundation?.decisions||[])]}};
 let payment;
 try{payment=require('./payday-costs').commit(next,{payerId:c.playerId,paymentId:'payday:'+id,sourceEffectId:id},now);}catch(error){return fail(error.message);}
 const s=next.state,donor=s.pokemonRecords.find(p=>p.id===c.pokemonId),recipient=s.pokemonRecords.find(p=>p.id===c.targetPokemonId);
 const composite=option.kind==='rage-enhancement';
 const statusPatch=composite?require('./class-current-transfer-rage').move(s,donor,recipient,c.buffId):null;
 const grants=donor.effectBuffs.filter(b=>composite?b.sourceStatusId===c.buffId:b.id===c.buffId);
 donor.effectBuffs=donor.effectBuffs.filter(b=>!grants.includes(b));
 if(option.type==='inheritance')require('./inheritance-capture').replaceCurrent(recipient,id,now);
 for(const buff of grants){
  if(buff.type==='moveGrant'||buff.sourceType==='type-package-training')buff.pokemonRecordId=recipient.id;
  (recipient.effectBuffs||=[]).push(buff);
  if(buff.label&&donor.buffs?.includes(buff.label)){
   if(!donor.effectBuffs.some(b=>b.label===buff.label&&(!b.status||b.status==='active')))donor.buffs=donor.buffs.filter(label=>label!==buff.label);
   if(!recipient.buffs?.includes(buff.label))(recipient.buffs||=[]).push(buff.label);
  }
 }
 const updateLevel=grants.some(b=>b.type==='levelBonus'),updateEvs=grants.some(b=>b.type==='evCapBonus');
 const updatesDrafts=updateLevel||updateEvs;
 if(updatesDrafts){
  const builds=structuredClone(s.teambuilder?.buildsByPlayerId?.[c.playerId]||[]),context=require('./server-team-rules').createValidationContext(s),sets=require('./team-set-rules').create(context);
  for(const build of builds)for(const slot of build.slots||[]){
   const p=s.pokemonRecords.find(p=>p.id===slot.pokemonRecordId);if(!p||!ids.includes(p.id))continue;
   if(updateLevel)slot.level=sets.teambuilderEffectiveLevelForPokemon(p,slot.slotIndex);
   if(updateEvs)slot.evs=sets.normalizeTeamBuildEvs(slot.evs,sets.teambuilderEvCapsForSlot(slot,p,{ignoreCurseOverrides:true}));
  }
  s.teambuilder={...s.teambuilder,buildsByPlayerId:{...s.teambuilder?.buildsByPlayerId,[c.playerId]:builds}};
 }
 const source=context(game,c.playerId,copySource).source;
 s.currentTransferUses.push({id,playerId:c.playerId,pokemonId:c.pokemonId,targetPokemonId:c.targetPokemonId,buffId:c.buffId,...(option.type==='inheritance'?{kind:'inheritance'}:{}),...(composite?{linkedGrantIds:grants.map(g=>g.id)}:{}),
  classInstanceId:source.instanceId,classSourceKind:source.kind,series:s.series,gym:Number(s.gym),createdAt:now});
 s.log.unshift({id,type:'current-transfer',action:'class',category:'classes',playerId:c.playerId,playerIds:[c.playerId],series:s.series,gym:s.gym,phase:'battle',timestamp:now,undoable:true,
  item:`Current Transfer: ${option.label||option.type} · ${donor.name} → ${recipient.name}.`});
 const decision={id,type:'undoCurrentTransfer',updatesDrafts,playerId:c.playerId,pokemonIds:ids,series:s.series,gym:Number(s.gym),status:'available',before,after:checkpoint(next,ids,c.playerId),paydayPaymentId:payment?.id||''};
 if(statusPatch)decision.statusPatch=statusPatch;
 if(!composite){
  const grant={buff:grants[0],playerId:c.playerId,pokemonId:recipient.id,effectName:'Current Transfer',applicationId:id};
  try{
   const patch=require('./perk-tax-collector').collect(next,[grant],now);
   if(patch)decision.taxCollector=patch;
  }catch(error){return fail(error.message);}
 }
 next.undoFoundation.decisions.push(decision);
 next.currentTransferReceipts.push({userId,requestId:c.requestId,fingerprint});next.version++;next.updatedAt=now;return {ok:true,game:next};
}
function reason(game,d){
 if(d.curseTransfer)return require('./class-current-transfer-curse').reason(game,d);
 if(d.statusPatch&&!equal(game.state.lingeringStatuses?.find(s=>s.id===d.statusPatch.after.id),d.statusPatch.after))return 'Undo later enhancement changes before Current Transfer.';
 if(game.state.series!==d.series||Number(game.state.gym)!==d.gym||!equal(checkpoint(game,d.pokemonIds,d.playerId),d.after)
   ||!(game.state.currentTransferUses||[]).some(row=>row.id===d.id))return 'Undo later Pokémon or team changes before Current Transfer.';
 return d.paydayPaymentId?require('./payday-costs').undoReason(game,d.paydayPaymentId):'';
}
function reverse(game,d){
 if(d.curseTransfer)return require('./class-current-transfer-curse').reverse(game,d);
 if(d.statusPatch)game.state.lingeringStatuses=game.state.lingeringStatuses.map(s=>s.id===d.statusPatch.after.id?structuredClone(d.statusPatch.before):s);
 if(d.updatesDrafts||d.evCapTransfer)game.state.teambuilder.buildsByPlayerId[d.playerId]=structuredClone(d.before.builds);
 game.state.pokemonRecords=game.state.pokemonRecords.map(p=>d.pokemonIds.includes(p.id)?structuredClone(d.before.pokemon.find(row=>row.id===p.id)):p);
 game.state.currentTransferUses=(game.state.currentTransferUses||[]).filter(row=>row.id!==d.id);
 if(d.paydayPaymentId){const restored=require('./payday-costs').reverse(game,d.paydayPaymentId);game.state.players=restored.state.players;game.state.moneyLedger=restored.state.moneyLedger;game.paydayPaymentReceipts=restored.paydayPaymentReceipts;}
}
function snapshotConflict(game,incoming){
 if(!equal(transferRules.contractGrants(game.state),transferRules.contractGrants(incoming))||
    !equal(transferRules.contractStatuses(game.state),transferRules.contractStatuses(incoming)))return 'Contract development requires its source command.';
 const uses=game.state?.currentTransferUses||[];
 if(!equal(uses,incoming.currentTransferUses||[]))return 'Current Transfer requires its authoritative command or host undo.';
 const curseConflict=require('./class-current-transfer-curse').snapshotConflict(game,incoming);if(curseConflict)return curseConflict;
 const ids=new Set(uses.flatMap(r=>[r.buffId,...(r.linkedGrantIds||[])]));
 const inheritanceHolders=new Set(uses.filter(r=>r.kind==='inheritance').flatMap(r=>[r.pokemonId,r.targetPokemonId]));
 const composites=new Set(uses.filter(r=>r.linkedGrantIds).map(r=>r.buffId));
 const statuses=s=>(s?.lingeringStatuses||[]).filter(r=>composites.has(r.id));
 if(!equal(statuses(game.state),statuses(incoming)))return 'Transferred enhancements require authoritative commands.';
 const grants=s=>(s?.pokemonRecords||[]).flatMap(p=>(p.effectBuffs||[]).filter(b=>ids.has(b.id)||(b.type==='inheritance'&&inheritanceHolders.has(p.id))).map(b=>[p.id,b]));
 return equal(grants(game.state),grants(incoming))?'':'Transferred development requires authoritative commands.';
}
module.exports={context,view,execute,reason,reverse,snapshotConflict};
