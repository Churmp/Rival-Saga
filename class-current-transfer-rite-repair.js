'use strict';

const {createValidationContext} = require('./server-team-rules');
const {openSlotWindows} = require('./referee-set-repair-window');

function open(state, playerId, pokemon, rite, transferId, now) {
  const key = state.series + ':G' + state.gym;
  const team = state.battleTeams[key][playerId];
  const locked = team.lockedSlots?.find(slot => slot.pokemonRecordId === pokemon.id);
  if (!locked && !team.selected?.includes(pokemon.id)) return;
  const buildId = state.teambuilder?.activeBuildByPlayerId?.[playerId];
  const build = state.teambuilder?.buildsByPlayerId?.[playerId]?.find(b => b.id === buildId);
  const index = build?.slots.findIndex(s => s.pokemonRecordId === pokemon.id);
  if (!locked?.setSnapshot || !build || index !== locked.slotIndex ||
      build.slots.filter(s => s.pokemonRecordId === pokemon.id).length !== 1) {
    throw Error('Restore the submitted set and its draft before transferring this Rite.');
  }
  const slot = {...locked.setSnapshot, slotIndex:index, assignedBadgePoints:locked.assignedBadgePoints ?? locked.setSnapshot.assignedBadgePoints};
  const context = createValidationContext(state);
  const rules = context.teambuilderRuleContextForPokemon(pokemon, index);
  let instruction;
  switch (rite.type) {
    case 'graveyard-badge-hex':
      if (context.teambuilderSlotAssignedBadgePoints(slot) < context.teambuilderRequiredBadgePointsForSlot(slot,state.gym)) {
        throw Error('Badge Hex would exceed this Pokémon’s locked Badge assignment.');
      }
      break;
    case 'graveyard-move-seal':
      if (slot.moves?.filter(Boolean).length > rules.maxMoves) instruction = 'Choose up to ' + rules.maxMoves + ' moves.';
      break;
    case 'graveyard-ability-seal': {
      const species = context.teambuilderBattlePokemonForSlot(slot, pokemon);
      const available = context.teambuilderAbilityOptionsForPokemon(species || pokemon, {pokemonRecord:pokemon,partySlotIndex:index,inheritanceDonorId:slot.inheritanceDonorId});
      if (slot.ability && !available.some(name => name.toLowerCase() === slot.ability.toLowerCase())) instruction = 'Choose a natural Ability.';
      break;
    }
    case 'graveyard-item-burial':
      if (rules.forcedItem) throw Error('Item Burial conflicts with this Pokémon’s required held Item.');
      if (slot.item) instruction = 'Remove the held Item.';
      break;
  }
  if (instruction) openSlotWindows({state, phase:state.phaseState[key], team, playerId, build,
    slots:[locked], activity:{id:transferId}, now, transfer:{id:transferId}, prefix:rite.type+'-repair',
    name:rite.name, reason:rite.name + ' affects this submitted set.', instruction});
}

module.exports = {open};
