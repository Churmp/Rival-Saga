'use strict';

const effects = require('./token-control-effects');

// Walk this copy's restoration records; a global Curse can have other affected copies.
function layers(state, pokemon, statusId) {
  const above = [], seen = new Set();
  let overlay = pokemon.temporarySpeciesOverlay;
  while (overlay?.status === 'active' && !seen.has(overlay.sourceStatusId)) {
    seen.add(overlay.sourceStatusId);
    const statuses = state.lingeringStatuses.filter(s=>s.id===overlay.sourceStatusId && s.type==='curse-devolve');
    if (statuses.length!==1) return null;
    const status=statuses[0];
    const snapshots=status.payload?.restorationSnapshots?.filter(s=>s.rosterInstanceId===pokemon.id);
    if (snapshots?.length!==1) return null;
    const snapshot=snapshots[0];
    if (status.id===statusId) return {above,snapshot};
    above.push({overlay,snapshot,status});
    overlay=snapshot.originalTemporarySpeciesOverlay;
  }
  return null;
}

function remove(state,pokemon,id) {
  const chain=layers(state,pokemon,id);
  if (!chain) throw Error('The original Devolve restoration record is unavailable.');
  effects.restoreExpiredDevolveOverlays({lingeringStatuses:state.lingeringStatuses,pokemonRecords:[pokemon]});
  return chain.above.map(layer=>layer.status.id);
}
module.exports={layers,remove};
