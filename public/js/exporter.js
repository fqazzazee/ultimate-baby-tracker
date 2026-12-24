/**
 * Turning the log into files: a spreadsheet of entries, a spreadsheet of days,
 * or the whole lot as JSON.
 *
 * BUILT IN THE BROWSER, FROM THE SAME ENTRIES THE SCREENS SHOW.
 *
 * The server has always had `/api/export.csv`, and still does, for a script or
 * a `curl`. But an export somebody picks options for - which baby, how far
 * back, which buttons, which notation - is a view of the log like any other,
 * and everything a view needs is already here: `api.events` hands over any
 * range, and the field definitions say what each number is. Building the file
 * on this side means the demo and the phone app get every option the server
 * does without a line of theirs changing, and `saveFile` is the one place that
 * knows how a file leaves each of them.
 *
 * Everything in this module is a pure function of a config and a list of
 * entries. The sheet that asks the questions lives in exportsheet.js.
 *
 * ONE COLUMN PER FIELD.
 *
 * The old export packed everything a button recorded, beyond its amount and
 * its duration, into a single `details` cell as `key=value; key=value` - fine
 * for reading, useless for a pivot table. Here every field of every button in
 * the export gets its own column, headed by its label and its unit, so "Poop
 * colour" can be filtered on and "Weight (kg)" can be charted. Two buttons that
 * share a field (an Amount in cc on the bottle and on the breastfeed) share a
 * column, because to a spreadsheet they are the same measure.
 */

import {
  displayUnit, toDisplay, decimalsFor,
} from './units.js';
import { milkTypeIds } from './nutrition.js';
import { SYSTEM_TYPES, isSystemType, typeOf } from './ui.js';

/* ------------------------------------------------------------------- csv */

/**
 * One cell, quoted when it has to be.
 *
 * Text that opens with `=`, `+`, `-` or `@` is prefixed with an apostrophe: a
 * spreadsheet would otherwise run it as a formula, and a note is something a
 * person typed - or something a restored backup from somewhere else carried
 * in. A real number is left alone, so a temperature of -3 still sorts as one.
 */
