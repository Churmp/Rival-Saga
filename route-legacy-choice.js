(function(root,factory){const api=factory(typeof module==='object'&&module.exports?require('./pokemon-identity.js'):root.SagaPokemonIdentity);if(typeof module==='object'&&module.exports)module.exports=api;else root.SagaRouteLegacyChoice=api;})(typeof globalThis!=='undefined'?globalThis:this,function(identity){
 'use strict';
 function candidates(state,playerId,revision){
  const species=identity.normalizePokemonApiName(revision?.displayName||revision?.speciesId||'');
  if(!species)return [];
  return (state.pokemonRecords||[]).filter(p=>p.trainerId===playerId&&p.rosterType==='Legacy'&&!['Released','Removed'].includes(p.status)&&!p.rental&&!p.reserved&&!p.teamLocked&&!p.breederStatus?.status&&!p.dragonDenStatus?.status&&!p.silphCoStatus?.status&&identity.normalizePokemonApiName(p.currentSpecies||p.name)===species&&(state.pokemonRecords||[]).filter(q=>q.id===p.id).length===1);
 }
 function restore(legacy,metadata){
  const pokemon={...structuredClone(legacy),status:'Active',rosterType:'Active',rosterStatus:'active',
    effectBuffs:structuredClone(legacy.effectBuffs||[]),routeEncounterMetadata:{...metadata,sourceType:'v2-route-encounter',legacyPokemonId:legacy.id,
      previousRouteEncounterMetadata:structuredClone(legacy.routeEncounterMetadata||null)}};
  delete pokemon.legacyPool;
  return pokemon;
 }
 function assertAvailable(state,id,lockedTeams){
  const gymKey=state.series+':G'+Number(state.gym);
  function refers(value){
    if(!value || typeof value!=='object')return false;
    if(value.series && value.gym && (value.series!==state.series || Number(value.gym)!==Number(state.gym)))return false;
    return value.pokemonRecordId===id || value.rosterInstanceId===id || Object.values(value).some(refers);
  }
  if([state.teambuilder,state.battleTeams?.[gymKey],lockedTeams?.[gymKey]].some(refers))throw Error('Remove this Legacy Pokémon from current team selections first.');
 }
 return {candidates,restore,assertAvailable};
});
