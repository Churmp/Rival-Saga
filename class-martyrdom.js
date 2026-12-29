'use strict';
// Server-side input to the End of Sabotage transaction. Keep each exact
// recipient separate from the status identity until allocation and billing.
const effects=require('./token-control-effects');
const {sabotage,key}=require('./class-sage-sabotage');
const cash=require('./cash-income');
// Current Transfer creates a new exact status but keeps the source Curse's
// application time. Only a recorded transfer of this Sabotage's Curse counts.
function includeTransfers(game,sources){
  const s=game.state;
  for(const event of s.interactionEvents||[]){
    if(event.sourceType!=='emergency-exit'||event.status!=='resolved'||key(event)!==key(s))continue;
    const {movedStatusId,rootId,shift}=event.payload;
    if(!movedStatusId||sources.get(shift?.buffId)!==rootId)continue;
    const moved=s.lingeringStatuses.find(r=>r.id===movedStatusId&&r.emergencyExitId===event.id);
    if(moved?.isCurse&&moved.sourceEffectId===rootId&&moved.targetPokemonId===shift.targetPokemonId&&
       moved.targetPlayerId===event.actorPlayerId)sources.set(moved.id,rootId);
  }
  for(const use of s.currentTransferUses||[]){
    if(use.kind!=='curse'||use.blocked||key(use)!==key(s))continue;
    const decision=game.undoFoundation?.decisions.find(d=>d.id===use.id&&d.type==='undoCurrentTransfer'&&
      d.status==='available'&&d.curseTransfer&&d.playerId===use.playerId);
    for(const patch of decision?.statusPatches||[]){
      const r=patch.after;
      if(patch.before||!r?.isCurse||r.currentTransferId!==use.id||r.targetPlayerId!==use.playerId||
        r.targetPokemonId!==use.targetPokemonId||!r.sourceEffectId||sources.get(r.currentTransferOriginStatusId)!==r.sourceEffectId)continue;
      sources.set(r.id,r.sourceEffectId);
    }
  }
}
function candidates(game,playerId){
  const s=game.state;
  if(!sabotage(s))return [];
  const source=require('./class-ability-source').forNative(s,playerId,'sage.martyrdom');
  if(source?.kind!=='primary'||!source.record)return [];
  const context={state:s,series:s.series,gym:Number(s.gym),phase:'battle',seriesOrder:s.seriesOrder};
  const sources=new Map();
  for(const e of s.interactionEvents||[]){
    if(e.status!=='resolved'||e.resolution!=='resolved')continue;
    const aura=['silencing-aura','ability-hex'].includes(e.payload?.classAbility)&&game.undoFoundation?.decisions.some(d=>
      d.type==='undoRefereeResolution'&&d.status==='available'&&d.activityId===e.id&&d.auraSabotage===key(s));
    if(!aura&&game.refereeDeclarationReceipts?.[e.id]?.sabotageGym!==key(s))continue;
    // Knock Off is a completed inventory loss, including hits on a TM.
    if(e.payload?.tokenId==='knock-off-curse')continue;
    for(const statusId of e.payload?.persistentStateIds||[])sources.set(statusId,e.id);
  }
  includeTransfers(game,sources);
  const rows=[];
  for(const status of effects.activeStatuses(s,context)){
    if(status.type==='curse-purge'||status.payload?.globalPurge||!sources.has(status.id)||sources.get(status.id)!==status.sourceEffectId)continue;
    if(['embargo','cold-wave-suppression','infestation'].includes(status.type)){
      if(status.targetPlayerId!==playerId&&s.players.some(p=>p.id===status.targetPlayerId))
        rows.push({statusId:status.id,trainerId:status.targetPlayerId});
      continue;
    }
    if(!effects.veteranBlocksEffect(status)&&status.type!=='dragons-presence')continue;
    for(const p of s.pokemonRecords||[]){
      if(p.trainerId===playerId||['Released','Removed'].includes(p.status))continue;
      const applied=status.type==='curse-devolve'?require('./class-current-transfer-devolve').layers(s,p,status.id):
        effects.statusAffectsPokemon(status,p,context);
      if(applied)rows.push({statusId:status.id,trainerId:p.trainerId,pokemonId:p.id});
    }
  }
  // Foresight stays private. Only move exact marker membership, never a set.
  for(const m of game.privateGameplayRecords||[]){
    if(m.kind!=='foresight-marker'||m.status!=='active'||m.revokedAt||game.refereeDeclarationReceipts?.[m.sourceEffectId]?.sabotageGym!==key(s)||
      !s.interactionEvents?.some(e=>e.id===m.sourceEffectId&&e.resolution==='resolved'&&e.payload?.tokenId==='foresight-curse'))continue;
    for(const pokemonId of [...m.selectedRosterInstanceIds,...(m.markedRosterInstanceIds||[])]){
      const p=s.pokemonRecords.find(p=>p.id===pokemonId);
      if(!p||p.trainerId===playerId||m.excludedRosterInstanceIds?.includes(pokemonId))continue;
      rows.push({statusId:m.id,marker:true,trainerId:p.trainerId,pokemonId});
    }
  }
  return rows;
}

