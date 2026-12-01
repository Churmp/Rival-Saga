'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createHash } = require('node:crypto');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'saga-opening-'));
fs.mkdirSync(path.join(root, 'games'));
fs.writeFileSync(path.join(root, 'users.json'), JSON.stringify({ users: ['host', 'guest'].map(id => ({
  id, loginId: id, displayName: id, role: 'player', gameIds: [], passwordSalt: 'test',
  passwordHash: createHash('sha256').update('test:password').digest('hex')
})) }));
process.env.RIVAL_SAGA_DATA_DIR = root;
const { server } = require('../server');
const store = require('../game-record-store').createStore();
let origin;
const cookies = {};
const read = id => store.read(path.join(root, 'games', `${id}.json`));
function seed(id, modify = () => {}) {
  const game = { id, name: id, status: 'active', version: 1, activity: [], members: [{ userId: 'host', role: 'owner' }], state: {
    series: 'Kanto', gym: 1, currentPhase: 'start', phaseState: { 'Kanto:G1': { currentPhase: 'start', flowState: 'preGym' } },
    testingTools: { freeMode: true }, players: [{ id: 'p1', name: 'A', balance: 10, siteUserId: 'host', inventory: [] }, { id: 'p2', name: 'B', balance: -50, inventory: [] }],
    pokemonRecords: [], interactionEvents: [], log: [], transactions: [], moneyLedger: [], lingeringStatuses: []
  } };
  modify(game); store.write(path.join(root, 'games', `${id}.json`), game); return game;
}
async function request(route, body, user = 'host', method = 'POST') {
  const res = await fetch(origin + route, { method, headers: { 'content-type': 'application/json', ...(cookies[user] ? { cookie: cookies[user] } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, body: await res.json(), cookie: res.headers.get('set-cookie') };
}
const command = (id, name, version, overrides = {}, user = 'host') => request(`/api/games/${id}/gym-opening`, {
  command: name, requestId: `${name}-${version}`, expectedVersion: version, gymKey: 'Kanto:G1', ...overrides
}, user);
test.before(async () => {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve)); origin = `http://127.0.0.1:${server.address().port}`;
  for (const id of ['host', 'guest']) cookies[id] = (await request('/api/users/login', { loginId: id, password: 'password' }, '')).cookie.split(';')[0];
});
test.after(async () => { await new Promise(resolve => server.close(resolve)); fs.rmSync(root, { recursive: true, force: true }); });
const freshRead = id => require('../game-record-store').createStore().read(path.join(root, 'games', `${id}.json`));
test('Class window HTTP persists initial owner wheel, rejects impersonation and phase bypass, then counts Gym once',async()=>{
 const id='class-window';seed(id,g=>{g.state.players=g.state.players.slice(0,1);g.state.players[0].trainerClass='';});
 const start={command:'start',gymKey:'Kanto:G1',requestId:'start-class',expectedVersion:1};
 assert.equal((await request(`/api/games/${id}/class-window`,start,'guest')).status,403);
 let r=await request(`/api/games/${id}/class-window`,start);assert.equal(r.status,200,JSON.stringify(r.body));
 assert.equal((await request(`/api/games/${id}/class-window`,start)).status,200);
 let g=freshRead(id);const session=g.state.classAcquisitions[0];assert.equal(session.controllerPlayerId,'p1');
 const roll={command:'roll',playerId:'p1',sessionId:session.id,requestId:'roll',expectedVersion:g.version};
 assert.equal((await request(`/api/games/${id}/rebrand`,roll,'guest')).status,403);
 r=await request(`/api/games/${id}/rebrand`,roll);assert.equal(r.status,200,JSON.stringify(r.body));
 g=freshRead(id);g.state.classAcquisitions[0].rolls.at(-1).result='Sage';store.write(path.join(root,'games',id+'.json'),g);
 r=await request(`/api/games/${id}/rebrand`,{command:'lock',playerId:'p1',sessionId:session.id,requestId:'lock',expectedVersion:g.version});assert.equal(r.status,200,JSON.stringify(r.body));
 g=freshRead(id);
 const skip=structuredClone(g.state);skip.currentPhase='action';skip.phaseState['Kanto:G1'].currentPhase='action';
 assert.equal((await request(`/api/games/${id}/state`,{state:skip,expectedVersion:g.version},'host','PUT')).status,409);
 r=await request(`/api/games/${id}/class-window`,{command:'keep',playerId:'p1',gymKey:'Kanto:G1',requestId:'keep',expectedVersion:g.version});assert.equal(r.status,200,JSON.stringify(r.body));
 g=freshRead(id);assert.equal(g.state.classWindow.status,'complete');assert.equal(g.state.classStateByPlayerId.p1.classAge,0);
 const next=structuredClone(g.state);next.currentPhase='action';next.phase='action';next.phaseState['Kanto:G1']={currentPhase:'action',flowState:'action'};
 r=await request(`/api/games/${id}/state`,{state:next,expectedVersion:g.version},'host','PUT');assert.equal(r.status,200,JSON.stringify(r.body));
 assert.equal(freshRead(id).state.classStateByPlayerId.p1.classAge,1);
});
function seedF3(id) {
  return seed(id, g => {
    g.state.gym = 3; g.state.phaseState = { 'Kanto:G3': { currentPhase:'start',flowState:'preGym' } };
    g.state.gymResults = [{ key:'Kanto:G2',series:'Kanto',gym:2,finalizedAt:'2026-11-20',placements:[{playerId:'p2',rank:1},{playerId:'p1',rank:2}] }];
  });
}
const flowCommand = (id, command, extra = {}, user = 'host') => {
  const g = freshRead(id);
  return request(`/api/games/${id}/opening-flow`, { command, gymKey:`${g.state.series}:G${g.state.gym}`,expectedVersion:g.version,requestId:`${id}-${command}-${g.version}`, ...extra }, user);
};
async function flowStep(id, command, extra) {
  const r = await flowCommand(id,command,extra); assert.equal(r.status,200,JSON.stringify(r.body)); return r;
}

test('F3 combined prevented opening orders stages, persists exactly-once grants and preserves growth without resets', async () => {
  seedF3('f3-prevented');
  await flowStep('f3-prevented','start',{profile:'prevented'});
  assert.deepEqual(freshRead('f3-prevented').openingFlowLedger.order,['p2','p1']);
  for (const expected of ['gym-start','modifiers']) { await flowStep('f3-prevented','advance'); assert.equal(freshRead('f3-prevented').state.openingFlow.stage,expected); }
  const v = freshRead('f3-prevented').version;
  const retry = { expectedVersion:v,requestId:'grant-once' };
  const results = await Promise.all([flowCommand('f3-prevented','advance',retry),flowCommand('f3-prevented','advance',retry)]);
  assert.deepEqual(results.map(r=>r.status),[200,200]); assert.equal(results.filter(r=>r.body.duplicate).length,1);
  assert.ok(results.find(r=>!r.body.duplicate).body.stateUpdate);
  let g = freshRead('f3-prevented');
  assert.deepEqual(g.state.players.map(p=>p.balance),[3010,2950]); assert.equal(g.state.moneyLedger.length,2);
  assert.equal(g.openingFlowLedger.generation.instances.length,5);
  assert.equal(g.openingFlowLedger.generation.context.eventRules.prevented,true);
  await flowStep('f3-prevented','advance'); g = freshRead('f3-prevented');
  const ledger = g.gymEventEngine, evaluation = ledger.evaluations[0];
  assert.ok(evaluation.checks.every(c=>c.prevented && !c.fired && c.roll===null));
  assert.deepEqual(ledger.pressures,evaluation.beforeEvaluation.pressures);
  assert.deepEqual(ledger.families,evaluation.beforeEvaluation.families);
  assert.equal(ledger.procedures.length,0);
  assert.ok(evaluation.draws.some(d=>d.label.startsWith('growth:')));
  const delivered = await request('/api/games/f3-prevented',undefined,'host','GET');
  assert.equal(JSON.stringify(delivered.body).includes('openingFlowLedger'),false);
  await flowStep('f3-prevented','advance');
  assert.equal((await flowCommand('f3-prevented','pass',{playerId:'p1'})).status,409);
  assert.equal((await flowCommand('f3-prevented','pass',{playerId:'p2'},'guest')).status,403);
  await flowStep('f3-prevented','pass',{playerId:'p2'});
  await flowStep('f3-prevented','pass',{playerId:'p1'});
  g = freshRead('f3-prevented'); assert.equal(g.state.currentPhase,'action'); assert.equal(g.state.openingFlow.stage,'complete');
  assert.equal(g.gymEventEngine.evaluations.length,1); assert.equal(g.state.moneyLedger.length,2);
  assert.equal((await flowCommand('f3-prevented','advance',retry)).body.duplicate,true);
});

test('F3 rejects authorization, phase escape, forged history, premature declarations and standalone source undo', async () => {
  seedF3('f3-guards');
  assert.equal((await flowCommand('f3-guards','start',{profile:'prevented'},'guest')).status,403);
  await flowStep('f3-guards','start',{profile:'prevented'});
  for (const mutate of [s=>{s.openingFlow.stage='complete';},s=>{s.log=[];},s=>{s.currentPhase='action';},s=>{s.phaseState['Kanto:G3'].currentPhase='action';}]) {
    const g=freshRead('f3-guards'), state=structuredClone(g.state); mutate(state);
    assert.equal((await request('/api/games/f3-guards/state',{state,expectedVersion:g.version},'host','PUT')).status,409);
  }
  assert.equal((await request('/api/games/f3-guards/provisional-declarations',{declaringPlayerId:'p1',effectContractId:'payday',inventoryRecordId:'fake',expectedVersion:2})).status,409);
  assert.equal((await request('/api/games/f3-guards/action-destination-commits',{playerId:'p1',locationId:'routes',serviceId:'visit',requestId:'early-action',expectedVersion:2})).status,409);
  assert.equal((await request('/api/games/f3-guards/gym-opening',{command:'undo',expectedVersion:2,requestId:'undo',gymKey:'Kanto:G3'})).status,409);
  assert.equal((await request('/api/games/f3-guards/event-engine',{command:'undo',expectedVersion:2,requestId:'undo',gymKey:'Kanto:G3'})).status,409);
  const g=freshRead('f3-guards');
  assert.equal((await request('/api/games/f3-guards/state',{state:g.state,expectedVersion:g.version},'host','PUT')).status,200);
});

test('F3 forecasts apply before evaluation and unresolved opening procedures cannot be skipped', async t => {
  t.mock.method(require('../event-engine-commands'),'random',()=>0);
  seedF3('f3-triggered'); await flowStep('f3-triggered','start',{profile:'forecasts'});
  for(let i=0;i<4;i++) await flowStep('f3-triggered','advance');
  const g=freshRead('f3-triggered'), flow=g.openingFlowLedger, evaluation=g.gymEventEngine.evaluations[0];
  const forecast=flow.generation.instances.find(i=>i.modifierId==='event-forecast').parameters.eventId;
  const family=flow.generation.instances.find(i=>i.modifierId==='family-forecast').parameters.family;
  assert.equal(evaluation.rules.eventMultipliers[forecast],1.75);
  assert.equal(evaluation.rules.familyMultipliers[family],1.35*1.2);
  assert.ok(g.gymEventEngine.procedures.some(p=>p.timing==='gym-opening'));
  const denied=await flowCommand('f3-triggered','advance'); assert.equal(denied.status,409); assert.match(denied.body.error,/cannot be skipped/);
  assert.equal(freshRead('f3-triggered').version,g.version);
});

test('F3 resumes required choices, defers later procedures, retains prior source history and limits Control timing', async () => {
  const api=require('../opening-flow-commands'), timing=require('../provisional-declaration-runtime');
  seedF3('f3-choices'); await flowStep('f3-choices','start',{profile:'prevented'});
  const initial=freshRead('f3-choices');
  for(const mutate of [g=>g.state.interactionEvents.push({id:'pending',status:'resolving'}),g=>g.state.classAcquisitions=[{status:'pending'}],g=>g.postRollWindows=[{status:'decision'}]]) {
    const g=structuredClone(initial); mutate(g);
    assert.equal(api.execute(g,'host',{command:'advance',gymKey:'Kanto:G3',expectedVersion:g.version,requestId:'blocked'},{now:'2026-11-20'}).ok,false);
  }
  for(let i=0;i<4;i++) await flowStep('f3-choices','advance');
  let g=freshRead('f3-choices');
  const pending=structuredClone(g); pending.openingFlowLedger.generation.instances[0].status='pending';
  assert.match(api.pendingReason(pending,'setup'),/Modifier choices/);
  g.gymEventEngine.procedures.push({id:'later',series:'Kanto',gym:3,timing:'post-payout',status:'scheduled'});
  assert.equal(api.pendingReason(g,'setup'),'');
  assert.equal(timing.ordinaryControlTimingStatus(g.state).open,false);
  await flowStep('f3-choices','advance'); g=freshRead('f3-choices');
  assert.equal(timing.ordinaryControlTimingStatus(g.state).open,true);
  assert.equal(timing.controlTimingStatus(g.state).open,false,'Action destination reservation stays closed');
  const wrongSeat=await request('/api/games/f3-choices/provisional-declarations',{declaringPlayerId:'p1',effectContractId:'substitute',inventoryRecordId:'fake',expectedVersion:g.version});
  assert.equal(wrongSeat.status,409); assert.match(wrongSeat.body.error,/pre-Gym/);
  await flowStep('f3-choices','pass',{playerId:'p2'}); await flowStep('f3-choices','pass',{playerId:'p1'});
  g=freshRead('f3-choices'); const prior=structuredClone(g.openingFlowLedger);
  g.state.gym=4;g.state.currentPhase='start';g.state.phaseState['Kanto:G4']={currentPhase:'start',flowState:'preGym'};
  g.state.gymResults.push({series:'Kanto',gym:3,finalizedAt:'2026-11-20',placements:[{playerId:'p1',rank:1},{playerId:'p2',rank:2}]});
  const resumed=api.execute(g,'host',{command:'start',profile:'prevented',gymKey:'Kanto:G4',expectedVersion:g.version,requestId:'next-gym'},{now:'2026-11-20'});
  assert.equal(resumed.ok,true,resumed.reason);
  assert.deepEqual(resumed.game.openingFlowLedger.archives[0].generation,prior.generation);
  assert.deepEqual(resumed.game.openingFlowLedger.archives[0].draws,prior.draws);
  assert.deepEqual(resumed.game.openingFlowLedger.history.slice(0,-1),prior.history);
});

test('opening authorizes host only, gates Demo/timing and rejects malformed or stale commands', async () => {
  seed('auth');
  assert.equal((await command('auth', 'stage', 1, {}, '')).status, 401);
  assert.equal((await command('auth', 'stage', 1, {}, 'guest')).status, 403);
  assert.equal((await command('auth', 'stage', 0)).status, 409);
  assert.equal((await command('auth', 'stage', 1, { requestId: '' })).status, 400);
  seed('live', g => { g.state.testingTools.freeMode = false; });
  assert.equal((await command('live', 'stage', 1)).status, 409);
  seed('phase', g => { g.state.phaseState['Kanto:G1'].currentPhase = 'action'; });
  assert.equal((await command('phase', 'stage', 1)).status, 409);
  assert.equal(read('auth').version, 1);
});
test('new rooms accept initial snapshots, reject fabricated opening records and invalid monetary inputs', async () => {
  const api = require('../gym-opening-commands');
  assert.equal(api.snapshotConflict({ state: null }, { players: [] }), '');
  assert.match(api.snapshotConflict({ state: null }, { gymOpening: { status: 'resolved' } }), /server-owned/);
  seed('invalid', g => { g.state.players[0].balance = '3000'; });
  assert.equal((await command('invalid', 'stage', 1)).status, 409);
  seed('overflow', g => { g.state.players[0].balance = Number.MAX_SAFE_INTEGER; });
  assert.equal((await command('overflow', 'stage', 1)).status, 200);
  assert.equal((await command('overflow', 'resolve', 2)).status, 409);
  assert.equal(read('overflow').state.players[0].balance, Number.MAX_SAFE_INTEGER);
});
test('concurrent retry, compact delivery, restart read, append-only undo and re-resolution award exactly once', async () => {
  seed('flow');
  const staged = await command('flow', 'stage', 1); assert.equal(staged.status, 200, JSON.stringify(staged.body));
  assert.ok(staged.body.stateUpdate); assert.equal(staged.body.state, undefined);
  const results = await Promise.all([command('flow', 'resolve', 2), command('flow', 'resolve', 2)]);
  assert.deepEqual(results.map(r => r.status), [200, 200]); assert.equal(results.filter(r => r.body.duplicate).length, 1);
  let game = read('flow'); assert.deepEqual(game.state.players.map(p => p.balance), [3010, 2950]);
  assert.equal(game.gymOpeningLedger.instances.length, 1); assert.equal(game.state.moneyLedger.length, 2);
  const fresh = await request('/api/games/flow', undefined, 'host', 'GET');
  assert.equal(fresh.status, 200); assert.ok(!JSON.stringify(fresh.body).includes('dependencyStamp'));
  assert.equal((await command('flow', 'stage', 3, { requestId: 'another-stage' })).status, 409);
  const undone = await command('flow', 'undo', 3); assert.equal(undone.status, 200, JSON.stringify(undone.body));
  assert.deepEqual(read('flow').state.players.map(p => p.balance), [10, -50]);
  assert.equal((await command('flow', 'resolve', 2)).body.duplicate, true);
  assert.deepEqual(read('flow').state.players.map(p => p.balance), [10, -50]);
  assert.equal((await command('flow', 'resolve', 4)).status, 200);
  game = read('flow'); assert.deepEqual(game.state.players.map(p => p.balance), [3010, 2950]);
  assert.equal(game.state.log.length, 4); assert.equal(game.state.moneyLedger.length, 6);
  assert.equal((await command('flow', 'undo', 3)).body.duplicate, true);
  assert.deepEqual(read('flow').state.players.map(p => p.balance), [3010, 2950]);
});
test('pending opening rejects snapshot erasure, phase escape and destination commit; history survives ordinary saves', async () => {
  seed('guard'); await command('guard', 'stage', 1);
  const base = read('guard');
  for (const mutate of [s => { delete s.gymOpening; }, s => { s.currentPhase = 'action'; }, s => { s.phaseState['Kanto:G1'].currentPhase = 'action'; }, s => { s.gym = 2; }, s => { s.log = []; }]) {
    const state = structuredClone(base.state); mutate(state);
    const result = await request('/api/games/guard/state', { state, expectedVersion: 2 }, 'host', 'PUT');
    assert.equal(result.status, 409, JSON.stringify(result.body));
  }
  assert.equal((await request('/api/games/guard/action-destination-commits', { playerId: 'p1', locationId: 'routes', serviceId: 'visit', requestId: 'action', expectedVersion: 2 })).status, 409);
  assert.equal((await command('guard', 'resolve', 2)).status, 200);
  const state = read('guard').state; state.players[0].balance -= 1;
  assert.equal((await request('/api/games/guard/state', { state, expectedVersion: 3 }, 'host', 'PUT')).status, 200);
  const blocked = await command('guard', 'undo', 4); assert.equal(blocked.status, 409); assert.match(blocked.body.error, /depends/);
});
