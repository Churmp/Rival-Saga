(function(root,factory){
  if(typeof module==='object' && module.exports) module.exports=factory(require('./token-control-effects'),require('./pokemon-identity'));
  else root.SagaMarketSpecies=factory(root.rivalSagaControlTokenEffects,root.SagaPokemonIdentity);
})(globalThis,function(effects,identity){
'use strict';
const key=identity.pokemonRuleKey;
function bannedSpecies(state){
  const names=new Map(),key=identity.pokemonRuleKey;
  for(const [ruleKey,rule] of Object.entries(state.globalPokemonRules||{})){
    if(['Banned','Re-banned'].includes(rule.status)){
      const name=rule.speciesName||rule.name||ruleKey;
      names.set(key(name),name);
    }
  }
  for(const status of effects.activeStatuses(state,{state,series:state.series,gym:Number(state.gym),seriesOrder:state.seriesOrder||[]},s=>s.type==='ban')){
    const name=status.targetPokemonName||status.speciesId;
    if(name)names.set(key(name),name);
  }
  return [...names].map(([speciesKey,name])=>({speciesKey,name})).sort((a,b)=>a.name.localeCompare(b.name));
}

function options(state, playerId) {
  const owned = new Set((state.pokemonRecords || []).filter(p => p.trainerId === playerId
    && (p.rosterType || 'Active') === 'Active' && !p.rental && !['Released','Removed'].includes(p.status))
    .map(p => key(p.currentSpecies || p.name)));
  return bannedSpecies(state).filter(row => owned.has(row.speciesKey));
}

return {bannedSpecies,options};
});
