'use strict';
function openSlotWindows({state,phase,team,playerId,build,slots,activity,now,transfer,prefix,name,reason,instruction}) {
  const baseline = {teamPokemonRecordIds:build.slots.map(s => String(s.pokemonRecordId || '')),badgeAssignments:build.slots.map(s => Math.max(0,Math.floor(Number(s.assignedBadgePoints ?? s.badgeBoost ?? 0)||0))),unrelatedSlots:build.slots.map(s=>({pokemonRecordId:s.pokemonRecordId,snapshot:structuredClone(s)}))};
  for (const slot of slots) {
    (phase.battlePhase.revisionWindows ||= []).push({id:prefix+':'+activity.id+':'+playerId+':'+slot.pokemonRecordId,
      revisionType:'sabotageSetRevision',phase:transfer||activity.payload?.previewCurse?phase.battlePhase.substep:'sabotage',
      ...(transfer?{requiredChange:{currentTransferId:transfer.id}}:{}),series:state.series,gym:Number(state.gym),status:'open',affectedPlayerId:playerId,
      affectedPokemonRecordId:slot.pokemonRecordId,operationId:prefix+':'+activity.id,sourceEffectId:activity.id,sourceActivityId:activity.id,sourceEffectName:name,sourceTokenName:name,
      revisionReason:reason,requiredChanges:[instruction],
      allowedScope:{affectedPokemonSet:true,teamMembership:false,badgeAssignments:false,unrelatedPokemonSets:false},scopeBaseline:structuredClone(baseline),
      snapshotRevision:Number(team.revisionNumber || 0),mustEditSet:true,mustEditTeamMembership:false,validationScope:'singlePokemonSet',createdAt:now,confirmedAt:'',canceledAt:''});
  }
}
module.exports = {openSlotWindows};
