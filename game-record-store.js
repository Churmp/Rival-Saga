'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { createHash, randomUUID } = require('node:crypto');
const { isDeepStrictEqual: equal } = require('node:util');
const codec = require('./game-storage-codec');
const trainerClasses = require('./trainer-class-migration');
const zlib = require('node:zlib');
const FORMAT = 'rival-saga-segmented-v1';

function publishFile(tmp, target) {
  // Windows readers can briefly deny replacement. Retry only the rename of
  // the already flushed bytes, keeping the old save intact until publication.
  for (let delay = 5; ; delay *= 2) {
    try { return fs.renameSync(tmp, target); }
    catch (error) {
      if (process.platform !== 'win32' || delay > 80 ||
          !['EPERM', 'EBUSY', 'EACCES'].includes(error.code)) throw error;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, delay);
    }
  }
}

function createStore({ threshold = 8 * 1024 * 1024, fault = () => {} } = {}) {
  // Bounded to the most recently accessed game; decoded cache values never
  // escape to command handlers. Every read reconstructs independent objects.
  let cachedFile = '', chunks = new Map(), stringIds = new Map(), validatedText = '';
  const deferred = new WeakMap();
  function select(file) {
    if (cachedFile !== file) { cachedFile = file; chunks = new Map(); stringIds = new Map(); validatedText = ''; }
  }
  function partPath(file, hash) {
    if (!/^[a-f0-9]{64}$/.test(hash)) throw Error('Invalid game chunk reference');
    return path.join(file + '.parts', hash + '.chunk');
  }
  function chunk(file, hash) {
    select(file);
    if (!chunks.has(hash)) {
      const bytes = fs.readFileSync(partPath(file, hash));
      const text = (bytes[0] === 0x1f && bytes[1] === 0x8b ? zlib.gunzipSync(bytes) : bytes).toString('utf8');
      if (createHash('sha256').update(text).digest('hex') !== hash) throw Error('Game chunk integrity check failed');
      chunks.set(hash, { text });
    }
    return chunks.get(hash);
  }
  function decode(file, descriptor, context = null) {
    if (descriptor.kind === 'ref') return parseChunk(file, descriptor.hash);
    if (descriptor.kind === 'inline') return descriptor.value;
    if (context && ['array', 'object'].includes(descriptor.kind)) {
      const result = descriptor.kind === 'array' ? new Array(descriptor.entries.length) : {};
      const entries = descriptor.kind === 'array' ? descriptor.entries.map((entry, i) => [String(i), entry]) : descriptor.entries;
      for (const [key, entry] of entries) {
        const assign = (target, value) => Object.defineProperty(target, key, { value, enumerable: true, configurable: true, writable: true });
        const get = function() { select(file); const value = decode(file, entry, context); assign(this, value); return value; };
        deferred.set(get, { context, descriptor: entry });
        Object.defineProperty(result, key, { enumerable: true, configurable: true, get,
          set(value) { assign(this, value); } });
      }
      return result;
    }
    if (descriptor.kind === 'array') return descriptor.entries.map(entry => decode(file, entry));
    if (descriptor.kind === 'object') return Object.fromEntries(descriptor.entries.map(([key, entry]) => [key, decode(file, entry)]));
    throw Error('Invalid game manifest');
  }
  function parseChunk(file, hash) {
    const source = chunk(file, hash);
    source.document ||= JSON.parse(source.text);
    const decoded = codec.decode(source.document, { decodeString: reference => {
      if (!reference || reference.kind !== 'string') throw Error('Invalid external string reference');
      const cached = chunk(file, reference.hash);
      if (!Object.hasOwn(cached, 'string')) {
        cached.string = JSON.parse(cached.text);
        if (typeof cached.string !== 'string') throw Error('Invalid external string');
        stringIds.set(cached.string, reference.hash);
      }
      return cached.string;
    } });
    source.containsLegacyClass ??= source.text.includes(trainerClasses.previousName);
    return source.containsLegacyClass ? trainerClasses.migrate(decoded) : decoded;
  }
  function read(file, { lazy = false } = {}) {
    select(file);
    const text = fs.readFileSync(file, 'utf8'), manifest = JSON.parse(text);
    if (manifest.storageFormat !== FORMAT) {
      const decoded = codec.decode(manifest);
      return text.includes(trainerClasses.previousName) ? trainerClasses.migrate(decoded) : decoded;
    }
    if (lazy && validatedText !== text) {
      // Check the complete referenced graph once, without rebuilding historical
      // objects. Deferred history must not hide missing or corrupt storage.
      function verify(entry) {
        if (entry.kind === 'object') { for (const [, child] of entry.entries) verify(child); }
        else if (entry.kind === 'array') { for (const child of entry.entries) verify(child); }
        else if (entry.kind === 'ref') {
          const stored = chunk(file, entry.hash);
          stored.document ||= JSON.parse(stored.text);
          for (const reference of stored.document.strings || []) {
            if (typeof reference === 'string') continue;
            if (reference?.kind !== 'string') throw Error('Invalid external string reference');
            const external = chunk(file, reference.hash);
            if (!Object.hasOwn(external, 'string')) external.string = JSON.parse(external.text);
            if (typeof external.string !== 'string') throw Error('Invalid external string');
            stringIds.set(external.string, reference.hash);
          }
        } else if (entry.kind !== 'inline') throw Error('Invalid game manifest');
      }
      verify(manifest.root);
      validatedText = text;
    }
    return decode(file, manifest.root, lazy ? { file, text } : null);
  }
  function syncDirectory(dir) {
    // Windows does not expose directory fsync through Node. Files are flushed
    // before atomic rename; POSIX also flushes directory entries.
    if (process.platform === 'win32') return;
    const fd = fs.openSync(dir, 'r');
    try { fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
  }
  function durableFile(file, text) {
    const fd = fs.openSync(file, 'wx');
    try { fs.writeFileSync(fd, text); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
  }
  function commit(file, text) {
    const tmp = file + '.' + randomUUID() + '.tmp';
    try {
      durableFile(tmp, text);
      fault('beforeManifestRename');
      publishFile(tmp, file);
      syncDirectory(path.dirname(file));
    } finally { if (fs.existsSync(tmp)) fs.unlinkSync(tmp); }
  }
  function large(record) {
    let size = 0;
    function visit(value) {
      if (typeof value === 'string') { size += value.length; return size > threshold; }
      if (!value || typeof value !== 'object') return false;
      for (const key of Object.keys(value)) if (visit(value[key])) return true;
      return false;
    }
    return visit(record);
  }
  function write(file, record) {
    select(file);
    const previousText = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
    const previous = previousText ? JSON.parse(previousText) : null;
    let raw;
    if (previous?.storageFormat !== FORMAT && !large(record)) {
      raw = JSON.stringify(record);
      if (raw.length <= threshold) { commit(file, raw); return { segmented: false, bytesWritten: Buffer.byteLength(raw), chunksWritten: 0, reused: 0 }; }
    }
    const dir = file + '.parts';
    fs.mkdirSync(dir, { recursive: true });
    const stats = { segmented: true, bytesWritten: 0, chunksWritten: 0, reused: 0 };
    const matchingSources = new WeakMap();
    function untouched(value, key) {
      const getter = Object.getOwnPropertyDescriptor(value, key)?.get;
      const source = getter && deferred.get(getter);
      if (!source) return null;
      if (!matchingSources.has(source.context)) matchingSources.set(source.context,
        source.context.file === file && source.context.text === previousText);
      if (!matchingSources.get(source.context)) return null;
      stats.reused++;
      return source.descriptor;
    }
    function writeChunk(text) {
      select(file);
      const hash = createHash('sha256').update(text).digest('hex'), target = partPath(file, hash);
      if (!fs.existsSync(target)) {
        const bytes = text.length > 16384 ? zlib.gzipSync(text, { level: 1 }) : Buffer.from(text);
        const tmp = target + '.' + randomUUID() + '.tmp';
        try { durableFile(tmp, bytes); publishFile(tmp, target); }
        finally { if (fs.existsSync(tmp)) fs.unlinkSync(tmp); }
        stats.bytesWritten += bytes.length; stats.chunksWritten++;
      } else chunk(file, hash);
      if (!chunks.has(hash)) chunks.set(hash, { text });
      fault('afterChunk');
      return hash;
    }
    function valueOf(entry) {
      if (entry.kind === 'inline') return entry.value;
      if (entry.kind !== 'ref') return undefined;
      const cached = chunk(file, entry.hash);
      if (!Object.hasOwn(cached, 'value')) cached.value = parseChunk(file, entry.hash);
      return cached.value;
    }
    function identity(value) { return value && typeof value === 'object' && !Array.isArray(value) ? String(value.id || value.requestId || '') : ''; }
    function pack(value, prior, depth) {
      if (depth < 2 && value && typeof value === 'object' && !Array.isArray(value)) {
        const old = new Map(prior?.kind === 'object' ? prior.entries : []);
        const entries = [];
        for (const key of Object.keys(value)) {
          const retained = untouched(value, key);
          if (retained) entries.push([key, retained]);
          else if (value[key] !== undefined) entries.push([key, pack(value[key], old.get(key), depth + 1)]);
        }
        return { kind: 'object', entries };
      }
      if (depth <= 2 && Array.isArray(value)) {
        const old = prior?.kind === 'array' ? prior.entries : [];
        const byId = new Map(old.filter(entry => entry.identity).map(entry => [entry.identity, entry]));
        return { kind: 'array', entries: Array.from({ length: value.length }, (_, i) => {
          const retained = untouched(value, String(i));
          if (retained) return retained;
          const v = value[i];
          const id = identity(v);
          const entry = pack(v, id ? byId.get(id) : old[i], 3);
          return id ? { ...entry, identity: id } : entry;
        }) };
      }
      if (prior && ['ref', 'inline'].includes(prior.kind) && equal(value, valueOf(prior))) { stats.reused++; return prior; }
      if (!value || typeof value !== 'object' && typeof value !== 'string' || typeof value === 'string' && value.length < 1024) return { kind: 'inline', value: value === undefined ? null : value };
      const text = codec.stringify(value, { encodeString: text => {
        select(file);
        if (!stringIds.has(text)) stringIds.set(text, writeChunk(JSON.stringify(text)));
        return { kind: 'string', hash: stringIds.get(text) };
      } });
      const hash = writeChunk(text);
      return { kind: 'ref', hash };
    }
    const root = pack(record, previous?.storageFormat === FORMAT ? previous.root : null, 0);
    syncDirectory(dir);
    if (previousText && previous?.storageFormat !== FORMAT) {
      const backup = file + '.pre-segmented-backup';
      if (!fs.existsSync(backup)) { durableFile(backup, previousText); syncDirectory(path.dirname(file)); }
    }
    const text = JSON.stringify({ storageFormat: FORMAT, root });
    commit(file, text);
    validatedText = text;
    stats.bytesWritten += Buffer.byteLength(text);
    return stats;
  }
  function remove(file) {
    const resolved = path.resolve(file), parts = path.resolve(file + '.parts');
    if (path.dirname(parts) !== path.dirname(resolved) || parts === resolved) throw Error('Invalid game storage directory');
    fs.rmSync(resolved, { force: true });
    fs.rmSync(parts, { recursive: true, force: true });
    if (cachedFile === file) { cachedFile = ''; chunks = new Map(); stringIds = new Map(); }
  }
  function sameStoredField(a, b, key) {
    const left = deferred.get(Object.getOwnPropertyDescriptor(a, key)?.get);
    const right = deferred.get(Object.getOwnPropertyDescriptor(b, key)?.get);
    return Boolean(left && right && left.context.file === right.context.file && left.context.text === right.context.text
      && equal(left.descriptor, right.descriptor));
  }
  return { read, write, remove, sameStoredField };
}
module.exports = { createStore, FORMAT };
