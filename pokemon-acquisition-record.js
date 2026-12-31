'use strict';
// Complete canonical acquisition records before an exact source-undo checkpoint.
// Eligibility, ownership and grants stay with the source.
const forms=require('./team-form-rules'),identity=require('./pokemon-identity');
let rosterCatalog;
function startingFields(name, series, now) {
  rosterCatalog ||= forms.createCatalog(require('./pokemon-build-data'),{key:identity.teambuilderDataKey,apiName:identity.normalizePokemonApiName,displayName:String});
  const entry = rosterCatalog.teambuilderSpeciesByName(name);
  const root = entry && rosterCatalog.teambuilderEvolutionRoot(entry);
  const received = root?.name || name;
  const path = root && root !== entry ? rosterCatalog.teambuilderEvolutionPathEntries(received, name) : [];
  const locked = rosterCatalog.teambuilderEvolutionLineHasBranchOnPath(path);
  return {
    name:received, baseSpecies:received, currentSpecies:received, seriesStartSpecies:received, resetsToSpecies:received,
    rosterSpeciesName:received, rosterSpeciesId:root?.pokeapiKey || identity.normalizePokemonApiName(received),
    currentEvolutionStage:0, evolutionLineId:String(root?.speciesId || ''),
    seriesEvolutionLockSpeciesId:locked ? String(entry.speciesId) : '',
    seriesEvolutionLockSpeciesName:locked ? entry.name : '',
    seriesEvolutionLockSeriesId:locked ? series : '', seriesEvolutionLockCreatedAt:locked ? now : ''
  };
}
function complete(pokemon){
  rosterCatalog ||= forms.createCatalog(require('./pokemon-build-data'),{key:identity.teambuilderDataKey,apiName:identity.normalizePokemonApiName,displayName:String});
  const name=pokemon.currentSpecies||pokemon.name,battleTier=pokemon.sourceTier,family=battleTier.replace(/-elite$/,'');
  return Object.assign(pokemon,{sourceTier:family,acquisitionTier:family,chosenSpriteKey:identity.normalizePokemonApiName(name),spriteUrl:'',
    currentEvolutionStage:rosterCatalog.teambuilderEvolutionStageIndex(name),evolutionLineId:rosterCatalog.teambuilderEvolutionLineId(name),
    facilityStatus:'',unavailableUntil:null,
    temporarySpeciesOverlay:pokemon.temporarySpeciesOverlay??null,routeEncounterMetadata:null,gameCornerMetadata:{tier:family,acquisitionFamily:family,battleTier,battleTierLabel:forms.tiers[forms.tierIndex(battleTier)],displayName:name}});
}
// Only a freshly generated award uses its roll for type triggers. Later
// transfers and restorations use the species actually changing hands.
function rewardSpecies(pokemon, now) {
  return (now && pokemon.addedAt === now && pokemon.acquiredSpeciesName) || pokemon.currentSpecies || pokemon.name;
}
module.exports={complete, startingFields, rewardSpecies};
