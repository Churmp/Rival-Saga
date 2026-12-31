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
