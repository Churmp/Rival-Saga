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
        slot.setSnapshot.level = require('./team-set-rules.js').create(context).teambuilderEffectiveLevelForPokemon(pokemon,slot.slotIndex);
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
function openSabotageRevisions(state,activity,statusIds,now){
  const key=state.series+':G'+Number(state.gym),phase=state.phaseState?.[key];
  const preview=activity.payload?.previewCurse&&phase?.battlePhase?.substep==='teamPreview';
  if(phase?.currentPhase!=='battle'||(!preview&&phase.battlePhase?.substep!=='sabotage'))return;
  if(preview&&['haze-curse','devolve-token'].includes(activity.payload.tokenId))return;
  const statuses=(state.lingeringStatuses||[]).filter(s=>statusIds.includes(s.id)&&s.isCurse&&s.status==='active');
  if(!statuses.length)return;
  for(const [playerId,team] of Object.entries(state.battleTeams?.[key]||{})){
    if(!team.locked)continue;
    const slots=(team.lockedSlots||[]).filter(slot=>{
      const pokemon=state.pokemonRecords.find(p=>p.id===slot.pokemonRecordId);
      return pokemon&&statuses.some(s=>effects.statusAffectsPokemon(s,pokemon))&&
        !phase.battlePhase.revisionWindows?.some(w=>w.sourceActivityId===activity.id&&w.affectedPokemonRecordId===pokemon.id);
    });
    if(!slots.length)continue;
    const builder=state.teambuilder||={};
    builder.buildsByPlayerId||={};
    const builds=builder.buildsByPlayerId[playerId]||=[];
    builder.activeBuildByPlayerId||={};
    let build=builds.find(b=>b.id===builder.activeBuildByPlayerId[playerId]);
    if(!build){
      build={id:'curse-revision:'+activity.id+':'+playerId,series:state.series,gym:Number(state.gym),playerId,
        slots:team.lockedSlots.map(slot=>({...structuredClone(slot.setSnapshot),pokemonRecordId:slot.pokemonRecordId,
          selectedBattleSpecies:slot.selectedBattleSpecies,assignedBadgePoints:slot.assignedBadgePoints||0}))};
      builds.push(build);builder.activeBuildByPlayerId[playerId]=build.id;
    }
    if(slots.some(slot=>build.slots.filter(s=>s.pokemonRecordId===slot.pokemonRecordId).length!==1))
      throw Error('Restore the affected locked team draft before resolving the Curse.');
    const name=activity.payload.tokenName;
    require('./referee-set-repair-window').openSlotWindows({state,phase,team,playerId,build,slots,activity,now,
      prefix:'curse-revision',name,reason:name+' affected this locked set.',instruction:'Review the affected set and confirm its legal moves and configuration.'});
  }
}
module.exports = {apply,openSabotageRevisions};