// Quote only confirmed removals. A Forced Payment may cross zero and the
// recipient's existing income reductions still apply.
function payment(state,trainerId,sageId,count){
  const payer=state.players.find(p=>p.id===trainerId),sage=state.players.find(p=>p.id===sageId);
  if(!payer||!sage||payer===sage||!Number.isSafeInteger(count)||count<=0)throw Error('Restore the removed effects and their owners.');
  const debit=cash.payment(payer.balance,2000*count,cash.forcedPayment);
  const income=cash.quote(state,sageId,-debit.amount);
  if(!Number.isSafeInteger(sage.balance)||!Number.isSafeInteger(sage.balance+income.amount))throw Error('Restore a valid Sage balance.');
  return {debit:{...debit,playerId:trainerId},credit:{...income,playerId:sageId,balanceBefore:sage.balance,balanceAfter:sage.balance+income.amount}};
}
const teams=require('./team-rule-context');
const context=s=>({state:s,series:s.series,gym:Number(s.gym),phase:'battle',seriesOrder:s.seriesOrder});
const species=p=>require('./pokemon-identity').pokemonRuleKey(p.name||p.currentSpecies);
const label=p=>p.nickname||p.currentSpecies||p.name;
const parent=p=>require('./devolve-authority').preEvolutionFor(require('./team-form-rules').committedSpecies(p));

function legal(s,status,p){
  if(status.identityBound||status.nontransferable||status.nonTransferable||status.transferable===false)return false;
  if(!effects.standardCurseTarget(s,p,context(s)).ok||p.rental||p.silphCoStatus?.status)return false;
  if(status.type==='private-foresight-marker')return !status.selectedRosterInstanceIds.includes(p.id)&&!status.markedRosterInstanceIds?.includes(p.id);
  if(status.type==='curse-ability-hex'&&!require('./class-ability-hex').lockedSlot(s,p.trainerId,p.id))return false;
  if(status.type==='curse-devolve'&&!parent(p).ok)return false;
  if(status.type==='dragons-presence'&&!p.effectBuffs?.some(b=>b.id===status.payload?.buffId))return false;
  const active=effects.activeStatuses(s,context(s));
  if(status.payload?.forcedItem&&!effects.forcedItemCurseTarget(s,p,context(s)).ok)return false;
  return !active.some(r=>r.type===status.type&&effects.statusAffectsPokemon(r,p,context(s)));
}

// One row for each actual application. A Trainer status never expands into
// party slots. Conflicts are rechecked against the complete allocation.
function plan(game,id){
  const s=game.state,roster=teams.activeRoster(s,id);
  return candidates(game,id).map(row=>{
    const status=(row.marker?game.privateGameplayRecords:s.lingeringStatuses).find(r=>r.id===row.statusId);
    const p=s.pokemonRecords.find(p=>p.id===row.pokemonId);
    const trainer=s.players.find(t=>t.id===row.trainerId);
    const targets=p?roster.filter(q=>legal(s,status,q)).map(q=>({
      id:q.id,name:label(q),slot:status.payload?.forcedItem?'item:'+species(q):(row.marker?status.id:status.type)+':'+q.id
    })):[];
    return {...row,name:row.marker?'Foresight':status.name||status.type,owner:trainer.name,recipient:p?label(p):'',targets};
  });
}
function allocate(rows,choices){
  if(!Array.isArray(choices)||choices.length!==rows.length)throw Error('Refresh the Martyrdom allocations.');
  const used=new Set();
  for(const [i,r] of rows.entries()){
    if(choices[i]==='')continue;
    const selected=r.targets.find(t=>t.id===choices[i]);
    if(!selected||used.has(selected.slot))throw Error('Choose a legal recipient for each absorbed effect.');
    used.add(selected.slot);
  }
  if(rows.some((r,i)=>!choices[i]&&r.targets.some(t=>!used.has(t.slot))))
    throw Error('Absorption is required whenever a legal recipient remains.');
}

