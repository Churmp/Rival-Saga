'use strict';
const legacy = require('./legacy-roster');
const {archivePool} = require('./class-acquisition-legacy');
const {prepareSelected} = require('./parting-shot-authority');
const effects = require('./token-control-effects');

// Internal set preparation only. The declaring command owns Class access,
// source-pool eligibility, timing and host confirmation.
function prepareSlot(game, input, incomingSet, now) {
  const state = game.state, gymId = state.series + ':G' + Number(state.gym);
  const team = state.battleTeams?.[gymId]?.[input.playerId];
  const fail = reason => ({ok:false, reason});
  if (!team?.locked || !game.serverLockedTeams?.[gymId]?.includes(input.playerId))
    return fail('Legacy Substitute requires a locked Battle Phase team.');
  const slots = team.lockedSlots || [];
  const outgoing = slots.filter(slot => slot.pokemonRecordId === input.outgoingPokemonId);
  if (!input.outgoingPokemonId || outgoing.length !== 1 || slots.some(slot => slot.pokemonRecordId === input.incomingPokemonId))
    return fail('Select one locked team member and a different Legacy Pokémon.');
  const incoming = (state.pokemonRecords || []).find(p => p.id === input.incomingPokemonId);
  const location = legacy.pool(incoming);
  if (!['inactive','battle-box'].includes(location)) return fail('Select an owned Legacy Pokémon.');
  try {
    if (!archivePool(game,input.playerId,location).includes(incoming)) return fail('This Legacy Pokémon is unavailable.');
  } catch (error) { return fail(error.message); }
  const context = {series:state.series, gym:state.gym, phase:'battle', seriesOrder:state.seriesOrder || []};
  if(effects.activeStatuses(state,context,s=>s.type==='curse-purge'||s.payload?.globalPurge).length)
    return fail('Purge cannot be evaded by replacing a Party member.');
  if (effects.forcedTeamRequirements(state,input.playerId,context).rosterInstanceIds.includes(input.outgoingPokemonId))
    return fail('A forced Party member cannot be removed.');
  const leadError = require('./open-leads').lineupError(game,input.playerId,
    slots.map(slot => slot === outgoing[0] ? incoming.id : slot.pokemonRecordId));
  if (leadError) return fail(leadError);
  // Only the validator sees the incoming record as fieldable. Leave its real
  // collection membership and the current Gym's locked snapshots untouched.
  const projected = {...state, pokemonRecords:state.pokemonRecords.map(p => p === incoming
    ? {...p, rosterType:'Active', status:'Active', rosterStatus:'active'} : p)};
  const selected = {ok:true, gymId, team, slotIndex:slots.indexOf(outgoing[0]),
    assignedBadgePoints:Number(outgoing[0].assignedBadgePoints) || 0};
  return prepareSelected({...game,state:projected},input,selected,incomingSet,now);
}
module.exports = {prepareSlot};
