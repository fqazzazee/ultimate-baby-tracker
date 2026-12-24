/**
 * Plain-text persistence.
 *
 *   data/config.json    pretty JSON  - babies, users, event types, alarms, settings
 *   data/events.log     JSON Lines   - append-only journal of add/edit/delete ops
 *   data/timers.json    pretty JSON  - running timers (survive a restart)
 *   data/alarms.json    pretty JSON  - alarm firing state (last fired / snoozed until)
 *
 * Every file is human-readable and hand-editable. The event journal is append-only
 * so a crash mid-write can never corrupt earlier entries.
 */

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { EventEmitter } from 'node:events';
import {
  defaultConfig, defaultMilks, ensureSideFields, ensureGrowthAndMedicines,
} from './defaults.js';

/** Bumped when a stored config needs migrating; see migrate(). */
const CONFIG_VERSION = 6;

const DATA_DIR = path.resolve(process.env.BT_DATA_DIR || './data');
const CONFIG_FILE = path.join(DATA_DIR, 'config.json');
const EVENTS_FILE = path.join(DATA_DIR, 'events.log');
const TIMERS_FILE = path.join(DATA_DIR, 'timers.json');
const ALARMS_FILE = path.join(DATA_DIR, 'alarms.json');

export const bus = new EventEmitter();
bus.setMaxListeners(0);

let config = null;
let events = new Map();   // id -> event
/*
 * Deletions, kept rather than forgotten: id -> the ISO instant it happened.
 *
 * "This entry is gone" is a fact, and until now it was one the app could only
 * hold in memory. The journal recorded it, then compaction threw it away; a
 * backup could not express it at all, so restoring one brought deleted entries
 * back. On a single install that is a curiosity - the restore is a whole
 * replacement anyway. The moment two copies of the log ever have to be
 * reconciled it is data corruption: a delete on one side is invisible to the
 * other, and the entry returns.
 *
 * A tombstone is an id and a timestamp, so a thousand deletions is about sixty
 * kilobytes. They are not pruned. A cutoff would be a promise that no device
 * has been away longer than the window, and nothing here can make that promise.
 */
let deleted = new Map(); // id -> deletedAt
let timers = [];
let alarmState = {};      // alarmId -> { lastFiredAt, snoozedUntil, lastAckAt }
let revision = 0;
let journalLines = 0;
let journalOverhead = 0;  // edit/delete lines, used to decide when to compact

/* ------------------------------------------------------------------ helpers */

function ensureDir() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

/** Write via a temp file + rename so readers never observe a half-written file. */
function writeAtomic(file, text) {
  ensureDir();
  const tmp = `${file}.tmp-${process.pid}`;
  fs.writeFileSync(tmp, text, 'utf8');
  fs.renameSync(tmp, file);
}

function readJSON(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (err) {
    if (err.code !== 'ENOENT') {
      console.warn(`[store] ${path.basename(file)} unreadable (${err.message}); using defaults`);
      try {
        fs.copyFileSync(file, `${file}.corrupt-${Date.now()}`);
      } catch { /* best effort */ }
    }
    return fallback;
  }
}

