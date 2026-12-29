(function(root,factory){
  if(typeof module==='object' && module.exports)module.exports=factory(require('./team-form-rules'),require('./team-rule-context'),
    require('./pokemon-identity'),require('./token-control-effects'),require('./token-control-controller'),require('./perk-runtime'));
  else root.SagaPerkSpeciesRestrict=factory(root.SagaTeamFormRules,root.SagaTeamRuleContext,root.SagaPokemonIdentity,
    root.rivalSagaControlTokenEffects,root.rivalSagaTokenControlController,root.SagaPerkRuntime);
})(globalThis,function(forms,teams,identity,effects,controller,perks){
  'use strict';
  const series=['Kanto','Johto','Hoenn','Sinnoh','Unova','Kalos','Alola','Galar','Paldea'];
  const key=identity.pokemonRuleKey;
  const context=(state,phase)=>({series:state.series,gym:Number(state.gym),phase,seriesOrder:state.seriesOrder?.length?state.seriesOrder:series,keyForSpecies:key});
  function fielded(state){
    const party=state.battleTeams?.[state.series+':G'+state.gym]||{},entries=[];
    for(const match of state.battleRecords||[]){
      if(match.undone || match.series!==state.series || Number(match.gym)!==Number(state.gym) ||
        !match.winnerId || ![match.player1Id,match.player2Id].includes(match.winnerId))continue;
      for(const side of [1,2]){
        const playerId=match['player'+side+'Id'],team=party[playerId];
        for(const member of match['player'+side+'Pokemon']||[]){
          if(!member?.pokemonId || member.brought===false)continue;
          const slot=team?.lockedSlots?.find(s=>s.pokemonRecordId===member.pokemonId);
          // Older battle records can predate stored Team Locks.
          const species=slot?perks.lockedBattleSpecies(slot):!team?.lockedSlots?.length?member.pokemonName:'';
          if(species)entries.push({species,playerId,pokemonId:member.pokemonId,battleId:match.id});
        }
      }
    }
    return entries;
  }
  function candidates(state,tierFor){
    if(!tierFor || effects.ceasefireReason(state,'restrict') || effects.rosterAmnestyReason(state))return [];
    const opts=context(state,'battle-results'),cap=forms.tierIndex(forms.gymNaturalTier(state)),seen=new Set(),result=[];
    for(const entry of fielded(state)){
      const speciesKey=key(entry.species);
      if(seen.has(speciesKey))continue;
      seen.add(speciesKey);
      if(forms.tierIndex(tierFor(entry.species))<=cap || teams.globalRule(state,entry.species,identity,opts.seriesOrder)?.status==='Restricted' ||
        effects.activeSpeciesStatuses(state,entry.species,'restrict',opts).length)continue;
      result.push(entry);
    }
    return result.sort((a,b)=>a.species.localeCompare(b.species));
  }
  const metaMakerGyms=state=>Math.max(0,Math.min(2,9-Number(state.gym)));
  const metaMakerWindow=state=>metaMakerGyms(state)===1?'Gym 9 only':'the next two Gyms';
  function metaMakerOptions(state,playerId){
    if(!metaMakerGyms(state))return {count:0,entries:[]};
    const entries=[],opts=context(state,'start');
    if(!effects.ceasefireReason(state,'restrict')&&!effects.rosterAmnestyReason(state)){
      for(const rival of state.players){
        if(rival.id===playerId)continue;
        const seen=new Set();
        for(const p of teams.activeRoster(state,rival.id)){
          const species=p.currentSpecies||p.name,speciesKey=key(species);
          if(!speciesKey||seen.has(speciesKey))continue;
          seen.add(speciesKey);
          if(teams.globalRule(state,species,identity,opts.seriesOrder)?.status==='Restricted' ||
            (state.lingeringStatuses||[]).some(s=>s.type==='restrict' && s.status==='active' && key(s.targetPokemonName)===speciesKey &&
              (effects.statusIsActive(s,opts) || s.payload?.startsAfterGyms && effects.remainingGyms(s,opts)>0)))continue;
          entries.push({playerId:rival.id,species});
        }
      }
    }
    const pairs=entries.filter(first=>entries.some(second=>compatible(first,second)));
    return pairs.length?{count:2,entries:pairs}:{count:Math.min(1,entries.length),entries};
  }
  const compatible=(a,b)=>a.playerId!==b.playerId && key(a.species)!==key(b.species);
  function opening(state){
    return {gymKey:state.series+':G'+state.gym,owners:state.players.filter(p=>perks.has(state,p.id,'meta-maker')).map(p=>p.id),decisions:[]};
  }
  function pendingOwner(state,trigger){
    if(trigger?.gymKey!==state.series+':G'+state.gym)return '';
    return trigger.owners.find(id=>!trigger.decisions.some(d=>d.playerId===id) &&
      perks.has(state,id,'meta-maker') && metaMakerOptions(state,id).count)||'';
  }
  function confirmMetaMaker(state,playerId,allocations,id,now){
    const {count,entries}=metaMakerOptions(state,playerId);
    if(!count||!Array.isArray(allocations)||allocations.length!==count)throw Error('Choose the required number of rival species.');
    const picks=allocations.map(p=>entries.find(e=>e.playerId===p?.playerId&&e.species===p.species));
    if(picks.some(p=>!p)||(count===2&&!compatible(picks[0],picks[1])))throw Error('Choose distinct eligible species from different rival Active Rosters.');
    const next={...state},changes=[];
    for(const pick of picks){
      const row={id,perkId:'meta-maker',playerId};
      apply(next,row,pick,now);changes.push(row);
    }
    Object.assign(state,{lingeringStatuses:next.lingeringStatuses,globalPokemonRules:next.globalPokemonRules,banlistHistory:next.banlistHistory});
    return {id,playerId,picks,changes};
  }
  function apply(state,row,entry,now){
    const scheduled=row.perkId==='meta-maker',species=entry.species,speciesKey=key(species);
    const covered=scheduled?metaMakerGyms(state):2;
    if(!covered)throw Error('Meta Maker requires another Gym in this Series.');
    const opts={...context(state,scheduled?'start':'battle-results'),now};
    const scope={speciesName:species,effectType:'restrict',applicationScope:'globalSpecies',sourceType:'perk',sourceEffectId:row.id,
      actorPlayerId:row.playerId,sourcePlayerId:row.playerId,payload:{perkId:row.perkId,...(scheduled?{startsAfterGyms:1}:{})}};
    const previous=state.lingeringStatuses||[];
    // Interception consumes individual Substitute records. Stage those changes with the Restrict.
    const next={...state,lingeringStatuses:previous.map(s=>s.type===effects.CONTROL_STATUS_TYPES.SUBSTITUTE&&s.status==='active'?{...s}:s),
      globalPokemonRules:{...state.globalPokemonRules},banlistHistory:[...(state.banlistHistory||[])]};
    const protection=effects.interceptEffectWithSubstitute(next,scope,opts);
    const result=effects.resolveRestrict(next,{...scope,...controller.futureGymPosition(opts.series,opts.gym,scheduled?covered+1:covered,opts.seriesOrder),
      excludedRosterInstanceIds:protection.excludedRosterInstanceIds},opts);
    if(result.result!=='resolved')throw Error(result.reason);
    if(scheduled)Object.assign(result.status,{duration:covered===1?'Gym 9 only':'Next 2 Gyms',durationGyms:covered+1,note:'Meta Maker · '+metaMakerWindow(state)});
    const previousRule=next.globalPokemonRules[speciesKey],preserveRule=scheduled||teams.globalRule(state,species,identity,opts.seriesOrder);
    const mirror=controller.recordRuleChange(next,species,'Restricted',{sourceType:'perk',sourceEffectId:row.id,sourceStatusId:result.status.id,
      durationGyms:covered,expiresAtSeries:result.status.expiresAtSeries,expiresAtGym:result.status.expiresAtGym},opts);
    // A single legacy display row can also own an independent Ban or Unban.
    if(preserveRule)next.globalPokemonRules={...state.globalPokemonRules};
    if(scheduled)Object.assign(mirror.entry,{action:'Restriction Scheduled',notes:result.status.note});
    const ids=new Set(protection.consumedStatusIds);
    Object.assign(row,structuredClone({species,...(entry.battleId?{battleId:entry.battleId,fieldedPlayerId:entry.playerId,fieldedPokemonId:entry.pokemonId}:{}),
      restriction:result.status,substitutes:previous.filter(s=>ids.has(s.id)).map(s=>({before:s,after:next.lingeringStatuses.find(r=>r.id===s.id)})),
      history:mirror.entry,...(!preserveRule?{rule:mirror.rule,previousRule:previousRule||null}:{})}));
    Object.assign(state,{lingeringStatuses:next.lingeringStatuses,globalPokemonRules:next.globalPokemonRules,banlistHistory:next.banlistHistory});
  }
  function undoReason(state,row){
    if(!row?.restriction)return '';
    const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
    if(!same(state.lingeringStatuses?.find(s=>s.id===row.restriction.id),row.restriction) ||
      row.substitutes.some(p=>!same(state.lingeringStatuses?.find(s=>s.id===p.after.id),p.after)) ||
      row.rule && !same(state.globalPokemonRules?.[key(row.species)],row.rule) ||
      !same(state.banlistHistory?.find(r=>r.id===row.history.id),row.history))return 'Correct later changes to the Restrict or its protections first.';
    return '';
  }
  function reverse(state,row){
    if(!row?.restriction)return;
    const restores=new Map(row.substitutes.map(p=>[p.before.id,p.before]));
    state.lingeringStatuses=state.lingeringStatuses.filter(s=>s.id!==row.restriction.id).map(s=>restores.get(s.id)||s);
    state.banlistHistory=state.banlistHistory.filter(r=>r.id!==row.history.id);
    if(row.rule){
      if(row.previousRule)state.globalPokemonRules[key(row.species)]=row.previousRule;
      else delete state.globalPokemonRules[key(row.species)];
    }
  }
  return {fielded,candidates,apply,undoReason,reverse,metaMakerOptions,metaMakerWindow,compatible,confirmMetaMaker,opening,pendingOwner};
});
