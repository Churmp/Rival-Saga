(function(root,factory){const api=factory(typeof module==='object'&&module.exports?require('./pokemon-identity.js'):root.SagaPokemonIdentity);if(typeof module==='object'&&module.exports)module.exports=api;else root.SagaRouteLegacyChoice=api;})(typeof globalThis!=='undefined'?globalThis:this,function(identity){
 'use strict';
 function candidates(state,playerId,revision){
  const species=identity.normalizePokemonApiName(revision?.displayName||revision?.speciesId||'');
  if(!species)return [];
  return (state.pokemonRecords||[]).filter(p=>p.trainerId===playerId&&p.rosterType==='Legacy'&&!['Released','Removed'].includes(p.status)&&!p.rental&&!p.reserved&&!p.teamLocked&&!p.breederStatus?.status&&!p.dragonDenStatus?.status&&!p.silphCoStatus?.status&&identity.normalizePokemonApiName(p.currentSpecies||p.name)===species&&(state.pokemonRecords||[]).filter(q=>q.id===p.id).length===1);
 }
 return {candidates};
});
