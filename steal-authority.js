"use strict";
function view(baseline, state, managedIds) {
  const targets = new Set((baseline.effectOperations || []).filter(operation => managedIds.has(operation.sourceEffectId)
    && operation.operationType === "transferPokemonOwnership").map(operation => operation.targetObjectId));
  if (!targets.size) return null;
  const grantIds = new Set((baseline.pokemonRecords || []).filter(p => targets.has(p.id))
    .flatMap(p => (p.effectBuffs || []).map(buff => buff.transferredFromGrantId).filter(Boolean)));
  const grants = [];
  for (const player of state.players || []) for (const grant of player.moveAccessGrants || []) if (grantIds.has(grant.id)) grants.push({ key: player.id, grant });
  for (const key of ["teambuilder", "perkSystem"]) for (const [owner, records] of Object.entries(state[key]?.moveAccessGrantsByPlayerId || {})) {
    for (const grant of records) if (grantIds.has(grant.id)) grants.push({ key: `${key}:${owner}`, grant });
  }
  for (const [owner, record] of Object.entries(state.classStateByPlayerId || {})) for (const grant of record.moveAccessGrants || []) {
    if (grantIds.has(grant.id)) grants.push({ key: `class:${owner}`, grant });
  }
  return {
    invalidTeams: Object.entries(state.battleTeams?.[`${baseline.series}:G${Number(baseline.gym)}`] || {}).flatMap(([owner, team]) =>
      (team.selected || []).filter(id => targets.has(id) && (baseline.pokemonRecords || []).find(p => p.id === id)?.trainerId !== owner)
        .map(id => ({ owner, id }))),
    invalidDrafts: Object.entries(state.teambuilder?.activeBuildByPlayerId || {}).flatMap(([owner, buildId]) =>
      (state.teambuilder.buildsByPlayerId?.[owner] || []).filter(build => build.id === buildId)
        .flatMap(build => (build.slots || []).filter(slot => targets.has(slot.pokemonRecordId)
          && (baseline.pokemonRecords || []).find(p => p.id === slot.pokemonRecordId)?.trainerId !== owner)
          .map(slot => ({ owner, buildId, slot })))),
    pokemon: (state.pokemonRecords || []).filter(p => targets.has(p.id)).map(p => ({ id: p.id, trainerId: p.trainerId,
      status: p.status, rosterType: p.rosterType, effectBuffs: p.effectBuffs, buffs: p.buffs })),
    ownership: (state.players || []).map(p => ({ id: p.id, ids: (p.pokemonIds || []).filter(id => targets.has(id)) })),
    grants
  };
}
module.exports = { view };
