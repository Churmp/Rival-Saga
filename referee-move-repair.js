"use strict";

// A global move ban may arrive while some Trainers have already locked teams.
// Reuse scoped private revisions; only moves on affected sets become editable.
function open(state, activity, now, options = {}) {
  const key = `${state.series}:G${Number(state.gym)}`;
  const phase = state.phaseState?.[key];
  if (phase?.currentPhase !== "battle" || !["teamPreparation", "teamLock", "sabotage"].includes(phase.battlePhase?.substep)) return;
  const move = String(activity.payload.resourceName).toLowerCase();
  const windows = [];
  for (const [playerId, team] of Object.entries(state.battleTeams?.[key] || {})) {
    if (!team.locked || (options.playerId && options.playerId !== playerId)) continue;
    const affected = (team.lockedSlots || []).filter(slot => (!options.affected || options.affected(slot)) && (slot.setSnapshot?.moves || []).some(name => String(name).toLowerCase() === move));
    if (!affected.length) continue;
    const build = (state.teambuilder?.buildsByPlayerId?.[playerId] || []).find(entry => entry.id === state.teambuilder.activeBuildByPlayerId?.[playerId]);
    if (!build || affected.some(slot => (build.slots || []).filter(entry => entry.pokemonRecordId === slot.pokemonRecordId).length !== 1)) {
      throw new Error("An affected locked team has no unambiguous active draft. Repair its draft before resolving Move Deleter.");
    }
    const baseline = {
      teamPokemonRecordIds: build.slots.map(slot => String(slot.pokemonRecordId || "")),
      badgeAssignments: build.slots.map(slot => Math.max(0, Math.floor(Number(slot.assignedBadgePoints ?? slot.badgeBoost ?? 0) || 0))),
      unrelatedSlots: build.slots.map(slot => ({ pokemonRecordId: slot.pokemonRecordId, snapshot: structuredClone(slot),
        battleSpecies: (team.lockedSlots || []).find(locked => locked.pokemonRecordId === slot.pokemonRecordId)?.selectedBattleSpecies || "" }))
    };
    for (const slot of affected) windows.push({
      id: `move-repair:${activity.id}:${playerId}:${slot.pokemonRecordId}`,
      revisionType: "sabotageSetRevision", phase: "sabotage", series: state.series, gym: Number(state.gym), status: "open",
      affectedPlayerId: playerId, affectedPokemonRecordId: slot.pokemonRecordId,
      affectedLockedSlotId: slot.lockedSlotId || slot.id || "", affectedLockedTeamId: team.id || "",
      operationId: `move-repair:${activity.id}`, sourceEffectId: activity.id, sourceEffectName: options.sourceName || "Move Deleter",
      sourceActivityId: activity.id, sourceLogEntryId: "", sourceTokenName: options.sourceName || "Move Deleter",
      restrictionsApplied: [activity.payload.resourceName], affectedRosterInstanceIds: [slot.pokemonRecordId],
      revisionReason: `Replace ${activity.payload.resourceName}.`, requiredChanges: [`Remove ${activity.payload.resourceName}`],
      allowedScope: { affectedPokemonSet: true, teamMembership: false, badgeAssignments: false, unrelatedPokemonSets: false },
      snapshotRevision: Number(team.revisionNumber || 0), scopeBaseline: structuredClone(baseline),
      requiredChange: { movesOnly: true, removeMoveName: activity.payload.resourceName },
      mustEditTeamMembership: false, mustEditSet: true, validationScope: "singlePokemonSet",
      createdAt: now, confirmedAt: "", canceledAt: "", note: "Revise moves on this Pokemon; the rest of the locked team stays unchanged."
    });
  }
  phase.battlePhase.revisionWindows ||= [];
  for(const window of windows){
    // Two different lost TMs can invalidate the same locked set in one Knock Off.
    const existing=activity.payload.dirtyTricks && activity.payload.tokenId==='knock-off-curse' &&
      phase.battlePhase.revisionWindows.find(row=>row.id===window.id&&row.status==='open');
    if(!existing){phase.battlePhase.revisionWindows.push(window);continue;}
    existing.restrictionsApplied=[...new Set([...existing.restrictionsApplied,...window.restrictionsApplied])];
    existing.requiredChanges=[...new Set([...existing.requiredChanges,...window.requiredChanges])];
    existing.revisionReason='Replace '+existing.restrictionsApplied.join(' and ')+'.';
  }
}

module.exports = { open };
