'use strict';

const { fixture, gymKey } = require('./class-d-payout-fixture');

module.exports = function venomSealFixture(game = fixture()) {
  const { state } = game;
  state.battleTeams = {};
  state.currentPhase = 'battle';
  state.phase = 'battle';
  state.phaseState[gymKey] = { currentPhase: 'battle', flowState: 'teamBuild', battlePhase: { substep: 'teamPreparation' } };
  state.teambuilder = { activeBuildByPlayerId: {}, buildsByPlayerId: {} };
  for (const player of state.players) {
    player.badgePoints = 20;
    const p = state.pokemonRecords.find(row => row.trainerId === player.id);
    const id = player.id + '-draft';
    state.teambuilder.activeBuildByPlayerId[player.id] = id;
    state.teambuilder.buildsByPlayerId[player.id] = [{ id, playerId:player.id, series:state.series, gym:state.gym,
      slots:[{ pokemonRecordId:p.id, moves:[], assignedBadgePoints:0 }] }];
  }
  return game;
};
