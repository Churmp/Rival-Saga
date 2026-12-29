'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { fixture, seed, gymKey } = require('./class-d-payout-fixture');
const { startTemporaryServer, stopTemporaryServer } = require('./token-controller-test-fixture');
const market = require('../class-berry-market');
const hazard = require('../class-ninja-hazard-pay');
const assignSecondary = require('./double-major-test-fixture');

test('A new game has no prior Spotlight balance and cannot seed a forged one',()=>{
  const {snapshotConflict}=require('../class-actor-spotlight');
  assert.equal(snapshotConflict(null,{}),'');
  assert.match(snapshotConflict(null,{classStateByPlayerId:{p:{className:'Actor',instanceId:'actor',spotlight:2}}}),/Spotlight/);
});

test('Actor Spotlight belongs to the winning Class instance and reverses with payment',()=>{
  const g=require('./class-d-payout-fixture').spotlight(fixture()),api=require('../gym-payment-commands');
  g.members=[{userId:'host',role:'owner'}];
  const cmd={command:'pay',gymKey,requestId:'pay',expectedVersion:g.version},now=new Date().toISOString();
  const pay=()=>{
    const result=api.execute(g,'host',cmd,now);
    assert.ok(result.ok,result.reason);
    return JSON.parse(JSON.stringify(result.game));
  };
  const paid=pay(),actor=game=>game.state.classStateByPlayerId.ninja;
  assert.equal(actor(g).spotlight,1);
  assert.equal(actor(paid).spotlight,2);
  assert.ok(api.execute(paid,'host',cmd,now).duplicate);
  const undo=game=>api.execute(game,'host',{...cmd,command:'undo',paymentId:paid.state.gymResults[0].paymentId,requestId:'undo',expectedVersion:game.version},now);
  const spent=structuredClone(paid);
  actor(spent).spotlight=1;
  assert.match(api.snapshotConflict(paid,spent.state),/Spotlight/);
  assert.ok(!undo(spent).ok);
  const replaced=structuredClone(paid);
  actor(replaced).instanceId='new-actor';
  assert.ok(!undo(replaced).ok);
  const reversed=undo(paid);
  assert.ok(reversed.ok,reversed.reason);
  assert.equal(actor(reversed.game).spotlight,1);
  g.state.lingeringStatuses.push(coldWave('ninja'));
  assert.equal(actor(pay()).spotlight,1);
  g.state.lingeringStatuses.pop();
  delete actor(g).spotlight;
  assert.equal(actor(pay()).spotlight,undefined);
  g.state.players[0].trainerClass=actor(g).className='Ranger';
  assignSecondary(g.state,'ninja','Actor').spotlight=1;
  const secondary=pay();
  assert.equal(secondary.state.doubleMajor.byPlayerId.ninja.spotlight,2);
  assert.deepEqual(secondary.state.gymResults[0].spotlightRecharge,{playerId:'ninja',amount:1});
  assert.equal(actor(secondary).spotlight,undefined);
  const corrected=api.execute(secondary,'host',{...cmd,command:'undo',paymentId:secondary.state.gymResults[0].paymentId,requestId:'undo',expectedVersion:secondary.version},now);
  assert.ok(corrected.ok,corrected.reason);
  assert.equal(corrected.game.state.doubleMajor.byPlayerId.ninja.spotlight,1);
});

test('Spotlight spending and reversal respect the Class counter and suppression',()=>{
  const s=require('./class-d-payout-fixture').spotlight(fixture()).state;
  const api=require('../class-actor-spotlight'),actor=()=>s.classStateByPlayerId.ninja;
  delete actor().spotlight;
  const first=api.change(s,'ninja',-1);
  assert.equal(actor().spotlight,1);
  s.lingeringStatuses.push(coldWave('ninja'));
  assert.equal(api.change(s,'ninja',-1),undefined);
  s.lingeringStatuses.pop();
  const second=api.change(s,'ninja',-1);
  assert.equal(actor().spotlight,0);
  assert.throws(()=>api.change(s,'ninja',-1),/No Spotlight/);
  assert.throws(()=>api.restore(s,first),/later Spotlight/);
  api.restore(s,second);
  api.restore(s,first);
  assert.equal(Object.hasOwn(actor(),'spotlight'),false);
});

