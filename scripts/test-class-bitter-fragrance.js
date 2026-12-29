'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { fixture, seed } = require('./class-d-payout-fixture');
const { startTemporaryServer, stopTemporaryServer } = require('./token-controller-test-fixture');
const { passAll } = require('./referee-response-fixture');
const bitter = require('../class-bitter-fragrance');
const effects = require('../token-control-effects');
const roots = require('../referee-resolution-command');
const responses = require('../referee-response-command');
const responseResolution = require('../referee-response-resolution');
const priority = require('../referee-priority');
const now = '2026-12-12T19:00:00.000Z';

function setup(gym = 3) {
  const game = fixture(undefined,gym);
  game.members = [{ userId: 'host', role: 'owner' }, { userId: 'aroma-account', role: 'player' }, { userId: 'defender', role: 'player' }];
  game.state.players[1].siteUserId = 'aroma-account';
  game.state.players[0].siteUserId = 'defender';
  game.state.pokemonRecords.push({ ...game.state.pokemonRecords[0], id: 'unbrought-copy' });
  return game;
}

function command(game, extra = {}) {
  return { playerId: 'aroma', targetPokemonId: 'n-1', requestId: 'declare', expectedVersion: game.version, ...extra };
}

function resolve(game, event, requestId = 'resolve') {
  return roots.apply(game, { requestId, activityId: event.id, promptId: 'event:' + event.id, playerId: 'aroma',
    expectedVersion: game.version }, now);
}

