'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { fixture, seed, gymKey } = require('./class-d-payout-fixture');
const { startTemporaryServer, stopTemporaryServer } = require('./token-controller-test-fixture');
const rewards = require('../class-aroma-rewards');

function setup() {
  const game = fixture();
  game.members = [{ userId: 'host', role: 'owner' }, { userId: 'owner', role: 'player' }];
  game.state.players.find(p => p.id === 'aroma').siteUserId = 'owner';
  const { ninja, third } = game.state.battleTeams[gymKey];
  ninja.lockedSlots.forEach(slot => { slot.setSnapshot.item = 'Berry Juice'; });
  third.lockedSlots[0].setSnapshot.item = '';
  return game;
}

function selection(game, extra = {}) {
  return { playerId: 'aroma', requestId: 'choose-aroma', expectedVersion: game.version,
    berryPokemonId: 'a-1', gardenPokemonIds: ['a-2', 'a-2'], ...extra };
}

test('Berry Harvest and repeated Shared Garden choices commit together and reverse the exact grants', () => {
  const game = setup();
  const before = structuredClone(game);
  assert.deepEqual(rewards.view(game, 'aroma').rivals, ['ninja', 'third']);
  assert.deepEqual(rewards.view(game, 'aroma').berries, [{ pokemonId: 'a-1', name: 'Sitrus Berry' }]);
  assert.match(rewards.paymentReason(game), /before Gym payment/);
  const command = selection(game);
  assert.equal(rewards.execute(game, '', command).status, 401);
  assert.equal(rewards.execute(game, 'host', command).status, 403);
  assert.equal(rewards.execute(game, 'owner', selection(game, { berryPokemonId: 'n-1' })).status, 409);
  assert.equal(rewards.execute(game, 'owner', selection(game, { gardenPokemonIds: ['a-2', 't-1'] })).status, 409);
  assert.equal(rewards.execute(game, 'owner', selection(game, { gardenPokemonIds: ['a-2'] })).status, 409);
  assert.equal(rewards.execute(game, 'owner', selection(game, { expectedVersion: game.version - 1 })).status, 409);
  const applied = rewards.execute(game, 'owner', command);
  assert.equal(applied.ok, true, applied.error);
  assert.deepEqual(game, before);
  const saved = JSON.parse(JSON.stringify(applied.game));
  const aroma = saved.state.players.find(p => p.id === 'aroma');
  const [berry] = aroma.inventory;
  assert.equal(berry.name, 'Sitrus Berry');
  assert.equal(berry.sourceId, saved.aromaRewardUses[0].id);
  const receiver = saved.state.pokemonRecords.find(p => p.id === 'a-2');
  assert.deepEqual(receiver.effectBuffs.map(row => [row.sourceName, row.amount, row.duration]), [['Shared Garden', 4, 'permanent']]);
  const lostClass = structuredClone(saved.state);
  lostClass.players[1].trainerClass = 'Sage';
  assert.equal(require('../team-rule-context').grantIsActive(lostClass, receiver.effectBuffs[0]), true);
  assert.equal(rewards.execute(saved, 'owner', command).duplicate, true);
  assert.equal(rewards.execute(saved, 'owner', selection(saved, { requestId: 'double-grant' })).status, 409);
  assert.equal(rewards.view(saved, 'aroma'), null);
  assert.equal(rewards.paymentReason(saved), '');
  assert.deepEqual(saved.state.interactionEvents, []);
  assert.equal(saved.state.players.find(p => p.id === 'ninja').balance, before.state.players[0].balance);
  const decision = saved.undoFoundation.decisions[0];
  assert.equal(rewards.reason(saved, decision), '');
  receiver.status = 'Released';
  assert.match(rewards.reason(saved, decision), /Shared Garden recipients/);
  receiver.status = 'Active';

  saved.state.gymResults = [{ key: gymKey, finalizedAt: '2026-12-12T18:00:00.000Z' }];
  assert.match(rewards.reason(saved, decision), /Undo Gym payment/);
  saved.state.gymResults[0].undone = true;
  aroma.inventory = [{ id: 'other-berry', name: 'Sitrus Berry' }];
  assert.match(rewards.reason(saved, decision), /exact Berry/);
  aroma.inventory.push(berry);
  assert.equal(rewards.reason(saved, decision), '');
  rewards.reverse(saved, decision);
  assert.deepEqual(saved.state.players.find(p => p.id === 'aroma').inventory, [{ id: 'other-berry', name: 'Sitrus Berry' }]);
  assert.equal(saved.state.pokemonRecords.find(p => p.id === 'a-2').effectBuffs, undefined);
  assert.ok(rewards.view(saved, 'aroma'));
  assert.equal(rewards.execute(saved, 'owner', command).duplicate, true);
});