function settleMoney(s,playerId,rows,id,now){
  const counts=new Map(),ledger=[];
  for(const r of rows)counts.set(r.trainerId,(counts.get(r.trainerId)||0)+1);
  for(const [trainerId,count] of counts){
    const {debit,credit}=payment(s,trainerId,playerId,count);
    for(const change of [debit,credit]){
      s.players.find(p=>p.id===change.playerId).balance=change.balanceAfter;
      ledger.push({...change,id:id+':payment:'+ledger.length,linkedEventId:id,sourceType:'sage-martyrdom',
        sourceLabel:'Martyrdom',effectCount:count,beneficiaryId:trainerId,direction:change===debit?'spend':'gain',
        series:s.series,gym:Number(s.gym),phase:'battle',timestamp:now});
    }
  }
  (s.moneyLedger||=[]).unshift(...ledger);
  return ledger;
}

// The sacrifice is intrinsic. Do not invoke selectable or automatic defenses.
function absorb(s,player,row,recipientId,id,now){
  const origin=s.lingeringStatuses.find(t=>t.id===row.statusId);
  const moved={...structuredClone(origin),id,sourceEffectId:id,martyrdomOriginId:origin.id,
    targetPlayerId:player.id,targetPlayerName:player.name};
  // A species Curse can supply more than one exact application.
  delete moved.martyrdomRemovedBy;
  // Follow-up set repairs belong to Martyrdom, not to the Engineer's transfer.
  delete moved.emergencyExitId;
  delete moved.currentTransferId;
  delete moved.currentTransferOriginStatusId;
  origin.martyrdomRemovedBy=id;
  if(!row.pokemonId){
    Object.assign(origin,{status:'removed',removedAt:now,removedByEventId:id});
    if(moved.payload?.suppressedSystem==='class')Object.assign(moved.payload,{
      suppressedClassName:player.trainerClass,suppressedClassInstanceId:player.trainerClassInstanceId});
    if(!effects.activeStatuses(s,context(s)).some(t=>t.type===origin.type&&t.targetPlayerId===player.id&&
      t.payload?.suppressedSystem===origin.payload?.suppressedSystem))s.lingeringStatuses.push(moved);
    return;
  }
  const donor=teams.findPokemon(s,row.pokemonId);
  const target=recipientId&&teams.findPokemon(s,recipientId);
  origin.excludedRosterInstanceIds=[...new Set([...(origin.excludedRosterInstanceIds||[]),donor.id])];
  if(origin.type==='curse-devolve')require('./class-current-transfer-devolve').remove(s,donor,origin.id);
  if(!target)return;
  const scope={selectedRosterInstanceId:target.id,selectedRosterInstanceIds:[target.id],
    affectedRosterInstanceIds:[target.id],excludedRosterInstanceIds:[]};
  Object.assign(moved,scope,{targetPokemonId:target.id,targetPokemonName:target.name,targetPokemonNameKey:species(target),
    speciesId:species(target),selectedSpeciesId:species(target),selectedTargetType:'pokemon',applicationScope:'selectedRosterInstances'});
  moved.payload={...moved.payload,...scope,consideredRosterInstanceIds:[target.id],sourceEffectId:id};
  if(moved.contractRetainedRosterInstanceIds)moved.contractRetainedRosterInstanceIds=[target.id];
  if(moved.type==='curse-devolve'){
    const previous=parent(target);
    if(!previous.ok)throw Error(previous.reason);
    moved.payload.devolvedSpeciesName=previous.speciesName;
    moved.payload.restorationSnapshots=[{rosterInstanceId:target.id,originalSpeciesName:target.currentSpecies||target.name,
      originalName:target.name,originalTemporarySpeciesOverlay:structuredClone(target.temporarySpeciesOverlay||null)}];
    target.temporarySpeciesOverlay={status:'active',sourceStatusId:id,speciesName:previous.speciesName,
      originalSpeciesName:target.currentSpecies||target.name,createdAt:now};
  }
  s.lingeringStatuses.push(moved);
  return moved;
}
module.exports={candidates,payment,plan,allocate,absorb,settleMoney};

