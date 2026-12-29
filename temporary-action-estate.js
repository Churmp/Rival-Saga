'use strict';
const {randomUUID}=require('node:crypto');
const options=require('./temporary-action-options.js');
const data=require('./pokemon-build-data.js');
const identity=require('./pokemon-identity.js');
const roster=require('./team-rule-context.js');
const releases=require('./roster-commands.js');

function prepare(game,player,command,now){
  const s=game.state, candidates=options.estatePokemon(s,player.id);
  const donor=candidates.find(p=>p.id===command.pokemonId),recipient=candidates.find(p=>p.id===command.targetPokemonId);
  if(!donor || !recipient || donor===recipient)throw Error('Choose two different available Pokémon you own.');
  require('./perk-goated').assertMovable(s,donor.id);
  const gymKey=`${s.series}:G${Number(s.gym)}`;
  if(game.serverLockedTeams?.[gymKey]?.includes(player.id) || s.battleTeams?.[gymKey]?.[player.id]?.locked)throw Error('Unlock your current team before using Estate Office.');
  if(releases.referenced(s.teambuilder,donor.id,s) || releases.referenced(s.battleTeams?.[gymKey],donor.id,s)
    || s.battleTeams?.[gymKey]?.[player.id]?.selected?.includes(donor.id))throw Error('Remove the donor from current team selections before releasing it.');
  const speciesName=donor.currentSpecies || donor.name;
  const species=data.pokemon[identity.normalizePokemonApiName(speciesName)] || data.pokemon[identity.teambuilderDataKey(speciesName)];
  if(!species)throw Error('The donor species has no verified Move/Ability catalogue.');
  const {moveNames,abilityNames,addedAccess}=require('./inheritance-capture.js').capture(s,donor,species,now);
  if(!moveNames.length || !abilityNames.length)throw Error('The donor Move/Ability catalogue is incomplete.');
  return {donor,recipient,speciesName,moveNames,abilityNames,addedAccess};
}
function apply(game,player,command,visitId,now){
  if(!Number.isFinite(player.balance) || player.balance<2000)throw Error('Estate Office costs $2,000.');
  return commit(game.state,prepare(game,player,command,now),player,visitId,now,'Estate Office',2000);
}
function commit(s,{donor,recipient,speciesName,moveNames,abilityNames,addedAccess},player,visitId,now,sourceName,cost){
  // Preserve the recipient's native identity and all unrelated development.
  // A later Inheritance replaces, rather than unions, an earlier inheritance.
  require('./inheritance-capture').replaceCurrent(recipient,visitId,now);
  (recipient.effectBuffs ||= []).push({id:randomUUID(),type:'inheritance',duration:'permanent',status:'active',clearable:true,
    sourceType:sourceName==='Birthright'?'perk':'location',sourceName,sourceEffectId:visitId,createdAt:now,series:s.series,gym:Number(s.gym),
    label:`Inheritance: ${speciesName}`,donorId:donor.id,donorSpecies:speciesName,moveNames,abilityNames,addedAccess});
  Object.assign(donor,{status:'Released',rosterType:'Released',rosterStatus:'released',releasedSeries:s.series,releasedGym:Number(s.gym),releasedAt:now,releasedByEffectId:visitId,releaseReason:'Roster release'});
  for(const [pokemon,action,notes] of [[donor,'Released',`${sourceName}: donated its Move/Ability identity to ${recipient.name}. Normal release.`],
    [recipient,'Inheritance',`Inherited ${speciesName}'s Move/Ability identity, including added access with its original lifetimes. Native identity retained under the buff.`]]) {
    const entry={id:randomUUID(),pokemonId:pokemon.id,pokemonName:pokemon.name,trainerId:player.id,action,notes,series:s.series,gym:Number(s.gym),timestamp:now};
    (pokemon.log ||= []).unshift(entry);(s.pokemonLog ||= []).unshift(entry);
  }
  roster.syncOwnershipLists(s,player.id);
  return {cost,buffedPokemonId:recipient.id,releasedPokemonId:donor.id,summary:`Released ${donor.name}. ${recipient.name} gained permanent Inheritance from ${speciesName}.`};
}
module.exports={apply,prepare,commit};