function dual(game){
  const rival=require('./double-major-test-fixture')(game.state,'aroma','Rival');
  rival.infamy={current:3,max:5};
  return game;
}
const pair={dirtyTricks:true,targetPokemonIds:['n-1','t-1']};
test('Dirty Tricks rejects illegal Berry pairs and insufficient Infamy before spending',()=>{
  const g=dual(setup()),before=structuredClone(g);
  for(const ids of [['n-1'],['n-1','n-1'],['n-1','unbrought-copy'],['n-1','n-3'],['t-1','n-1'],['n-1','t-1','a-1']]){
    assert.equal(bitter.execute(g,'aroma-account',command(g,{...pair,targetPokemonIds:ids})).ok,false);
  }
  assert.deepEqual(g,before);
  g.state.doubleMajor.byPlayerId.aroma.infamy.current=1;
  assert.equal(bitter.execute(g,'aroma-account',command(g,pair)).ok,false);
});
for(const mode of ['both','substitute','presence','same-owner'])test('Dirty Tricks Bitter Fragrance reload, costs and both undo steps: '+mode,()=>{
  const game=dual(setup()),s=game.state;
  for(const id of ['ninja','third'])effects.resolvePayday(s,{actorPlayerId:id,targetPlayerId:id,sourceEffectId:'fee-'+id},{series:s.series,gym:s.gym});
  if(mode==='substitute')effects.resolveSubstitutePlacement(s,{targetPokemonId:'n-1',sourceEffectId:'shield'},{series:s.series,gym:s.gym,now});
  if(mode==='presence'){
    Object.assign(s.players[0],{trainerClass:'Ace Trainer',trainerClassInstanceId:'ace'});
    s.classStateByPlayerId.ninja={className:'Ace Trainer',instanceId:'ace',presence:2,presenceGymKey:'Kanto:G3'};
  }
  const same=mode==='same-owner',args=command(game,same?{...pair,targetPokemonIds:['n-1','n-2']}:pair);
  const opened=bitter.execute(game,'aroma-account',args,now);
  assert.ok(opened.ok,opened.error);
  assert.equal(bitter.execute(opened.game,'aroma-account',args).duplicate,true);
  assert.deepEqual(opened.game.state.players.map(p=>p.balance),same?[11000,8000,10000]:[11000,7000,11000]);
  const ready=passAll(JSON.parse(JSON.stringify(opened.game))),event=ready.state.interactionEvents[0];
  assert.equal(ready.state.doubleMajor.byPlayerId.aroma.infamy.current,1);
  let done=resolve(ready,event);
  assert.ok(done.ok,done.error);
  if(mode==='presence'){
    assert.equal(done.resolution.result,'presenceChoice');
    done=require('../class-presence-choice').execute(done.game,'defender',{playerId:'ninja',activityId:event.id,
      protect:true,pokemonIds:['n-1'],requestId:'protect',expectedVersion:done.game.version},now);
    assert.ok(done.ok,done.error);
  }
  const saved=JSON.parse(JSON.stringify(done.game)),statuses=saved.state.lingeringStatuses.filter(r=>r.payload?.bitterFragrance);
  const expected=same?['n-1','n-2']:mode==='both'?['n-1','t-1']:['t-1'];
  assert.deepEqual(statuses.flatMap(r=>r.affectedRosterInstanceIds),expected);
  assert.equal(saved.state.doubleMajor.byPlayerId.aroma.infamy.current,mode==='both'?3:2);
  const undo=require('../referee-resolution-undo'),decision=saved.undoFoundation.decisions.at(-1);
  assert.equal(undo.reason(saved,decision),'');undo.reverse(saved,decision);
  for(const pass of saved.undoFoundation.decisions.slice(1,-1).reverse()){
    assert.equal(undo.reason(saved,pass),'');undo.reverse(saved,pass);
  }
  const declaration=saved.undoFoundation.decisions.find(d=>d.type==='undoBitterFragrance');
  assert.equal(bitter.reason(saved,declaration),'');bitter.reverse(saved,declaration);
  assert.deepEqual(saved.state.doubleMajor,s.doubleMajor);
  assert.deepEqual(saved.state.players.map(p=>p.balance),s.players.map(p=>p.balance));
  assert.deepEqual(saved.state.lingeringStatuses,s.lingeringStatuses);
});
test('Bitter Fragrance covers Gym 9 from Gym 8 and cannot charge or target during Gym 9',()=>{
  const game=setup(8),opened=bitter.execute(game,'aroma-account',command(game),now);
  assert.ok(opened.ok,opened.error);
  const result=resolve(passAll(opened.game),opened.game.state.interactionEvents[0]);
  assert.ok(result.ok,result.error);
  const row=result.game.state.lingeringStatuses.find(s=>s.payload?.bitterFragrance);
  assert.ok(!row.persistsAcrossSeries);
  assert.equal(effects.statusIsActive(row,{series:'Kanto',gym:9}),true);
  assert.equal(effects.statusIsActive(row,{series:'Johto',gym:1}),false);
  const end=setup(9),before=structuredClone(end);
  assert.ok(require('../class-aroma-rewards').evidence(end));
  assert.equal(bitter.options(end,'aroma'),null);
  assert.equal(bitter.execute(end,'aroma-account',command(end),now).ok,false);
  assert.equal(bitter.resolve(end.state,opened.game.state.interactionEvents[0],{series:'Kanto',gym:9}).result,'noEffect');
  assert.deepEqual(end,before);
});
test('Bitter Fragrance charges the fixed cost only for an authorized, exact Battle Berry holder', () => {
  const game = setup();
  assert.ok(bitter.options(game, 'aroma').candidates.some(row => row.pokemonId === 'n-1' && row.berry === 'Oran Berry'));
  assert.equal(bitter.execute(game, 'defender', command(game)).status, 403);
  for (const targetPokemonId of ['n-3', 'unbrought-copy', 'a-2'])
    assert.equal(bitter.execute(game, 'aroma-account', command(game, { targetPokemonId })).status, 409);
  game.state.players[1].balance = 999;
  assert.equal(bitter.execute(game, 'aroma-account', command(game)).status, 409);
  game.state.players[1].balance = 10000;
  effects.resolvePayday(game.state, { actorPlayerId: 'ninja', targetPlayerId: 'ninja', sourceEffectId: 'fee' }, { series: 'Kanto', gym: 3 });
  assert.equal(bitter.options(game, 'aroma').candidates.find(c=>c.pokemonId==='n-1').cost, 2000);
  const opened = bitter.execute(game, 'aroma-account', command(game), now);
  assert.ok(opened.ok, opened.error);
  assert.deepEqual(opened.game.state.players.map(row => row.balance), [11000, 8000, 10000]);
  assert.equal(bitter.execute(opened.game, 'aroma-account', command(game)).duplicate, true);
  const snapshot = structuredClone(opened.game.state);
  snapshot.moneyLedger = [];
  assert.match(bitter.snapshotConflict(opened.game, snapshot), /server command/);
  const decision = opened.game.undoFoundation.decisions[0];
  assert.equal(bitter.reason(opened.game, decision), '');
  bitter.reverse(opened.game, decision);
  assert.deepEqual(opened.game.state.players.map(row => row.balance), [10000, 10000, 10000]);
  assert.deepEqual(opened.game.state.interactionEvents, []);
});

