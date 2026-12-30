'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { createHash, timingSafeEqual } = require('node:crypto');

const digest = value => createHash('sha256').update(value).digest();

function configure(env = process.env) {
  if (env.RIVAL_SAGA_HOSTED_BETA !== '1' && !env.RAILWAY_ENVIRONMENT_ID) return null;
  const origin = new URL(env.RIVAL_SAGA_PUBLIC_ORIGIN || `https://${env.RAILWAY_PUBLIC_DOMAIN || 'invalid.invalid'}`);
  if (origin.protocol !== 'https:' || origin.username || origin.password || origin.pathname !== '/' || origin.search || origin.hash || origin.hostname === 'invalid.invalid') {
    throw Error('Hosted beta requires a valid HTTPS public origin.');
  }
  const password = env.RIVAL_SAGA_BETA_PASSWORD || '';
  if (password.length < 24 || !/^[\x21-\x7e]+$/.test(password)) throw Error('Set a random beta password of at least 24 printable characters.');
  const directory = env.RIVAL_SAGA_DATA_DIR;
  if (!directory || !path.isAbsolute(directory) || !fs.statSync(directory, { throwIfNoEntry: false })?.isDirectory()) {
    throw Error('Hosted beta requires an existing absolute persistent data directory.');
  }
  if (env.RAILWAY_ENVIRONMENT_ID && (!env.RAILWAY_VOLUME_MOUNT_PATH || path.resolve(directory) !== path.resolve(env.RAILWAY_VOLUME_MOUNT_PATH))) {
    throw Error('The hosted data directory must match the attached Railway volume mount.');
  }
  fs.accessSync(directory, fs.constants.R_OK | fs.constants.W_OK);
  const credential = digest('Basic ' + Buffer.from(`rival-saga:${password}`).toString('base64'));
  let loginWindow = 0, loginAttempts = 0;
  return {
    origin: origin.origin,
    allow(req, url, now = Date.now()) {
      if (req.method === 'GET' && url.pathname === '/api/health') return { ok: true };
      const authorization = String(req.headers.authorization || '');
      if (!timingSafeEqual(credential, digest(authorization))) return { status: 401, challenge: true, error: 'Enter the private Rival Saga beta credentials.' };
      if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) &&
          ((req.headers.origin && req.headers.origin !== origin.origin) || req.headers['sec-fetch-site'] === 'cross-site')) {
        return { status: 403, error: 'Cross-origin changes are not allowed.' };
      }
      if (req.method === 'POST' && ['/api/users/login', '/api/users'].includes(url.pathname)) {
        if (now >= loginWindow + 60000) { loginWindow = now; loginAttempts = 0; }
        if (++loginAttempts > 60) return { status: 429, error: 'Too many account requests. Try again in one minute.' };
      }
      return { ok: true };
    }
  };
}

module.exports = { configure };
