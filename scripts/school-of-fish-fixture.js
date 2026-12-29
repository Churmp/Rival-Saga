'use strict';
const now = '2026-12-12T18:00:00.000Z';
function fixture(count = 4, secondary = false) {
  const g = require('./class-elemental-fixture')('Fisherman', 0, secondary);
  const names = ['Squirtle', 'Seel', 'Spheal', 'Swinub', 'Poliwag', 'Smoochum'].slice(0, count);
  if (!names.length) names.push('Gible');
  g.state.pokemonRecords = names.map((name, i) => ({ id: 'mon' + i, name, trainerId: 'a', status: 'Active', rosterType: 'Active' }));
  g.state.teambuilder.buildsByPlayerId.a[0].slots = names.map((name, i) => ({ pokemonRecordId: 'mon' + i, moves: [], assignedBadgePoints: 0 }));
  return g;
}
const lock = g => ({ command: 'submit-team', playerId: 'a', buildId: 'draft', gymId: 'Kanto:G3', requestId: 'lock', expectedVersion: g.version });
const choose = (g, ids = ['mon0', 'mon0'], requestId = 'choose') => ({ command: 'school-of-fish', playerId: 'a', requestId, expectedVersion: g.version, pokemonIds: ids });
function run(g, c, user = 'alice') {
  const r = require('../player-team-commands').execute(g, user, c, now);
  require('node:assert/strict').equal(r.ok, true, r.error);
  return r.game;
}
async function seed(server, id, secondary = false) {
  const assert = require('node:assert/strict'), store = require('../game-record-store').createStore();
  async function request(url, body, cookie = '', method = body ? 'POST' : 'GET') {
    const response = await fetch(server.baseUrl + url, { method, headers: { 'content-type': 'application/json', cookie }, body: body ? JSON.stringify(body) : undefined });
    return { status: response.status, body: await response.json(), cookie: response.headers.get('set-cookie')?.split(';')[0] || '' };
  }
  const auth = loginId => request('/api/users', { loginId, displayName: loginId, password: 'test-password', createOnly: true });
  const host = await auth(id + '-host'), owner = await auth(id + '-owner');
  assert.equal((await request('/api/games', { id }, host.cookie)).status, 201);
  const file = require('node:path').join(server.dataDir, 'games', id + '.json'), g = store.read(file), fresh = fixture(4, secondary);
  const sets = [['Torrent','Tackle'],['Thick Fat','Headbutt'],['Thick Fat','Water Gun'],['Oblivious','Tackle']];
  fresh.state.teambuilder.buildsByPlayerId.a[0].slots.forEach((slot,i)=>{
    const [ability,move]=sets[i];
    Object.assign(slot,{ability,moves:[move],evs:{atk:252,spe:252}});
  });
  fresh.state.players[0].siteUserId = owner.body.user.id;
  fresh.members = [{ userId: host.body.user.id, role: 'owner' }, { userId: owner.body.user.id, role: 'player' }];
  Object.assign(g, fresh, { id });
  g.state = { ...require('./token-controller-test-fixture').controlStateFixture(id), ...fresh.state,
    testMarker: id, scoringResetVersion: 1, activePlayerId: 'a', activePage: 'battlePhase', testingTools: { demoMode: false } };
  store.write(file, g);
  return { host, owner, request, read: () => store.read(file), write: game => store.write(file, game) };
}
module.exports = { fixture, lock, choose, run, now, seed };
