(function(root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.SagaRouteEncounterEligibility = api;
})(globalThis, function() {
  "use strict";
  function source(state, pokemon) {
    const m = pokemon?.routeEncounterMetadata;
    if (!m || pokemon.honeySource || ["Released", "Removed"].includes(pokemon.status) || ['Released','Removed','Legacy','Battle Box','Inactive'].includes(pokemon.rosterType) || m.seriesId !== state.series) return null;
    const gym = m.acquiredGym ?? (state.log || []).find(e => !e.undone && e.undoData?.actionType === "undoRouteAcquisition" && e.undoData.pokemonId === pokemon.id)?.gym;
    if (Number(gym) !== Number(state.gym)) return null;
    const route = state.v2?.routeEncounterBySeriesId?.[state.series]?.routes?.find(r => r.routeId === m.routeId);
    const acquisition = route?.finalizedAcquisitions?.find(a => a.acquisitionId === m.acquisitionId && a.rosterPokemonId === pokemon.id);
    const result = route?.encounterResults?.find(r => r.resultId === m.resultId && r.finalizedAcquisitionId === m.acquisitionId);
    return acquisition && result ? { acquisition, result, revision: result.revisions.find(r => r.revisionNumber === acquisition.finalRevision) || result.revisions.at(-1) } : null;
  }
  function eligible(state) { return (state.pokemonRecords || []).filter(p => source(state, p)); }
  return { source, eligible };
});