function cell(v) {
  if (v === null || v === undefined) return '';
  let s = typeof v === 'number' ? (Number.isFinite(v) ? String(v) : '') : String(v);
  if (typeof v !== 'number' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/**
 * Rows to CSV text.
 *
 * CRLF between rows, which is what the format's own RFC asks for and what
 * Excel on Windows is happiest with. The byte-order mark is added by `toBlob`,
 * not here, so this stays a plain string a test can compare.
 */
export function toCSV(rows) {
  return rows.map((r) => r.map(cell).join(',')).join('\r\n');
}

/** A CSV as a file: UTF-8 with a BOM, so Excel reads the emoji and accents. */
export function csvBlob(text) {
  return new Blob(['\uFEFF', text, '\r\n'], { type: 'text/csv;charset=utf-8' });
}

export function jsonBlob(value) {
  return new Blob([`${JSON.stringify(value, null, 2)}\n`], { type: 'application/json;charset=utf-8' });
}

/* ----------------------------------------------------------------- dates */

const pad = (v) => String(v).padStart(2, '0');

/** Local `YYYY-MM-DD` - the form a spreadsheet sorts and reads as a date. */
export function localDate(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Local `HH:MM`, always 24-hour: a column of "2:04 PM" sorts as text. */
export function localTime(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/* ---------------------------------------------------------------- lookups */

const nameOf = (list, id, key = 'name') => (list || []).find((x) => x.id === id)?.[key] || id || '';

/** Every type that could appear in an export: the buttons, then the app's own. */
export function exportableTypes(cfg) {
  const buttons = (cfg.eventTypes || []).slice()
    .sort((a, b) => (a.order ?? 999) - (b.order ?? 999));
  return [...buttons, ...Object.values(SYSTEM_TYPES)];
}

/** Keys an entry carries that are bookkeeping rather than something recorded. */
const INTERNAL_KEYS = new Set([
  'taskId', 'taskDue', 'emoji', 'key', 'category', 'firstSide',
  'kind', 'timed', 'growthId', 'nextTaskId', 'nextTime', 'nextTitle',
]);

/**
 * A number as this export writes it: converted, and rounded to what the unit
 * is worth showing. Returned as a number so the spreadsheet can add it up.
 */
function shownNumber(value, unit, system) {
  const n = toDisplay(value, unit, system);
  if (!Number.isFinite(n)) return '';
  return Number(n.toFixed(Math.max(2, decimalsFor(unit, system, 2))));
}

/* --------------------------------------------------------------- entries */

/**
 * The columns the fields of these entries need, in button order.
 *
 * Keyed by field key and the unit it will be written in, so a column never
 * mixes two units, and built only from buttons that actually appear - an
 * export of diapers does not arrive with thirty empty columns for everything
 * else the app can record.
 */
function fieldColumns(cfg, events, system) {
  const used = new Set(events.map((e) => e.typeId));
  const cols = new Map();
  for (const type of exportableTypes(cfg)) {
    if (!used.has(type.id)) continue;
    const fields = type.fields || [];
    for (const f of fields) {
      // The milk picker's hidden twin is reported beside it, not as a field.
      const unit = f.type === 'number' ? displayUnit(f.unit || '', system)
        : f.type === 'duration' ? 'min' : '';
      const id = `${f.key}|${unit}`;
      if (cols.has(id)) continue;
      const label = f.label || f.key;
      cols.set(id, { id, key: f.key, unit, label: unit ? `${label} (${unit})` : label });
    }
  }
  // Two different fields can share a label ("Note" on two buttons, with keys
  // that differ). A spreadsheet needs to tell them apart.
  const seen = new Map();
  for (const c of cols.values()) {
    const n = (seen.get(c.label) || 0) + 1;
    seen.set(c.label, n);
    if (n > 1) c.label = `${c.label} [${c.key}]`;
  }
  return [...cols.values()];
}

/** One field of one entry, as a cell. */
function fieldCell(field, value, system) {
  if (value === undefined || value === null || value === '') return '';
  if (field.type === 'toggle') return value ? 'yes' : '';
  if (field.type === 'number') return shownNumber(value, field.unit || '', system);
  if (field.type === 'duration') return Number.isFinite(Number(value)) ? Number(value) : '';
  // A list - the vaccines given at a visit - is one cell, not a column each.
  if (Array.isArray(value)) return value.join('; ');
  return String(value);
}

/**
 * One row per entry, oldest first.
 *
 * `date` and `time` are local and separate, because that is what a spreadsheet
 * can sort, filter and group by without a formula; `when_iso` is the exact
 * instant in UTC for anything that wants it back. `id` is the entry's own, so
 * a row can be matched to the log it came from.
 */
export function entryRows(cfg, events, { system = 'metric' } = {}) {
  const list = events.slice().sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
  const cols = fieldColumns(cfg, list, system);
  const header = [
    'date', 'time', 'baby', 'who', 'what', 'button',
    ...cols.map((c) => c.label),
    'note', 'other', 'when_iso', 'id',
  ];
  const rows = [header];

  for (const e of list) {
    const type = typeOf(cfg, e.typeId);
    const data = e.data || {};
    const fields = type.fields || [];
    const byColumn = new Map();
    const known = new Set();
    for (const f of fields) {
      known.add(f.key);
      const unit = f.type === 'number' ? displayUnit(f.unit || '', system)
        : f.type === 'duration' ? 'min' : '';
      byColumn.set(`${f.key}|${unit}`, fieldCell(f, data[f.key], system));
      if (f.optionsFrom === 'milks') known.add(`${f.key}Id`);
    }
    // Whatever an entry holds that its button no longer declares - the data of
    // a field since deleted, a timer's leftovers - is kept rather than lost.
    const other = Object.entries(data)
      .filter(([key, v]) => !known.has(key) && !INTERNAL_KEYS.has(key)
        && v !== '' && v !== null && v !== undefined)
      .map(([key, v]) => `${key}=${typeof v === 'object' ? JSON.stringify(v) : v}`)
      .join('; ');
    const preset = (type.presets || []).find((p) => p.id === e.presetId);

    rows.push([
      localDate(e.at),
      localTime(e.at),
      nameOf(cfg.babies, e.babyId),
      nameOf(cfg.users, e.userId),
      type.label || e.typeId,
      preset?.label || '',
      ...cols.map((c) => byColumn.get(c.id) ?? ''),
      e.note || '',
      other,
      e.at,
      e.id || '',
    ]);
  }
  return rows;
}

/* ------------------------------------------------------------ daily sheet */

/**
 * One row per baby per day: the figures a check-up asks for, as a table.
 *
 * The same definitions the Statistics screen uses - a feed is any button that
 * counts as milk, pumping is kept away from intake - with one honest
 * difference: a sleep is counted on the day it began. Splitting a night across
 * two rows is right for a chart and wrong for a table somebody is going to add
 * a column to. Buttons of your own get a count each.
 *
 * Days with nothing logged between the first and last are left out rather than
 * written as rows of zeros: an empty row says "nothing happened", and what
 * happened is that nobody opened the app.
 */
export function dailyRows(cfg, events, { system = 'metric' } = {}) {
  const milk = milkTypeIds(cfg);
  const vol = displayUnit('cc', system);
  const special = new Set([...milk, 'diaper', 'sleep', 'pump']);
  const present = new Set(events.map((e) => e.typeId));
  const others = exportableTypes(cfg).filter((t) => !special.has(t.id) && present.has(t.id));

  const days = new Map();
  for (const e of events) {
    const date = localDate(e.at);
    if (!date) continue;
    const key = `${date}|${e.babyId}`;
    let row = days.get(key);
    if (!row) {
      row = {
        date, babyId: e.babyId, entries: 0, feeds: 0, ml: 0, unmeasured: 0, nursingMin: 0,
        wet: 0, dirty: 0, sleepMin: 0, sleeps: 0, longestSleep: 0, pumpMl: 0, pumps: 0,
        counts: new Map(),
      };
      days.set(key, row);
    }
    const d = e.data || {};
    row.entries += 1;
    if (milk.has(e.typeId)) {
      row.feeds += 1;
      const amount = Number(d.amount) || 0;
      if (amount > 0) row.ml += amount; else row.unmeasured += 1;
      const sides = (Number(d.leftMin) || 0) + (Number(d.rightMin) || 0);
      // A timed feed's own length, or its two sides when that is all it has.
      if (!d.milk) row.nursingMin += Number(d.duration) > 0 ? Number(d.duration) : sides;
    }
    if (e.typeId === 'diaper') {
      if (d.pee) row.wet += 1;
      if (d.poop) row.dirty += 1;
    }
    if (e.typeId === 'sleep') {
      const mins = Number(d.duration) || 0;
      row.sleeps += 1;
      row.sleepMin += mins;
      row.longestSleep = Math.max(row.longestSleep, mins);
    }
    if (e.typeId === 'pump') {
      row.pumps += 1;
      row.pumpMl += Number(d.amount) || 0;
    }
    if (!special.has(e.typeId)) row.counts.set(e.typeId, (row.counts.get(e.typeId) || 0) + 1);
  }

  const header = [
    'date', 'baby', 'entries', 'feeds', `milk_in (${vol})`, 'feeds_without_volume', 'nursing_min',
    'wet_diapers', 'dirty_diapers', 'sleeps', 'sleep_hours', 'longest_sleep_min',
    'pump_sessions', `pumped (${vol})`,
    ...others.map((t) => `${t.label} (count)`),
  ];
  const sorted = [...days.values()].sort((a, b) => (a.date === b.date
    ? nameOf(cfg.babies, a.babyId).localeCompare(nameOf(cfg.babies, b.babyId))
    : a.date.localeCompare(b.date)));

  return [header, ...sorted.map((r) => [
    r.date,
    nameOf(cfg.babies, r.babyId),
    r.entries,
    r.feeds,
    shownNumber(r.ml, 'cc', system),
    r.unmeasured,
    r.nursingMin,
    r.wet,
    r.dirty,
    r.sleeps,
    Math.round((r.sleepMin / 60) * 100) / 100,
    r.longestSleep,
    r.pumps,
    shownNumber(r.pumpMl, 'cc', system),
    ...others.map((t) => r.counts.get(t.id) || 0),
  ])];
}

/* ------------------------------------------------------------------ json */

/**
 * Everything in the range as one JSON document, for a program rather than a
 * spreadsheet.
 *
 * Not a backup: it carries no PINs, no alarm state and no settings, and it
 * cannot be restored. It is the entries exactly as stored - units and all -
 * with the names a reader needs to make sense of the ids beside them, and the
 * field definitions that say what each number is.
 */
export function exportDocument(cfg, events, meta = {}) {
  const list = events.slice().sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
  const used = new Set(list.map((e) => e.typeId));
  return {
    format: 'ultimate-baby-tracker-export',
    formatVersion: 1,
    exportedAt: new Date().toISOString(),
    app: meta.app || null,
    range: { from: meta.from || null, to: meta.to || null },
    note: 'Values are in the unit each field declares (cc, kg, cm, min), whatever the app is set to show.',
    babies: (cfg.babies || []).map(({ id, name, birthDate, gender }) => ({ id, name, birthDate: birthDate || null, gender: gender || null })),
    people: (cfg.users || []).map(({ id, name }) => ({ id, name })),
    buttons: exportableTypes(cfg).filter((t) => used.has(t.id)).map((t) => ({
      id: t.id,
      label: t.label,
      system: isSystemType(t.id) || undefined,
      fields: (t.fields || []).map(({ key, label, type, unit }) => ({ key, label, type, unit: unit || undefined })),
    })),
    entries: list.map((e) => ({
      id: e.id,
      at: e.at,
      baby: nameOf(cfg.babies, e.babyId),
      babyId: e.babyId,
      who: nameOf(cfg.users, e.userId),
      userId: e.userId,
      what: typeOf(cfg, e.typeId).label,
      typeId: e.typeId,
      presetId: e.presetId || null,
      data: e.data || {},
      note: e.note || '',
    })),
  };
}

/* ------------------------------------------------------------- filtering */

/**
 * The entries an export asked for, out of a slice that may hold more.
 *
 * `from` and `to` are local `YYYY-MM-DD` days, both inclusive, either may be
 * empty. `typeIds` is a Set, or null for every kind.
 */
export function selectEvents(events, { from = '', to = '', typeIds = null, babyId = 'all' } = {}) {
  return (events || []).filter((e) => {
    if (babyId && babyId !== 'all' && e.babyId !== babyId) return false;
    if (typeIds && !typeIds.has(e.typeId)) return false;
    const day = localDate(e.at);
    if (from && day < from) return false;
    if (to && day > to) return false;
    return true;
  });
}
