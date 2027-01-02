const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const http = require('node:http');
const zlib = require('node:zlib');
const { performance } = require('node:perf_hooks');
const { startTemporaryServer, stopTemporaryServer } = require('./token-controller-test-fixture');

function request(base, route, headers = {}, method = 'GET') {
  return new Promise((resolve, reject) => {
    const req = http.request(`${base}${route}`, { headers, method }, res => {
      const chunks = [];
      res.on('data', chunk => chunks.push(chunk));
      res.on('error', reject);
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
    });
    req.on('error', reject);
    req.end();
  });
}

test('startup groups preserve every script and stylesheet in order with private, reusable URLs', async t => {
  const server = await startTemporaryServer('startup');
  t.after(() => stopTemporaryServer(server));
  const root = path.join(__dirname, '..');
  const shell = await request(server.baseUrl, '/');
  assert.equal(shell.status, 200);
  assert.equal(shell.headers['cache-control'], 'no-cache');
  const cached = await request(server.baseUrl, '/games', { 'if-none-match': shell.headers.etag });
  assert.equal(cached.status, 304);
  const urls = html => [...html.matchAll(/<(?:script defer src|link rel="stylesheet" href)="([^"]+)"/g)].map(m => m[1]);
  const original = urls(fs.readFileSync(path.join(root, 'index.html'), 'utf8'));
  const delivered = urls(shell.body.toString());
  t.diagnostic(`${original.length} startup assets -> ${delivered.length}`);
  assert.ok(delivered.length < original.length / 3);
  let i = 0;
  for (const url of delivered) {
    if (url === original[i]) { i++; continue; }
    assert.match(url, /\/saga-[a-f0-9]{64}\.(js|css)$/);
    const js = url.endsWith('.js');
    const response = await request(server.baseUrl, url, { 'accept-encoding': 'br' });
    assert.equal(response.status, 200);
    assert.equal(response.headers['cache-control'], 'private, max-age=31536000, immutable');
    assert.equal(response.headers.vary, 'Accept-Encoding');
    const text = zlib.brotliDecompressSync(response.body).toString();
    const parts = [];
    const separator = js ? '\n;\n' : '\n';
    let length = 0;
    while (length < text.length) {
      const name = new URL(original[i++], server.baseUrl).pathname;
      assert.equal(path.extname(name), path.extname(url));
      if (!js) assert.equal(path.dirname(name), path.dirname(url));
      const source = fs.readFileSync(path.join(root, name), 'utf8');
      length += source.length + (parts.length ? separator.length : 0);
      parts.push(source);
    }
    assert.ok(text === parts.join(separator), url);
    if (js) new (require('node:vm').Script)(text);
  }
  assert.equal(i, original.length);
});

test('local startup revisions invalidate only changed groups and finish in-flight loads', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'saga-shell-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.writeFileSync(path.join(root, 'index.html'), '<head><script defer src="a.js"></script><script defer src="b.js"></script></head>');
  fs.writeFileSync(path.join(root, 'a.js'), 'window.first = 1');
  fs.writeFileSync(path.join(root, 'b.js'), '// strict boundary\n"use strict"; window.second = 2');
  const startup = require('../startup-assets').createStartupAssets(root, new Set(['/a.js', '/b.js']));
  const httpServer = http.createServer((req, res) => {
    if (startup.serve(req, res, req.url)) return;
    if (req.url === '/index.html') return res.end(fs.readFileSync(path.join(root, 'index.html')));
    res.writeHead(404);
    res.end();
  });
  await new Promise(resolve => httpServer.listen(0, '127.0.0.1', resolve));
  t.after(() => httpServer.close());
  const base = 'http://127.0.0.1:' + httpServer.address().port;
  const first = await request(base, '/index.html');
  const [a, b] = first.body.toString().match(/\/saga-\w+\.js/g);
  assert.ok(a && b);
  fs.writeFileSync(path.join(root, 'a.js'), 'window.first = 100');
  const second = await request(base, '/index.html', { 'if-none-match': first.headers.etag });
  assert.equal(second.status, 200);
  const [next, same] = second.body.toString().match(/\/saga-\w+\.js/g);
  assert.notEqual(next, a);
  assert.equal(b, same);
  assert.equal((await request(base, a)).body.toString(), 'window.first = 1');
  const response = await request(base, next, { 'accept-encoding': 'gzip' });
  assert.equal(zlib.gunzipSync(response.body).toString(), 'window.first = 100');
  assert.equal((await request(base, next, {}, 'HEAD')).body.length, 0);
  assert.equal((await request(base, next, { 'if-none-match': response.headers.etag })).status, 304);
  // A partial local edit must fall back to the original shell, without losing
  // files requested by clients that already received the grouped version.
  fs.unlinkSync(path.join(root, 'a.js'));
  assert.equal((await request(base, '/index.html')).body.toString(), fs.readFileSync(path.join(root, 'index.html'), 'utf8'));
  assert.equal((await request(base, next)).body.toString(), 'window.first = 100');
  fs.writeFileSync(path.join(root, 'a.js'), 'console.log(document.currentScript.src)');
  const restored = await request(base, '/index.html');
  assert.equal(restored.status, 200);
  assert.match(restored.body.toString(), /src="a\.js"/);
  assert.ok(restored.body.toString().includes(b));
});

