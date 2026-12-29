'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fixture = require('./mechanic-shop-fixture');
const {gymKey, seed} = require('./class-d-payout-fixture');
const {startTemporaryServer, stopTemporaryServer} = require('./token-controller-test-fixture');
const {gymEntry, snapshotConflict} = require('../class-window-commands');

function transition(state, phase) {
  state.phase = state.currentPhase = phase;
  state.phaseState[gymKey] = {...state.phaseState[gymKey], currentPhase:phase,
    flowState:phase === 'action' ? 'actionOpenControl' : 'teamPreparation'};
  return state;
}

test('Battle entry grants primary and copied Mechanic exactly one Token and respects suppression', () => {
  for (const copy of [false,true]) {
    const game = fixture(copy);
    transition(game.state,'action');
    const before = structuredClone(game.state);
    const incoming = transition(structuredClone(before),'battle');
    const settled = gymEntry(game,incoming,'now');
    assert.equal(settled.players[0].inventory[0].catalogId,'iron-ball-curse');
    assert.deepEqual(game.state,before);
    assert.equal(incoming.players[0].inventory.length,0);
    const spent = JSON.parse(JSON.stringify(settled));
    spent.players[0].inventory = [];
    const reloaded={...game,state:spent};
    const {project}=require('../effect-delivery');
    const owner=project(reloaded,'alice');
    assert.deepEqual(owner,require('../private-gameplay-delivery').project(reloaded,'alice').effectStatus);
    const receipt=owner.byPlayer[0].rows.find(r=>r.key==='class:mechanic.iron-ball-supply');
    assert.equal(receipt.status,'passive');
    assert.match(receipt.reason,/Received 1 Iron Ball Curse/);
    assert.doesNotMatch(JSON.stringify(project(reloaded,'host')),/Received 1 Iron Ball Curse/);
    assert.equal(gymEntry({state:spent},spent,'later').players[0].inventory.length,0);
    const tampered = structuredClone(spent);
    delete tampered.phaseState[gymKey].ironBallSupply;
    assert.match(snapshotConflict({state:spent},tampered),/Iron Ball Supply/);
    game.state.lingeringStatuses.push({id:'cold',type:'cold-wave-suppression',status:'active',series:'Kanto',gym:3,
      targetPlayerId:'a',payload:{suppressedSystem:'class',suppressedClassInstanceId:
        require('../class-ability-source').forClass(before,'a','Mechanic').instanceId}});
    assert.equal(gymEntry(game,incoming,'now').players[0].inventory.length,0);
  }
});

test('production phase save grants and delivers the Curse once across reload and retries', async () => {
  const server = await startTemporaryServer('iron-ball-supply');
  try {
    const room = await seed(server,'iron-ball-supply');
    const game = room.read();
    transition(game.state,'action');
    game.state.players[0].trainerClass = game.state.classStateByPlayerId.ninja.className = 'Mechanic';
    room.write(game);
    const snapshot = async () => (await room.request(room.base+'/state',null,room.host.cookie)).body.state;
    const put = (state,version) => room.request(room.base+'/state',{expectedVersion:version,state},room.host.cookie,'PUT');
    const incoming = transition(await snapshot(),'battle');
    const version = room.read().version;
    const response = await put(incoming,version);
    assert.equal(response.status,200,JSON.stringify(response.body));
    assert.ok(response.body.classEntryUpdate);
    assert.equal((await put(incoming,version)).status,409);
    const fresh = await snapshot();
    const tokens = fresh.players[0].inventory.filter(item => item.catalogId === 'iron-ball-curse');
    assert.equal(tokens.length,1);
    assert.equal((await put(fresh,room.read().version)).status,200);
    fresh.players[0].inventory.push({...tokens[0],id:'extra'});
    assert.equal((await put(fresh,room.read().version)).status,409);
    assert.equal(room.read().state.players[0].inventory.filter(item => item.catalogId === 'iron-ball-curse').length,1);
  } finally { await stopTemporaryServer(server); }
});
