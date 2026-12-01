"use strict";
const effects = require('./token-control-effects.js');
// Only the current Gym's private locked sets are changed. Configured drafts and
// historical teams remain intact; Referee's private diff captures exact undo.
function apply(state, statusIds) {
  const gymId = `${state.series}:G${Number(state.gym)}`;
  if (state.phaseState?.[gymId]?.currentPhase !== 'battle') return;
  const statuses = (state.lingeringStatuses || []).filter(s => statusIds.includes(s.id) && s.status === 'active');
  for (const team of Object.values(state.battleTeams?.[gymId] || {})) {
    if (!team.locked) continue;
    for (const slot of team.lockedSlots || []) {
      const pokemon = (state.pokemonRecords || []).find(p => p.id === slot.pokemonRecordId);
      if (!pokemon) continue;
      const applicable = statuses.filter(s => effects.statusAffectsPokemon(s,pokemon));
      if (!applicable.length) continue;
      if (!slot.setSnapshot) throw Error('The affected locked set is missing. Restore its server-owned team before resolving the Curse.');
      if (applicable.some(s => s.payload?.invertLevels)) {
        const context = require('./server-team-rules.js').createValidationContext(state);
        slot.setSnapshot.level = require('./team-set-rules.js').create(context).teambuilderEffectiveLevelForPokemon(pokemon);
      }
      const rules = effects.standardCurseSetRules(applicable);
      const effective = effects.applyStandardCurseSetOverrides(slot.setSnapshot,rules);
      if (rules.forcedItem) slot.setSnapshot.item = effective.item;
      if (rules.noEvs) slot.setSnapshot.evs = effective.evs;
      if (rules.noIvs) slot.setSnapshot.ivs = effective.ivs;
      if (rules.neutralNature) slot.setSnapshot.nature = effective.nature;
    }
  }
}
module.exports = {apply};
