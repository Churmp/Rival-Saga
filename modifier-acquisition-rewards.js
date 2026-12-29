'use strict';
const { randomUUID } = require('node:crypto');
const { pokemonRuleKey } = require('./pokemon-identity');
const { active } = require('./modifier-action-rules');
const typeBounty = require('./modifier-type-bounty');

const rosterLoans = require('./roster-loans');
const permanent = (state, pokemon) => !pokemon.rental && !pokemon.classLease && !rosterLoans.active(state, pokemon.id);
const species = pokemon => pokemonRuleKey(pokemon.currentSpecies || pokemon.name);
const discoveryBonus = 'discovery-bonus';

function openingOwnership(state) {
  return Object.fromEntries(state.players.map(player => [player.id, [...new Set((state.pokemonRecords || [])
    .filter(pokemon => pokemon.trainerId === player.id && permanent(state, pokemon) && !['Released','Removed'].includes(pokemon.status))
    .map(species).filter(Boolean))].sort()]));
}

function discover(state, player, pokemon, acquisitionId, now) {
  const modifier = active(state).find(row => row.modifierId === discoveryBonus);
  if (!modifier || !permanent(state, pokemon)) return null;
  const key = species(pokemon);
  if (!key || modifier.parameters.openingOwnership[player.id]?.includes(key)) return null;
  if (state.pokemonRecords?.some(row => row.id !== pokemon.id && row.trainerId === player.id && permanent(state, row) &&
    (!['Released','Removed'].includes(row.status) || (row.releasedSeries === state.series && Number(row.releasedGym) === Number(state.gym))) && species(row) === key)) return null;
  if (state.pokemonLog?.some(row => row.trainerId === player.id && row.series === state.series && Number(row.gym) === Number(state.gym) &&
    ['Evolved','Mutation Capsule','Released'].includes(row.action) && pokemonRuleKey(row.pokemonName) === key && !row.undone)) return null;
  const ledger = state.moneyLedger ||= [];
  if (ledger.some(row => row.sourceType === discoveryBonus && row.series === state.series
    && Number(row.gym) === Number(state.gym) && row.playerId === player.id && !row.undone)) return null;
  const balanceBefore = player.balance;
  const income = require('./cash-income').quote(state, player.id, 1000);
  const balanceAfter = balanceBefore + income.amount;
  if (!Number.isSafeInteger(balanceBefore) || !Number.isSafeInteger(balanceAfter)) throw Error('Invalid Discovery Bonus balance.');
  const entry = { ...income, id: randomUUID(), playerId: player.id, direction: 'gain', sourceType: discoveryBonus, sourceLabel: 'Discovery Bonus',
    modifierInstanceId: modifier.id, acquisitionId, pokemonId: pokemon.id, speciesKey: key, series: state.series, gym: Number(state.gym),
    phase: require('./provisional-declaration-runtime').phaseFor(state), timestamp: now, balanceBefore, balanceAfter };
  player.balance = balanceAfter;
  ledger.unshift(entry);
  return structuredClone(entry);
}

function award(state, player, pokemon, acquisitionId, now) {
  const modifier = active(state).find(row => row.modifierId === 'catch-release');
  if (modifier && permanent(state, pokemon)) {
    pokemon.catchReleaseOffer = { modifierId: modifier.id, acquisitionId, playerId: player.id,
      phase: require('./provisional-declaration-runtime').phaseFor(state), species: pokemon.currentSpecies || pokemon.name, acquiredAt: now };
  }
  return [typeBounty.award(state, player, pokemon, acquisitionId, now), discover(state, player, pokemon, acquisitionId, now)].filter(Boolean);
}

function awardRosterEntry(state, player, pokemon, acquisitionId, now) {
  const payments=award(state,player,pokemon,acquisitionId,now);
  return payments.concat(require('./insurance-fraud').applyRosterEntry(state,pokemon,now));
}

function undoReason(state, payments) {
  const entries = Array.isArray(payments) ? payments : payments ? [payments] : [];
  if (!entries.length) return '';
  const last = entries.at(-1);
  const equal = require('node:util').isDeepStrictEqual;
  if (state.players.find(player => player.id === last.playerId)?.balance !== last.balanceAfter ||
    entries.some(entry => !equal(state.moneyLedger?.find(row => row.id === entry.id), entry))) {
    return 'Undo later acquisition balance or ledger changes first.';
  }
  return '';
}

function reverse(state, payments) {
  const reason = undoReason(state, payments);
  if (reason) throw Error(reason);
  const entries = Array.isArray(payments) ? payments : payments ? [payments] : [];
  if (!entries.length) return;
  state.players.find(player => player.id === entries[0].playerId).balance = entries[0].balanceBefore;
  const ids = new Set(entries.map(entry => entry.id));
  state.moneyLedger = state.moneyLedger.filter(entry=>entry.sourceType!=='insurance-fraud'||!ids.has(entry.id)).map(entry => ids.has(entry.id) ? { ...entry, undone: true } : entry);
}

module.exports = { award, awardRosterEntry, openingOwnership, undoReason, reverse };
