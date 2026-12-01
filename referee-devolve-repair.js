"use strict";
const effects = require('./token-control-effects.js');
// Reuse private Sabotage revisions, freezing membership and Badge allocations.
function open(state, activity, statusIds, now) {
  const key = state.series + ':G' + Number(state.gym), phase = state.phaseState?.[key];
  if (phase?.currentPhase !== 'battle' || phase.battlePhase?.substep !== 'sabotage') return;
  const statuses = (state.lingeringStatuses || []).filter(s => statusIds.includes(s.id));
  for (const [playerId, team] of Object.entries(state.battleTeams?.[key] || {})) {
    if (!team.locked) continue;
    const affected = (team.lockedSlots || []).filter(slot => {
      const pokemon = state.pokemonRecords.find(p => p.id === slot.pokemonRecordId);
      return pokemon && statuses.some(s => effects.statusAffectsPokemon(s, pokemon));
    });
    if (!affected.length) continue;
    const build = (state.teambuilder?.buildsByPlayerId?.[playerId] || []).find(b => b.id === state.teambuilder.activeBuildByPlayerId?.[playerId]);
    if (!build || affected.some(slot => build.slots.filter(s => s.pokemonRecordId === slot.pokemonRecordId).length !== 1)) throw Error('Restore the affected locked team draft before resolving Devolve.');
    const baseline = {teamPokemonRecordIds:build.slots.map(s => String(s.pokemonRecordId || '')),badgeAssignments:build.slots.map(s => Math.max(0,Math.floor(Number(s.assignedBadgePoints ?? s.badgeBoost ?? 0)||0))),unrelatedSlots:build.slots.map(s=>({pokemonRecordId:s.pokemonRecordId,snapshot:structuredClone(s)}))};
    for (const slot of affected) {
      (phase.battlePhase.revisionWindows ||= []).push({id:'devolve-repair:'+activity.id+':'+playerId+':'+slot.pokemonRecordId,
        revisionType:'sabotageSetRevision',phase:'sabotage',series:state.series,gym:Number(state.gym),status:'open',affectedPlayerId:playerId,
        affectedPokemonRecordId:slot.pokemonRecordId,operationId:'devolve-repair:'+activity.id,sourceEffectId:activity.id,sourceActivityId:activity.id,sourceEffectName:'Devolve',sourceTokenName:'Devolve',
        revisionReason:'Revise this set for its temporary pre-evolution.',requiredChanges:['Use the temporary pre-evolution and make its set legal.'],
        allowedScope:{affectedPokemonSet:true,teamMembership:false,badgeAssignments:false,unrelatedPokemonSets:false},scopeBaseline:structuredClone(baseline),
        snapshotRevision:Number(team.revisionNumber || 0),mustEditSet:true,mustEditTeamMembership:false,validationScope:'singlePokemonSet',createdAt:now,confirmedAt:'',canceledAt:''});
    }
  }
}
module.exports = {open};
