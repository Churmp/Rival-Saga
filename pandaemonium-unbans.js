'use strict';

const legality = require('./victory-road-jailbreak');

// Internal stage helpers: the command adapter must authenticate the submitting
// Trainer and bind this stage to applied ballot consequences before calling.
function create(state, participantIds) {
  if (!Array.isArray(participantIds) || !participantIds.length
    || participantIds.some(id => typeof id !== 'string' || !id)
    || new Set(participantIds).size !== participantIds.length) throw Error('Invalid Unban participants.');
  const pool = legality.bannedSpecies(state);
  return { participantIds: [...participantIds], pool, requiredCount: Math.min(2, pool.length), choices: {} };
}

function lock(stage, playerId, speciesKeys) {
  if (!stage.participantIds.includes(playerId)) throw Error('This Trainer does not participate in these Unbans.');
  if (Object.hasOwn(stage.choices, playerId)) throw Error('This Trainer’s Unban choices are locked.');
  if (!Array.isArray(speciesKeys) || speciesKeys.length !== stage.requiredCount
    || new Set(speciesKeys).size !== speciesKeys.length
    || speciesKeys.some(key => !stage.pool.some(row => row.speciesKey === key))) {
    throw Error(`Choose ${stage.requiredCount} different species from this Unban pool.`);
  }
  return { ...stage, choices: { ...stage.choices, [playerId]: [...speciesKeys].sort() } };
}

function selected(stage) {
  if (!stage.participantIds.every(id => Object.hasOwn(stage.choices, id))) throw Error('Wait for every Trainer’s Unban choices.');
  const keys = new Set(Object.values(stage.choices).flat());
  return stage.pool.filter(row => keys.has(row.speciesKey));
}

function apply(state, stage, sourceId, now) {
  const choices = selected(stage);
  const current = new Set(legality.bannedSpecies(state).map(row => row.speciesKey));
  if (choices.some(row => !current.has(row.speciesKey))) throw Error('The selected Bans changed; correct the pending Unban stage before continuing.');
  const next = { ...state, globalPokemonRules: structuredClone(state.globalPokemonRules || {}),
    lingeringStatuses: structuredClone(state.lingeringStatuses || []), banlistHistory: [...(state.banlistHistory || [])] };
  legality.unban(next, choices.map(row => row.name), sourceId, now, 'Pandaemonium');
  return { state: next, unbannedSpecies: choices.map(row => ({ ...row })) };
}

module.exports = { create, lock, selected, apply };
