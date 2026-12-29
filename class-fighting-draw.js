'use strict';
const equal=require('node:util').isDeepStrictEqual;
const classes=require('./class-ability-source');
const typed=require('./class-typed-acquisition-pool');
const pool=(state,playerId)=>typed.pool(state,playerId,'Fighting');
// Called inside the introducing source's authoritative transaction, after its
// Pokémon enters the roster. The source owns this patch and its normal undo.
function eligible(state,pokemon){
  const source=classes.forAbility(state,pokemon.trainerId,'blackbelt.fighting-draw');
  if(!source||!typed.matchesType(pokemon.currentSpecies||pokemon.name,'Fighting')||pokemon.acquisitionMetadata?.ability==='fighting-draw'
    ||pokemon.rental||pokemon.classLease)return null;
  if(require('./acquisition-history').rewarded(state,pokemon.trainerId,pokemon.id,'fighting-draw'))return null;
  return {instanceId:source.instanceId,kind:source.kind};
}
function award(game,pokemon,{sourceKey,sourceId,now,random=()=>require('node:crypto').randomInt(0x100000000)/0x100000000}){
  const state=game.state,source=eligible(state,pokemon);
  if(!source)return null;
  if(!sourceKey||!sourceId)throw Error('Fighting Draw requires its original acquisition identity.');
  const existing=state.pokemonRecords.filter(p=>p.acquisitionMetadata?.ability==='fighting-draw'&&p.acquisitionMetadata.sourceEventId===sourceId);
  if(existing.length)throw Error('This acquisition already has a Fighting Draw award.');
  return require('./class-typed-acquisition-award').award(game,pokemon,{source,sourceKey,sourceId,now,random,
    type:'Fighting',ability:'fighting-draw',label:'Fighting Draw',replayKey:'fightingDrawReplay'});
}
function reason(game,patch,{payments=true}={}){
  if(!patch)return '';
  const s=game.state,id=patch.pokemon.id;
  const current=s.pokemonRecords?.find(p=>p.id===id);
  // Reload can hydrate a display URL on an otherwise unchanged award.
  const record=current&&patch.pokemon.spriteUrl===''&&typeof current.spriteUrl==='string'
    ?{...current,spriteUrl:''}:current;
  if(!equal(record,patch.pokemon))return 'Undo later changes to the Fighting Draw Pokémon first.';
  const contains=v=>require('./team-rule-context').selectionReferencesPokemon(v,id);
  if([s.teambuilder,s.battleTeams,s.previousBattleTeams,game.serverLockedTeams].some(contains))return 'Remove the Fighting Draw Pokémon from team selections first.';
  return payments?require('./modifier-acquisition-rewards').undoReason(s,patch.payments):'';
}
function reverse(game,patch,{payments=true}={}){
  if(!patch)return;
  const blocked=reason(game,patch,{payments});if(blocked)throw Error(blocked);
  if(payments)require('./modifier-acquisition-rewards').reverse(game.state,patch.payments);
  game.state.pokemonRecords=game.state.pokemonRecords.filter(p=>p.id!==patch.pokemon.id);
  require('./team-rule-context').syncOwnershipLists(game.state,patch.pokemon.trainerId);
  // Retain the private draw so source undo cannot reroll the bonus.
}
function routeKey(game,route,result,action){
  const replay=Object.entries(game.routeDrawReplay||{}).find(([,r])=>r.opportunityId===result.opportunityId)?.[0];
  return JSON.stringify(['route',replay||[route.routeId,action.tokenInventoryId||action.actionId],result.currentRevision]);
}
module.exports={pool,eligible,award,reason,reverse,routeKey};