test('Costume Change binds one locked Pokémon per battle and settles each use once',()=>{
  const game=fixture(),s=game.state;
  game.members=[{userId:'host',role:'owner'}];s.players[0].siteUserId='owner';
  const finished=structuredClone(s);
  require('./class-d-payout-fixture').actorBattle(game);
  const now=new Date().toISOString(),teams=require('../player-team-commands'),api=require('../gym-payment-commands');
  const cmd={command:'costume-change',gymId:gymKey,playerId:'ninja',battleId:'match-ninja-aroma',pokemonId:'n-2',requestId:'first',expectedVersion:1};
  assert.equal(teams.execute(game,'host',cmd,now).status,403);
  assert.ok(!teams.execute(game,'owner',{...cmd,pokemonId:'a-1'},now).ok);
  s.pendingBattle={scheduledBattleId:cmd.battleId};
  s.lingeringStatuses.push(coldWave('ninja'));assert.ok(!teams.execute(game,'owner',cmd,now).ok);s.lingeringStatuses.pop();
  const first=teams.execute(game,'owner',cmd,now);assert.ok(first.ok,first.error);
  assert.ok(teams.execute(first.game,'owner',cmd,now).duplicate);
  const next=JSON.parse(JSON.stringify(first.game)),second={...cmd,expectedVersion:next.version,requestId:'second'};
  assert.ok(!teams.execute(next,'owner',second,now).ok);
  next.state.battleSchedules[gymKey].generatedBattles[0].status='In Progress';
  assert.ok(!teams.execute(next,'owner',{...second,command:'undo-costume-change'},now).ok);
  next.state.battleSchedules[gymKey].generatedBattles[0]=finished.battleSchedules[gymKey].generatedBattles[0];
  assert.ok(!teams.execute(next,'owner',{...second,command:'undo-costume-change'},now).ok);
  const team=next.state.battleTeams[gymKey].ninja;
  assert.equal(team.lockedSlots[1].setSnapshot.ability,'Chlorophyll');
  assert.equal(team.costumeChanges['match-ninja-third'],undefined);
  const chosen=teams.execute(next,'owner',{...second,battleId:'match-ninja-third',pokemonId:'n-1'},now);
  assert.ok(chosen.ok,chosen.error);
  const ready=chosen.game;
  for(const key of ['battleRecords','battleSchedules','phase','currentPhase','phaseState'])ready.state[key]=finished[key];
  const pay={gymKey,command:'pay',requestId:'pay',expectedVersion:ready.version};
  const paid=api.execute(ready,'host',pay,now);assert.ok(paid.ok,paid.reason);
  const row=paid.game.state.gymResults[0].placements.find(r=>r.playerId==='ninja');
  assert.equal(row.costumeFee,2000);
  const changed=structuredClone(paid.game.state);
  changed.moneyLedger=changed.moneyLedger.filter(entry=>entry.sourceType!=='costume-change');
  assert.match(api.snapshotConflict(paid.game,changed),/Costume Change/);
  assert.equal(paid.game.state.players[0].balance,10000+row.totalGymPayout-2000);
  assert.ok(api.execute(paid.game,'host',pay,now).duplicate);
  const undo=api.execute(paid.game,'host',{...pay,command:'undo',requestId:'undo',paymentId:paid.game.state.gymResults[0].paymentId},now);
  assert.ok(undo.ok,undo.reason);assert.equal(undo.game.state.players[0].balance,10000);
  assert.equal(undo.game.state.moneyLedger.find(e=>e.sourceType==='costume-change-reversal').amount,2000);
});

