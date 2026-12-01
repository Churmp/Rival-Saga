"use strict";
const equal = require('node:util').isDeepStrictEqual;
const effects = require('./token-control-effects.js');
function active(state,playerId) {
  return effects.forcedTeamStatuses(state,playerId,{series:state.series,gym:Number(state.gym),phase:require('./provisional-declaration-runtime.js').phaseFor(state)})
    .filter(s=>s.type === 'arena-trap');
}
function draftError(state,playerId,draft) {
  const statuses = active(state,playerId);
  if (!statuses.length) return '';
  if (!draft || draft.playerId !== playerId || draft.series !== state.series || Number(draft.gym) !== Number(state.gym)) return 'Arena Trap requires a current-Gym team draft.';
  const context = require('./server-team-rules.js').createValidationContext(state);
  for (const status of statuses) {
    const slots = (draft.slots || []).filter(s=>s.pokemonRecordId === status.targetPokemonId);
    if (slots.length !== 1) return 'Keep the exact Arena Trap Pokemon in your team.';
    const pokemon = (state.pokemonRecords || []).find(p=>p.id === status.targetPokemonId && p.trainerId === playerId);
    if (!pokemon) return 'Restore the exact trapped Pokemon and its owner first.';
    const minimum = context.teambuilderRequiredBadgePointsForSlot({...slots[0],selectedBattleSpecies:require('./team-form-rules.js').committedSpecies(pokemon)});
    if (!Number.isFinite(Number(slots[0].assignedBadgePoints)) || Number(slots[0].assignedBadgePoints) < minimum) return 'Preserve the trapped Pokemon’s required Badges.';
  }
  return '';
}
function protectedView(state) {
  state ||= {};
  const statuses = (state.lingeringStatuses || []).filter(s=>s.type === 'arena-trap');
  const ids = new Set(statuses.map(s=>s.id));
  const grant = g=>g.sourceDefinitionId === 'arena-trap' || ids.has(g.sourceStatusId);
  return {statuses,
    pokemon:(state.pokemonRecords || []).flatMap(p=>(p.effectBuffs || []).filter(grant).map(g=>({pokemonId:p.id,ownerId:p.trainerId,grant:g}))),
    moves:(state.players || []).flatMap(p=>(p.moveAccessGrants || []).filter(grant).map(g=>({ownerId:p.id,grant:g})))};
}
function snapshotConflict(game,incoming) {
  if (!equal(protectedView(game.state),protectedView(incoming))) return 'Arena Trap effects and compensation require server commands.';
  for (const player of game.state?.players || []) {
    if (!active(game.state,player.id).length) continue;
    if (incoming.series !== game.state.series || Number(incoming.gym) !== Number(game.state.gym)) continue;
    const builder = incoming.teambuilder;
    const drafts = (builder?.buildsByPlayerId?.[player.id] || []).filter(b=>b.id === builder.activeBuildByPlayerId?.[player.id]);
    if (drafts.length !== 1) return 'Preserve the current Arena Trap team draft.';
    const error = draftError(game.state,player.id,drafts[0]);
    if (error) return error;
    const team = incoming.battleTeams?.[`${game.state.series}:G${game.state.gym}`]?.[player.id];
    for (const status of active(game.state,player.id)) {
      if ((team?.selected || []).filter(id=>id===status.targetPokemonId).length !== 1) return 'Keep the trapped Pokemon in the Battle Phase team.';
      const index=team.selected.indexOf(status.targetPokemonId),minimum=Number(status.payload?.forcedTeamMutation?.minimumBadgePoints || 0);
      if (!Number.isFinite(Number(team.badgeBoosts?.[index])) || Number(team.badgeBoosts[index]) < minimum) return 'Preserve the trapped team member’s required Badges.';
    }
  }
  return '';
}
module.exports = {active,draftError,snapshotConflict};
