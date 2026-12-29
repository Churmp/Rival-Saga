(function(root,factory){
  if(typeof module==='object'&&module.exports)module.exports=factory(require('./perk-runtime'),require('./token-control-effects'),require('./cash-income'),require('./pokemon-identity'));
  else root.SagaInsuranceFraud=factory(root.SagaPerkRuntime,root.rivalSagaControlTokenEffects,root.SagaCashIncome,root.SagaPokemonIdentity);
})(typeof globalThis!=='undefined'?globalThis:this,function(perks,effects,cash,identity){
'use strict';
const {quote}=cash,{pokemonRuleKey}=identity;

function settle(before,state,activity,resolution,now){
  if(resolution.result!=='resolved'||resolution.duplicateResolution||resolution.refunded)return;
  const payload=activity.payload,token=payload.tokenId,actor=activity.actorPlayerId;
  if(!actor || !before.players.some(p=>p.id!==actor && perks.has(before,p.id,'insurance-fraud')))return;
  return award(before,state,activity,affectedPlayers(before,state,activity,resolution),now);
}
function affectedPlayers(before,state,activity,resolution){
  const payload=activity.payload,token=payload.tokenId;
  const recipients=new Set();
  const previousOwner=id=>before.pokemonRecords?.find(p=>p.id===id)?.trainerId;
  if(token==='taunt' && resolution.forcedDeclarationId){
    for(const id of resolution.affectedPlayerIds || [payload.targetPlayerId])recipients.add(id);
  }else if(token==='foresight-curse'){
    for(const id of resolution.resultData?.affectedRosterInstanceIds||[])recipients.add(previousOwner(id));
  }else if(['embargo','cold-wave'].includes(token)){
    for(const status of state.lingeringStatuses||[]){
      if(resolution.statusIds?.includes(status.id)&&status.type===(token==='cold-wave'?'cold-wave-suppression':token))
        recipients.add(status.targetPlayerId);
    }
  }else if(['clear-smog','common-candy','steal-token','wicked-blow'].includes(token)){
    for(const id of resolution.appliedPokemonIds||[payload.targetPokemonId])recipients.add(previousOwner(id));
  }else if(token==='surging-strikes'){
    for(const outcome of resolution.outcomes||[])if(outcome.result==='resolved')recipients.add(outcome.playerId);
  }else if(token==='revenge'||token==='champion-s-tribute'){
    for(const id of resolution.resultData?.releasedPokemonIds||[])recipients.add(previousOwner(id));
    const destroyed=new Set(resolution.resultData?.destroyedInventoryIds||[]);
    for(const player of before.players)if(player.inventory?.some(item=>destroyed.has(item.id)))recipients.add(player.id);
  }else if(token==='knock-off-curse' && resolution.appliedPokemonIds){
    for(const id of resolution.appliedPokemonIds)recipients.add(previousOwner(id));
  }else if(token==='knock-off-curse' && resolution.resultData?.destroyedInventoryRecordId){
    recipients.add(previousOwner(resolution.resultData.targetPokemonId));
  }else if(token==='arena-trap'){
    for(const status of state.lingeringStatuses||[])if(resolution.statusIds?.includes(status.id)&&status.payload?.forcedTeamMember)
      recipients.add(previousOwner(status.targetPokemonId));
  }else if(token==='incinerate'){
    for(const selected of payload.resourceSelections||[]){
      const owns=s=>s.players.find(p=>p.id===selected.playerId)?.inventory?.some(item=>item.id===selected.resourceId);
      if(owns(before)&&!owns(state))recipients.add(selected.playerId);
    }
  }else if(['toxic-curse','flame-curse','iron-ball-curse','imprison-curse','silencing-curse','haze-curse','devolve-token','inverse-candy'].includes(token)){
    const options={state,series:state.series,gym:state.gym,keyForSpecies:pokemonRuleKey,seriesOrder:state.seriesOrder||[]};
    for(const status of state.lingeringStatuses||[]){
      if(!status.isCurse||!resolution.statusIds?.includes(status.id))continue;
      const appliedIds=new Set(status.affectedRosterInstanceIds||[]);
      for(const p of state.pokemonRecords||[]){
        if(appliedIds.size && !appliedIds.has(p.id))continue;
        if(!['Released','Removed'].includes(p.status)&&effects.statusAffectsPokemon(status,p,options))recipients.add(p.trainerId);
      }
    }
  }
  return recipients;
}

function award(before,state,activity,recipients,now){
  const actor=activity.actorPlayerId,rows=[];
  if(!actor||!before.players.some(player=>player.id===actor))return rows;
  for(const id of new Set(recipients)){
    if(!id||id===actor||!perks.has(before,id,'insurance-fraud'))continue;
    if((state.moneyLedger||[]).some(row=>row.playerId===id&&row.sourceType==='insurance-fraud'&&!row.undone&&row.series===state.series&&Number(row.gym)===Number(state.gym)))continue;
    const player=state.players.find(p=>p.id===id),income=quote(state,id,3000),balanceBefore=Number(player.balance||0);
    const balanceAfter=balanceBefore+income.amount;
    if(!Number.isSafeInteger(balanceBefore)||!Number.isSafeInteger(balanceAfter))throw Error('Insurance Fraud requires a valid Trainer balance.');
    state.players=state.players.map(p=>p.id===id?{...p,balance:balanceAfter}:p);
    const row={...income,id:['insurance-fraud',activity.id,id,state.series,state.gym].join(':'),playerId:id,sourceEffectId:activity.id,
      direction:'gain',sourceType:'insurance-fraud',sourceLabel:'Insurance Fraud',series:state.series,gym:state.gym,
      phase:activity.phase,timestamp:now,balanceBefore,balanceAfter};
    state.moneyLedger=[row,...(state.moneyLedger||[])];rows.push(row);
  }
  return rows;
}
function applyRosterEntry(state,pokemon,now){
  const payments=[];
  if((pokemon.rosterType||'Active')!=='Active'||['Released','Removed'].includes(pokemon.status))return payments;
  const options={state,series:state.series,gym:state.gym,phase:state.currentPhase,seriesOrder:state.seriesOrder||[],keyForSpecies:pokemonRuleKey};
  for(const status of state.lingeringStatuses||[]){
    if(!status.isCurse||!status.id||!status.sourceEffectId||status.applicationScope!=='globalSpecies')continue;
    if(!['curse-toxic-orb','curse-flame-orb','curse-iron-ball','curse-imprison','curse-silencing','curse-haze'].includes(status.type))continue;
    if(status.affectedRosterInstanceIds?.includes(pokemon.id)||pokemon.appliedRosterCurseIds?.includes(status.id))continue;
    if(!effects.statusAffectsPokemon(status,pokemon,options))continue;
    // Record an actual first-entry prevention on the entering Pokémon. Losing
    // Herbalist later cannot replay the Curse or change earlier applications.
    if(effects.herbalistProtects(state,pokemon)){
      (pokemon.preventedRosterCurseIds||=[]).push(status.id);
      continue;
    }
    if(effects.pokemonHasCurseImmunity(state,pokemon,options)
      ||effects.pokemonHasVeteranProtection(state,pokemon)||effects.safeHavenProtects(state,pokemon.id,status.actorPlayerId,options))continue;
    pokemon.appliedRosterCurseIds=[...(pokemon.appliedRosterCurseIds||[]),status.id];
    payments.push(...award(state,state,{id:status.sourceEffectId,actorPlayerId:status.actorPlayerId,phase:options.phase},[pokemon.trainerId],now));
  }
  return payments;
}
function restrictedOwner(state,status,phase){
  const pokemon=state.pokemonRecords?.find(p=>p.id===status.targetPokemonId);
  if(!pokemon||pokemon.rental||['Released','Removed'].includes(pokemon.status))return;
  if(effects.statusAffectsPokemon(status,pokemon,{state,series:state.series,gym:state.gym,seriesOrder:state.seriesOrder,phase}))return pokemon.trainerId;
}
function activateScheduledEffects(previous,state,patch,now){
  if(!previous?.lingeringStatuses?.length)return;
  const order=state.seriesOrder||[state.series];
  if(effects.gymDistance(previous.series,previous.gym,state.series,state.gym,order)!==1)return;
  for(const status of previous.lingeringStatuses||[]){
    const embargo=status.type==='embargo'&&status.payload?.totalEmbargo;
    const hostileFormat=status.type==='victory-road-format'&&status.payload?.startsAfterGyms===1
      &&['bluntmons','monotype','type-clause'].includes(status.format);
    const newTricks=status.type==='instance-restrict'&&status.payload?.newTricks&&status.payload.startsAfterGyms===1;
    if(!(embargo||newTricks||hostileFormat)||status.sourceType!=='victory-road'||effects.gymDistance(status.series,status.gym,state.series,state.gym,order)!==1)continue;
    const active=(state.lingeringStatuses||[]).find(current=>current.id===status.id&&effects.statusIsActive(current,{series:state.series,gym:state.gym,seriesOrder:order}));
    if(!active)continue;
    const owner=newTricks?restrictedOwner(state,active,'start'):active.targetPlayerId;
    const rows=award(state,state,{id:status.sourceEffectId,actorPlayerId:status.actorPlayerId,phase:'start'},[owner],now);
    if(rows.length)(patch.cash||=[]).push(...rows);
  }
}
return {settle,award,affectedPlayers,activateScheduledEffects,restrictedOwner,applyRosterEntry};
});