test('Win Recharge follows active Class access and counts paid Class-wheel uses in the winning Gym',()=>{
  const g=require('./class-d-payout-fixture').winRecharge(fixture(),1),s=g.state;
  g.members=[{userId:'host',role:'owner'}];
  s.players[0].trainerClass=s.classStateByPlayerId.ninja.className='Ranger';
  assignSecondary(s,'ninja','Guitarist');
  s.players[1].trainerClass=s.classStateByPlayerId.aroma.className='Guitarist';
  s.interactionEvents[0].resolution='canceledRefunded';
  s.interactionEvents.push({...s.interactionEvents[0],id:'loser-use',actorPlayerId:'aroma',resolution:'resolved'});
  s.classAcquisitions=[{series:s.series,gym:s.gym,screechUses:[{playerId:'ninja',eventId:'class-roll',improved:false}]}];
  const api=require('../gym-payment-commands'),cmd={command:'pay',gymKey,requestId:'pay',expectedVersion:g.version};
  const run=()=>{const r=api.execute(g,'host',cmd,new Date().toISOString());assert.ok(r.ok,r.reason);return r.game.state;};
  const paid=run(),allow=require('../screech-wheel-view').allowance;
  assert.deepEqual(paid.gymResults[0].winRecharge.spentIds,['class-roll']);
  assert.equal(allow(paid,'ninja').ordinary,2);assert.equal(allow(paid,'aroma').ordinary,1);
  assert.equal(allow({...paid,gym:s.gym+1},'ninja').ordinary,2);
  s.modifierInstances.find(m=>m.modifierId==='double-major').status='expired';
  assert.ok(!run().gymResults[0].winRecharge);
  s.players[0].trainerClass=s.classStateByPlayerId.ninja.className='Guitarist';
  s.lingeringStatuses.push(coldWave('ninja'));assert.ok(!run().gymResults[0].winRecharge);
});

for(const spent of [0,1,2])test('Win Recharge on finalized Gym payout with '+spent+' spent uses',()=>{
  const g=require('./class-d-payout-fixture').winRecharge(fixture(),spent),api=require('../gym-payment-commands');
  g.members=[{userId:'host',role:'owner'}];g.state.players[0].siteUserId='winner';
  const allowance=game=>require('../screech-wheel-view').allowance(game.state,'ninja');
  const cmd={command:'pay',gymKey,requestId:'pay',expectedVersion:g.version},now=new Date().toISOString();
  const paid=api.execute(g,'host',cmd,now);assert.ok(paid.ok,paid.reason);
  const current=JSON.parse(JSON.stringify(paid.game)),result=current.state.gymResults[0];
  assert.equal(!!result.winRecharge,spent>0);
  assert.deepEqual(allowance(current),{ordinary:Math.min(2,3-spent),improved:spent?1:2});
  assert.ok(api.execute(current,'host',cmd,now).duplicate);
  if(spent===2){
    const road=structuredClone(current);road.state.phaseState[gymKey].flowState='victoryRoad';
    const vr=require('../victory-road-ledger').start(road,{playerId:'ninja',requestId:'start',expectedVersion:road.version},{random:()=>.15,now});
    assert.ok(vr.ok,vr.reason);
    const next=require('../player-team-commands').execute({...road,victoryRoad:vr.ledger},'winner',{command:'route-screech',playerId:'ninja',rollId:vr.roll.id,revision:1,requestId:'third',expectedVersion:road.version},now);
    assert.ok(next.ok,next.error);assert.deepEqual(allowance(next.game),{ordinary:0,improved:1});
    assert.ok(!api.execute(next.game,'host',{...cmd,command:'undo',requestId:'undo',paymentId:result.paymentId},now).ok);
  }
  const undo=api.execute(current,'host',{...cmd,command:'undo',requestId:'undo',paymentId:result.paymentId},now);
  assert.ok(undo.ok,undo.reason);assert.deepEqual(allowance(undo.game),allowance(g));
  const replay=api.execute(undo.game,'host',{...cmd,requestId:'repay'},now);
  assert.ok(replay.ok,replay.reason);assert.deepEqual(allowance(replay.game),allowance(current));
});

const coldWave = playerId => ({ id: 'cold', type: 'cold-wave-suppression', status: 'active', series: 'Kanto', gym: 3,
  targetPlayerId: playerId, payload: { suppressedSystem: 'class' } });