for (const protection of ['none', 'substitute', 'presence', 'immunity', 'teleport','paired-teleport','paired-teleport-one','paired-immunity']) {
  test('Bitter Fragrance stages exact-target resolution, protection and undo with ' + protection, () => {
    const paired=protection.startsWith('paired-');
    const game = paired?dual(setup()):setup(), s = game.state;
    if (protection === 'substitute') effects.resolveSubstitutePlacement(s, { targetPokemonId: 'n-1', sourceEffectId: 'shield' },
      { series: s.series, gym: s.gym, now });
    if (protection === 'presence') {
      Object.assign(s.players[0], { trainerClass: 'Ace Trainer', trainerClassInstanceId: 'ace' });
      s.classStateByPlayerId.ninja = { className: 'Ace Trainer', instanceId: 'ace', presence: 2, presenceGymKey: 'Kanto:G3' };
    }
    const responseType=protection.replace('paired-','').replace('-one','');
    if (['immunity', 'teleport'].includes(responseType)) s.players[0].inventory = [
      { id: 'response', name: responseType, type: 'TOKEN', tokenDefinitionId: responseType }
    ];
    const opened = bitter.execute(game, 'aroma-account', command(game,paired?pair:{}), now);
    assert.ok(opened.ok, opened.error);
    let current = opened.game;
    let event = current.state.interactionEvents[0];
    assert.equal(resolve(current, event).status, 409);
    if (['immunity', 'teleport'].includes(responseType)) {
      const sent = responses.apply(current, { activityId: event.id, promptId: 'event:' + event.id, playerId: 'ninja', requestId: 'respond',
        inventoryRecordId: 'response', expectedVersion: current.version }, now);
      assert.ok(sent.ok, sent.error);
      current = passAll(sent.game);
      const step = priority.currentInteractionPromptStep(current.state.interactionEvents[0]);
      const handled = responseResolution.apply(current, { activityId: event.id, promptId: step.id, playerId: 'ninja',
        requestId: 'response-resolve', expectedVersion: current.version }, now);
      assert.ok(handled.ok, handled.error);
      current = handled.game;
      if (responseType === 'immunity') {
        if(paired)assert.equal(current.state.doubleMajor.byPlayerId.aroma.infamy.current,1);
        assert.equal(current.state.interactionEvents[0].resolution, 'negated');
        assert.equal(current.state.players[1].balance, 9000);
        return;
      }
      if(protection==='paired-teleport-one')current.state.pokemonRecords.find(p=>p.id==='n-1').status='Released';
      current.state.gym = 4;
      current.state.phaseState['Kanto:G4'] = { currentPhase: 'battle-results', flowState: 'gymPayout' };
      require('../referee-teleport').settle(current, { log: [], statuses: [] }, now);
      event = current.state.interactionEvents.find(row => row.payload.teleportReturn);
      assert.ok(event);
    }
    current = passAll(current);
    let result = resolve(current, event);
    assert.ok(result.ok, result.error);
    if (protection === 'presence') {
      const pending = result.game.state.interactionEvents.find(row => row.id === event.id).payload.presencePending;
      assert.equal(pending.pokemonId, 'n-1');
      result = require('../class-presence-choice').execute(result.game, 'defender', { playerId: 'ninja',
        activityId: event.id, protect: true, requestId: 'protect', expectedVersion: result.game.version }, now);
      assert.ok(result.ok, result.error);
      assert.equal(result.game.state.classStateByPlayerId.ninja.presence, 1);
    }
    current = JSON.parse(JSON.stringify(result.game));
    assert.equal(current.state.players[1].balance, 9000);
    assert.equal((current.state.tokenConsumptions || []).some(row => row.playerId === 'aroma'), false);
    const restriction = current.state.lingeringStatuses.find(row => row.payload?.bitterFragrance);
    if (protection === 'none' || responseType === 'teleport') {
      const survivor=protection==='paired-teleport-one';
      if(paired)assert.deepEqual(result.resolution.appliedPokemonIds,survivor?['t-1']:['n-1','t-1']);
      assert.deepEqual(restriction.affectedRosterInstanceIds, [survivor?'t-1':'n-1']);
      const context = { series: 'Kanto', gym: current.state.gym, seriesOrder: ['Kanto', 'Johto'] };
      assert.equal(effects.statusIsActive(restriction, context), false);
      assert.equal(effects.statusIsActive(restriction, { ...context, gym: context.gym + 1 }), true);
      assert.equal(effects.statusIsActive(restriction, { ...context, gym: context.gym + 2 }), false);
    } else assert.equal(restriction, undefined);
    const undo = require('../referee-resolution-undo'), decision = current.undoFoundation.decisions.at(-1);
    assert.equal(undo.reason(current, decision), '');
    undo.reverse(current, decision);
    assert.equal(current.state.lingeringStatuses.some(row => row.payload?.bitterFragrance), false);
  });
}

