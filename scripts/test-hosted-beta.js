'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const test = require('node:test');
const { configure } = require('../hosted-beta');

const password = 'fixture-only-not-a-real-secret-123';
const origin = 'https://beta.example.test';
const authorization = 'Basic ' + Buffer.from('rival-saga:' + password).toString('base64');
const config = directory => ({ RIVAL_SAGA_HOSTED_BETA: '1', RIVAL_SAGA_PUBLIC_ORIGIN: origin,
  RIVAL_SAGA_BETA_PASSWORD: password, RIVAL_SAGA_DATA_DIR: directory });

test('Hosted beta fails closed on missing secret, domain or Railway volume', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'saga-hosted-config-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  assert.equal(configure({}), null);
  for (const overlay of [{ RIVAL_SAGA_BETA_PASSWORD: '' }, { RIVAL_SAGA_PUBLIC_ORIGIN: 'http://beta.example.test' },
    { RIVAL_SAGA_DATA_DIR: path.join(dir, 'missing') }, { RAILWAY_ENVIRONMENT_ID: 'test' },
    { RAILWAY_ENVIRONMENT_ID: 'test', RAILWAY_VOLUME_MOUNT_PATH: path.join(dir, 'other') }]) {
    assert.throws(() => configure({ ...config(dir), ...overlay }));
  }
  const gate = configure({ ...config(dir), RAILWAY_ENVIRONMENT_ID: 'test', RAILWAY_VOLUME_MOUNT_PATH: dir });
  const request = (method, pathname, headers = {}) => gate.allow({ method, headers }, new URL(pathname, origin), 60001);
  assert.equal(request('GET', '/api/health').ok, true);
  assert.equal(request('GET', '/').status, 401);
  assert.equal(request('POST', '/api/users', { authorization, origin: 'https://other.example' }).status, 403);
  assert.equal(request('GET', '/', { authorization }).ok, true);
  for (let i = 0; i < 60; i++) assert.equal(request('POST', '/api/users/login', { authorization, origin }).ok, true);
  assert.equal(request('POST', '/api/users/login', { authorization, origin }).status, 429);
});

test('Hosted beta proxy sessions, private gate, room authority and restart persistence', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'saga-hosted-http-'));
  let child, base;
  async function stop() {
    if (!child || child.exitCode !== null) return;
    const exited = new Promise(resolve => child.once('exit', resolve));
    child.kill(); await exited;
  }
  t.after(async () => { await stop(); fs.rmSync(dir, { recursive: true, force: true }); });
  async function start() {
    child = spawn(process.execPath, ['server.js'], { cwd: path.join(__dirname, '..'),
      env: { ...process.env, ...config(dir), PORT: '0' }, stdio: ['ignore', 'pipe', 'pipe'] });
    let output = '';
    base = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(Error('Server did not start: ' + output)), 15000);
      child.stderr.on('data', chunk => { output += chunk; });
      child.stdout.on('data', chunk => {
        output += chunk;
        const match = output.match(/http:\/\/127\.0\.0\.1:(\d+)/);
        if (match) { clearTimeout(timer); resolve(match[0]); }
      });
      child.once('exit', code => { clearTimeout(timer); reject(Error(`Server exited ${code}: ${output}`)); });
      child.once('error', reject);
    });
  }
  const request = (resource, options = {}) => fetch(base + resource, { ...options,
    headers: { authorization, origin, ...(options.body ? { 'content-type': 'application/json' } : {}), ...options.headers } });
  await start();
  assert.equal((await fetch(base + '/api/health')).status, 200);
  assert.equal((await fetch(base + '/')).status, 401);
  assert.equal((await fetch(base + '/app.js')).status, 401);
  const index = await request('/');
  assert.equal(index.status, 200);
  const bundle = (await index.text()).match(/src="(\/saga-[a-f0-9]{64}\.js)"/)?.[1];
  assert.ok(bundle);
  assert.equal((await fetch(base + bundle)).status, 401);
  assert.equal((await request(bundle)).status, 200);
  assert.equal((await request('/api/games')).status, 401);
  const body = JSON.stringify({ loginId: 'host', displayName: 'Host', password: 'fixture-password', createOnly: true });
  assert.equal((await request('/api/users', { method: 'POST', body, headers: { origin: 'https://other.example' } })).status, 403);
  const signup = await request('/api/users', { method: 'POST', body });
  assert.equal(signup.status, 201);
  const setCookie = signup.headers.get('set-cookie');
  assert.match(setCookie, /; Secure/);
  assert.match(setCookie, /; HttpOnly/);
  const cookie = setCookie.split(';')[0];
  const headers = { cookie };
  const collection = async () => (await request('/api/trainer-coins', { headers })).json();
  const catalog = require('../trainer-coin-catalog');
  const before = await collection();
  const originals = [...catalog.famousCoins, ...catalog.classCoins];
  assert.deepEqual(before.coins.map(c => c.id), originals.map(c => c.id));
  assert.ok(before.coins.every(c => c.target === 0));
  const equip = coinId => request('/api/trainer-coins/equipped', { method: 'PUT', headers, body: JSON.stringify({ coinId }) });
  assert.equal((await equip('unknown-portrait')).status, 400);
  const chosen = catalog.classCoins.find(c => c.target > 0);
  for (const coin of [catalog.famousCoins.find(c => c.target > 0), chosen]) {
    const result = await equip(coin.id);
    assert.equal(result.status, 200);
    assert.equal((await result.json()).imagePath, coin.imagePath);
  }
  const created = await request('/api/games', { method: 'POST', headers, body: JSON.stringify({ id: 'beta-test', name: 'Beta test' }) });
  assert.equal(created.status, 201);
  assert.equal((await request('/api/games/beta-test')).status, 401);
  assert.equal((await request('/api/games/beta-test/test-members', { method: 'POST', headers, body: '{}' })).status, 403);
  assert.equal((await request('/api/games/beta-test/development-reset', { method: 'POST', headers, body: '{}' })).status, 403);
  const backup = await request('/api/game-archives/beta-test', { headers });
  assert.equal(backup.status, 200);
  const archive = Buffer.from(await backup.arrayBuffer());
  assert.equal((await request('/campaign-archive.key')).status, 404);
  await stop(); await start();
  const restore = await request('/api/game-archives', {
    method: 'POST', headers: { ...headers, 'content-type': 'application/octet-stream' }, body: archive
  });
  assert.equal(restore.status, 201);
  const copy = await restore.json();
  const restored = await request('/api/games/' + copy.id, { headers });
  assert.equal((await restored.json()).game.name, 'Beta test (Restored)');
  const after = await collection();
  assert.equal(after.equippedId, chosen.id);
  assert.deepEqual(after.progress, before.progress);
  const session = await request('/api/users/session', { headers });
  assert.equal((await session.json()).user.id, 'host');
  const loaded = await request('/api/games/beta-test', { headers });
  assert.equal(loaded.status, 200);
  assert.equal((await loaded.json()).game.id, 'beta-test');
});