test('Berry Market uses locked held items, counts duplicates separately and respects Class access', () => {
  const { state } = fixture();
  assert.deepEqual(market.payout(state, 'aroma'), [{ name: 'Berry Market', amount: 900, count: 3, classInstanceId: 'aroma-original' }]);
  state.pokemonRecords.find(p => p.id === 'n-1').item = 'Leftovers';
  assert.equal(market.payout(state, 'aroma')[0].amount, 900);
  state.lingeringStatuses.push(coldWave('aroma'));
  assert.deepEqual(market.payout(state, 'aroma'), []);
  state.lingeringStatuses.pop();
  state.players[1].trainerClass = 'Sage';
  assert.deepEqual(market.payout(state, 'aroma'), []);
  const copy = assignSecondary(state, 'aroma', 'Aroma Lady');
  assert.equal(market.payout(state, 'aroma')[0].classInstanceId, copy.instanceId);
  delete state.battleTeams[gymKey].ninja.lockedSlots[0].setSnapshot.item;
  assert.throws(() => market.payout(state, 'aroma'), /locked held items/);
  state.modifierInstances.find(row => row.modifierId === 'double-major').status = 'expired';
  assert.deepEqual(market.payout(state, 'aroma'), []);
});

test('Ninja reports bind current Battle evidence and the exact copied Class', () => {
  const game = fixture();
  game.members = [{ userId: 'host', role: 'owner' }, { userId: 'owner', role: 'player' }];
  game.state.players[0].siteUserId = 'owner';
  game.state.players[0].trainerClass = 'Sage';
  const copy = assignSecondary(game.state, 'ninja', 'Ninja');
  assert.equal(hazard.view(game, 'owner').choices[0].targets.length, 3);
  const paid = structuredClone(game);
  paid.state.gymResults = [{ key: gymKey, finalizedAt: '2026-12-12T18:00:00.000Z' }];
  assert.equal(hazard.view(paid, 'owner'), null);
  const input = { playerId: 'ninja', choice: 'report', requestId: 'report', expectedVersion: 1, statuses: [] };
  const report = hazard.execute(game, 'owner', input);
  assert.equal(report.ok, true, report.error);
  assert.equal(report.game.ninjaHazardPayReports[0].classInstanceId, copy.instanceId);
  const next = { ...input, choice: 'confirm', reportId: report.game.ninjaHazardPayReports[0].id, requestId: 'confirm', expectedVersion: 2 };
  const settled = hazard.execute(report.game, 'host', next);
  assert.equal(settled.ok, true, settled.error);
  assert.equal(hazard.payouts(settled.game).size, 0);
  for (const changed of ['battle', 'loss', 'suppression', 'replacement']) {
    const saved = structuredClone(report.game);
    if (changed === 'battle') saved.latestCompletedBattleTargets.previewRequestId = 'different';
    if (changed === 'loss') saved.state.modifierInstances[0].status = 'expired';
    if (changed === 'suppression') {
      const status = coldWave('ninja');
      status.payload.suppressedClassInstanceId = copy.instanceId;
      saved.state.lingeringStatuses.push(status);
    }
    if (changed === 'replacement') saved.state.doubleMajor.byPlayerId.ninja.instanceId = 'replacement';
    assert.equal(hazard.execute(saved, 'host', next).ok, false, changed);
    const returned = hazard.execute(saved, 'host', { ...next, choice: 'return' });
    assert.equal(returned.ok, true, returned.error);
    assert.deepEqual(returned.game.ninjaHazardPayReports, []);
  }
});

test('Toxic Cultivation grants automatic Levels below threshold and respects exact Class suppression', () => {
  const cultivation = require('../class-toxic-cultivation');
  const game = fixture();
  const slot = game.state.battleTeams[gymKey].ninja.lockedSlots.find(row => row.pokemonRecordId === 'n-3');
  slot.selectedBattleSpecies = 'Voltorb';
  assert.equal(cultivation.view(game, 'ninja'), null);
  const settled = cultivation.settle(game, structuredClone(game.state), 'pay', '2026-12-12T18:00:00.000Z');
  assert.deepEqual(settled.changes.map(row => row.pokemonId), ['n-1', 'n-2']);
  assert.ok(settled.changes.every(row => row.add.length === 1 && row.add[0].amount === 1));
  assert.deepEqual(settled.items, []);
  assert.equal(cultivation.reverseLevels(settled.state, settled).pokemonRecords[0].effectBuffs, undefined);
  const player = game.state.players[0];
  player.trainerClass = 'Sage';
  const copy = assignSecondary(game.state, player.id, 'Ninja');
  assert.equal(cultivation.settle(game, structuredClone(game.state), 'copy', '2026-12-12T18:00:00.000Z')
    .changes[0].add[0].classInstanceId, copy.instanceId);
  const suppression = coldWave(player.id);
  suppression.payload.suppressedClassInstanceId = copy.instanceId;
  game.state.lingeringStatuses.push(suppression);
  assert.deepEqual(cultivation.settle(game, structuredClone(game.state), 'cold', '2026-12-12T18:00:00.000Z').changes, []);
});

