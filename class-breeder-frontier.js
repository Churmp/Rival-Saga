'use strict';
const classes=require('./class-ability-source');
function revealedOffers(state,playerId,rolled){
  const result=[...rolled];
  if(classes.forAbility(state,playerId,'breeder.selective-breeding')&&!result.includes('day-care'))result.push('day-care');
  return result;
}
function enhancementAvailable(state,playerId){
  return !!classes.forAbility(state,playerId,'breeder.selective-breeding')&&!(state.actionServiceSessions||[]).some(s=>s.playerId===playerId
    &&s.series===state.series&&Number(s.gym)===Number(state.gym)&&(s.purchases||[]).some(p=>p.breederEnhancement));
}
function availablePokemon(p,playerId){
  return p.trainerId===playerId&&!['Released','Removed'].includes(p.status)&&(p.rosterType||'Active')==='Active'
    &&!p.breederStatus?.status&&!p.dragonDenStatus?.status;
}
function selection(state,playerId,primary,command){
  const pairing=command.partnerPokemonId||'',enhanced=command.enhancedPokemonId||'',kind=command.enhancementKind||'';
  if(!pairing&&!enhanced&&!kind)return {targets:[primary]};
  if(command.offerId!=='day-care'||pairing&&!classes.forAbility(state,playerId,'breeder.daycare-pairing'))throw Error('Breeder Day Care is required for these choices.');
  const targets=[primary];
  if(pairing){
    const partner=(state.pokemonRecords||[]).find(p=>p.id===pairing&&p.id!==primary.id&&availablePokemon(p,playerId));
    if(!partner)throw Error('Choose a different available owned Pokémon for Daycare Pairing.');
    targets.push(partner);
  }
  if(enhanced||kind){
    if(!enhancementAvailable(state,playerId)||!targets.some(p=>p.id===enhanced)||!['move','ability'].includes(kind))throw Error('Choose one trained Pokémon and an unused Selective Breeding reward.');
    return {targets,enhancement:{pokemonId:enhanced,kind}};
  }
  return {targets};
}
module.exports={revealedOffers,enhancementAvailable,selection,availablePokemon};
