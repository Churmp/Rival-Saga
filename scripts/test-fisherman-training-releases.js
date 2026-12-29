'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const teams = require('../player-team-commands');
const undo = require('../undo-commands');
const cold = require('../class-cold-storage');
const fixture = require('./type-package-training-fixture');
const now = '2026-12-14T20:00:00Z';

function saved(result) {
  assert.ok(result.ok, result.error);
  return JSON.parse(JSON.stringify(result.game));
}
function fisherman(breeder) {
  const game = fixture(breeder);
  const {players, pokemonRecords, classStateByPlayerId} = game.state;
  players[0].trainerClass = classStateByPlayerId.a.className = 'Fisherman';
  players[0].inventory = ['honey','quick-ball'].map(id => ({id,type:'TOKEN',tokenDefinitionId:id}));
  ['Squirtle','Vaporeon','Glaceon'].forEach((name,i) => {
    Object.assign(pokemonRecords[i], {name,currentSpecies:name});
  });
  require('../team-rule-context').syncOwnershipLists(game.state,'a');
  return game;
}
const train = {command:'type-package-training',requestId:'train',playerId:'a',acquisitionId:'primary',
  recipientId:'p0',materialIds:['p1','p2'],source:'move',trait:'Surf',expectedVersion:1};

test('Fisherman training releases both materials, settles two private Cold Storage choices and unwinds in order', () => {
  const initial = fisherman(false);
  let game = saved(teams.execute(initial,'alice',train,now));
  const training = game.undoFoundation.decisions.at(-1);
  assert.ok(teams.execute(game,'alice',train,now).duplicate);
  assert.deepEqual(cold.pending(game).map(row=>row.pokemonId),train.materialIds);
  for (const token of ['honey','quick-ball']) {
    const choice = {command:'cold-storage',playerId:'a',awardId:cold.view(game,'a').awardId,
      inventoryId:token,expectedVersion:game.version,requestId:token};
    assert.equal(teams.execute(game,'host',choice,now).status,403);
    game = saved(teams.execute(game,'alice',choice,now));
    assert.ok(teams.execute(game,'alice',choice,now).duplicate);
    assert.equal(game.state.players[0].inventory.find(item=>item.id===token).coldStorageProtection.sourceId,choice.awardId);
  }
  assert.equal(cold.view(game,'a'),null);
  assert.match(undo.reason(game,training),/Cold Storage/);
  for (const decision of [...game.undoFoundation.decisions].reverse()) {
    game = saved(undo.execute(game,'host',{command:'undo',decisionId:decision.id,requestId:'undo-'+decision.id,expectedVersion:game.version},now));
  }
  assert.deepEqual(game.state.pokemonRecords,initial.state.pokemonRecords);
  assert.deepEqual(game.state.players[0].inventory,initial.state.players[0].inventory);
  assert.equal(game.state.players[0].balance,initial.state.players[0].balance);
  assert.equal(game.coldStorageAwards.length,0);
});

for (const choice of ['claim','pass']) test('Cold Storage waits for the second training material’s Shelter '+choice, () => {
  const initial = fisherman(true);
  let game = saved(teams.execute(initial,'alice',train,now));
  for (const answer of ['pass',choice]) {
    assert.equal(cold.pending(game).length,0);
    game = saved(require('../roster-commands').execute(game,'bob',{command:'shelter-response',playerId:'b',
      activityId:game.state.liveTable.currentPendingEventId,choice:answer,expectedVersion:game.version,requestId:'reply-'+game.version},now));
  }
  assert.deepEqual(cold.pending(game).map(row=>row.pokemonId),choice==='claim'?[]:train.materialIds);
  assert.equal(game.state.players[0].balance,choice==='claim'?30000:25000);
});

test('a Legacy Substitute used for Family Memory stays outside Fisherman’s Active Roster release rewards', () => {
  const game = require('./family-memory-fixture').fixture();
  require('./double-major-test-fixture')(game.state,'a','Fisherman');
  const donor = game.state.pokemonRecords.find(p=>p.id==='legacy');
  Object.assign(donor,{name:'Lapras',currentSpecies:'Lapras'});
  require('../team-rule-context').syncOwnershipLists(game.state,'a');
  const result = saved(require('../roster-commands').execute(game,'actor',{
    command:'family-memory',playerId:'a',pokemonId:'legacy',recipientId:'out',
    expectedVersion:game.version,requestId:'memory'
  },now));
  assert.equal(result.state.pokemonRecords.find(p=>p.id===donor.id).rosterType,'Released');
  assert.equal(cold.pending(result).length,0);
  const decision = result.undoFoundation.decisions.at(-1);
  const restored = saved(undo.execute(result,'host',{command:'undo',decisionId:decision.id,
    requestId:'undo-memory',expectedVersion:result.version},now));
  assert.deepEqual(restored.state.pokemonRecords,game.state.pokemonRecords);
});
