'use strict';

// Finalized post-Battle state only: no preselected Gate, reward, or QA rollout flag.
function prepare(state) {
  state.currentPhase = 'battle-results';
  state.phaseState = {[`${state.series}:G${state.gym}`]: {currentPhase: 'battle-results', flowState: 'victoryRoad'}};
  state.interactionEvents = [];
  state.lingeringStatuses = [];
  state.gymResults = [{id: 'certification-result', key: `${state.series}:G${state.gym}`, finalizedAt: '2026-12-10T12:00:00Z',
    placements: state.players.map((p, i) => ({playerId: p.id, rank: i + 1}))}];
  state.players.forEach((p, i) => {
    p.trainerClass = ['Sage', 'Rich Kid', 'Bug Catcher', 'Hiker', 'Breeder'][i];
    p.trainerClassInstanceId = `class-${p.id}`;
    p.perks = ['Clearance Hunter'];
  });
  require('../route-action-commands').ensureRoutes(state);
  return state;
}

function fixture() {
  const state = require('./token-controller-test-fixture').controlStateFixture('vr-certification');
  for (const id of ['blue', 'silver']) state.players.push({...structuredClone(state.players[0]), id, name: id, inventory: []});
  state.pokemonRecords = state.players.flatMap(p => ['Bulbasaur', 'Ivysaur', 'Venusaur', 'Abra', 'Kadabra', 'Alakazam'].map((name, i) => ({
    id: `${p.id}-mon-${i}`, name, trainerId: p.id, status: 'Active', rosterType: 'Active', effectBuffs: [], series: state.series
  })));
  return {id: 'vr-certification', version: 1, state: prepare(state)};
}

module.exports = {prepare, fixture};
