"use strict";
// Snapshot writes may not restore a pre-reroll identity or overwrite retained
// development. Authorized gameplay commands still compare against fresh state.
function view(baseline, state, activityIds) {
  const ids = new Set((baseline.interactionEvents || []).filter(event => activityIds.has(event.id)
    && ["wicked-blow", "surging-strikes"].includes(event.payload?.tokenId) && event.payload?.mutationState === "completed"
    && event.resolution === "resolved").flatMap(event => event.payload.tokenId === "surging-strikes" ? event.payload.targetPokemonIds : [event.payload.targetPokemonId]));
  const fields = ["id", "name", "currentSpecies", "baseSpecies", "trainerId", "ownerId", "rosterType", "status",
    "acquiredSpeciesId", "acquiredSpeciesName", "rosterSpeciesId", "rosterSpeciesName", "currentEvolutionStage", "evolutionLineId",
    "seriesEvolutionLockSpeciesId", "seriesEvolutionLockSpeciesName", "seriesEvolutionLockSeriesId", "seriesEvolutionLockCreatedAt",
    "seriesStartSpecies", "resetsToSpecies", "effectBuffs", "buffs", "sourceTier", "acquisitionTier", "gameCornerMetadata"];
  return (state.pokemonRecords || []).filter(pokemon => ids.has(pokemon.id))
    .map(pokemon => Object.fromEntries(fields.map(field => [field, pokemon[field]])));
}
module.exports = { view };
