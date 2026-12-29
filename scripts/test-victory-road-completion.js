'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../victory-road-entitlements');
const L = require('../victory-road-ledger');
const R = require('../victory-road-rewards');
const B = require('../post-payout-boundary');
const F = require('./victory-road-completion-fixture');

function fixture(gym) {
  const g = require('./victory-road-certification-fixture').fixture();
  g.members = [{userId: 'host', role: 'owner'}];
  g.state.gym = gym;
  g.state.seriesOrder = ['Kanto', 'Johto'];
  g.state.players = g.state.players.slice(0, 3);
  g.state.players.forEach(p => {p.siteUserId = p.id; p.inventory = [];});
  require('./victory-road-certification-fixture').prepare(g.state);
  Object.assign(g.state.gymResults[0], {paymentId: 'certification-payment', series: g.state.series, gym});
  g.victoryRoad = E.scheduleForfeiture(g, {sourceId: 'prior-mortgage', playerId: 'red', afterSeries: 'Kanto', afterGym: gym - 1}, F.now());
  g.victoryRoad = E.prepare(g, F.now());
  for (const playerId of ['gold', 'red']) g.victoryRoad = E.issueExtra(g, {sourceId: 'earned-bonus', playerId}, F.now());
  return g;
}

for (const gym of [2, 9]) test(`V6.2 Gym ${gym} real base/extra grants, forfeiture, Shiny and correction gate progression`, () => {
  let g = fixture(gym);
  assert.match(B.shopReason(g), /base/);
  const noDraw = () => assert.fail('Blocked request cannot consume randomness');
  assert.match(L.start(g, {playerId: 'red', requestId: 'forfeited', expectedVersion: g.version}, {random: noDraw, now: F.now()}).reason, /forfeited/);
  g = F.stage(g, 'gold', {shiny: true});
  const base = g.victoryRoad.rolls.at(-1), extra = g.victoryRoad.entitlements.find(e => e.playerId === 'gold' && e.source === 'extra');
  assert.match(L.start(g, {playerId: 'gold', entitlementId: extra.id, requestId: 'too-early', expectedVersion: g.version}, {random: noDraw, now: F.now()}).reason, /Finish the saved/);
  const claim = F.command(g, base, 'claim');
  assert.equal(R.execute(g, 'red', claim, F.now()).ok, false);
  g = F.commit(g, R.execute(g, 'host', claim, F.now()));
  assert.equal(R.execute(g, 'host', claim, F.now()).duplicate, true);
  assert.equal(g.state.players[0].inventory.length, 3);
  assert.equal(E.complete(g.victoryRoad.rolls[0]), false, 'Shiny is an independent unfinished obligation');
  assert.match(B.shopReason(g), /base/);
  const shiny = F.command(g, base, 'choose-shiny', {pokemonId: 'gold-mon-0'});
  g = F.commit(g, R.execute(g, 'gold', shiny, F.now()));
  assert.equal(R.execute(g, 'gold', shiny, F.now()).duplicate, true);
  const identities = g.state.players[0].inventory.map(i => i.id);
  g = F.commit(g, R.execute(g, 'host', F.command(g, base, 'undo-shiny'), F.now()));
  g = F.commit(g, R.execute(g, 'host', F.command(g, base, 'undo-reward'), F.now()));
  assert.equal(g.state.players[0].inventory.length, 0);
  assert.match(B.shopReason(g), /base/);
  assert.throws(() => E.cancelPayment(g, 'certification-result', F.now()), /saved Victory Road/, 'Correction cannot erase known random outcomes');
  g = F.claim(g, base.id);
  assert.deepEqual(g.state.players[0].inventory.map(i => i.id), identities);
  assert.equal(E.complete(g.victoryRoad.rolls[0]), true);
  for (const playerId of ['steevee', 'gold', 'red']) {
    const entitlement = g.victoryRoad.entitlements.find(e => e.playerId === playerId && e.source === (playerId === 'steevee' ? 'base' : 'extra'));
    g = F.stage(g, playerId, {entitlementId: entitlement.id, gate: 'discovery', slice: 'route-explorer'});
    g = F.claim(g, g.victoryRoad.rolls.at(-1).id);
  }
  assert.equal(g.victoryRoad.rolls.length, 4);
  assert.ok(g.victoryRoad.rolls.every(E.complete));
  assert.equal(g.victoryRoad.rolls.filter(r => r.shiny).length, 1);
  assert.equal(g.victoryRoad.entitlements.filter(e => E.validForfeiture(g, e)).length, 1);
  assert.equal(B.shopReason(g), '');
  assert.equal(new Set(g.state.players.flatMap(p => p.inventory.map(i => i.id))).size, 12);
  assert.ok(g.state.log.length >= 6, 'Collection and correction history is retained');
  const key = `Kanto:G${gym}`, shop = structuredClone(g.state);
  shop.currentPhase = 'shop'; shop.phaseState[key] = {currentPhase: 'shop', flowState: 'shopping'};
  assert.equal(B.snapshotConflict(g, shop), '');
  const next = {...shop, series: gym === 9 ? 'Johto' : 'Kanto', gym: gym === 9 ? 1 : gym + 1};
  assert.match(B.snapshotConflict(g, next), /Shopping/);
  g.state = shop;
  assert.match(B.snapshotConflict(g, next), /Shopping/);
  g.state.phaseState[key].flowState = 'endGym';
  assert.equal(B.snapshotConflict(g, next), '', 'Completed rewards permit the next Gym/Series after Shopping');
});
