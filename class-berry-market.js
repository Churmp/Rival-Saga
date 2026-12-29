'use strict';

const { Dex } = require('pokemon-showdown');
const classes = require('./class-ability-source');
const parties = require('./perk-runtime');

function partyBerries(state, playerId, archivedParty) {
  const key = `${state.series}:G${state.gym}`;
  const ids = parties.registeredPartyIds(state, state.series, state.gym, playerId, archivedParty);
  if (!ids) throw Error('Restore the locked Battle Party before settling Berry Market.');
  const slots = state.battleTeams?.[key]?.[playerId]?.lockedSlots || [];
  return ids.flatMap(pokemonId => {
    const set = slots.find(slot => slot.pokemonRecordId === pokemonId)?.setSnapshot;
    if (typeof set?.item !== 'string') throw Error('Restore the locked held items before settling Berry Market.');
    const item = Dex.items.get(set.item);
    return item.isBerry ? [{ pokemonId, name: item.name }] : [];
  });
}

function payout(state, playerId, archivedParty) {
  const source = classes.forAbility(state, playerId, 'aroma-lady.berry-market');
  if (!source) return [];
  if (!source.record) throw Error('Recover Aroma Lady Class history before settling Berry Market.');
  const count = state.players.filter(rival => rival.id !== playerId)
    .reduce((total, rival) => total + partyBerries(state, rival.id, archivedParty).length, 0);
  return count ? [{ name: 'Berry Market', amount: count * 300, count, classInstanceId: source.instanceId }] : [];
}

module.exports = { payout, partyBerries };