export function newId(prefix = 'e') {
  return `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

function touch() {
  revision += 1;
  bus.emit('change', revision);
  return revision;
}

export function getRevision() {
  return revision;
}

export function dataDir() {
  return DATA_DIR;
}

/* ------------------------------------------------------------------- config */

/**
 * Bring a config written by an older release up to date.
 *
 * v1 -> v2: nutrition tracking arrived. New installs get a milk picker on the
 * bottle button from the defaults; a config that predates it gets the same
 * field appended once. The old free-text "Contents" field is left alone -
 * entries already logged against it stay readable.
 */
function migrate(cfg) {
  const from = Number(cfg.version) || 1;
  if (from < 2) {
    const bottle = (cfg.eventTypes || []).find((t) => t.id === 'bottle');
    const hasMilk = (cfg.eventTypes || []).some((t) => (t.fields || []).some((f) => f.optionsFrom === 'milks'));
    if (bottle && !hasMilk) {
      bottle.fields = [...(bottle.fields || []), { key: 'milk', label: 'What is in it', type: 'select', optionsFrom: 'milks' }];
    }
  }
  if (from < 3) {
    // The shipped Bobbie profile had its iron, DHA and vitamin D entered as the
    // per-100-kcal figures Bobbie publishes, without converting to per 100 mL -
    // overstating each by about half. Correct it only where the numbers are
    // still untouched, so anyone who fixed or tuned their own copy keeps it.
    const WRONG = { kcal: 68, protein: 1.4, fat: 3.6, carbs: 7.3, iron: 1.2, calcium: 51, vitaminD: 1.5, dha: 20, sodium: 18 };
    const milk = (cfg.nutrition?.milks || []).find((m) => m.id === 'bobbie-original');
    if (milk && milk.builtin && JSON.stringify(milk.per100) === JSON.stringify(WRONG)) {
      const fresh = defaultMilks().find((m) => m.id === 'bobbie-original');
      if (fresh) milk.per100 = { ...fresh.per100 };
    }
  }
  if (from < 4) {
    // The Bobbie profiles now come straight off Bobbie's own panels, which
    // state "each 5 fl oz (150 mL) contains 100 calories" - so the per-100-
    // Calorie column divides by 1.5, not by the 20 kcal/fl oz this used to
    // assume. Correct it only where the shipped numbers are still untouched,
    // so anyone who typed in the tin in their kitchen keeps their own.
    const V3 = { kcal: 67.6, protein: 1.4, fat: 3.6, carbs: 7.3, iron: 0.81, calcium: 51, vitaminD: 1.27, dha: 13.5, sodium: 18 };
    const milks = cfg.nutrition?.milks;
    const bobbie = (milks || []).find((m) => m.id === 'bobbie-original');
    const fresh = defaultMilks();
    if (bobbie && bobbie.builtin && JSON.stringify(bobbie.per100) === JSON.stringify(V3)) {
      bobbie.per100 = { ...fresh.find((m) => m.id === 'bobbie-original').per100 };
    }
    // The whole-milk recipe is new. Offer it next to the original rather than
    // at the end of a list somebody may have put in their own order.
    if (Array.isArray(milks) && !milks.some((m) => m.id === 'bobbie-whole-milk')) {
      const add = fresh.find((m) => m.id === 'bobbie-whole-milk');
      const at = milks.findIndex((m) => m.id === 'bobbie-original');
      milks.splice(at >= 0 ? at + 1 : milks.length, 0, { ...add });
    }
  }
  if (from < 5) {
    // Per-side breastfeeding arrived: a timer banks each breast separately and
    // writes the split onto the entry, so the button needs somewhere to put it.
    // Shared with the other two editions, which cannot import this file.
    ensureSideFields(cfg);
  }
  if (from < 6) {
    // The growth button, and the medicine field turned from free text into a
    // picker of the common ones. Both additive; see ensureGrowthAndMedicines.
    ensureGrowthAndMedicines(cfg);
  }
  cfg.version = CONFIG_VERSION;
  return cfg;
}

/** Merge a stored config over the defaults so new releases can add keys safely. */
function mergeConfig(stored) {
  const base = defaultConfig();
  if (!stored || typeof stored !== 'object') return base;
  const nutrition = stored.nutrition && typeof stored.nutrition === 'object' ? stored.nutrition : {};
  return migrate({
    ...base,
    ...stored,
    settings: { ...base.settings, ...(stored.settings || {}) },
    nutrition: {
      ...base.nutrition,
      ...nutrition,
      show: Array.isArray(nutrition.show) ? nutrition.show : base.nutrition.show,
      milks: Array.isArray(nutrition.milks) && nutrition.milks.length ? nutrition.milks : base.nutrition.milks,
    },
    stats: {
      ...base.stats,
      ...(stored.stats && typeof stored.stats === 'object' ? stored.stats : {}),
      charts: { ...base.stats.charts, ...(stored.stats?.charts || {}) },
    },
    // A malformed pair here would reach the units layer, which refuses it - but
    // a non-array would break the loop that reads it, so the shape is settled
    // in the one place every config passes through.
    customUnits: Array.isArray(stored.customUnits) ? stored.customUnits : base.customUnits,
    // The calendar's schedules. Read by a loop on every screen that shows a
    // day, so - like the pairs above - a non-array is settled here.
    tasks: Array.isArray(stored.tasks) ? stored.tasks : base.tasks,
    babies: Array.isArray(stored.babies) ? stored.babies : base.babies,
    users: Array.isArray(stored.users) && stored.users.length ? stored.users : base.users,
    eventTypes: Array.isArray(stored.eventTypes) && stored.eventTypes.length ? stored.eventTypes : base.eventTypes,
    alarms: Array.isArray(stored.alarms) ? stored.alarms : base.alarms,
  });
}

export function getConfig() {
  return config;
}

/**
 * Arm every alarm instance that is switched on but has never been armed.
 *
 * An alarm's countdown starts from `armedAt`, and without one the scheduler
 * falls back to "now" - a moment that moves with every refresh. For a
 * time-of-day alarm that meant the missed-slot grace never applied (a slot is
 * only rung late if it passed after arming), so a phone opened at 08:05 never
 * rang the 08:00 medicine; for an Every alarm it meant a base that never stood
 * still. Only the on/off toggle ever called /arm, and the alarm sheet saves a
 * new alarm already on, so new alarms were exactly the ones left unarmed.
 *
 * So it happens here, on every config save and at boot: an instance with no
 * `armedAt` is armed now, and one whose alarm has just been created or
 * switched on (judged against `prev`) is re-armed, the same as /arm does - so
 * a client that never calls /arm still gets a countdown from the moment it
 * turned the alarm on. Editing an alarm that stays on leaves its state alone.
 */
function armNewAlarms(prev, next) {
  const now = new Date().toISOString();
  const babies = Array.isArray(next?.babies) ? next.babies : [];
  const state = { ...alarmState };
  let changed = false;
  for (const alarm of Array.isArray(next?.alarms) ? next.alarms : []) {
    if (!alarm || !alarm.id || !alarm.enabled) continue;
    const before = prev ? (prev.alarms || []).find((a) => a && a.id === alarm.id) : null;
    const switchedOn = !!prev && !before?.enabled;
    const targets = alarm.babyId && alarm.babyId !== 'all'
      ? babies.filter((b) => b.id === alarm.babyId)
      : babies;
    for (const baby of targets) {
      // Same shape as instanceKey() in alarms.js, which imports this module
      // and so cannot be imported back.
      const key = `${alarm.id}::${baby.id}`;
      const cur = state[key] || {};
      if (switchedOn) {
        state[key] = { ...cur, armedAt: now, lastCycleAt: now, snoozedUntil: null, dismissedForDueAt: null };
      } else if (!cur.armedAt) {
        // Never armed, but on for a while already - an install from before
        // this, or a baby just added to an "every baby" alarm. Arm it without
        // resetting a cadence it may already be counting from.
        state[key] = { ...cur, armedAt: now };
      } else {
        continue;
      }
      changed = true;
    }
  }
  if (!changed) return;
  writeAtomic(ALARMS_FILE, `${JSON.stringify(state, null, 2)}\n`);
  alarmState = state;
}

/**
 * Which edit of the config this is. Bumped on every save and stored in the
 * config itself, so it survives a restart - unlike `revision`, which counts
 * every change including each logged entry, and starts again at 0.
 */
export function configRevision() {
  return Number(config?.configRev) || 0;
}

/**
 * Replace the config.
 *
 * A save replaces the whole thing, so one built from an out-of-date copy - a
 * phone that was in a pocket while another added a baby - would quietly undo
 * whatever happened in between. Clients get `configRev` inside the config and
 * send it back with the copy they edited; pass it as `expectRev` and a stale
 * one is refused with a `config-stale` conflict instead of written. Callers
 * that send no revision (older pages, scripts) are not checked, as before.
 */
export function saveConfig(next, { expectRev = null } = {}) {
  if (expectRev !== null && expectRev !== configRevision()) {
    throw Object.assign(
      new Error('Setup was changed on another device while you were editing, so this change was not saved.'),
      { conflict: 'config-stale' },
    );
  }
  const prevPins = new Map(
    (config?.users || []).filter((u) => u.pin).map((u) => [u.id, u.pin]),
  );
  const merged = mergeConfig(next);
  merged.configRev = configRevision() + 1;
  // Clients never receive PIN material, so carry it over rather than losing it
  // when the browser saves the config it was given.
  for (const u of merged.users) {
    delete u.hasPin;
    if (!u.pin && prevPins.has(u.id)) u.pin = prevPins.get(u.id);
  }
  merged.version = CONFIG_VERSION;
  // Written before it becomes the live config, so a failed write is a failed
  // save everywhere rather than a change that lives until the next restart.
  writeAtomic(CONFIG_FILE, `${JSON.stringify(merged, null, 2)}\n`);
  const prev = config;
  config = merged;
  armNewAlarms(prev, merged);
  return touch();
}

/**
 * The config as clients may see it: PIN hashes are replaced by a plain flag.
 */
export function publicConfig() {
  return {
    ...config,
    users: (config.users || []).map(({ pin, ...rest }) => ({ ...rest, hasPin: !!pin })),
  };
}

/* --------------------------------------------------------------------- PINs */

/**
 * Optional 4-digit profile locks. A short PIN can never be strong, so this is
 * a guard against someone else logging entries as you - not real security.
 * The API itself is unauthenticated by design; keep the app on a trusted LAN.
 */

const PIN_ATTEMPTS = new Map(); // userId -> { fails, until }
const MAX_FAILS = 5;
const LOCKOUT_MS = 30_000;

function hashPin(pin, salt) {
  return crypto.scryptSync(String(pin), salt, 32);
}

export function setPin(userId, pin) {
  const user = (config.users || []).find((u) => u.id === userId);
  if (!user) return false;
  if (pin === null || pin === undefined || pin === '') {
    delete user.pin;
  } else {
    const salt = crypto.randomBytes(16).toString('hex');
    user.pin = { salt, hash: hashPin(pin, salt).toString('hex') };
  }
  PIN_ATTEMPTS.delete(userId);
  saveConfig(config);
  return true;
}

export function hasPin(userId) {
  return !!(config.users || []).find((u) => u.id === userId)?.pin;
}

/** Returns { ok } or { ok: false, retryAfter } while locked out. */
export function verifyPin(userId, pin) {
  const user = (config.users || []).find((u) => u.id === userId);
  if (!user) return { ok: false };
  if (!user.pin) return { ok: true };

  const record = PIN_ATTEMPTS.get(userId);
  if (record && record.until > Date.now()) {
    return { ok: false, retryAfter: Math.ceil((record.until - Date.now()) / 1000) };
  }

  const expected = Buffer.from(user.pin.hash, 'hex');
  const actual = hashPin(pin ?? '', user.pin.salt);
  const ok = expected.length === actual.length && crypto.timingSafeEqual(expected, actual);

  if (ok) {
    PIN_ATTEMPTS.delete(userId);
    return { ok: true };
  }
  const fails = (record?.fails || 0) + 1;
  PIN_ATTEMPTS.set(userId, {
    fails,
    until: fails >= MAX_FAILS ? Date.now() + LOCKOUT_MS : 0,
  });
  return {
    ok: false,
    remaining: Math.max(0, MAX_FAILS - fails),
    retryAfter: fails >= MAX_FAILS ? LOCKOUT_MS / 1000 : 0,
  };
}

/* ------------------------------------------------------------------- events */

function applyOp(op) {
  if (!op || typeof op !== 'object') return;
  if (op.op === 'add' && op.e && op.e.id) {
    events.set(op.e.id, op.e);
    // An add after a delete is the same id coming back - a restore replaying a
    // bundle that still has it. The tombstone stops applying.
    deleted.delete(op.e.id);
  } else if (op.op === 'edit' && op.id) {
    const cur = events.get(op.id);
    if (cur) events.set(op.id, { ...cur, ...op.patch, id: op.id });
    journalOverhead += 1;
  } else if (op.op === 'del' && op.id) {
    events.delete(op.id);
    deleted.set(op.id, op.at || new Date().toISOString());
    journalOverhead += 1;
  }
}

/**
 * Make sure the journal ends on a line boundary before anything is appended.
 *
 * A power cut in the middle of an append leaves a last line with no newline.
 * Skipping it on load is not enough: the next append lands on the end of that
 * same line, the two are glued into one unparseable line, and the new entry -
 * which the client was told had been saved - vanishes at the next restart.
 *
 * A tail that still parses is a complete entry that only lost its newline (or
 * a file edited by hand), so it is kept and the newline supplied. One that does
 * not is cut off, and the bytes are kept in a side file rather than thrown
 * away, so whoever looks into it later can see what was there.
 */
function repairJournalTail() {
  let buf;
  try {
    buf = fs.readFileSync(EVENTS_FILE);
  } catch (err) {
    if (err.code !== 'ENOENT') throw err;
    return;
  }
  if (!buf.length || buf[buf.length - 1] === 0x0a) return;
  const cut = buf.lastIndexOf(0x0a) + 1; // 0 when the whole file is one torn line
  const tail = buf.subarray(cut).toString('utf8');
  let whole = false;
  try {
    JSON.parse(tail);
    whole = true;
  } catch { /* torn */ }
  if (whole || !tail.trim()) {
    fs.appendFileSync(EVENTS_FILE, '\n', 'utf8');
    console.warn('[store] events.log did not end in a newline; added one');
    return;
  }
  const side = `${EVENTS_FILE}.torn-${Date.now()}`;
  try {
    fs.writeFileSync(side, tail, 'utf8');
  } catch { /* best effort - the warning below still says what it was */ }
  fs.truncateSync(EVENTS_FILE, cut);
  const shown = tail.length > 200 ? `${tail.slice(0, 200)}…` : tail;
  console.warn(`[store] events.log ended in a torn line (${buf.length - cut} bytes, most likely an append cut short by a crash or power loss); removed it and kept a copy in ${path.basename(side)}: ${shown}`);
}

function loadEvents() {
  events = new Map();
  deleted = new Map();
  journalLines = 0;
  journalOverhead = 0;
  repairJournalTail();
  let raw;
  try {
    raw = fs.readFileSync(EVENTS_FILE, 'utf8');
  } catch (err) {
    if (err.code !== 'ENOENT') throw err;
    return;
  }
  let bad = 0;
  for (const line of raw.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    journalLines += 1;
    try {
      applyOp(JSON.parse(trimmed));
    } catch {
      // A line damaged before the tail repair existed - a torn append with the
      // next one glued onto it - or a bad hand edit. Nothing to salvage here.
      bad += 1;
    }
  }
  if (bad) console.warn(`[store] skipped ${bad} unreadable line(s) in events.log`);
}

function appendOp(op) {
  ensureDir();
  fs.appendFileSync(EVENTS_FILE, `${JSON.stringify(op)}\n`, 'utf8');
  journalLines += 1;
}

/**
 * Rewrite the journal as one `add` per surviving event, plus one `del` per
 * deletion. Called on boot only.
 *
 * The tombstones are the reason this is not simply the survivors: compaction is
 * where a delete used to vanish, taking with it the only record that the entry
 * ever existed. What compaction still removes is the pair of lines a deleted
 * entry left behind (its add and its del become one del) and every superseded
 * edit, which is where the growth actually comes from.
 */
function compactIfNeeded() {
  if (journalLines < 2000 || journalOverhead < journalLines * 0.3) return;
  const body = [
    ...sortedEvents().map((e) => `${JSON.stringify({ op: 'add', e })}\n`),
    ...[...deleted].map(([id, at]) => `${JSON.stringify({ op: 'del', id, at })}\n`),
  ].join('');
  writeAtomic(EVENTS_FILE, body);
  journalLines = events.size + deleted.size;
  journalOverhead = 0;
  console.log(`[store] compacted events.log to ${events.size} entries and ${deleted.size} tombstone(s)`);
}

function sortedEvents() {
  return [...events.values()].sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
}

export function addEvent(input) {
  const e = {
    id: newId('e'),
    at: input.at || new Date().toISOString(),
    babyId: input.babyId,
    userId: input.userId,
    typeId: input.typeId,
    presetId: input.presetId || null,
    data: input.data && typeof input.data === 'object' ? input.data : {},
    note: typeof input.note === 'string' ? input.note : '',
    createdAt: new Date().toISOString(),
  };
  // Journal first, memory second, here and in every write below. If the append
  // throws - a full disk, a read-only remount - the client is told it failed,
  // and memory has to agree: an entry that exists only in memory shows up on
  // every phone at the next refresh, gets duplicated by the retry, and then
  // vanishes at the next restart.
  appendOp({ op: 'add', e });
  events.set(e.id, e);
  deleted.delete(e.id);
  touch();
  return e;
}

export function editEvent(id, patch) {
  const cur = events.get(id);
  if (!cur) return null;
  const allowed = ['at', 'babyId', 'userId', 'typeId', 'presetId', 'data', 'note'];
  const clean = {};
  for (const k of allowed) if (k in patch) clean[k] = patch[k];
  const next = { ...cur, ...clean, id, updatedAt: new Date().toISOString() };
  appendOp({ op: 'edit', id, patch: { ...clean, updatedAt: next.updatedAt } });
  events.set(id, next);
  journalOverhead += 1;
  touch();
  return next;
}

export function deleteEvent(id) {
  if (!events.has(id)) return false;
  const at = new Date().toISOString();
  // The instant matters as much as the id: reconciling two copies of the log
  // needs to know whether the delete happened before or after an edit on the
  // other side.
  appendOp({ op: 'del', id, at });
  events.delete(id);
  deleted.set(id, at);
  journalOverhead += 1;
  touch();
  return true;
}

/** Every deletion this install knows about, oldest first. */
export function listTombstones() {
  return [...deleted]
    .map(([id, at]) => ({ id, at }))
    .sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
}

export function getEvent(id) {
  return events.get(id) || null;
}

/**
 * Entry types the app writes itself, which are not buttons in the config: a
 * milestone in the Diary, a ticked-off task in the calendar and a doctor
 * visit. They are stored
 * and listed like any other entry; this is only for the two places that have to
 * tell the care log from the things written around it.
 */
export const SYSTEM_TYPES = { milestone: 'Milestone', task: 'Done', visit: 'Doctor visit' };
const SYSTEM_TYPE_IDS = new Set(Object.keys(SYSTEM_TYPES));

export function listEvents({ babyId, since, until, typeId, limit = 500 } = {}) {
  let out = sortedEvents();
  if (babyId && babyId !== 'all') out = out.filter((e) => e.babyId === babyId);
  if (typeId) out = out.filter((e) => e.typeId === typeId);
  if (since) out = out.filter((e) => e.at >= since);
  if (until) out = out.filter((e) => e.at <= until);
  out.reverse(); // newest first
  return limit > 0 ? out.slice(0, limit) : out;
}

export function lastEventOf(babyId, typeIds) {
  const ids = new Set(typeIds);
  for (const e of sortedEvents().reverse()) {
    if (ids.has(e.typeId) && (babyId === 'all' || e.babyId === babyId)) return e;
  }
  return null;
}

export function eventCount() {
  return events.size;
}

/**
 * When the log begins, for one baby or all of them.
 *
 * The Track screen offers windows up to a month wide and has to be able to say
 * "not enough data" rather than average a 30-day range over six days of entries
 * and call the answer a month.
 */
export function firstEventAt(babyId = 'all') {
  for (const e of sortedEvents()) {
    // A diary moment is written down for the day it happened - "first smile,
    // six weeks ago" - which may be long before anybody logged a feed. It says
    // nothing about how far back the care log goes, and must not stretch it.
    if (SYSTEM_TYPE_IDS.has(e.typeId)) continue;
    if (babyId === 'all' || e.babyId === babyId) return e.at;
  }
  return null;
}

/* ------------------------------------------------------------------- timers */

/**
 * Write a timer list to disk, and only then make it the live one - so a write
 * that fails leaves memory saying what the disk says, and the client's error
 * is the truth rather than half of it.
 */
function saveTimers(next = timers) {
  writeAtomic(TIMERS_FILE, `${JSON.stringify(next, null, 2)}\n`);
  timers = next;
}

export function listTimers() {
  return timers;
}

/** Thrown by startTimer when the request was made against a picture that is out of date. */
function timerConflict(code, message, running) {
  return Object.assign(new Error(message), { conflict: code, running: running || null });
}

/**
 * Start a timer, or re-issue a running one (switching breast sides).
 *
 * Only one timer runs per baby and button. This used to be enforced by quietly
 * replacing whatever was there, which is what made a stale phone dangerous:
 * a Start tap on a card that had not caught up threw away a feed another
 * device was timing, and a "Switch side" on a feed already stopped elsewhere
 * brought it back from the dead, to be logged a second time when stopped.
 *
 * So the caller has to say what it thinks is running:
 *
 *   - `replaces: <timer id>` re-issues that timer. If it is no longer running
 *     the answer is a `timer-gone` conflict and nothing changes.
 *   - without it, the slot has to be free, or the answer is `timer-running`.
 *
 * One exception keeps a page loaded before this change working: a re-issue
 * with no `replaces` but the running timer's exact `startedAt` is the old way
 * of switching sides, and cannot lose any time, so it is still honoured.
 */
export function startTimer(input) {
  const running = timers.find((x) => x.babyId === input.babyId && x.typeId === input.typeId) || null;
  let replaced = null;
  if (input.replaces) {
    replaced = timers.find((x) => x.id === input.replaces) || null;
    if (!replaced) {
      throw timerConflict('timer-gone', 'That timer has already been stopped or cancelled, so nothing was changed.', running);
    }
    if (running && running.id !== replaced.id) {
      throw timerConflict('timer-running', 'Another timer is already running for this baby and button, so nothing was changed.', running);
    }
  } else if (running) {
    if (input.startedAt && input.startedAt === running.startedAt) {
      replaced = running;
    } else {
      throw timerConflict('timer-running', 'This is already being timed on another device, so nothing was changed.', running);
    }
  }
  const t = {
    id: newId('t'),
    babyId: input.babyId,
    userId: input.userId,
    typeId: input.typeId,
    presetId: input.presetId || null,
    data: input.data || {},
    // A re-issue keeps the session's clock even if the caller left it out.
    startedAt: input.startedAt || replaced?.startedAt || new Date().toISOString(),
  };
  saveTimers([...timers.filter((x) => x !== replaced), t]);
  touch();
  return t;
}

/**
 * Stop a running timer and turn it into a logged event with a duration in minutes.
 *
 * The entry is journaled before the timer is let go. The other way round, a
 * failed append - a full disk - had already removed the timer, and the session
 * it was holding was lost outright with nothing left to retry.
 */
export function stopTimer(id, extra = {}) {
  const t = timers.find((x) => x.id === id);
  if (!t) return null;
  const minutes = Math.max(0, Math.round((Date.now() - new Date(t.startedAt).getTime()) / 60000));
  const event = addEvent({
    at: t.startedAt,
    babyId: t.babyId,
    userId: extra.userId || t.userId,
    typeId: t.typeId,
    presetId: t.presetId,
    data: { ...t.data, ...(extra.data || {}), duration: minutes },
    note: extra.note || '',
  });
  const rest = timers.filter((x) => x.id !== id);
  try {
    saveTimers(rest);
  } catch (err) {
    // The entry is safely in the journal, so the stop has happened and the
    // client is told so. Only timers.json is behind: drop the timer from memory
    // so it cannot be stopped - and logged - a second time, and say that a
    // restart before the disk recovers will bring it back to be cancelled.
    timers = rest;
    console.warn(`[store] logged ${event.id} but could not update timers.json (${err.message}); timer ${id} may reappear after a restart`);
  }
  return event;
}

export function cancelTimer(id) {
  if (!timers.some((x) => x.id === id)) return false;
  saveTimers(timers.filter((x) => x.id !== id));
  touch();
  return true;
}

/* -------------------------------------------------------------- alarm state */

export function getAlarmState() {
  return alarmState;
}

export function setAlarmState(id, patch) {
  // Disk first, as with the journal: a failed write must not leave a snooze or
  // a dismiss in force that the next restart forgets.
  const next = { ...alarmState, [id]: { ...(alarmState[id] || {}), ...patch } };
  writeAtomic(ALARMS_FILE, `${JSON.stringify(next, null, 2)}\n`);
  alarmState = next;
  return touch();
}

/* ------------------------------------------------------------------- backup */

/**
 * A full snapshot of everything on disk, as one object.
 *
 * PIN hashes travel with it: a restore that dropped them would silently unlock
 * every profile. They are salted scrypt hashes rather than the PINs themselves,
 * but the file is still as sensitive as the data directory - treat it that way.
 */
export const BACKUP_FORMAT = 'ultimate-baby-tracker-backup';
export const BACKUP_VERSION = 1;

export function exportBundle(app = {}) {
  return {
    format: BACKUP_FORMAT,
    formatVersion: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    app: { name: app.name, version: app.version },
    config,
    events: sortedEvents(),
    // What is *not* here any more, and when it went. An older release ignores
    // the field and restores exactly as it did before, which is why the format
    // version does not move: a bundle has to stay readable in both directions,
    // and a delete that is silently dropped by an old reader is no worse than
    // one that was never written down.
    deleted: listTombstones(),
    timers,
    alarmState,
  };
}

/** What a bundle holds, for the "restore this?" prompt. Throws if unusable. */
export function inspectBundle(bundle) {
  if (!bundle || typeof bundle !== 'object' || Array.isArray(bundle)) {
    throw new Error('That file is not a backup bundle.');
  }
  if (bundle.format !== BACKUP_FORMAT) {
    throw new Error('That file was not written by this app.');
  }
  if (Number(bundle.formatVersion) > BACKUP_VERSION) {
    throw new Error(`That backup needs a newer version of the app (format ${bundle.formatVersion}).`);
  }
  const cfg = bundle.config;
  if (!cfg || typeof cfg !== 'object' || !Array.isArray(cfg.babies) || !Array.isArray(cfg.users)) {
    throw new Error('The backup has no usable config in it.');
  }
  if (!Array.isArray(bundle.events)) {
    throw new Error('The backup has no event list in it.');
  }
  const events = bundle.events.filter((e) => e && e.id && e.at && e.typeId);
  return {
    exportedAt: bundle.exportedAt || null,
    appVersion: bundle.app?.version || null,
    babies: cfg.babies.length,
    users: cfg.users.length,
    eventTypes: (cfg.eventTypes || []).length,
    alarms: (cfg.alarms || []).length,
    events: events.length,
    skipped: bundle.events.length - events.length,
    deleted: Array.isArray(bundle.deleted) ? bundle.deleted.filter((d) => d && d.id).length : 0,
    timers: Array.isArray(bundle.timers) ? bundle.timers.length : 0,
    milks: (cfg.nutrition?.milks || []).length,
    pins: cfg.users.filter((u) => u && u.pin).length,
  };
}

/**
 * Replace everything on disk with the bundle's contents.
 *
 * The current state is written to data/pre-restore-<stamp>.json first, so a
 * restore of the wrong file is an annoyance rather than a loss.
 */
export function importBundle(bundle, app = {}) {
  const summary = inspectBundle(bundle);

  ensureDir();
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const safetyFile = path.join(DATA_DIR, `pre-restore-${stamp}.json`);
  writeAtomic(safetyFile, `${JSON.stringify(exportBundle(app), null, 2)}\n`);

  const incoming = bundle.events.filter((e) => e && e.id && e.at && e.typeId);
  // Tombstones are written after the adds, so a bundle that somehow carries an
  // id in both lists resolves the way the log itself would: the delete is the
  // later fact, and it wins.
  const tombstones = (Array.isArray(bundle.deleted) ? bundle.deleted : [])
    .filter((d) => d && d.id)
    .map((d) => ({ op: 'del', id: d.id, at: d.at || new Date().toISOString() }));
  writeAtomic(EVENTS_FILE, [
    ...incoming.map((e) => `${JSON.stringify({ op: 'add', e })}\n`),
    ...tombstones.map((op) => `${JSON.stringify(op)}\n`),
  ].join(''));

  timers = Array.isArray(bundle.timers) ? bundle.timers : [];
  saveTimers();
  alarmState = bundle.alarmState && typeof bundle.alarmState === 'object' ? bundle.alarmState : {};
  writeAtomic(ALARMS_FILE, `${JSON.stringify(alarmState, null, 2)}\n`);

  // saveConfig() carries PINs over from the config being replaced, which is the
  // wrong direction here: the bundle's own PINs must win. Write it directly.
  const restored = mergeConfig(bundle.config);
  for (const u of restored.users) delete u.hasPin;
  restored.version = CONFIG_VERSION;
  // Onward from this install's own count, whatever the bundle carried, so a
  // page still holding the pre-restore config cannot save over the restore.
  restored.configRev = configRevision() + 1;
  writeAtomic(CONFIG_FILE, `${JSON.stringify(restored, null, 2)}\n`);
  config = restored;
  PIN_ATTEMPTS.clear(); // lockout counters belong to the config we just replaced
  armNewAlarms(null, config); // a bundle from before arming was fixed may lack it

  loadEvents();
  touch();
  return { ...summary, safetyCopy: path.basename(safetyFile) };
}

/* --------------------------------------------------------------------- init */

export function init() {
  ensureDir();
  // Alarm state is read before any config save below, because a save arms
  // alarms and writes alarms.json - from an empty map, if it were not loaded.
  alarmState = readJSON(ALARMS_FILE, {});
  if (!alarmState || typeof alarmState !== 'object') alarmState = {};
  const stored = readJSON(CONFIG_FILE, null);
  config = mergeConfig(stored);
  // A config from before revisions were stored gets its first one now, so the
  // stale-save check covers the very first edit after an upgrade too. One that
  // would not parse is left where it is for a human to look at, as before.
  if (!fs.existsSync(CONFIG_FILE) || (stored && !Number.isInteger(stored.configRev))) saveConfig(config);
  loadEvents();
  compactIfNeeded();
  timers = readJSON(TIMERS_FILE, []);
  if (!Array.isArray(timers)) timers = [];
  armNewAlarms(null, config);
  console.log(`[store] ${DATA_DIR} - ${events.size} events, ${config.babies.length} babies, ${timers.length} running timer(s)`);
}
