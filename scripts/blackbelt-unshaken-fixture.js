'use strict';

// Exercise the same exact-instance access used by production protection checks.
module.exports = function blackbelt(state, playerId, mode = 'primary') {
  const player = state.players.find(p => p.id === playerId);
  const className = mode === 'secondary' ? 'Sage' : 'Blackbelt';
  Object.assign(player, { trainerClass: className, trainerClassInstanceId: 'belt-' + playerId });
  (state.classStateByPlayerId ||= {})[playerId] = {
    ...state.classStateByPlayerId[playerId], className, instanceId: player.trainerClassInstanceId,
    obtainedSeries: state.series, obtainedGym: 1, obtainedPhase: 'start', obtainedAt: 'before', lifetimeGyms: 9
  };
  if (mode === 'secondary') require('./double-major-test-fixture')(state, playerId, 'Blackbelt');
  if (mode === 'suppressed') (state.modifierInstances ||= []).push({
    id: 'classless', modifierId: 'classless-gym', gymKey: state.series + ':G' + state.gym, status: 'active'
  });
};
