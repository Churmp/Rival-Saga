(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.SagaColdStorageProtection = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const defaultOrder = ['Kanto', 'Johto', 'Hoenn', 'Sinnoh', 'Unova', 'Kalos', 'Alola', 'Galar', 'Paldea'];
  function ordinal(state, series, gym) {
    const order = state.seriesOrder?.length ? state.seriesOrder : defaultOrder;
    const index = order.indexOf(series), number = Number(gym);
    return index < 0 || !Number.isInteger(number) || number < 1 || number > 9 ? null : index * 9 + number - 1;
  }
  function active(state, item) {
    const protection = item?.coldStorageProtection;
    if (!protection?.sourceId || !protection.playerId || protection.inventoryId !== item.id) return false;
    const start = ordinal(state, protection.series, protection.gym), current = ordinal(state, state.series, state.gym);
    // End-of-Gym destruction resolves before temporary protections expire.
    // A completed cleanup is represented by flowState=endGym.
    const phase = state.phaseState?.[`${state.series}:G${Number(state.gym)}`];
    return start !== null && current !== null && current >= start && current <= start + 1
      && !(current === start + 1 && phase?.flowState === 'endGym');
  }
  function blocks(state, item, operation) {
    return ['tokenSteal', 'tokenDestroy'].includes(operation) && active(state, item);
  }
  function snapshotConflict(game, incoming) {
    const records = state => (state.players || []).flatMap(player => (player.inventory || [])
      .filter(item => item.coldStorageProtection !== undefined)
      .map(item => [player.id, item.id, item.coldStorageProtection])).sort((a, b) => String(a[1]).localeCompare(String(b[1])));
    return require('node:util').isDeepStrictEqual(records(game.state || {}), records(incoming))
      ? '' : 'Cold Storage protection and protected Tokens require server commands.';
  }
  return { active, blocks, snapshotConflict };
});
