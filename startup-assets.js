'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { compressStatic, revision, selectStaticEncoding } = require('./static-asset-cache');

// Only the shell's plain deferred classics and plain stylesheet links qualify.
// Other markup, including the preloaded app and its script, stays in place.
const tagPattern = /<script defer src="\/?([\w/-]+\.js)(?:\?[^"]*)?"><\/script>|<link rel="stylesheet" href="\/?([\w/-]+\.css)(?:\?[^"]*)?">/g;
const strictScript = /^(?:\s|\/\/[^\n]*\n|\/\*(?:[^*]|\*(?!\/))*\*\/)*["']use strict["']/;
const bundleRoute = /^\/(?:ui\/|assets\/)?saga-[a-f0-9]{64}\.(?:js|css)$/;

function asset(text, type) {
  const body = Buffer.from(text);
  const hash = createHash('sha256').update(body).digest('hex');
  const compressed = new Map();
  function encoded(encoding) {
    if (!encoding) return body;
    if (!compressed.has(encoding)) {
      compressed.set(encoding, compressStatic(body, encoding).catch(error => {
        compressed.delete(encoding);
        throw error;
      }));
    }
    return compressed.get(encoding);
  }
  return { hash, type, encoded };
}

function buildShell(root, allowed) {
  const files = new Map();
  const bundles = new Map();
  function read(name) {
    const file = path.join(root, name);
    files.set(file, revision(fs.statSync(file)));
    return fs.readFileSync(file, 'utf8');
  }
  const html = read('index.html');
  let shell = '';
  let offset = 0;
  let group;
  function flush() {
    if (!group) return;
    const { js, directory, parts } = group;
    const entry = asset(parts.join(js ? '\n;\n' : '\n'), js ? 'text/javascript' : 'text/css');
    const url = directory + 'saga-' + entry.hash + (js ? '.js' : '.css');
    bundles.set(url, entry);
    shell += js ? '<script defer src="' + url + '"></script>' : '<link rel="stylesheet" href="' + url + '">';
    group = null;
  }
  const end = html.indexOf('</head>');
  if (end < 0) throw new Error('Missing document head');
  for (const match of html.slice(0, end).matchAll(tagPattern)) {
    const [tag, script, style] = match;
    const name = script || style;
    const gap = html.slice(offset, match.index);
    offset = match.index + tag.length;
    // Do not transform commented-out tags or inline markup.
    const markup = gap.replace(/<!--[\s\S]*?-->/g, '');
    if (markup.includes('<!--') || /<script\b/i.test(markup)) throw new Error('Unsupported startup markup');
    if (gap.trim()) flush();
    shell += gap;
    if (name === 'app.js' || name === 'styles.css' || !/^(?:assets\/|ui\/)?[\w-]+\.(js|css)$/.test(name)
        || (!name.startsWith('assets/') && !allowed.has('/' + name))) {
      flush();
      shell += tag;
      continue;
    }
    const source = read(name);
    if (script ? source.includes('document.currentScript') : /@import|@charset/i.test(source)) {
      flush();
      shell += tag;
      continue;
    }
    // Keep CSS URLs relative to their original directory and never change JS strictness.
    const js = Boolean(script);
    const directory = js ? '/' : '/' + name.slice(0, name.lastIndexOf('/') + 1);
    const strict = js && strictScript.test(source);
    if (group && (group.js !== js || group.directory !== directory || group.strict !== strict
        || group.size + source.length > 512 * 1024)) flush();
    group ||= { js, directory, strict, size: 0, parts: [] };
    group.parts.push(source);
    group.size += source.length;
  }
  flush();
  return { files, bundles, index: asset(shell + html.slice(offset), 'text/html') };
}

function createStartupAssets(root, allowed, hosted) {
  let current;
  let previous;
  function prepare() {
    try {
      if (current && !changed()) return true;
      const next = buildShell(root, allowed);
      previous = current?.bundles;
      current = next;
      return true;
    } catch (error) {
      console.warn('Serving ungrouped startup files:', error.message);
      return false;
    }
  }
  function changed() {
    for (const [file, version] of current.files) {
      const stat = fs.statSync(file, { throwIfNoEntry: false });
      if (!stat || revision(stat) !== version) return true;
    }
    return false;
  }

  function serve(req, res, route) {
    const index = route === '/index.html';
    if (!index && !bundleRoute.test(route)) return false;
    // Only local navigations check for edits. In-flight loads can finish using
    // the previous revision even when a new local build has failed.
    if (index && !hosted && !prepare()) return false;
    if (!current) return false;
    const entry = index ? current.index : current.bundles.get(route) || previous?.get(route);
    if (!entry) return false;
    const headers = {
      'content-type': entry.type + '; charset=utf-8',
      'cache-control': index ? 'no-cache' : 'private, max-age=31536000, immutable',
      'x-content-type-options': 'nosniff',
      'etag': 'W/"' + entry.hash + '"',
      'vary': 'Accept-Encoding'
    };
    if (req.headers['if-none-match'] === headers.etag) {
      res.writeHead(304, headers);
      res.end();
      return true;
    }
    const encoding = selectStaticEncoding(req.headers['accept-encoding']);
    if (encoding) headers['content-encoding'] = encoding;
    if (req.method === 'HEAD') {
      res.writeHead(200, headers);
      res.end();
      return true;
    }
    Promise.resolve(entry.encoded(encoding)).then(body => {
      if (res.destroyed) return;
      res.writeHead(200, { ...headers, 'content-length': body.length });
      res.end(body);
    }).catch(() => {
      if (res.destroyed) return;
      res.writeHead(503, { 'cache-control': 'no-store', 'retry-after': '1' });
      res.end('Static asset temporarily unavailable');
    });
    return true;
  }
  return { prepare, serve };
}

module.exports = { createStartupAssets };
