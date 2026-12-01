(function(root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.SagaPlayerRevisionScope = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function() {
  "use strict";
  function equal(a, b) {
    if (a === b) return true;
    if (!a || !b || typeof a !== "object" || typeof b !== "object" || Array.isArray(a) !== Array.isArray(b)) return false;
    const keys = Object.keys(a);
    return keys.length === Object.keys(b).length && keys.every(key => Object.hasOwn(b, key) && equal(a[key], b[key]));
  }
  function scopeErrors(window, draft, editablePokemonIds = []) {
    const baseline = window?.scopeBaseline;
    if (!baseline || !draft) return ["The captured revision scope is unavailable."];
    const errors = [];
    const comparable = (slot, captured, omitMoves = false) => {
      const copy = { ...slot };
      if (window.requiredChange?.movesOnly && captured?.battleSpecies) {
        copy.selectedBattleSpecies ||= captured.battleSpecies;
        copy.selectedBattleForm ||= captured.battleSpecies;
      }
      if (omitMoves) { delete copy.moves; delete copy.moveProvenance; }
      return copy;
    };
    const ids = (draft.slots || []).map(slot => String(slot?.pokemonRecordId || ""));
    const badges = (draft.slots || []).map(slot => Math.max(0, Math.floor(Number(slot?.assignedBadgePoints ?? slot?.badgeBoost ?? 0) || 0)));
    if (!window.allowedScope?.teamMembership && !equal(ids, baseline.teamPokemonRecordIds || [])) errors.push("This revision does not permit changing team membership or order.");
    if (!window.allowedScope?.badgeAssignments && !equal(badges, baseline.badgeAssignments || [])) errors.push("This revision does not permit changing Badge Point assignments.");
    if (!window.allowedScope?.unrelatedPokemonSets) {
      const editable = new Set(editablePokemonIds);
      for (const id of baseline.teamPokemonRecordIds || []) {
        if (editable.has(id) || !id) continue;
        const captured = (baseline.unrelatedSlots || []).find(entry => entry.pokemonRecordId === id);
        const slot = (draft.slots || []).find(entry => entry.pokemonRecordId === id);
        if (!captured || !equal(comparable(slot, captured), comparable(captured.snapshot, captured))) errors.push("An unrelated Pokemon's set cannot change during this revision.");
      }
    }
    if (window.requiredChange?.movesOnly) {
      for (const id of editablePokemonIds) {
        const captured = (baseline.unrelatedSlots || []).find(entry => entry.pokemonRecordId === id);
        const slot = (draft.slots || []).find(entry => entry.pokemonRecordId === id);
        if (!captured || !slot || !equal(comparable(slot, captured, true), comparable(captured.snapshot, captured, true))) errors.push("Move Deleter permits changing moves only.");
      }
    }
    return [...new Set(errors)];
  }

// Permission to persist a draft, never legality certification or confirmation.
function draftErrors(state, playerId, draft) {
  const key = `${state.series}:G${Number(state.gym)}`;
  const phase = state.phaseState?.[key];
  const meta = phase?.battlePhase;
  const windows = (meta?.revisionWindows || []).filter(window => window.status === "open" && window.affectedPlayerId === playerId);
  const moveRepair = windows.length && windows.every(window => window.requiredChange?.movesOnly);
  if (phase?.currentPhase !== "battle" || !(meta?.substep === "sabotage" || (moveRepair && ["teamPreparation", "teamLock"].includes(meta?.substep))) || !windows.length) {
    return ["Submitted teams are locked. An open Sabotage revision is required to edit this draft."];
  }
  if (state.teambuilder?.activeBuildByPlayerId?.[playerId] !== draft.id) return ["Revise the active team draft without switching builds."];
  if (!(state.teambuilder?.buildsByPlayerId?.[playerId] || []).some(build => build.id === draft.id)) return ["The active revision draft no longer exists. Reload the game before editing."];
  const errors = [];
  const team = state.battleTeams?.[key]?.[playerId];
  if (!equal(team?.adaptiveConfiguration, draft.adaptiveLoadout)) errors.push("Adaptive Loadout selection is frozen at Team Lock.");
  for (const window of windows) {
    const baseline = window.scopeBaseline;
    if (window.revisionType !== "sabotageSetRevision" || !baseline
        || (window.series && window.series !== state.series)
        || (window.gym && Number(window.gym) !== Number(state.gym))
        || !Array.isArray(baseline.teamPokemonRecordIds) || !Array.isArray(baseline.badgeAssignments)
        || !Array.isArray(baseline.unrelatedSlots)
        || window.allowedScope?.teamMembership || window.allowedScope?.badgeAssignments
        || window.allowedScope?.unrelatedPokemonSets || window.allowedScope?.affectedPokemonSet === false) {
      errors.push("This revision requires a workflow that is not supported by scoped draft saves yet.");
      continue;
    }
    const related = windows.filter(other => other.id === window.id || (window.operationId && other.operationId === window.operationId));
    errors.push(...scopeErrors(window, draft, related.map(other => other.affectedPokemonRecordId).filter(Boolean)));
  }
  return [...new Set(errors)];
}
return { draftErrors, scopeErrors };
});