test('Aroma rewards use exact copied access and grant only the eligible half of the choice', () => {
  const game = setup();
  const player = game.state.players.find(p => p.id === 'aroma');
  player.trainerClass = 'Sage';
  assert.equal(rewards.view(game, 'aroma'), null);
  const copy = require('./double-major-test-fixture')(game.state, 'aroma', 'Aroma Lady');
  const teams = game.state.battleTeams[gymKey];
  teams.ninja.lockedSlots[0].setSnapshot.item = 'Oran Berry';
  teams.third.lockedSlots[0].setSnapshot.item = 'Lum Berry';
  const harvest = rewards.execute(game, 'owner', selection(game, { gardenPokemonIds: [] }));
  assert.equal(harvest.ok, true, harvest.error);
  assert.equal(harvest.game.aromaRewardUses[0].classInstanceId, copy.instanceId);
  assert.equal(harvest.game.state.players[1].inventory.length, 1);
  assert.deepEqual(harvest.game.undoFoundation.decisions[0].changes, []);
  game.state.lingeringStatuses.push({ id: 'cold', type: 'cold-wave-suppression', status: 'active', series: 'Kanto', gym: 3,
    targetPlayerId: 'aroma', payload: { suppressedSystem: 'class', suppressedClassInstanceId: copy.instanceId } });
  assert.equal(rewards.view(game, 'aroma'), null);
  game.state.lingeringStatuses = [];
  game.state.modifierInstances[0].status = 'expired';
  assert.equal(rewards.view(game, 'aroma'), null);

  const garden = setup();
  garden.state.battleTeams[gymKey].aroma.lockedSlots[0].setSnapshot.item = '';
  const granted = rewards.execute(garden, 'owner', selection(garden, { berryPokemonId: '' }));
  assert.equal(granted.ok, true, granted.error);
  assert.equal(granted.game.state.players[1].inventory.length, 0);
});

test('Aroma snapshot guards reject invented assets and altered Battle evidence', () => {
  const game = setup();
  const result = rewards.execute(game, 'owner', selection(game));
  assert.equal(result.ok, true, result.error);
  const saved = result.game;
  const incoming = structuredClone(saved.state);
  assert.equal(rewards.snapshotConflict(saved, incoming), '');
  incoming.players[1].inventory.push(structuredClone(incoming.players[1].inventory[0]));
  assert.match(rewards.snapshotConflict(saved, incoming), /authoritative/);
  incoming.players[1].inventory.pop();
  incoming.pokemonRecords.find(p => p.id === 'a-2').effectBuffs[0].amount = 12;
  assert.match(rewards.snapshotConflict(saved, incoming), /authoritative/);
  incoming.pokemonRecords.find(p => p.id === 'a-2').effectBuffs[0].amount = 4;
  incoming.battleTeams[gymKey].third.lockedSlots[0].setSnapshot.item = 'Lum Berry';
  assert.match(rewards.snapshotConflict(saved, incoming), /locked Battle evidence/);
  delete game.state.battleTeams[gymKey].third.lockedSlots[0].setSnapshot.item;
  assert.match(rewards.view(game, 'aroma').unavailable, /locked held items/);
});

