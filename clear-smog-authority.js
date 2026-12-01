"use strict";

// Compare against canonical removal identities, not incoming provenance that a
// legacy snapshot could erase to resurrect development.
function view(baseline, state, activityIds) {
  const targets = new Set((baseline.interactionEvents || []).filter(event => activityIds.has(event.id)
    && event.payload?.tokenId === "clear-smog" && event.payload?.mutationState === "completed")
    .flatMap(event => event.payload.targetPokemonIds||[event.payload.targetPokemonId]));
  const buffs = (baseline.pokemonRecords || []).flatMap(pokemon => (pokemon.effectBuffs || [])
    .filter(buff => activityIds.has(buff.removedByEffectId)).map(buff => ({ pokemonId: pokemon.id, id: buff.id })));
  const collections = snapshot => [
    ...(snapshot.players || []).map(player => ({ key: `player:${player.id}`, grants: player.moveAccessGrants || [] })),
    ...["teambuilder", "perkSystem"].flatMap(key => Object.entries(snapshot[key]?.moveAccessGrantsByPlayerId || {})
      .map(([id, grants]) => ({ key: `${key}:${id}`, grants }))),
    ...Object.entries(snapshot.classStateByPlayerId || {}).map(([id, record]) => ({ key: `class:${id}`, grants: record.moveAccessGrants || [] }))
  ];
  const changed = collections(baseline).flatMap(collection => collection.grants.filter(grant => activityIds.has(grant.removedByEffectId)
    || (grant.targetRemovals || []).some(removal => activityIds.has(removal.removedByEffectId)))
    .map(grant => ({ key: collection.key, id: grant.id })));
  return {
    labels: (state.pokemonRecords || []).filter(pokemon => targets.has(pokemon.id)).map(pokemon => ({ id: pokemon.id, buffs: pokemon.buffs || [] })),
    buffs: buffs.map(ref => ({ ...ref, records: (state.pokemonRecords || []).filter(pokemon => pokemon.id === ref.pokemonId)
      .flatMap(pokemon => (pokemon.effectBuffs || []).filter(buff => buff.id === ref.id)) })),
    grants: changed.map(ref => ({ ...ref, records: collections(state).filter(collection => collection.key === ref.key)
      .flatMap(collection => collection.grants.filter(grant => grant.id === ref.id)) }))
  };
}
module.exports = { view };
