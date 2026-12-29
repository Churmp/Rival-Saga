(function(root,factory){
  if(typeof module==='object'&&module.exports) module.exports=factory(require('./team-form-rules'),require('./team-rule-context'),require('./team-build-validation'));
  else root.SagaLimitTesting=factory(root.SagaTeamFormRules,root.SagaTeamRuleContext,root.SagaTeamBuildValidation);
})(globalThis,function(forms,teams,validation){
  'use strict';
  const id='limit-testing';
  const seriesOrder=['Kanto','Johto','Hoenn','Sinnoh','Unova','Kalos','Alola','Galar','Paldea'];
  function active(state,playerId,series=state.series,gym=state.gym){
    const order=state.seriesOrder?.length?state.seriesOrder:seriesOrder;
    return Object.values(state.battlePerkChoices||{}).flatMap(row=>{
      if(row?.perkId!==id || row.playerId!==playerId || !row.fielded || !Number.isInteger(row.slotIndex) || row.slotIndex<0 || row.slotIndex>=6) return [];
      if(row.series!==series && (!order.includes(row.series) || !order.includes(series)))return [];
      const age=teams.gymDistance(row.series,row.gym,series,gym,order);
      return age>0 && age<=row.duration ? [{slotIndex:row.slotIndex,remaining:row.duration-age+1}] : [];
    });
  }
  function capacity(state,playerId,size){
    const team=state.battleTeams?.[state.series+':G'+state.gym]?.[playerId];
    if(team?.delivery==='public-team' && typeof module==='undefined' && Array.isArray(team.restrictedSlotIndexes))
      return size-team.restrictedSlotIndexes.filter(index=>index<size).length;
    return size-active(state,playerId).filter(row=>row.slotIndex<size).length;
  }
  function slotError(state,playerId,slots){
    const blocked=active(state,playerId).find(row=>slots?.[row.slotIndex]?.pokemonRecordId || slots?.[row.slotIndex]?.databaseSpeciesName || slots?.[row.slotIndex]?.databaseSpeciesKey);
    return blocked ? 'Limit Testing requires Slot '+(blocked.slotIndex+1)+' to stay empty.' : '';
  }
  function selection(state,playerId,index,tierFor){
    if(!Number.isInteger(index)||index<0||index>=6 || active(state,playerId).some(row=>row.slotIndex===index))return null;
    const builder=state.teambuilder;
    const draft=builder?.buildsByPlayerId?.[playerId]?.find(b=>b.id===builder.activeBuildByPlayerId?.[playerId]);
    if(!draft || draft.series!==state.series || Number(draft.gym)!==Number(state.gym)) return null;
    const slot=draft.slots?.[index],pokemon=teams.activeRoster(state,playerId).find(p=>p.id===slot?.pokemonRecordId);
    if(!pokemon || !validation.permanentlyOwned(state,pokemon,playerId) || pokemon.breederStatus?.status || pokemon.dragonDenStatus?.status)return null;
    const species=slot.selectedBattleSpecies || forms.committedSpecies(pokemon);
    const duration=forms.tierIndex(tierFor(species))-forms.tierIndex(forms.personalNaturalTier(state,playerId));
    return duration>0 ? {species,duration,pokemonId:pokemon.id,slotIndex:index,series:state.series,gym:Number(state.gym)} : null;
  }
  function matches(row,slot,pokemon){
    return Boolean(row && slot && slot.slotIndex===row.slotIndex && slot.pokemonRecordId===row.pokemonIds?.[0] &&
      (slot.selectedBattleSpecies || forms.committedSpecies(pokemon))===row.species);
  }
  function commit(state,playerId,team){
    const choices=typeof module==='object'&&module.exports?require('./perk-battle-choices'):globalThis.SagaBattlePerkChoices;
    const row=choices.choice(state,playerId,id);
    const perks=typeof module==='object'&&module.exports?require('./perk-runtime'):globalThis.SagaPerkRuntime;
    if(row && !row.fielded && perks.has(state,playerId,id) && matches(row,team.lockedSlots?.[row.slotIndex])){
      const key=JSON.stringify([choices.key(state),playerId,id]);
      state.battlePerkChoices={...state.battlePerkChoices,[key]:{...row,fielded:true}};
    }
  }
  function reservePositions(team,reserveId){
    const previous=team.rangerReserve;
    if(previous?.slotPokemonIds)return previous.slotPokemonIds.map(id=>id===reserveId?previous.reserveId:id);
    const extra=team.lockedSlots[6]?.pokemonRecordId;
    return team.lockedSlots.slice(0,6).map(slot=>slot.pokemonRecordId===reserveId?extra:slot.pokemonRecordId||'');
  }
  return {active,capacity,slotError,selection,matches,commit,reservePositions};
});
