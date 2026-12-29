'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {startTemporaryServer,stopTemporaryServer} = require('./token-controller-test-fixture');
const {seed} = require('./class-d-payout-fixture');
const {openingFixture} = require('./plasma-grunt-fixture');
const {finalPartyFixture,gymKey} = require('./class-final-party-rewards-fixture');
const awards = require('../class-final-party-rewards');
const liberation = require('../class-liberation-tactics');
const assignSecondary = require('./double-major-test-fixture');
const now = '2026-12-12T19:00:00.000Z';

test('Corrupt Payroll counts both types and reverses alongside a second cash award for the same Trainer',()=>{
  const game = finalPartyFixture('plasma-party',{plasma:true}), s = game.state;
  assignSecondary(s,'ninja','Plasma Grunt');
  const slot = s.battleTeams[gymKey].ninja.lockedSlots[2];
  Object.assign(slot,{selectedBattleSpecies:'Drapion',setSnapshot:{species:'Drapion'}});
  const next = structuredClone(game);
  const phase = next.state.phaseState[gymKey];
  phase.flowState = phase.battlePhase.substep = 'rivalBattles';
  assert.equal(awards.settle(game,next,now,{host:true}),true);
  const undo = next.undoFoundation.decisions.at(-1);
  assert.deepEqual(undo.changes.filter(row=>row.ability==='class-corrupt-payroll').map(row=>row.pokemonIds),
    [['n-3','n-3'],['t-1','t-1']]);
  assert.equal(next.state.players[0].balance,12000);
  assert.equal(next.state.players[2].balance,11000);
  assert.equal(awards.reason(next,undo),'');
  assert.deepEqual(next.state.interactionEvents,s.interactionEvents);
  awards.reverse(next,undo);
  assert.deepEqual(next.state.players.map(row=>row.balance),[10000,10000,10000]);
});

test('Liberation Tactics observes exact Class suppression and tracks a secondary source',()=>{
  const game = openingFixture('liberation-source');
  const source = assignSecondary(game.state,'aroma','Plasma Grunt');
  game.state.lingeringStatuses.push({id:'cold',type:'cold-wave-suppression',status:'active',series:'Kanto',gym:1,
    targetPlayerId:'ninja',payload:{suppressedSystem:'class',suppressedClassInstanceId:'ninja-original'}});
  liberation.settle(game,now);
  assert.equal(game.state.players[0].inventory.length,0);
  assert.equal(game.state.players[1].inventory[0].catalogId,'wicked-blow');
  assert.equal(game.undoFoundation.decisions[0].classInstanceId,source.instanceId);
  liberation.settle(game,now);
  assert.equal(game.state.players[1].inventory.length,1);
});

test('production Gym Start grants Wicked Blow once and exact Activity Log undo blocks after the Token is gone', async ()=>{
  const server = await startTemporaryServer('liberation-tactics');
  try {
    const {request,base,host,owner,read,write} = await seed(server,'liberation-http');
    const game = {...read(),...openingFixture('liberation-http')};
    game.state.players[0].siteUserId = owner.body.user.id;
    write(game);
    const step = (command,extra={})=>({command,gymKey:'Kanto:G1',requestId:command,
      expectedVersion:read().version,...extra});
    const flow = (body,account=host)=>request(base+'/opening-flow',body,account.cookie);
    const started = await flow(step('start',{profile:'weighted'}));
    assert.equal(started.status,200,JSON.stringify(started.body));
    assert.equal(read().state.players[0].inventory.length,0);
    const advance = step('advance');
    assert.equal((await flow(advance,owner)).status,403);
    const granted = await flow(advance);
    assert.equal(granted.status,200,JSON.stringify(granted.body));
    const saved = read(), player = saved.state.players[0], [token] = player.inventory;
    assert.equal(token.catalogId,'wicked-blow');
    assert.equal((await flow(advance)).body.duplicate,true);
    assert.deepEqual(read().state.players[0].inventory,[token]);
    assert.deepEqual(saved.state.interactionEvents,[]);
    const projection = (await request(base+'/state',null,host.cookie)).body.state;
    projection.players[0].inventory.push({...token,id:'forged'});
    const forged = await request(base+'/state',{state:projection,expectedVersion:saved.version},host.cookie,'PUT');
    assert.equal(forged.status,409,JSON.stringify(forged.body));
    assert.match(forged.body.error,/Liberation Tactics/);
    const decision = saved.undoFoundation.decisions.find(row=>row.type==='undoLiberationTactics');
    const undo = {command:'undo',decisionId:decision.id,requestId:'reverse',expectedVersion:saved.version};
    const spent = structuredClone(saved);
    spent.state.players[0].inventory = [];
    assert.match(liberation.reason(spent,decision),/exact Wicked Blow/);
    assert.equal((await request(base+'/undo',undo,owner.cookie)).status,403);
    const reversed = await request(base+'/undo',undo,host.cookie);
    assert.equal(reversed.status,200,JSON.stringify(reversed.body));
    assert.deepEqual(read().state.players[0].inventory,[]);
    assert.equal(read().state.openingFlow.stage,'gym-start');
    assert.equal(read().state.log.find(row=>row.id===decision.id).undone,true);
    assert.equal((await flow(advance)).body.duplicate,true);
    assert.deepEqual(read().state.players[0].inventory,[]);
  } finally { await stopTemporaryServer(server); }
});
