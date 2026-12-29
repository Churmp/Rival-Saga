'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const { startTemporaryServer, stopTemporaryServer } = require('./token-controller-test-fixture.js');
test('Perk HTTP award/claim survives disk reload and retry without duplicate ownership', async () => {
  const server = await startTemporaryServer('perk-server');
  try {
    async function request(route, body, cookie = '') {
      const r = await fetch(server.baseUrl + route, { method: 'POST', headers: { 'content-type': 'application/json', cookie }, body: JSON.stringify(body) });
      return { status: r.status, body: await r.json(), cookie: r.headers.get('set-cookie')?.split(';')[0] || '' };
    }
    const user = await request('/api/users', { loginId: 'perk-actor', password: 'perk-password', createOnly: true });
    assert.equal(user.status, 201);
    const file = path.join(server.dataDir, 'games', 'perk-http.json');
    fs.writeFileSync(file, JSON.stringify({ id: 'perk-http', version: 1, members: [{ userId: 'perk-actor', role: 'owner' }],
      state: { series: 'Kanto', gym: 1, players: [{ id: 'a', name: 'A', siteUserId: 'perk-actor', perks: [], sagaPoints: 8 }], log: [] } }));
    const route = '/api/games/perk-http/perk';
    const award = { command: 'award-earned', playerId: 'a', requestId: 'award', expectedVersion: 1 };
    assert.equal((await request(route, award)).status, 401);
    const earned = await request(route, award, user.cookie); assert.equal(earned.status, 200, JSON.stringify(earned.body));
    let saved = JSON.parse(fs.readFileSync(file));
    const pending = saved.state.perkSystem.pendingRolls[0]; assert.equal(pending.choices.length, 3);
    const legalChoices = pending.choices.slice(1);
    pending.choices[0] = { perkId: 'shop-plug', perkName: 'Shop Plug', tier: 'C' };
    fs.writeFileSync(file, JSON.stringify(saved));
    const refresh = { command: 'claim', playerId: 'a', rollId: pending.rollId, perkId: 'shop-plug',
      expectedVersion: saved.version, requestId: 'retired-claim' };
    const refreshed = await request(route, refresh, user.cookie);
    assert.equal(refreshed.status, 200, JSON.stringify(refreshed.body));
    assert.equal(refreshed.body.outcome, 'refreshed');
    saved = JSON.parse(fs.readFileSync(file));
    assert.deepEqual(saved.state.perkSystem.assignments, []);
    const roll = saved.state.perkSystem.pendingRolls[0];
    assert.notEqual(roll.choices[0].perkId, 'shop-plug');
    assert.deepEqual(roll.choices.slice(1), legalChoices);
    assert.equal((await request(route, refresh, user.cookie)).body.duplicate, true);
    assert.deepEqual(JSON.parse(fs.readFileSync(file)), saved);
    const command = { command: 'claim', playerId: 'a', rollId: roll.rollId, perkId: roll.choices[0].perkId, expectedVersion: saved.version, requestId: 'claim' };
    const claimed = await request(route, command, user.cookie); assert.equal(claimed.status, 200, JSON.stringify(claimed.body));
    saved = JSON.parse(fs.readFileSync(file)); assert.equal(saved.state.perkSystem.assignments.length, 1);
    const retry = await request(route, command, user.cookie); assert.equal(retry.body.duplicate, true);
    assert.deepEqual(JSON.parse(fs.readFileSync(file)), saved);
    assert.equal((await request(route, { ...command, requestId: 'stale' }, user.cookie)).status, 409);
    assert.equal(JSON.stringify(claimed.body).includes('perkCommandReceipts'), false);
    const decision = saved.undoFoundation.decisions[0];
    const reversed = await request('/api/games/perk-http/undo', { command: 'undo', decisionId: decision.id,
      expectedVersion: saved.version, requestId: 'undo' }, user.cookie);
    assert.equal(reversed.status, 200, JSON.stringify(reversed.body));
    const restored = JSON.parse(fs.readFileSync(file));
    assert.equal(restored.state.perkSystem.assignments.length, 0);
    assert.deepEqual(restored.state.perkSystem.pendingRolls[0], roll);
  } finally { await stopTemporaryServer(server); }
});