test('production owner earns one exact Berry and repeated Levels, then host reverses payment before the award', async () => {
  const server = await startTemporaryServer('aroma-http');
  try {
    const { request, base, host, owner, other, read, write } = await seed(server, 'aroma-http');
    const game = read();
    const tax=require('../perk-tax-collector');game.state.players[2].perks=['Tax Collector'];tax.open(game.state);
    tax.current(game.state).marks.push({id:'mark',playerId:'third',targetId:'aroma',status:'active'});
    game.state.players[0].trainerClass = '';
    delete game.state.classStateByPlayerId.ninja;
    const { ninja, third } = game.state.battleTeams[gymKey];
    ninja.lockedSlots.forEach(slot => { slot.setSnapshot.item = 'Berry Juice'; });
    third.lockedSlots[0].setSnapshot.item = '';
    write(game);
    const get = user => request(base + '/state', undefined, user.cookie);
    assert.deepEqual((await get(owner)).body.privateGameplay.aromaRewardOptions, []);
    assert.equal((await get(other)).body.privateGameplay.aromaRewardOptions[0].rivals.length, 2);
    const post = async (route, body, user = host, status = 200) => {
      const response = await request(base + route, body, user.cookie);
      assert.equal(response.status, status, JSON.stringify(response.body));
      return response.body;
    };
    const pay = { command: 'pay', gymKey, requestId: 'pay', expectedVersion: read().version };
    assert.match((await post('/gym-payment', pay, host, 409)).error, /Choose Berry Harvest and Shared Garden/);
    const choose = { command: 'aroma-rewards', ...selection(read()) };
    await post('/player-teams', choose, owner, 403);
    await post('/player-teams', choose, other);
    assert.equal((await post('/player-teams', choose, other)).duplicate, true);
    const after = await get(other);
    assert.deepEqual(after.body.privateGameplay.aromaRewardOptions, []);
    assert.equal(Object.hasOwn(after.body.state, 'aromaRewardUses'), false);
    const saved = read();
    const decision = saved.undoFoundation.decisions.find(row => row.type === 'undoAromaRewards');
    assert.deepEqual(tax.current(saved.state).charges.map(c=>c.effectName),['Shared Garden']);
    assert.equal(saved.state.players[1].inventory.find(row => row.id === decision.item.id).name, 'Sitrus Berry');
    assert.equal(saved.state.pokemonRecords.find(row => row.id === 'a-2').effectBuffs[0].amount, 4);
    assert.deepEqual(saved.state.interactionEvents, []);
    const forged = await request(base + '/state', { expectedVersion: saved.version,
      state: { ...saved.state, aromaRewardUses: [] } }, host.cookie, 'PUT');
    assert.match(forged.body.error, /Aroma Lady choices/);
    await post('/gym-payment', { ...pay, expectedVersion: saved.version });
    const undo = { command: 'undo', decisionId: decision.id, requestId: 'undo-award', expectedVersion: read().version };
    assert.match((await post('/undo', undo, host, 409)).error, /Undo Gym payment|Undo later changes to Tax Collector payments/);
    await post('/gym-payment', { ...pay, command: 'undo', requestId: 'undo-payment',
      paymentId: read().state.gymResults[0].paymentId, expectedVersion: read().version });
    await post('/undo', { ...undo, expectedVersion: read().version });
    assert.deepEqual(read().aromaRewardUses, []);
    assert.deepEqual(tax.current(read().state).charges,[]);
    assert.equal(read().state.players[1].balance,game.state.players[1].balance);
    assert.equal(read().state.players[1].inventory.some(row => row.id === decision.item.id), false);
    assert.equal((read().state.pokemonRecords.find(row => row.id === 'a-2').effectBuffs || []).length, 0);
    assert.equal((await get(other)).body.privateGameplay.aromaRewardOptions[0].rivals.length, 2);
  } finally {
    await stopTemporaryServer(server);
  }
});

test('Tax Collector groups Shared Garden Levels and excludes Berry Harvest alone',()=>{
 const tax=require('../perk-tax-collector'),undo=require('../undo-commands');
 for(const harvestOnly of [false,true]){
   const g=setup();g.state.players.find(p=>p.id==='third').perks=['Tax Collector'];tax.open(g.state);
   tax.current(g.state).marks.push({id:'mark',playerId:'third',targetId:'aroma',status:'active'});
   if(harvestOnly)for(const id of ['ninja','third'])g.state.battleTeams[gymKey][id].lockedSlots[0].setSnapshot.item='Lum Berry';
   const cmd=selection(g,{gardenPokemonIds:harvestOnly?[]:['a-1','a-2']});
   const result=rewards.execute(g,'owner',cmd);assert.ok(result.ok,result.error);
   const saved=JSON.parse(JSON.stringify(result.game));assert.ok(rewards.execute(saved,'owner',cmd).duplicate);
   assert.deepEqual(tax.current(saved.state).charges.map(r=>r.effectName),harvestOnly?[]:['Shared Garden']);
   assert.equal(saved.state.players[1].inventory[0].name,'Sitrus Berry');
   assert.equal(saved.state.players[1].balance,g.state.players[1].balance-(harvestOnly?0:750));
   const corrected=undo.execute(saved,'host',{command:'undo',decisionId:saved.undoFoundation.decisions.at(-1).id,requestId:'undo',expectedVersion:saved.version},'later');
   assert.ok(corrected.ok,corrected.error);assert.deepEqual(corrected.game.state.players,g.state.players);assert.deepEqual(tax.current(corrected.game.state).charges,[]);
 }
});
