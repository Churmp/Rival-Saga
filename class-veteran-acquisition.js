'use strict';
function options(state){
 const forms=require('./team-form-rules'),identity=require('./pokemon-identity');
 const map=forms.buildTierMap({...require('./pokemon-balance-tiers'),overrides:state.pokemonTierOverrides||{},key:identity.getPokemonIndexKey,normalizeName:identity.normalizePokemonName,displayName:String});
 return require('./class-partner-acquisition').options().map(p=>({...p,tier:map[p.id]?.balanceTierLabel||p.tier})).filter(p=>forms.atOrBelow(p.tier,'Great'));
}
function choose(state,player,session,speciesId,now){
 const owned=state.classStateByPlayerId?.[player.id],task=session.requiredEffects.find(t=>t.kind==='best-friend'&&t.status==='pending');
 if(!now||!task||player.trainerClass!=='Veteran'||owned?.instanceId!==session.classInstanceId||player.trainerClassInstanceId!==session.classInstanceId||owned.bestFriendPokemonId)throw Error('Choose a Best Friend for the current Veteran instance.');
 const selected=options(state).find(p=>p.id===speciesId);if(!selected)throw Error('Choose an obtainable Pokémon from Great tier or lower.');
 const pokemon=require('./class-acquisition-pokemon').award(state,player,{name:selected.name,acquisitionId:`class-best-friend:${session.classInstanceId}`,sourceEventId:session.id,classInstanceId:session.classInstanceId,ability:'best-friend',label:'Best Friend',now});
 state.pokemonRecords=[...(state.pokemonRecords||[]),pokemon];require('./team-rule-context').syncOwnershipLists(state,player.id);
 require('./modifier-acquisition-rewards').award(state,player,pokemon,pokemon.acquisitionMetadata.acquisitionId,now);
 owned.bestFriendPokemonId=pokemon.id;owned.bestFriendEvGrowth=0;
  require('./insurance-fraud').applyRosterEntry(state,pokemon,now);
 task.pokemonId=pokemon.id;task.status='completed';session.status=session.requiredEffects.some(t=>t.status==='pending')?'awaiting-on-obtain':'completed';
}
module.exports={options,choose};
