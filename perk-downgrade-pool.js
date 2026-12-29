'use strict';
const {randomInt}=require('node:crypto');
const {Dex}=require('pokemon-showdown');
const forms=require('./team-form-rules');
const identity=require('./pokemon-identity');
const duplicates=require('./random-acquisition-pool');
const effects=require('./token-control-effects');

// Only the obtainable species list is static. Live tier overrides, ownership
// and any constraints on the resulting team must be checked for each offer.
let fullyEvolved;
function species(){
  if(!fullyEvolved){
    const rows=require('./class-partner-acquisition').options().filter(p=>
      !Dex.species.get(identity.normalizePokemonApiName(p.name)).evos.length);
    fullyEvolved=[...new Map(rows.map(p=>[p.id,Object.freeze(p)])).values()];
  }
  return fullyEvolved;
}
function create(state,playerId){
  const tiers=forms.buildTierMap({...require('./pokemon-balance-tiers'),overrides:state.pokemonTierOverrides||{},
    key:identity.getPokemonIndexKey,normalizeName:identity.normalizePokemonName,displayName:String});
  const tier=id=>forms.tierIndex(tiers[id]?.balanceTierLabel);
  const allowed=duplicates.filter(species(),state,playerId);
  return function pool(pokemonId,legal){
    const records=state.pokemonRecords.filter(r=>r.id===pokemonId),pokemon=records[0];
    if(records.length!==1||pokemon.trainerId!==playerId||pokemon.rental||!effects.activeRosterEligibility(state,pokemon).ok)return [];
    const current=tier(identity.getPokemonIndexKey(forms.committedSpecies(pokemon)));
    if(current<=0)return [];
    return allowed.filter(p=>tier(p.id)===current-1).map(p=>({...p,tier:forms.tiers[current-1]})).filter(legal);
  };
}
// The command must commit before drawing. A saved roll is either still legal
// or the caller must reconcile it, never silently draw a different result.
function draw(pool,priorId){
  if(!pool.length)throw Error('No legal fully evolved replacement is available.');
  if(priorId===undefined)return pool[randomInt(pool.length)];
  const saved=pool.find(r=>r.id===priorId);
  if(!saved)throw Error('Restore the saved Downgrade result before replaying.');
  return saved;
}
module.exports={create,draw};
