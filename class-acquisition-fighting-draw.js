'use strict';
// Source-owned follow-ups for reviewed Class choices, never the Pokémon factory.
const kinds={'choose-partner':'partner-pokemon','choose-best-friend':'best-friend','ace-recruit':'higher-tier-pokemon'};
function award(game,session,command,now){
 const kind=kinds[command.command];if(!kind)return null;
 const task=session.requiredEffects.find(t=>t.kind===kind&&t.status==='completed');
 if(task?.shortfall&&!task.pokemonId){
  if(command.useFlockBonus)throw Error('Flock Bonus requires a new Pokémon.');
  return null;
 }
 const pokemon=game.state.pokemonRecords?.find(p=>p.id===task?.pokemonId&&p.trainerId===session.targetPlayerId);
 if(!pokemon)throw Error('The Class choice did not create its owned Pokémon.');
 require('./pokemon-acquisition-record').complete(pokemon);
 const sourceId=JSON.stringify(['class-acquisition',session.id,kind,pokemon.acquisitionMetadata.acquisitionId]);
 const {fightingDraw,flockBonus:flock,offer}=require('./class-bonus-choice').start(game,pokemon,{
   sourceKey:sourceId,sourceId,now,useFlockBonus:command.useFlockBonus});
 for(const record of [pokemon,fightingDraw?.pokemon,flock?.pokemon].filter(Boolean)){
  game.state.pokemonLog=[...(game.state.pokemonLog||[]),...(record.log||[]).map(entry=>({...entry,id:entry.id||require('node:crypto').randomUUID(),pokemonId:record.id,pokemonName:record.name,trainerId:record.trainerId}))];
 }
 return {pokemonId:pokemon.id,fightingDraw,...(offer?{offer}:{}),...(flock?{flock}:{})};
}
function reason(game,patch){
 if(!patch)return '';
 const state=game.state;
 if([state.teambuilder,state.battleTeams,state.previousBattleTeams,game.serverLockedTeams].some(v=>require('./team-rule-context').selectionReferencesPokemon(v,patch.pokemonId)))return 'Remove the acquired Pokémon from team selections first.';
 return require('./class-fighting-draw').reason(game,patch.fightingDraw,{payments:false})||require('./class-flock-bonus').reason(game,patch.flock);
}
module.exports={award,reason};
