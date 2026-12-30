(function(root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.SagaPlayerDraftRouting = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function() {
  "use strict";
  const equal = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  function unchanged(before, after, localKeys = []) {
    if (!before || !after) return false;
    const local = new Set(localKeys);
    for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
      if (!local.has(key) && !equal(before[key], after[key])) return false;
    }
    return true;
  }
  // Conservative routing: mixed gameplay changes must never be marked saved by
  // a command that persists only a draft. This is not an authorization check.
  function select(before, after, playerIds, localKeys = []) {
    if (!before || !after) return null;
    const oldState = structuredClone(before), newState = structuredClone(after);
    const oldBuilder = oldState.teambuilder || {}, newBuilder = newState.teambuilder || {};
    const changes = [];
    const oldMap = oldBuilder.buildsByPlayerId || {}, newMap = newBuilder.buildsByPlayerId || {};
    for (const playerId of new Set([...Object.keys(oldMap), ...Object.keys(newMap)])) {
      if (equal(oldMap[playerId], newMap[playerId])) continue;
      if (!playerIds.includes(playerId)) return null;
      const oldBuilds = oldMap[playerId] || [], newBuilds = newMap[playerId] || [];
      if (!Array.isArray(oldBuilds) || !Array.isArray(newBuilds)) return null;
      const ids = new Set();
      for (const build of newBuilds) {
        if (!build?.id || ids.has(build.id) || build.playerId !== playerId) return null;
        ids.add(build.id);
        if (!equal(oldBuilds.find(entry => entry.id === build.id), build)) changes.push({ playerId, draft: build });
      }
      if (oldBuilds.some(build => !ids.has(build.id))) return null;
    }
    if (changes.length !== 1) return null;
    const { playerId, draft } = changes[0];
    // The editor optimistically withdraws only this Trainer's Ready flag.
    // The server reconciles approval against the saved draft.
    const ready = oldState.teamReadiness;
    if (Array.isArray(ready?.playerIds) && ready.playerIds.includes(playerId)
        && equal(newState.teamReadiness, { ...ready, playerIds: ready.playerIds.filter(id => id !== playerId) })) {
      oldState.teamReadiness = newState.teamReadiness;
    }
    // The command selects the saved draft. Other selection changes are not covered.
    const active = { ...(oldBuilder.activeBuildByPlayerId || {}), [playerId]: draft.id };
    if (!equal(active, newBuilder.activeBuildByPlayerId || {})) return null;
    for (const target of [oldState, newState]) {
      localKeys.forEach(key => { delete target[key]; });
      if (target.teambuilder) {
        for (const key of ["buildsByPlayerId", "activeBuildByPlayerId", "selectedSlotByPlayerId", "inspectorByPlayerId", "selectedPlayerId", "selectedBuildId"]) delete target.teambuilder[key];
      }
    }
    return equal(oldState, newState) ? changes[0] : null;
  }
  return { select, unchanged };
});
