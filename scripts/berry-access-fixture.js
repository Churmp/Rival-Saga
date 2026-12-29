'use strict';

module.exports = function berryAccessFixture() {
  const { controlStateFixture } = require('./token-controller-test-fixture');
  const game = require('./class-elemental-fixture')('Aroma Lady', 0);
  game.state = { ...controlStateFixture(), ...game.state, scoringResetVersion: 1, activePlayerId: 'a',
    activePage: 'playerHub', activeView: 'teambuilder', testMarker: 'berry-access', testingTools: { demoMode: false } };
  const slot = game.state.teambuilder.buildsByPlayerId.a[0].slots[0];
  Object.assign(slot, { item: 'Oran Berry', ability: 'Sand Veil', moves: ['Tackle'] });
  return game;
};
