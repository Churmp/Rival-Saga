'use strict';
const {randomUUID}=require('node:crypto');
const options=require('./temporary-action-options.js');
const data=require('./pokemon-build-data.js');
const identity=require('./pokemon-identity.js');
const releases=require('./roster-commands.js');
const policy=require('./encounter-customization-rules.js');
const effects=require('./token-control-effects.js');

function donorInTeam(game,donor) {
  const s=game.state,teams=s.battleTeams?.[s.series+':G'+Number(s.gym)];
  return releases.referenced(s.teambuilder,donor.id,s)||releases.referenced(teams,donor.id,s)||
    teams?.[donor.trainerId]?.selected?.includes(donor.id);
}
function participants(game,player,command,{shopping=false}={}) {
  const s=game.state,candidates=options.fusionPokemon(s,player.id);
  const donor=candidates.find(p=>p.id===command.pokemonId),host=candidates.find(p=>p.id===command.targetPokemonId);
  if(!donor || !host || donor===host)throw Error('Choose two different available Pokémon that have never participated in Fusion.');
  require('./perk-goated').assertMovable(s,donor.id);
  const gymKey=`${s.series}:G${Number(s.gym)}`;
  if(!shopping){
    if(game.serverLockedTeams?.[gymKey]?.includes(player.id) || s.battleTeams?.[gymKey]?.[player.id]?.locked)throw Error('Unlock your current team before Fusion.');
    if(donorInTeam(game,donor))throw Error('Remove the donor from current team selections before Fusion.');
  }
  return {host,donor};
}
function apply(game,player,command,visitId,now) {

  if(!Number.isFinite(player.balance) || player.balance<5000)throw Error('Fusion Lab costs $5,000.');
  return {cost:5000,...applyPaid(game,player,command,visitId,now)};
}
function applyPaid(game,player,command,visitId,now,{shopping=false,sourceType='location'}={}) {
  const s=game.state,{host,donor}=participants(game,player,command,{shopping});
  const speciesName=donor.currentSpecies || donor.name;
  const species=data.pokemon[identity.normalizePokemonApiName(speciesName)] || data.pokemon[identity.teambuilderDataKey(speciesName)];
  if(!species)throw Error('The donor species has no verified access catalogue.');
  const captured=require('./inheritance-capture.js').capture(s,donor,species,now);
  // Fusion explicitly bypasses Apex eligibility, but never Forbidden access.
  const legal=(kind,name)=>policy.allowed(kind,name,true,effects.customizationLegality);
  const filter=access=>({...access,moveNames:(access.moveNames || []).filter(n=>legal('move',n)),abilityNames:(access.abilityNames || []).filter(n=>legal('ability',n))});
  const access=filter(captured);access.addedAccess=captured.addedAccess.map(filter);
  (host.effectBuffs ||= []).push({id:randomUUID(),type:'fusion',duration:'permanent',status:'active',clearable:true,identityBound:true,transferable:false,
    sourceType,sourceName:'Fusion Lab',sourceEffectId:visitId,createdAt:now,series:s.series,gym:Number(s.gym),
    label:`Fusion: ${speciesName}`,donorId:donor.id,donorSpecies:speciesName,...access});
  host.fusionHistory={role:'host',partnerId:donor.id,visitId,createdAt:now};
  donor.fusionHistory={role:'donor',partnerId:host.id,visitId,createdAt:now};
  Object.assign(donor,{status:'Removed',rosterType:'Released',rosterStatus:'removed',unrecoverable:true,releaseReason:'Fusion',releasedSeries:s.series,releasedGym:Number(s.gym),releasedAt:now});
  for(const pokemon of [host,donor]) {
    const entry={id:randomUUID(),pokemonId:pokemon.id,pokemonName:pokemon.name,trainerId:player.id,action:'Fusion',notes:`${host.name} fused with ${donor.name}. Donor permanently consumed.`,series:s.series,gym:Number(s.gym),timestamp:now};
    (pokemon.log ||= []).unshift(entry);(s.pokemonLog ||= []).unshift(entry);
  }
  require('./team-rule-context.js').syncOwnershipLists(s,player.id);
  return {buffedPokemonId:host.id,summary:`${host.name} gained Fusion access from ${donor.name}. Donor permanently consumed.`};
}
module.exports={apply,applyPaid,participants,donorInTeam};
