'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const zlib = require('node:zlib');
const codec = require('./game-storage-codec');
const authority = require('./room-authority');
const shell = require('./game-shell-contract');

const magic = Buffer.from('RIVAL-SAGA/1\n');
const limit = 96 * 1024 * 1024;
function archiveKey(dir, create) {
  const file = path.join(dir, 'campaign-archive.key');
  if (create && !fs.existsSync(file)) {
    fs.writeFileSync(file, crypto.randomBytes(32), { flag: 'wx', mode: 0o600 });
  }
  return fs.readFileSync(file);
}

// Keep hidden hands, private drafts and room credentials opaque even to the host.
function seal(dir, snapshot) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', archiveKey(dir, true), iv);
  cipher.setAAD(magic);
  const compressed = zlib.gzipSync(codec.stringify(snapshot), { level: 1 });
  return Buffer.concat([magic, iv, cipher.update(compressed), cipher.final(), cipher.getAuthTag()]);
}

function unseal(dir, bytes) {
  if (!bytes.subarray(0, magic.length).equals(magic)) throw Error('Unknown format');
  const start = magic.length + 12;
  const cipher = crypto.createDecipheriv('aes-256-gcm', archiveKey(dir, false), bytes.subarray(magic.length, start));
  cipher.setAAD(magic);
  cipher.setAuthTag(bytes.subarray(-16));
  const compressed = Buffer.concat([cipher.update(bytes.subarray(start, -16)), cipher.final()]);
  return codec.parse(zlib.gunzipSync(compressed).toString('utf8'));
}

async function handle(req, res, sourceId, {
  dir, store, gamePath, readUsers, writeUsers, authenticate, sendJson, sendError
}) {
  const error = (code, message) => sendError(res, code, message);
  const user = authenticate(req);
  if (!user) return error(401, 'Sign in to manage game backups.');
  if (req.playtest) return error(403, 'Backups are unavailable in isolated playtests.');
  const ownerOnly = () => error(403, 'Only the original host who still owns this room can use this backup.');
  const artDir = id => path.join(dir, 'token-art', id);
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Vary', 'Cookie');
  if (sourceId) {
    const file = gamePath(sourceId);
    if (!fs.existsSync(file)) return error(404, 'Game not found.');
    const game = store.read(file, { lazy: true });
    if (authority.ownerId(game) !== user.id || shell.isIsolatedGameRecord(game)) return ownerOnly();
    const art = [];
    if (fs.existsSync(artDir(sourceId))) {
      for (const name of fs.readdirSync(artDir(sourceId))) {
        if (/^[a-z0-9_-]+\.json$/.test(name)) {
          art.push([name, JSON.parse(fs.readFileSync(path.join(artDir(sourceId), name), 'utf8'))]);
        }
      }
    }
    const bytes = seal(dir, { game, art, archiveId: crypto.randomUUID() });
    if (bytes.length > limit) return error(413, 'Game exceeds the 96 MB file limit. Back up the server volume instead.');
    res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Length': bytes.length,
      'Content-Disposition': 'attachment; filename="campaign.rivalsaga"' });
    return res.end(bytes);
  }

  if (req.headers['content-type'] !== 'application/octet-stream') return error(415, 'Select a Rival Saga backup.');
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) return error(413, 'Backup exceeds the 96 MB file limit.');
    chunks.push(chunk);
  }
  if (authenticate(req)?.id !== user.id) return error(401, 'Sign in again before importing.');
  let snapshot;
  try { snapshot = unseal(dir, Buffer.concat(chunks)); }
  catch { return error(400, 'Invalid or damaged backup, or the file belongs to another server.'); }
  const { game, art, archiveId } = snapshot;
  const original = game.id;
  if (authority.ownerId(game) !== user.id) return ownerOnly();
  if (fs.existsSync(gamePath(original)) &&
      authority.ownerId(store.read(gamePath(original), { lazy: true })) !== user.id) return ownerOnly();
  const id = 'restore-' + archiveId;
  const file = gamePath(id);
  if (fs.existsSync(file)) {
    const existing = store.read(file, { lazy: true });
    if (existing.archiveId !== archiveId || authority.ownerId(existing) !== user.id) return error(409, 'Room already exists.');
    return sendJson(res, 200, { id, duplicate: true });
  }
  const accounts = readUsers();
  const members = new Set(authority.members(game).map(member => member.userId));
  const participants = accounts.users.filter(account => members.has(account.id));
  if (participants.length !== members.size) return error(409, 'A member account is missing. Restore the account before importing.');
  const now = new Date().toISOString();
  game.id = id;
  if (game.gameId) game.gameId = id;
  game.name = game.name + ' (Restored)';
  game.createdAt = game.updatedAt = now;
  game.archiveId = archiveId;
  delete game.trainerControl;
  // Rebind stored artwork links, including historical copies used by undo.
  const prefix = '/api/games/' + original + '/token-art/';
  function rebind(value) {
    if (!value || typeof value !== 'object') return;
    for (const [key, child] of Object.entries(value)) {
      if (typeof child === 'string' && child.startsWith(prefix)) value[key] = '/api/games/' + id + '/token-art/' + child.slice(prefix.length);
      else if (child && typeof child === 'object') rebind(child);
    }
  }
  if (art.length) {
    rebind(game);
    fs.mkdirSync(artDir(id), { recursive: true });
    for (const [name, record] of art) {
      fs.writeFileSync(path.join(artDir(id), name), JSON.stringify({ ...record, gameId: id }));
    }
  }
  // Publish the exact snapshot without running gameplay settlement or copying account credentials.
  store.write(file, game);
  try {
    for (const account of participants) if (!account.gameIds.includes(id)) account.gameIds.push(id);
    writeUsers(accounts);
  } catch (cause) {
    store.remove(file);
    throw cause;
  }
  return sendJson(res, 201, { id });
}
module.exports = { handle };
