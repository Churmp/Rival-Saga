'use strict';
const forms=require('./team-form-rules'),identity=require('./pokemon-identity'),duplicates=require('./random-acquisition-pool');
const matchesType=(name,type)=>require('pokemon-showdown').Dex.species.get(identity.normalizePokemonApiName(name)).types?.includes(type);
function tierPool(state,playerId,offset=0){
  const cap=forms.tierIndex(forms.gymNaturalTier(state))+offset;
  const map=forms.buildTierMap({...require('./pokemon-balance-tiers'),overrides:state.pokemonTierOverrides||{},key:identity.getPokemonIndexKey,normalizeName:identity.normalizePokemonName,displayName:String});
  return duplicates.filter(require('./class-partner-acquisition').options(),state,playerId).filter(p=>{
    const tier=forms.tierIndex(map[p.id]?.balanceTierLabel||p.tier);
    return tier>=0&&tier<=cap;
  }).map(p=>({...p,tier:map[p.id]?.balanceTierLabel||p.tier}));
}
const pool=(state,playerId,type)=>tierPool(state,playerId).filter(p=>matchesType(p.name,type));
module.exports={matchesType,pool,tierPool};
