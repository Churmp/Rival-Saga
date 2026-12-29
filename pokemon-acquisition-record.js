'use strict';
// Complete canonical acquisition records before an exact source-undo checkpoint.
// This adds display defaults only; eligibility, ownership and grants stay with the source.
const forms=require('./team-form-rules'),identity=require('./pokemon-identity');
let rosterCatalog;
function complete(pokemon){
  rosterCatalog ||= forms.createCatalog(require('./pokemon-build-data'),{key:identity.teambuilderDataKey,apiName:identity.normalizePokemonApiName,displayName:String});
  const name=pokemon.currentSpecies||pokemon.name,battleTier=pokemon.sourceTier,family=battleTier.replace(/-elite$/,'');
  return Object.assign(pokemon,{sourceTier:family,acquisitionTier:family,chosenSpriteKey:identity.normalizePokemonApiName(name),spriteUrl:'',
    currentEvolutionStage:rosterCatalog.teambuilderEvolutionStageIndex(name),evolutionLineId:rosterCatalog.teambuilderEvolutionLineId(name),
    seriesEvolutionLockSpeciesId:'',seriesEvolutionLockSpeciesName:'',seriesEvolutionLockSeriesId:'',seriesEvolutionLockCreatedAt:'',facilityStatus:'',unavailableUntil:null,
    temporarySpeciesOverlay:pokemon.temporarySpeciesOverlay??null,routeEncounterMetadata:null,gameCornerMetadata:{tier:family,acquisitionFamily:family,battleTier,battleTierLabel:forms.tiers[forms.tierIndex(battleTier)],displayName:name}});
}
module.exports={complete};
