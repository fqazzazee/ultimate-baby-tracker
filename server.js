#!/usr/bin/env node
/**
 * Ultimate Baby Tracker - zero-dependency HTTP server.
 *
 *   node server.js                 # http://localhost:8477
 *   BT_PORT=3000 node server.js
 *   BT_DATA_DIR=/srv/baby node server.js
 *
 * Binds 0.0.0.0 by default so phones on the same Wi-Fi can reach it.
 * There is no authentication by design - run it on a trusted network.
 */

import http from 'node:http';
import fs from 'node:fs';
import zlib from 'node:zlib';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as store from './lib/store.js';
import * as autobackup from './lib/autobackup.js';
import { computeAlarmInstances, instanceKey } from './lib/alarms.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, 'public');

/** Identity shown in the header and on the About card, straight from package.json. */
const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, 'package.json'), 'utf8'));
/** package.json allows either "Name <email> (url)" or an object; accept both. */
function parseAuthor(author) {
  if (!author) return null;
  if (typeof author === 'object') return { name: author.name, url: author.url || '' };
  const m = /^\s*([^<(]+?)\s*(?:<[^>]*>)?\s*(?:\(([^)]*)\))?\s*$/.exec(author);
  return m ? { name: m[1], url: m[2] || '' } : { name: String(author), url: '' };
}

const APP = {
  name: pkg.displayName || pkg.name,
  version: pkg.version,
  author: parseAuthor(pkg.author),
  license: pkg.license,
  repository: (pkg.repository?.url || '').replace(/^git\+/, '').replace(/\.git$/, ''),
  homepage: pkg.homepage,
};
const PORT = Number(process.env.BT_PORT || 8477);
const HOST = process.env.BT_HOST || '0.0.0.0';
const MAX_BODY = 1_000_000;
/** A restore carries the whole journal, so it gets its own, larger ceiling. */
const MAX_UPLOAD = 50_000_000;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json',
};

/* ---------------------------------------------------------------- utilities */

function send(res, status, body, headers = {}) {
  res.writeHead(status, { 'cache-control': 'no-store', ...headers });
  res.end(body);
}

function sendJSON(res, status, obj) {
  send(res, status, JSON.stringify(obj), { 'content-type': 'application/json; charset=utf-8' });
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > MAX_BODY) {
        reject(new Error('payload too large'));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error('invalid JSON body'));
      }
    });
    req.on('error', reject);
  });
}

