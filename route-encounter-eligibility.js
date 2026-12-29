(function(root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.SagaRouteEncounterEligibility = api;
})(globalThis, function() {
  "use strict";
  function source(state, pokemon) {
    const m = pokemon?.routeEncounterMetadata;
    if (!m || pokemon.honeySource || ["Released", "Removed"].includes(pokemon.status) || ['Released','Removed','Legacy','Battle Box','Inactive','Daycare'].includes(pokemon.rosterType) || m.seriesId !== state.series) return null;
    const gym = m.acquiredGym ?? (state.log || []).find(e => !e.undone && e.undoData?.actionType === "undoRouteAcquisition" && e.undoData.pokemonId === pokemon.id)?.gym;
    if (Number(gym) !== Number(state.gym)) return null;
    const route = state.v2?.routeEncounterBySeriesId?.[state.series]?.routes?.find(r => r.routeId === m.routeId);
    const acquisition = route?.finalizedAcquisitions?.find(a => a.acquisitionId === m.acquisitionId && a.rosterPokemonId === pokemon.id);
    const result = route?.encounterResults?.find(r => r.resultId === m.resultId && r.finalizedAcquisitionId === m.acquisitionId);
    return acquisition && result ? { acquisition, result, revision: result.revisions.find(r => r.revisionNumber === acquisition.finalRevision) || result.revisions.at(-1) } : null;
  }
  function eligible(state) { return (state.pokemonRecords || []).filter(p => source(state, p)); }
  const tokenKey = value => String(value || "").toLowerCase().replace(/[^a-z0-9]/g, "");
  function matchesToken(token,canonicalId){
    return !!token && [token.canonicalId, token.canonicalDefinitionId, token.tokenDefinitionId, token.name, token.id].some(value => [tokenKey(canonicalId), tokenKey(canonicalId.replace(/-token$/, ""))].includes(tokenKey(value)));
  }
  function copyAvailability(state, playerId, token, phase) {
    const copies = state.players.flatMap(p=>(p.inventory||[]).filter(t=>t.id===token.id));
    if(copies.length!==1 || token.reserved || token.consumed || token.status==="unavailable" ||
      (token.quantity!==undefined && Number(token.quantity)<1))return {ok:false,reason:"The exact Token is unavailable."};
    const runtime = typeof module==="object" && module.exports ? require("./token-inventory-runtime") : globalThis.rivalSagaTokenInventoryRuntime;
    return runtime.itemAvailability(token,{state,playerId,series:state.series,gym:Number(state.gym),phase,seriesOrder:state.seriesOrder||[]});
  }
  function usableToken(state,player,canonicalId) {
    return (player.inventory||[]).find(t=>matchesToken(t,canonicalId) && copyAvailability(state,player.id,t,"action").ok);
  }
  return { source, eligible, matchesToken, copyAvailability, usableToken };
});
