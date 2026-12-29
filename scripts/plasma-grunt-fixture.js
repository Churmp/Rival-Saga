'use strict';

const {fixture} = require('./class-d-payout-fixture');

function openingFixture(id) {
  const setup = fixture(id), state = setup.state;
  state.gym = 1;
  state.phase = state.currentPhase = 'start';
  state.phaseState = {'Kanto:G1':{currentPhase:'start',flowState:'preGym',phaseHistory:[]}};
  state.battleRecords = [];
  state.battleSchedules = {};
  state.battleTeams = {};
  state.players[0].trainerClass = state.classStateByPlayerId.ninja.className = 'Plasma Grunt';
  return {state};
}

module.exports = {openingFixture};
