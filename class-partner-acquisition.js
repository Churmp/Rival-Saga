'use strict';
// Initial Partner acquisition has no fielding restrictions (December 1 ruling).
const identity=require('./pokemon-identity');
function options(){
 const dex=require('pokemon-showdown').Dex;
 return require('./pokemon-balance-tiers').rows.filter(p=>!require('./pokemon-acquisition-rules').isBattleOnly(p.displayName)
  &&dex.species.get(identity.normalizePokemonApiName(p.displayName)).exists)
  .map(p=>({id:identity.getPokemonIndexKey(p.displayName),name:p.displayName,tier:p.balanceTierLabel}))
  .sort((a,b)=>a.name.localeCompare(b.name));
}
function grant(state,playerId,session,speciesId,now){
 const p=state.players.find(p=>p.id===playerId),owned=state.classStateByPlayerId?.[playerId];
 if(!now||!p||p.trainerClass!=='Youngster'||p.trainerClassInstanceId!==session.classInstanceId||owned?.instanceId!==session.classInstanceId)throw Error('Partner choice requires the current Youngster instance.');
 if(owned.partnerPokemonId||owned.departedPartnerPokemonId)throw Error('This Youngster already received its initial Partner.');
 const selected=options().find(p=>p.id===speciesId);if(!selected)throw Error('Choose an obtainable Pokémon species.');
 const pokemon=require('./class-acquisition-pokemon').award(state,p,{name:selected.name,acquisitionId:`class-partner:${session.classInstanceId}`,
  sourceEventId:session.id,classInstanceId:session.classInstanceId,ability:'partner-pokemon',label:'Partner Pokémon',now});
 state.pokemonRecords=[...(state.pokemonRecords||[]),pokemon];
 require('./team-rule-context').syncOwnershipLists(state,playerId);
 owned.partnerPokemonId=pokemon.id;
  require('./insurance-fraud').applyRosterEntry(state,pokemon,now);
 return pokemon.id;
}
module.exports={options,grant};
