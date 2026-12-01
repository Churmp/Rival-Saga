'use strict';
const authority = require('./room-authority');
const confirmations = { rebrand: ['lock'], route: ['acquire'], gamecorner: ['roulette-choice', 'hunt-claim'] };
function hostCanConfirm(game, userId, source, command) {
  return Boolean(userId && authority.ownerId(game) === userId && confirmations[source]?.includes(command));
}
module.exports = { hostCanConfirm };
