"use strict";
const {openSlotWindows} = require('./referee-set-repair-window');
const effects = require('./token-control-effects.js');
// Reuse private Sabotage revisions, freezing membership and Badge allocations.
function open(state, activity, statusIds, now, transfer = null) {
  const key = state.series + ':G' + Number(state.gym), phase = state.phaseState?.[key];
  const transferRepair=transfer?.id===activity.id&&transfer?.playerId&&Array.isArray(transfer?.pokemonIds);
  if (phase?.currentPhase !== 'battle' || !(phase.battlePhase?.substep === 'sabotage' || (activity.payload?.previewCurse&&phase.battlePhase?.substep==='teamPreview') || (transferRepair&&['teamPreparation','teamSubmissionLock','teamLock','teamPreview'].includes(phase.battlePhase?.substep)))) return;
  const statuses = (state.lingeringStatuses || []).filter(s => statusIds.includes(s.id));
  for (const [playerId, team] of Object.entries(state.battleTeams?.[key] || {})) {
    if (!team.locked || (transferRepair&&playerId!==transfer.playerId)) continue;
    const affected = (team.lockedSlots || []).filter(slot => {
      const pokemon = state.pokemonRecords.find(p => p.id === slot.pokemonRecordId);
      return pokemon && (transferRepair?transfer.pokemonIds.includes(pokemon.id):statuses.some(s => effects.statusAffectsPokemon(s, pokemon)));
    });
    if (!affected.length) continue;
    const build = (state.teambuilder?.buildsByPlayerId?.[playerId] || []).find(b => b.id === state.teambuilder.activeBuildByPlayerId?.[playerId]);
    if (!build || affected.some(slot => build.slots.filter(s => s.pokemonRecordId === slot.pokemonRecordId).length !== 1)) throw Error('Restore the affected locked team draft before resolving Devolve.');
    openSlotWindows({state, phase, team, playerId, build, slots:affected, activity, now, transfer:transferRepair ? transfer : null,
      prefix:'devolve-repair', name:'Devolve', reason:'Revise this set for its temporary pre-evolution.',
      instruction:'Use the temporary pre-evolution and make its set legal.'});
  }
}
module.exports = {open};
