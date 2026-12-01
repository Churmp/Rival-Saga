'use strict';
const forms=require('./team-form-rules'),identity=require('./pokemon-identity'),{Dex}=require('pokemon-showdown');
function gains(state,playerId){
 const map=forms.buildTierMap({...require('./pokemon-balance-tiers'),overrides:state.pokemonTierOverrides||{},key:identity.getPokemonIndexKey,normalizeName:identity.normalizePokemonName,displayName:String});
 const natural=forms.tierIndex(forms.personalNaturalTier(state,playerId));
 return pokemon=>{
  const name=forms.committedSpecies(pokemon),species=Dex.species.get(identity.normalizePokemonApiName(name));
  if(!species.exists||species.evos.length||require('./pokemon-acquisition-rules').isBattleOnly(name))return 0;
  const tier=forms.tierIndex(map[identity.getPokemonIndexKey(name)]?.balanceTierLabel),difference=natural-tier;
  return tier>=0&&difference>=2?difference*4:0;
 };
}
module.exports={gains};
