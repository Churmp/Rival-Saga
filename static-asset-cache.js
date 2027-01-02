const fs = require('node:fs/promises');
const zlib = require('node:zlib');
const { promisify } = require('node:util');

const compressBrotli = promisify(zlib.brotliCompress);
const compressGzip = promisify(zlib.gzip);
const revision = stat => `${stat.size}:${stat.mtimeMs}:${stat.ctimeMs}:${stat.ino}`;

function compressStatic(input, encoding) {
  return encoding === 'br'
    ? compressBrotli(input, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 4 } })
    : compressGzip(input, { level: zlib.constants.Z_BEST_SPEED });
}

// Only the caller's explicitly selected static files use this bounded cache.
function createStaticAssetCache({ maxBytes = 16 * 1024 * 1024, maxEntries = 6 } = {}) {
  const cached = new Map();
  const pending = new Map();
  let bytes = 0;
  function remove(key) {
    bytes -= cached.get(key).length;
    cached.delete(key);
  }
  function get(file, stat, encoding) {
    const version = revision(stat);
    const key = `${file}\0${encoding}\0${version}`;
    if (cached.has(key)) {
      const value = cached.get(key);
      cached.delete(key);
      cached.set(key, value);
      return Promise.resolve(value);
    }
    if (pending.has(key)) return pending.get(key);
    const work = (async () => {
      const input = await fs.readFile(file);
      const buffer = await compressStatic(input, encoding);
      if (input.length !== stat.size || revision(await fs.stat(file)) !== version) {
        throw Object.assign(new Error('Static file changed during compression'), { code: 'STATIC_CHANGED' });
      }
      if (buffer.length <= maxBytes && maxEntries > 0) {
        for (const oldKey of cached.keys()) {
          if (oldKey.startsWith(`${file}\0${encoding}\0`) && oldKey !== key) remove(oldKey);
        }
        while (cached.size && (cached.size >= maxEntries || bytes + buffer.length > maxBytes)) {
          remove(cached.keys().next().value);
        }
        cached.set(key, buffer);
        bytes += buffer.length;
      }
      return buffer;
    })().finally(() => pending.delete(key));
    pending.set(key, work);
    return work;
  }
  return { get };
}

function selectStaticEncoding(header) {
  const encodings = new Map(String(header || '').toLowerCase().split(',').map(token => {
    const [name, ...params] = token.trim().split(';');
    const quality = params.map(param => param.trim()).find(param => param.startsWith('q='));
    return [name.trim(), quality === undefined ? 1 : Number(quality.slice(2))];
  }));
  const quality = name => encodings.get(name) ?? encodings.get('*') ?? 0;
  const br = quality('br');
  const gzip = quality('gzip');
  return br > 0 && br >= gzip ? 'br' : gzip > 0 ? 'gzip' : null;
}

module.exports = { createStaticAssetCache, selectStaticEncoding, compressStatic, revision };
