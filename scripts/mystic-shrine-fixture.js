'use strict';

const {fixture,gymKey} = require('./class-d-payout-fixture');

function mystic(game, uses = 2) {
  const player = game.state.players[0];
  player.trainerClass = 'Mystic';
  game.state.classStateByPlayerId[player.id] = {instanceId:player.trainerClassInstanceId,className:'Mystic',shrineUses:uses};
  return game;
}

function action(id) {
  const game = mystic(fixture(id)), s = game.state;
  s.phase = s.currentPhase = 'action';
  s.phaseState[gymKey] = {currentPhase:'action',flowState:'action'};
  s.activePage = 'actionPhase';
  delete s.battleTeams[gymKey];
  delete s.battleSchedules[gymKey];
  s.battleRecords = [];
  s.actionServiceSessions = [];
  game.battlePreparationReceipts = [];
  delete game.latestCompletedBattleTargets;
  const gym = require('../provisional-declaration-runtime').actionGymState(s,{create:true});
  gym.turnOrderPlayerIds = s.players.map(player=>player.id);
  return game;
}

module.exports = {action,mystic,gymKey};