/** The raw bytes of a request body, for uploads that are not JSON. */
function readRawBody(req, limit = MAX_UPLOAD) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) {
        reject(new Error('That file is too large to restore.'));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

/* --------------------------------------------------------- server-sent events */

const sseClients = new Set();

function broadcast(rev) {
  const frame = `event: change\ndata: ${JSON.stringify({ rev })}\n\n`;
  for (const res of sseClients) {
    try { res.write(frame); } catch { sseClients.delete(res); }
  }
}
store.bus.on('change', broadcast);

function handleStream(req, res) {
  res.writeHead(200, {
    'content-type': 'text/event-stream; charset=utf-8',
    'cache-control': 'no-store',
    connection: 'keep-alive',
    'x-accel-buffering': 'no',
  });
  res.write(`retry: 3000\nevent: change\ndata: ${JSON.stringify({ rev: store.getRevision() })}\n\n`);
  sseClients.add(res);
  const beat = setInterval(() => {
    try { res.write(': ping\n\n'); } catch { /* dropped below */ }
  }, 25_000);
  req.on('close', () => {
    clearInterval(beat);
    sseClients.delete(res);
  });
}

/* ---------------------------------------------------------------- state view */

function buildState(url) {
  const config = store.publicConfig();
  const babyId = url.searchParams.get('babyId') || 'all';
  const days = Math.min(90, Math.max(1, Number(url.searchParams.get('days')) || 7));
  const since = new Date(Date.now() - days * 86_400_000).toISOString();
  // The cap scales with the window. A flat 1000 was hit at about 33 entries a
  // day over History's 30 - an ordinary day for twins, or a newborn with
  // pumping - and the oldest days just disappeared from the list. 200 a day is
  // one every seven minutes around the clock; past that the cap still guards
  // the payload, and `eventsTruncated` says so rather than leaving it silent.
  const cap = Math.max(1000, days * 200);
  const events = store.listEvents({ babyId, since, limit: cap + 1 });
  const eventsTruncated = events.length > cap;
  if (eventsTruncated) events.length = cap;
  return {
    rev: store.getRevision(),
    app: APP,
    serverTime: new Date().toISOString(),
    config,
    events,
    // True when `events` stops short of `days` because of the cap above: the
    // list is the newest entries in the window, not all of them.
    eventsTruncated,
    timers: store.listTimers(),
    alarms: computeAlarmInstances(config),
    totalEvents: store.eventCount(),
    firstEventAt: store.firstEventAt(babyId),
  };
}

/* ----------------------------------------------------------------- CSV export */

function toCSV(rows) {
  const esc = (v) => {
    const s = v === null || v === undefined ? '' : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return rows.map((r) => r.map(esc).join(',')).join('\n');
}

function exportCSV(url) {
  const config = store.getConfig();
  const babyName = (id) => config.babies.find((b) => b.id === id)?.name || id || '';
  const userName = (id) => config.users.find((u) => u.id === id)?.name || id || '';
  const typeLabel = (id) => config.eventTypes.find((t) => t.id === id)?.label
    || store.SYSTEM_TYPES[id] || id || '';
  const babyId = url.searchParams.get('babyId') || 'all';
  // Everything, as it always was, unless the request narrows it. The app's own
  // export sheet builds its files in the browser; these are for a script.
  const events = store.listEvents({
    babyId,
    typeId: url.searchParams.get('typeId') || undefined,
    since: url.searchParams.get('since') || undefined,
    until: url.searchParams.get('until') || undefined,
    limit: 0,
  }).reverse();
  /**
   * The unit the `amount` field of this button declares.
   *
   * The column used to be called `amount_cc`, which was true of the bottle and
   * the pump and of nothing else. A button of your own recording grams, or a
   * unit you declared in Setup, filed its numbers under a heading naming a unit
   * they were not in - and a spreadsheet has no other place to find out.
   */
  const amountUnit = (typeId) => (config.eventTypes.find((t) => t.id === typeId)?.fields || [])
    .find((f) => f.key === 'amount')?.unit || '';
  const rows = [['when', 'baby', 'who', 'what', 'preset', 'amount', 'amount_unit', 'duration_min', 'details', 'note']];
  for (const e of events) {
    const d = e.data || {};
    const details = Object.entries(d)
      .filter(([k]) => k !== 'amount' && k !== 'duration')
      .map(([k, v]) => `${k}=${v}`)
      .join('; ');
    rows.push([e.at, babyName(e.babyId), userName(e.userId), typeLabel(e.typeId), e.presetId || '',
      d.amount ?? '', d.amount === undefined ? '' : amountUnit(e.typeId),
      d.duration ?? '', details, e.note || '']);
  }
  return toCSV(rows);
}

/* ------------------------------------------------------------ backup bundle */

const BACKUP_MAGIC = [0x1f, 0x8b]; // gzip

/** Shared with the scheduler, so a downloaded copy and a written one match. */
const backupFilename = autobackup.backupFilename;

/**
 * Accept what the browser actually sends back: the gzipped bundle we wrote, or
 * a plain .json one if someone unzipped it or edited it by hand.
 */
function parseBundle(buf) {
  if (!buf || !buf.length) throw new Error('No file was uploaded.');
  let text;
  if (buf[0] === BACKUP_MAGIC[0] && buf[1] === BACKUP_MAGIC[1]) {
    try {
      text = zlib.gunzipSync(buf).toString('utf8');
    } catch {
      throw new Error('That backup file is corrupt and could not be unpacked.');
    }
  } else {
    text = buf.toString('utf8');
  }
  try {
    return JSON.parse(text);
  } catch {
    throw new Error('That file is not a backup bundle.');
  }
}

/* ------------------------------------------------------------------- routing */

async function handleAPI(req, res, url) {
  const seg = url.pathname.split('/').filter(Boolean); // ['api', ...]
  const [, resource, id, action] = seg;
  const method = req.method;

  if (resource === 'stream' && method === 'GET') return handleStream(req, res);

  if (resource === 'state' && method === 'GET') return sendJSON(res, 200, buildState(url));

  if (resource === 'export.csv' && method === 'GET') {
    return send(res, 200, exportCSV(url), {
      'content-type': 'text/csv; charset=utf-8',
      'content-disposition': `attachment; filename="baby-tracker-${new Date().toISOString().slice(0, 10)}.csv"`,
    });
  }

  // `!id` matters: /api/backup/auto is also a GET on `backup`, and without it
  // the status request would be answered with a whole backup file.
  if (resource === 'backup' && !id && method === 'GET') {
    const body = zlib.gzipSync(Buffer.from(`${JSON.stringify(store.exportBundle(APP), null, 2)}\n`, 'utf8'));
    return send(res, 200, body, {
      'content-type': 'application/gzip',
      'content-disposition': `attachment; filename="${backupFilename()}"`,
      'content-length': body.length,
    });
  }

  if (resource === 'backup' && id === 'auto') {
    if (method === 'GET') return sendJSON(res, 200, autobackup.status());
    if (method === 'POST' && action === 'run') {
      const result = autobackup.run();
      return sendJSON(res, result.ok ? 200 : 500, { ...autobackup.status(), ok: result.ok });
    }
  }

  if (resource === 'restore' && method === 'POST') {
    const bundle = parseBundle(await readRawBody(req));
    // ?dryRun=1 answers "what is in this file?" without touching anything.
    if (url.searchParams.get('dryRun')) {
      return sendJSON(res, 200, { ok: true, summary: store.inspectBundle(bundle) });
    }
    const summary = store.importBundle(bundle, APP);
    console.log(`[restore] ${summary.events} events, ${summary.babies} babies (safety copy: ${summary.safetyCopy})`);
    return sendJSON(res, 200, { ok: true, summary, rev: store.getRevision() });
  }

  if (resource === 'config' && method === 'PUT') {
    const body = await readBody(req);
    if (!body || typeof body !== 'object') return sendJSON(res, 400, { error: 'config object required' });
    // The revision the client edited comes back inside the config it was
    // given. One that is missing (an older page, a script) is not checked.
    const expectRev = Number.isInteger(body.configRev) ? body.configRev : null;
    try {
      store.saveConfig(body, { expectRev });
    } catch (err) {
      if (!err.conflict) throw err;
      // The current config rides along, so a client can show what is there now.
      return sendJSON(res, 409, {
        error: err.message, code: err.conflict, config: store.publicConfig(),
        configRev: store.configRevision(), rev: store.getRevision(),
      });
    }
    return sendJSON(res, 200, {
      ok: true, config: store.publicConfig(), configRev: store.configRevision(), rev: store.getRevision(),
    });
  }

  if (resource === 'events') {
    if (method === 'GET') {
      return sendJSON(res, 200, {
        events: store.listEvents({
          babyId: url.searchParams.get('babyId') || 'all',
          typeId: url.searchParams.get('typeId') || undefined,
          since: url.searchParams.get('since') || undefined,
          // The far end of a range: one day of last March is one day's entries
          // to send, not everything from that day to this.
          until: url.searchParams.get('until') || undefined,
          limit: Number(url.searchParams.get('limit')) || 500,
        }),
      });
    }
    if (method === 'POST') {
      const body = await readBody(req);
      if (!body.typeId) return sendJSON(res, 400, { error: 'typeId is required' });
      if (!body.babyId) return sendJSON(res, 400, { error: 'babyId is required' });
      return sendJSON(res, 201, { event: store.addEvent(body), rev: store.getRevision() });
    }
    if (id && method === 'PATCH') {
      const body = await readBody(req);
      const updated = store.editEvent(id, body);
      return updated
        ? sendJSON(res, 200, { event: updated, rev: store.getRevision() })
        : sendJSON(res, 404, { error: 'no such event' });
    }
    if (id && method === 'DELETE') {
      return store.deleteEvent(id)
        ? sendJSON(res, 200, { ok: true, rev: store.getRevision() })
        : sendJSON(res, 404, { error: 'no such event' });
    }
  }

  if (resource === 'timers') {
    if (method === 'GET') return sendJSON(res, 200, { timers: store.listTimers() });
    if (method === 'POST' && !id) {
      const body = await readBody(req);
      if (!body.typeId || !body.babyId) return sendJSON(res, 400, { error: 'babyId and typeId are required' });
      try {
        return sendJSON(res, 201, { timer: store.startTimer(body), rev: store.getRevision() });
      } catch (err) {
        if (!err.conflict) throw err;
        // 409 rather than 404 for a timer that has gone: the route exists, it is
        // the caller's picture of what is running that is out of date. `code`
        // says which way, and `timer` is what is actually running, if anything.
        return sendJSON(res, 409, {
          error: err.message, code: err.conflict, timer: err.running, rev: store.getRevision(),
        });
      }
    }
    if (method === 'POST' && id && action === 'stop') {
      const body = await readBody(req);
      const event = store.stopTimer(id, body);
      return event
        ? sendJSON(res, 200, { event, rev: store.getRevision() })
        : sendJSON(res, 404, { error: 'no such timer' });
    }
    if (method === 'DELETE' && id) {
      return store.cancelTimer(id)
        ? sendJSON(res, 200, { ok: true, rev: store.getRevision() })
        : sendJSON(res, 404, { error: 'no such timer' });
    }
  }

  if (resource === 'users' && method === 'POST' && id) {
    const body = await readBody(req);
    const userId = decodeURIComponent(id);

    if (action === 'verify') {
      return sendJSON(res, 200, store.verifyPin(userId, body.pin));
    }

    if (action === 'pin') {
      // Changing or clearing an existing PIN requires the current one.
      if (store.hasPin(userId)) {
        const check = store.verifyPin(userId, body.currentPin);
        if (!check.ok) return sendJSON(res, 403, { error: 'Wrong current PIN', ...check });
      }
      const pin = body.pin === null || body.pin === '' ? null : String(body.pin);
      if (pin !== null && !/^\d{4}$/.test(pin)) {
        return sendJSON(res, 400, { error: 'PIN must be exactly 4 digits' });
      }
      if (!store.setPin(userId, pin)) return sendJSON(res, 404, { error: 'no such person' });
      return sendJSON(res, 200, { ok: true, hasPin: pin !== null, rev: store.getRevision() });
    }
  }

  if (resource === 'alarms') {
    if (method === 'GET') return sendJSON(res, 200, { alarms: computeAlarmInstances(store.getConfig()) });
    if (method === 'POST' && id) {
      const body = await readBody(req);
      const key = decodeURIComponent(id);
      if (action === 'snooze') {
        const mins = Math.max(1, Number(body.minutes) || 10);
        store.setAlarmState(key, { snoozedUntil: new Date(Date.now() + mins * 60_000).toISOString() });
        return sendJSON(res, 200, { ok: true, rev: store.getRevision() });
      }
      if (action === 'dismiss') {
        // `lastCycleAt` is left alone. It is the base an "Every" alarm counts
        // from, and moving it to the moment of dismissal made a 2-hourly alarm
        // drift later by however long each ring took to answer - not the fixed
        // cadence it promises. `dismissedForDueAt` is what stops the ring.
        store.setAlarmState(key, {
          dismissedForDueAt: body.dueAt || null,
          snoozedUntil: null,
        });
        return sendJSON(res, 200, { ok: true, rev: store.getRevision() });
      }
      if (action === 'arm') {
        store.setAlarmState(key, {
          armedAt: new Date().toISOString(),
          snoozedUntil: null,
          dismissedForDueAt: null,
          lastCycleAt: new Date().toISOString(),
        });
        return sendJSON(res, 200, { ok: true, rev: store.getRevision() });
      }
    }
  }

  return sendJSON(res, 404, { error: `no route for ${method} ${url.pathname}` });
}

function serveStatic(req, res, url) {
  let rel;
  try {
    rel = decodeURIComponent(url.pathname);
  } catch {
    return send(res, 400, 'Bad request'); // a stray %, or a broken UTF-8 sequence
  }
  if (rel === '/') rel = '/index.html';
  const file = path.join(PUBLIC_DIR, rel);
  // Refuse anything that escapes public/.
  if (!file.startsWith(PUBLIC_DIR + path.sep)) return send(res, 403, 'Forbidden');
  fs.readFile(file, (err, data) => {
    if (err) {
      // Unknown paths fall back to the app shell (single-page navigation).
      if (path.extname(file)) return send(res, 404, 'Not found');
      return fs.readFile(path.join(PUBLIC_DIR, 'index.html'), (e2, shell) =>
        e2 ? send(res, 404, 'Not found') : send(res, 200, shell, { 'content-type': MIME['.html'] }));
    }
    send(res, 200, data, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream' });
  });
}

const server = http.createServer((req, res) => {
  // Only the path and query are ever read, so the base is fixed rather than
  // built from the Host header - a header like 'a b' made new URL() throw here,
  // outside any handler, and took the whole server down with it.
  let url;
  try {
    url = new URL(req.url, 'http://localhost');
  } catch {
    return send(res, 400, 'Bad request');
  }
  if (url.pathname.startsWith('/api/')) {
    handleAPI(req, res, url).catch((err) => {
      console.error('[api]', err);
      if (!res.headersSent) sendJSON(res, 400, { error: err.message || 'bad request' });
    });
    return;
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'Method not allowed');
  try {
    serveStatic(req, res, url);
  } catch (err) {
    console.error('[static]', err);
    if (!res.headersSent) send(res, 500, 'Server error');
  }
});

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.error(`\n  Port ${PORT} is already in use. Pick another one:\n`);
    console.error(`      BT_PORT=8478 node server.js\n`);
    process.exit(1);
  }
  throw err;
});

store.init();
autobackup.start(APP);
server.listen(PORT, HOST, () => {
  console.log(`\n  🍼 ${APP.name} v${APP.version}`);
  console.log(`     http://localhost:${PORT}   (data: ${store.dataDir()})\n`);
});

for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => {
    console.log('\n[server] shutting down');
    for (const res of sseClients) { try { res.end(); } catch { /* ignore */ } }
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 1000).unref();
  });
}
