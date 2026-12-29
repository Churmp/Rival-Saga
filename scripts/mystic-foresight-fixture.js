'use strict';

function fixture(id) {
  const {finalPartyFixture,gymKey} = require('./class-final-party-rewards-fixture');
  const g = finalPartyFixture(id), s = g.state;
  g.serverLockedTeams = {[gymKey]:s.players.map(p=>p.id)};
  s.players[0].inventory.push({id:'mystic-foresight-token',type:'TOKEN',name:'Foresight',catalogId:'foresight-curse',tokenDefinitionId:'foresight-curse'});
  s.battleTeams[gymKey].aroma.lockedSlots[0].setSnapshot.item='Foresight fixture private item';
  return g;
}

module.exports = {fixture};