test('startup grouping respects the static allowlist and leaves relative CSS imports alone', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'saga-shell-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const html = '<head><script defer src="server.js"></script><link rel="stylesheet" href="theme.css"></head>';
  fs.writeFileSync(path.join(root, 'index.html'), html);
  fs.writeFileSync(path.join(root, 'server.js'), 'private');
  fs.writeFileSync(path.join(root, 'theme.css'), '@import "other.css";');
  const startup = require('../startup-assets').createStartupAssets(root, new Set(['/theme.css']), true);
  assert.ok(startup.prepare());
  const body = await new Promise(resolve => {
    assert.ok(startup.serve({ headers: {} }, { writeHead() {}, end: resolve }, '/index.html'));
  });
  assert.equal(body.toString(), html);
});

test('five clients receive identical complete compressed build data, with revalidation and HEAD', async t => {
  const server = await startTemporaryServer('static-delivery');
  t.after(() => stopTemporaryServer(server));
  const route = '/pokemon-build-data.js';
  const input = fs.readFileSync(path.join(__dirname, '..', route));
  const headers = { 'accept-encoding': 'br' };
  let first;
  for (const label of ['cold', 'warm']) {
    const start = performance.now();
    const responses = await Promise.all(Array.from({ length: 5 }, (_, i) => request(server.baseUrl, `${route}?v=${i}`, headers)));
    t.diagnostic(`${label} five-client batch: ${(performance.now() - start).toFixed(1)} ms; ${responses[0].body.length} compressed bytes`);
    first = responses[0];
    for (const response of responses) {
      assert.equal(response.status, 200);
      assert.equal(response.headers['content-encoding'], 'br');
      assert.equal(response.headers['cache-control'], 'no-cache');
      assert.equal(response.headers.vary, 'Accept-Encoding');
      assert.deepEqual(response.body, first.body);
    }
    assert.deepEqual(zlib.brotliDecompressSync(first.body), input);
  }
  const unchanged = await request(server.baseUrl, route, { ...headers, 'if-none-match': first.headers.etag });
  assert.equal(unchanged.status, 304);
  assert.equal(unchanged.body.length, 0);
  const head = await request(server.baseUrl, route, headers, 'HEAD');
  assert.equal(head.status, 200);
  assert.equal(head.body.length, 0);
  assert.equal(head.headers.etag, first.headers.etag);
  const gzip = await request(server.baseUrl, '/styles.css', { 'accept-encoding': 'gzip' });
  assert.equal(gzip.headers['content-encoding'], 'gzip');
  assert.deepEqual(zlib.gunzipSync(gzip.body), fs.readFileSync(path.join(__dirname, '..', 'styles.css')));
  const raw = await request(server.baseUrl, '/styles.css');
  assert.equal(raw.headers['content-encoding'], undefined);
  assert.deepEqual(raw.body, zlib.gunzipSync(gzip.body));
  if (process.env.STATIC_BASELINE_ONLY) return;
  assert.equal(Number(first.headers['content-length']), first.body.length);
  const disabled = await request(server.baseUrl, '/styles.css', { 'accept-encoding': 'br;q=0, gzip;q=0' });
  assert.equal(disabled.headers['content-encoding'], undefined);
  assert.deepEqual(disabled.body, raw.body);
});

test('compressed cache shares in-flight work, invalidates revisions, and evicts old entries', async t => {
  if (process.env.STATIC_BASELINE_ONLY) return t.skip('candidate cache not present on baseline');
  const { createStaticAssetCache } = require('../static-asset-cache');
  const cache = createStaticAssetCache({ maxEntries: 1 });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rival-static-cache-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'first.js');
  fs.writeFileSync(file, 'first revision');
  const stat = fs.statSync(file);
  const first = cache.get(file, stat, 'br');
  assert.equal(cache.get(file, stat, 'br'), first);
  const old = await first;
  assert.equal(await cache.get(file, stat, 'br'), old);
  fs.writeFileSync(file, 'second revision, changed length');
  const fresh = await cache.get(file, fs.statSync(file), 'br');
  assert.equal(zlib.brotliDecompressSync(fresh).toString(), 'second revision, changed length');
  await assert.rejects(cache.get(file, stat, 'gzip'), { code: 'STATIC_CHANGED' });
  const other = path.join(dir, 'second.js');
  fs.writeFileSync(other, 'other');
  await cache.get(other, fs.statSync(other), 'br');
  const regenerated = await cache.get(file, fs.statSync(file), 'br');
  assert.notEqual(regenerated, fresh);
  assert.deepEqual(regenerated, fresh);
});