test('production Hazard Pay and Berry Market are private until review, pay once and reverse through Gym correction', async () => {
  const server = await startTemporaryServer('class-d-http');
  try {
    const { request, base, owner, host, other, read, write } = await seed(server, 'class-d-http');
    const tax=require('../perk-tax-collector'),initial=read();
    initial.state.players.find(p=>p.id==='third').perks=['Tax Collector'];
    tax.open(initial.state);
    tax.current(initial.state).marks.push({id:'mark',playerId:'third',targetId:'ninja',status:'active'});
    write(initial);
    const team = (body, user) => request(base + '/player-teams', body, user?.cookie);
    const payment = (body, user = host) => request(base + '/gym-payment', { gymKey, ...body }, user.cookie);
    const undo = (body, user = host) => request(base + '/undo', body, user.cookie);
    const expect = (result, status) => assert.equal(result.status, status, JSON.stringify(result.body));
    const report = { command: 'ninja-hazard-pay', playerId: 'ninja', choice: 'report', requestId: 'report', expectedVersion: read().version,
      statuses: [{ pokemonId: 'a-1', status: 'paralyzed' }, { pokemonId: 'a-1', status: 'badly-poisoned' },
        { pokemonId: 'a-2', status: 'asleep' }, { pokemonId: 't-1', status: 'poisoned' }] };
    expect(await team(report), 401);
    expect(await team(report, host), 403);
    expect(await team(report, other), 403);
    expect(await team({ ...report, statuses: [{ pokemonId: 'n-1', status: 'asleep' }] }, owner), 409);
    expect(await team({ ...report, statuses: [{ pokemonId: 'a-1', status: ['asleep'] }] }, owner), 400);
    expect(await payment({ command: 'pay', requestId: 'pay', expectedVersion: read().version }), 409);
    expect(await team(report, owner), 200);
    assert.equal((await team(report, owner)).body.duplicate, true);
    let saved = read();
    assert.equal(saved.ninjaHazardPayReports[0].targets.length, 3);
    assert.equal(saved.state.players[0].balance, 10000);
    assert.equal(saved.state.interactionEvents.length, 0);
    const outsider = await request(base + '/state', undefined, other.cookie);
    expect(outsider, 200);
    assert.equal(JSON.stringify(outsider.body).includes('badly-poisoned'), false);
    assert.equal(Object.hasOwn(outsider.body, 'ninjaHazardPayReports'), false);
    saved = read();
    const forged = structuredClone(saved.state);
    forged.ninjaHazardPayReports = [{ ...saved.ninjaHazardPayReports[0], status: 'confirmed' }];
    assert.match((await request(base + '/state', { state: forged, expectedVersion: saved.version }, host.cookie, 'PUT')).body.error, /Hazard Pay/);
    const confirm = { command: report.command, playerId: 'ninja', choice: 'confirm', requestId: 'confirm',
      reportId: saved.ninjaHazardPayReports[0].id, expectedVersion: saved.version };
    expect(await team(confirm, owner), 403);
    expect(await team(confirm, host), 200);
    assert.equal((await team(confirm, host)).body.duplicate, true);
    saved = read();
    const confirmation = saved.undoFoundation.decisions.at(-1);
    expect(await team({ command: 'aroma-rewards', playerId: 'aroma', requestId: 'harvest',
      expectedVersion: saved.version, berryPokemonId: 'a-1', gardenPokemonIds: [] }, other), 200);
    saved = read();
    assert.match((await payment({ command: 'pay', requestId: 'before-egg', expectedVersion: saved.version })).body.error, /Toxic Cultivation/);
    const egg = { command: 'toxic-cultivation', playerId: 'ninja', requestId: 'egg', expectedVersion: saved.version,
      pokemonId: 'n-1', move: 'Giga Drain' };
    expect(await team(egg, other), 403);
    expect(await team({ ...egg, move: 'Splash' }, owner), 409);
    expect(await team(egg, owner), 200);
    assert.equal((await team(egg, owner)).body.duplicate, true);
    saved = read();
    const eggDecision = saved.undoFoundation.decisions.find(row => row.type === 'undoToxicCultivationChoice');
    const pay = { command: 'pay', requestId: 'pay', expectedVersion: saved.version };
    expect(await payment(pay, owner), 403);
    expect(await payment(pay), 200);
    assert.equal((await payment(pay)).body.duplicate, true);
    saved = read();
    const result = saved.state.gymResults[0];
    const bonus = id => result.placements.find(row => row.playerId === id).classPayout;
    assert.deepEqual(bonus('ninja').map(row => [row.name, row.amount, row.count]), [['Hazard Pay', 750, 3]]);
    assert.deepEqual(bonus('aroma').map(row => [row.name, row.amount, row.count]), [['Berry Market', 900, 3]]);
    assert.deepEqual(bonus('third'), []);
    assert.deepEqual(result.toxicCultivation, [{ playerId: 'ninja', levels: 3, pokemonId: 'n-1', move: 'Giga Drain', toxicOrb: true }]);
    const orb = saved.state.players[0].inventory.find(row => row.sourceType === 'class-toxic-cultivation');
    assert.equal(orb.catalogId, 'toxic-curse');
    assert.equal(require('../token-effect-contract').inventoryDefinitionFor(orb).id, 'toxic-curse');
    const spent = structuredClone(saved);
    spent.state.players[0].inventory = spent.state.players[0].inventory.filter(row => row.id !== orb.id);
    assert.match(require('../gym-payment-undo').reason(spent, spent.gymPayments.payments[0]), /later Trainer spending/);
    assert.deepEqual(saved.state.pokemonRecords.find(p => p.id === 'n-1').effectBuffs.map(row => row.type), ['levelBonus', 'moveGrant']);
    assert.deepEqual(tax.current(saved.state).charges.map(c=>c.effectName),['Toxic Cultivation']);
    assert.deepEqual(saved.state.moneyLedger.filter(r=>r.sourceType==='tax-collector'&&r.playerId==='ninja').map(r=>r.amount),[-750]);
    for (const id of ['aroma', 'ninja']) {
      const ledger = saved.state.moneyLedger.find(row => row.playerId === id && row.classPayout);
      assert.deepEqual(ledger.classPayout, bonus(id));
      assert.equal(ledger.balanceAfter, ledger.balanceBefore + ledger.amount);
      assert.equal(saved.state.players.find(p => p.id === id).balance, ledger.balanceAfter-(id==='ninja'?750:0));
    }
    assert.ok(saved.state.log.some(row => /Berry Market/.test(row.item) && /Hazard Pay/.test(row.item)));
    assert.deepEqual(saved.state.interactionEvents, []);
    const correction = { command: 'undo', decisionId: confirmation.id, requestId: 'undo-report', expectedVersion: saved.version };
    expect(await undo(correction), 409);
    const eggUndo = { command: 'undo', decisionId: eggDecision.id, requestId: 'undo-egg', expectedVersion: saved.version };
    assert.match((await undo(eggUndo)).body.error, /Undo Gym payment/);
    expect(await payment({ command: 'undo', paymentId: result.paymentId, requestId: 'undo-gym', expectedVersion: saved.version }), 200);
    saved = read();
    assert.equal(saved.state.gymResults[0].undone, true);
    assert.ok(saved.state.players.every(p => p.balance === 10000));
    assert.deepEqual(tax.current(saved.state).charges,[]);
    assert.equal(saved.state.moneyLedger.filter(row => row.sourceType === 'gym-payout-reversal').length, 3);
    assert.equal(saved.ninjaHazardPayReports[0].status, 'confirmed');
    assert.equal(saved.state.players[0].inventory.some(row => row.id === orb.id), false);
    assert.equal(saved.state.pokemonRecords.find(p => p.id === 'n-1').effectBuffs, undefined);
    correction.expectedVersion = saved.version;
    expect(await undo(correction, owner), 403);
    expect(await undo(correction), 200);
    assert.equal(read().ninjaHazardPayReports[0].status, 'pending');
    expect(await undo({ ...eggUndo, expectedVersion: read().version }), 200);
    assert.equal(read().toxicCultivationChoices.length, 0);
  } finally {
    await stopTemporaryServer(server);
  }
});
