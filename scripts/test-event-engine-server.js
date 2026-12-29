'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { createHash } = require('node:crypto');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'saga-event-e1-'));
fs.mkdirSync(path.join(root, 'games'));
fs.writeFileSync(path.join(root, 'users.json'), JSON.stringify({ users: ['host','guest'].map(id => ({
  id, loginId: id, displayName: id, role: 'player', gameIds: [], passwordSalt: 'test', passwordHash: createHash('sha256').update('test:password').digest('hex')
})) }));
process.env.RIVAL_SAGA_DATA_DIR = root;
const commands = require('../event-engine-commands');
const { server } = require('../server');
const store = require('../game-record-store').createStore();
let origin; const cookies = {};
const read = id => require('../game-record-store').createStore().read(path.join(root, 'games', `${id}.json`));
function seed(id, gym = 4) {
  const game = { id, name: id, version: 1, status: 'active', activity: [], members: [{ userId: 'host', role: 'owner' }], state: {
    series: 'Kanto', gym, currentPhase: 'start', phaseState: { [`Kanto:G${gym}`]: { currentPhase: 'start', flowState: 'preGym' } },
    testingTools: { freeMode: true }, players: [{ id: 'p1', name: 'Host', siteUserId: 'host', balance: 1000, inventory: [] },
      { id: 'p2', name: 'Guest', balance: 1000, inventory: [] }], pokemonRecords: [], interactionEvents: [], log: [], moneyLedger: [], transactions: [], lingeringStatuses: []
  } }; store.write(path.join(root, 'games', `${id}.json`), game); return game;
}
async function request(route, body, user = 'host', method = 'POST') {
  const res = await fetch(origin + route, { method, headers: { 'content-type': 'application/json', ...(cookies[user] ? { cookie: cookies[user] } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, body: await res.json(), cookie: res.headers.get('set-cookie') };
}
const command = (id, name, version, overrides = {}, user = 'host') => request(`/api/games/${id}/event-engine`, {
  command: name, gymKey: 'Kanto:G4', expectedVersion: version, requestId: `${name}-${version}`, ...overrides
}, user);
test.before(async () => {
  process.env.RIVAL_SAGA_ENABLE_EVENT_ENGINE_QA = '1';
  // Trusted server-side fixtures, never accepted from a request body.
  test.mock.method(commands, 'random', () => 0);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve)); origin = `http://127.0.0.1:${server.address().port}`;
  for (const id of ['host','guest']) cookies[id] = (await request('/api/users/login', { loginId: id, password: 'password' }, '')).cookie.split(';')[0];
});
test.after(async () => {
  test.mock.restoreAll(); delete process.env.RIVAL_SAGA_ENABLE_EVENT_ENGINE_QA;
  await new Promise(resolve => server.close(resolve)); fs.rmSync(root, { recursive: true, force: true });
});
test('Event QA route requires host, explicit QA flag, Demo mode, valid timing/version and request identity', async () => {
  seed('auth');
  assert.equal((await command('auth','begin',1,{},'')).status, 401);
  assert.equal((await command('auth','begin',1,{},'guest')).status, 403);
  assert.equal((await command('auth','begin',0)).status, 409);
  assert.equal((await command('auth','begin',1,{requestId:''})).status, 400);
  delete process.env.RIVAL_SAGA_ENABLE_EVENT_ENGINE_QA;
  assert.equal((await command('auth','begin',1)).status, 409); process.env.RIVAL_SAGA_ENABLE_EVENT_ENGINE_QA = '1';
  const game = read('auth'); game.state.testingTools.freeMode = false; store.write(path.join(root,'games','auth.json'), game);
  assert.equal((await command('auth','begin',1)).status, 409);
  game.state.testingTools.freeMode = true; game.state.phaseState['Kanto:G4'].currentPhase = 'action'; store.write(path.join(root,'games','auth.json'), game);
  assert.equal((await command('auth','begin',1)).status, 409); assert.equal(read('auth').version, 1);
});
test('concurrent HTTP retry persists growth and evaluation once; forged RNG, pressure and eligibility are ignored', async () => {
  const original = seed('persist');
  const first = await Promise.all([command('persist','begin',1),command('persist','begin',1)]);
  assert.deepEqual(first.map(r => r.status), [200,200]); assert.equal(first.filter(r => r.body.duplicate).length,1);
  const begun = read('persist'); assert.equal(begun.gymEventEngine.evaluations.length,1);
  const done = await command('persist','evaluate',2, { random: 0.99999, pressures: {}, rules: { prevented: true }, eligibility: { 'ban-list': { status:'ineligible', reason:'forged' } } });
  assert.equal(done.status,200,JSON.stringify(done.body)); assert.equal(done.body.procedures.length,13);
  assert.ok(done.body.procedures.every(row => !['final-cut','roster-roulette'].includes(row.eventId)));
  assert.ok(done.body.procedures.every(p => p.status === 'scheduled')); assert.equal(done.body.state,undefined);
  assert.equal((await command('persist','evaluate',2)).body.duplicate,true);
  assert.equal((await command('persist','evaluate',3,{requestId:'new-evaluation'})).status,409);
  const saved = read('persist'); assert.equal(saved.version,3); assert.deepEqual(saved.state,original.state);
  const fresh = await request('/api/games/persist',undefined,'host','GET');
  assert.equal(fresh.status,200); assert.equal(JSON.stringify(fresh.body).includes('beforeEvaluation'),false);
  const hostView = await request('/api/games/persist/event-engine',undefined,'host','GET'); assert.deepEqual(hostView.body.procedures,done.body.procedures);
  assert.equal((await request('/api/games/persist/event-engine',undefined,'guest','GET')).status,403);
});
test('reloaded Event summaries expose timing and completion while keeping Purge battle records private', async () => {
  seed('summary');
  assert.equal((await command('summary','begin',1)).status,200);
  assert.equal((await command('summary','evaluate',2)).status,200);
  const game = read('summary');
  const purge = game.gymEventEngine.procedures.find(row => row.eventId === 'the-purge');
  Object.assign(purge, { status: 'completed', completedAt: 'after-payment',
    completedBattleSource: { pokemonIds: ['private-roster-instance'] } });
  store.write(path.join(root, 'games', 'summary.json'), game);
  const response = await request('/api/games/summary/event-engine', undefined, 'host', 'GET');
  assert.equal(response.status, 200);
  const summary = response.body.procedures.find(row => row.id === purge.id);
  assert.equal(summary.timing, purge.timing);
  assert.equal(summary.completedAt, purge.completedAt);
  assert.equal(summary.status, 'completed');
  assert.equal(Object.hasOwn(summary, 'completedBattleSource'), false);
  assert.deepEqual(read('summary').gymEventEngine.procedures.find(row => row.id === purge.id), purge);
});
test('snapshot forgery and pending phase escape fail; Series changes preserve Pressure and families', async () => {
  seed('series',9); assert.equal((await command('series','begin',1,{gymKey:'Kanto:G9'})).status,200);
  for (const mutate of [s=>{s.gymEventEngine={};},s=>{s.eventEngineReceipts=[];},s=>{s.phaseState['Kanto:G9'].currentPhase='action';},s=>{s.gym=1;}]) {
    const state=read('series').state; mutate(state);
    assert.equal((await request('/api/games/series/state',{state,expectedVersion:2},'host','PUT')).status,409);
  }
  assert.equal((await command('series','evaluate',2,{gymKey:'Kanto:G9'})).status,200);
  const old=read('series').gymEventEngine, state=read('series').state;
  state.series='Johto'; state.gym=1; state.phaseState['Johto:G1']={currentPhase:'start',flowState:'preGym'};
  const forged=await request('/api/games/series/state',{state,expectedVersion:3},'host','PUT'); assert.equal(forged.status,409);
  // Supply the existing accepted finalizer's completed-Season fixture rather
  // than bypassing its carryover/VR prerequisites with a client phase write.
  const ready=require('./series-transition-fixture')();
  ready.id='series'; ready.version=3; ready.gymEventEngine=old;
  ready.eventEngineReceipts=read('series').eventEngineReceipts;
  ready.state.testingTools={freeMode:true};
  old.procedures.forEach(row=>{row.status='completed';});
  store.write(path.join(root,'games','series.json'),ready);
  const moved=await request('/api/games/series/series-transition',{command:'finalize-series',nextSeries:'Johto',requestId:'series-finalize',expectedVersion:3});
  assert.equal(moved.status,200,JSON.stringify(moved.body));
  assert.deepEqual(read('series').gymEventEngine,old);
  const started=await command('series','begin',read('series').version,{gymKey:'Johto:G1',requestId:'new-series'}); assert.equal(started.status,200,JSON.stringify(started.body));
  const ledger=read('series').gymEventEngine;
  assert.deepEqual(ledger.evaluations[1].beforeGrowth,{pressures:old.pressures,families:old.families,streak:old.streak});
  assert.equal(ledger.evaluations[1].draws.some(r=>r.label.startsWith('initial:')),false);
});
test('host undo keeps draws/history, cancels queued procedures and replays identical outcomes after reload', async () => {
  seed('undo'); await command('undo','begin',1); await command('undo','evaluate',2);
  const before=read('undo').gymEventEngine;
  assert.equal((await command('undo','undo',3)).status,200);
  assert.equal(read('undo').gymEventEngine.evaluations[0].status,'undone');
  assert.equal((await command('undo','evaluate',2)).body.duplicate,true);
  assert.equal(read('undo').gymEventEngine.evaluations[0].status,'undone');
  assert.equal((await command('undo','evaluate',4)).status,200);
  const after=read('undo').gymEventEngine;
  assert.deepEqual(after.pressures,before.pressures); assert.deepEqual(after.procedures,before.procedures);
  assert.deepEqual(after.evaluations[0].draws,before.evaluations[0].draws);
  assert.equal((await command('undo','undo',3)).body.duplicate,true);
  assert.equal(read('undo').gymEventEngine.evaluations[0].status,'complete');
});
