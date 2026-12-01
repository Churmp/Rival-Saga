"use strict";
const effects = require('./token-control-effects.js');
const rules = require('./server-team-rules.js');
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
    if (!build || affected.some(slot => build.slots.filter(s => s.pokemonRecordId === slot.pokemonRecordId).length !== 1)) throw Error('Restore the affected locked team draft before resolving Haze.');
    const context = rules.createValidationContext(state, Date.parse(now));
    const levelRules = require('./team-set-rules.js').create(context);
    for (const slot of affected) {
      if (!slot.setSnapshot) throw Error('Restore the affected locked set before resolving Haze.');
      slot.setSnapshot.level = levelRules.teambuilderEffectiveLevelForPokemon(state.pokemonRecords.find(p=>p.id===slot.pokemonRecordId));
    }
    const check = rules.validateTeam(state, playerId, build, Date.parse(now));
    const invalid = new Set((check.issues || []).filter(i => i.severity === 'error').map(i => build.slots[i.slot]?.pokemonRecordId));
    for (const locked of affected) {
      const pokemon=state.pokemonRecords.find(p=>p.id===locked.pokemonRecordId);
      const caps=levelRules.teambuilderEvCapsForSlot(locked.setSnapshot,pokemon);
      const values=Object.values(locked.setSnapshot.evs || {}).map(Number);
      if (!context.teambuilderRuleContextForPokemon(pokemon).noEvs && (values.some(n=>n>caps.perStat) || values.reduce((a,b)=>a+b,0)>caps.total)) invalid.add(pokemon.id);
    }
    const baseline = {teamPokemonRecordIds:build.slots.map(s => String(s.pokemonRecordId || '')),badgeAssignments:build.slots.map(s => Math.max(0,Math.floor(Number(s.assignedBadgePoints ?? s.badgeBoost ?? 0)||0))),unrelatedSlots:build.slots.map(s=>({pokemonRecordId:s.pokemonRecordId,snapshot:structuredClone(s)}))};
    for (const slot of affected.filter(s => invalid.has(s.pokemonRecordId))) {
      (phase.battlePhase.revisionWindows ||= []).push({id:'haze-repair:'+activity.id+':'+playerId+':'+slot.pokemonRecordId,
        revisionType:'sabotageSetRevision',phase:'sabotage',series:state.series,gym:Number(state.gym),status:'open',affectedPlayerId:playerId,
        affectedPokemonRecordId:slot.pokemonRecordId,operationId:'haze-repair:'+activity.id,sourceEffectId:activity.id,sourceActivityId:activity.id,sourceEffectName:'Haze',sourceTokenName:'Haze',
        revisionReason:'Revise this set while its buffs are suppressed.',requiredChanges:['Make the affected set legal without its suppressed buffs.'],
        allowedScope:{affectedPokemonSet:true,teamMembership:false,badgeAssignments:false,unrelatedPokemonSets:false},scopeBaseline:structuredClone(baseline),
        snapshotRevision:Number(team.revisionNumber || 0),mustEditSet:true,mustEditTeamMembership:false,validationScope:'singlePokemonSet',createdAt:now,confirmedAt:'',canceledAt:''});
    }
  }
}
module.exports = {open};