test('Smokescreen can redirect only to another captured Berry holder', t => {
  const game = setup();
  game.state.players[0].inventory = [{ id: 'mask', type: 'TOKEN', name: 'Smokescreen', tokenDefinitionId: 'smokescreen' }];
  t.mock.method(require('node:crypto'), 'randomInt', () => 2);
  const opened = bitter.execute(game, 'aroma-account', command(game), now);
  assert.ok(opened.ok, opened.error);
  const event = opened.game.state.interactionEvents[0];
  const sent = responses.apply(opened.game, { activityId: event.id, promptId: 'event:' + event.id, playerId: 'ninja',
    requestId: 'mask', inventoryRecordId: 'mask', expectedVersion: opened.game.version }, now);
  assert.ok(sent.ok, sent.error);
  const ready = passAll(sent.game);
  const step = priority.currentInteractionPromptStep(ready.state.interactionEvents[0]);
  const apply = targetPokemonId => responseResolution.apply(ready, { activityId:event.id, promptId:step.id, playerId:'ninja',
    requestId:'redirect', targetPokemonId, expectedVersion:ready.version }, now);
  assert.equal(apply('unbrought-copy').ok, false);
  const redirected = apply('t-1');
  assert.ok(redirected.ok, redirected.error);
  const resolved = resolve(passAll(redirected.game), event);
  assert.ok(resolved.ok, resolved.error);
  assert.deepEqual(resolved.game.state.lingeringStatuses.find(row => row.payload?.bitterFragrance).affectedRosterInstanceIds, ['t-1']);
});

for(const enhanced of [false,true])test('production Bitter Fragrance authorizes the seat and Referee chain, then reverses resolution and declaration independently, Dirty Tricks '+enhanced, async () => {
  const server = await startTemporaryServer('fragrance-http');
  try {
    const { request, base, owner, host, other, read, write } = await seed(server, 'fragrance-http');
    const game = read();
    if(enhanced)dual(game);
    game.state.players[2].siteUserId = host.body.user.id;
    write(game);
    const accounts = { ninja: owner, third: host, aroma: other };
    const post = async (route, body, user = host, status = 200) => {
      const response = await request(base + route, body, user.cookie);
      assert.equal(response.status, status, JSON.stringify(response.body));
      return response.body;
    };
    const view = await request(base + '/state', undefined, other.cookie);
    assert.ok(view.body.privateGameplay.bitterFragranceOptions[0].candidates.some(row => row.pokemonId === 'n-1'));
    assert.deepEqual((await request(base + '/state', undefined, owner.cookie)).body.privateGameplay.bitterFragranceOptions, []);
    const first = { command: 'bitter-fragrance', ...command(read()), ...(enhanced?pair:{}) };
    await post('/player-teams', first, owner, 403);
    await post('/player-teams', first, other);
    assert.equal((await post('/player-teams', first, other)).duplicate, true);
    let persisted = read();
    const declaration = persisted.undoFoundation.decisions.find(row => row.type === 'undoBitterFragrance');
    await post('/undo', { command: 'undo', decisionId: declaration.id, requestId: 'undo-first', expectedVersion: persisted.version });
    assert.equal(read().state.players[1].balance, 10000);
    if(enhanced)assert.equal(read().state.doubleMajor.byPlayerId.aroma.infamy.current,3);

    await post('/player-teams', { command: 'bitter-fragrance', ...command(read(), { requestId:'declare-again' }), ...(enhanced?pair:{}) }, other);
    persisted = read();
    const id = persisted.state.interactionEvents[0].id;
    for (let index = 0; index < 5; index++) {
      const e = persisted.state.interactionEvents.find(row => row.id === id);
      const step = priority.currentInteractionPromptStep(e);
      const order = priority.ensureInteractionPromptPriority(e, step, persisted.state);
      if (order.complete) break;
      await post('/referee/pass', { activityId: id, promptId: step.id, playerId: order.currentPriorityPlayerId,
        requestId: 'pass-' + index, expectedVersion: persisted.version }, accounts[order.currentPriorityPlayerId]);
      persisted = read();
    }
    const finalized = await post('/referee/resolve', { activityId: id, promptId: 'event:' + id, playerId:'aroma',
      requestId:'resolve', expectedVersion:persisted.version }, other);
    assert.equal(finalized.resolution.result, 'resolved');
    persisted = read();
    assert.equal(persisted.state.players[1].balance, 9000);
    assert.deepEqual(persisted.state.lingeringStatuses.filter(row => row.payload?.bitterFragrance).flatMap(r=>r.affectedRosterInstanceIds), enhanced?['n-1','t-1']:['n-1']);
    const resolution = persisted.undoFoundation.decisions.at(-1);
    await post('/undo', { command:'undo', decisionId:resolution.id, requestId:'undo-application', expectedVersion:persisted.version });
    assert.equal(read().state.players[1].balance, 9000);
    assert.equal(read().state.lingeringStatuses.some(row=>row.payload?.bitterFragrance),false);
  } finally {
    await stopTemporaryServer(server);
  }
});
