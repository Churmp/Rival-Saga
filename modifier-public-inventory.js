'use strict';
const contract = require('./token-effect-contract');
const runtime = require('./token-inventory-runtime');
// Current read model: never archive inventories or expose exact resource IDs.
function project(state) {
  if (!(state?.modifierInstances || []).some(row => row.modifierId === 'public-inventory'
    && row.status === 'active' && !row.suppressed && row.gymKey === `${state.series}:G${Number(state.gym)}`)) return null;
  return (state.players || []).map(player => {
    const counts = new Map();
    for (const item of player.inventory || []) {
      if (!['', 'TOKEN'].includes(String(item.type || '').toUpperCase()) || item.consumed || item.retired) continue;
      const definition = contract.inventoryDefinitionFor(item) || contract.definitionFor(item.catalogId);
      if (definition?.consumptionMode !== 'consumeOnUse') continue;
      const quantity = Number(item.quantity ?? 1);
      if (!Number.isSafeInteger(quantity) || quantity <= 0) continue;
      if (runtime.itemAvailability(item, {state, playerId:player.id, series:state.series, gym:state.gym,
        phase:state.phaseState?.[`${state.series}:G${state.gym}`]?.currentPhase || state.currentPhase}).status === 'expired') continue;
      counts.set(definition.name, (counts.get(definition.name) || 0) + quantity);
    }
    return {playerId:player.id, tokens:[...counts].sort(([a],[b]) => a.localeCompare(b)).map(([name,quantity]) => ({name,quantity}))};
  });
}
module.exports = {project};
