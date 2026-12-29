'use strict';
function fixture(source = 'quick-ball', secondary = false) {
  const g = require('./route-encounter-test-fixture').fixture(), s = g.state;
  const classState = require('./class-elemental-fixture')('Fisherman', 0, secondary).state;
  Object.assign(s.players[0], { trainerClass: classState.players[0].trainerClass, trainerClassInstanceId: 'primary', balance: 5000 });
  s.classStateByPlayerId = classState.classStateByPlayerId;
  if (secondary) { s.doubleMajor = classState.doubleMajor; s.modifierInstances = classState.modifierInstances; }
  Object.assign(s.pokemonRecords[0], { name: 'Squirtle', currentSpecies: 'Squirtle', rosterType: 'Active' });
  s.players[0].pokemon = ['Squirtle'];
  s.v2.routeEncounterBySeriesId.Kanto.routes[0].encounterResults[0].revisions[0].displayName = 'Squirtle';
  if (source === 'spider-web') {
    s.liveTable = { currentPendingEventId: 'root' };
    s.currentPhase = 'battle-results'; s.phaseState = { 'Kanto:G3': { currentPhase: 'battle-results', flowState: 'victoryRoad' } };
    s.gymResults = [{ id: 'result', key: 'Kanto:G3', series: 'Kanto', gym: 3, finalizedAt: 'now' }];
    s.lingeringStatuses = [{ id: 'web', sourceEffectId: 'root', type: 'arena-trap', status: 'expired', expiredAtPhase: 'battle-results', series: 'Kanto', gym: 3,
      targetPlayerId: 'a', targetPokemonId: 'a', payload: { sourceType: 'spiderWeb' } }];
    s.interactionEvents = [{ id: 'root', sourceType: 'token-use', payload: { choiceKind: 'spider-web', tokenId: 'arena-trap' }, status: 'resolved', series: 'Kanto', gym: 3 }];
  }
  return g;
}
const request = (g, source, requestId = 'release') => ({ playerId: 'a', requestId, expectedVersion: g.version,
  ...(source === 'quick-ball' ? { command: source, tokenId: 'quick', targetId: 'b', releaseId: 'a' }
    : { command: 'spider-web-end', choice: 'release', sourceStatusId: 'web' }) });
module.exports = { fixture, request };
