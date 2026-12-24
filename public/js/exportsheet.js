/**
 * The export sheet: what to export, how far back, and in what shape.
 *
 * Four questions, each with an answer already chosen, so the common case is
 * still one tap on "Export": every entry for this baby, all time, as a
 * spreadsheet. The builders are in exporter.js; this file only asks and saves.
 *
 * "All time" really is all of it. The server caps the payload the screens are
 * drawn from, but `api.events` hands over any range it is asked for, and the
 * file is assembled here - which is also why this works unchanged in the demo
 * and the phone app, where there is no server to ask for a CSV.
 */

import {
  state, config, currentBaby, openSheet, closeSheet, repaintSheet, toast,
} from './core.js';
import { api, saveFile } from './api.js';
import { esc } from './util.js';
import { toneStyle } from './ui.js';
import { unitSystem, systemHint } from './units.js';
import { dayKeyOf, addDaysKey, parseDay } from './schedule.js';
import {
  entryRows, dailyRows, exportDocument, exportableTypes, selectEvents,
  toCSV, csvBlob, jsonBlob,
} from './exporter.js';

const FORMATS = [
  { value: 'entries', label: 'Every entry', ext: 'csv', hint: 'One row per entry, one column per field. For a spreadsheet.' },
  { value: 'daily', label: 'Day by day', ext: 'csv', hint: 'One row per day: feeds, volume, diapers, sleep. For a check-up or a chart of your own.' },
  { value: 'json', label: 'JSON', ext: 'json', hint: 'Everything exactly as stored, for a program. Not a backup — that is Setup → Data.' },
];

const RANGES = [
  { value: 'all', label: 'All time' },
  { value: '7', label: '7 days' },
  { value: '30', label: '30 days' },
  { value: '90', label: '90 days' },
  { value: 'custom', label: 'Dates…' },
];

let draft = null;

/** The local days a range choice stands for; empty string means open-ended. */
function spanOf(d) {
  const today = dayKeyOf();
  if (d.range === 'all') return { from: '', to: '' };
  if (d.range === 'view') return { from: d.view.from || '', to: d.view.to || '' };
  if (d.range === 'custom') {
    // Typed the wrong way round is still a range; nobody means "no days".
    const a = parseDay(d.from) ? d.from : '';
    const b = parseDay(d.to) ? d.to : '';
    return a && b && a > b ? { from: b, to: a } : { from: a, to: b };
  }
  return { from: addDaysKey(today, -(Number(d.range) - 1)), to: today };
}

const slugOf = (text) => String(text || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'baby';

function sheetHTML(cfg) {
  const baby = currentBaby();
  const types = exportableTypes(cfg);
  const d = draft;
  const format = FORMATS.find((f) => f.value === d.format);
  const ranges = d.view ? [{ value: 'view', label: d.view.label }, ...RANGES] : RANGES;

  return `
    <h3>⬇️ Export</h3>

    <label class="field"><span class="lab">What</span>
      <div class="seg">
        ${FORMATS.map((f) => `
          <button type="button" data-x="format" data-value="${f.value}"
            aria-pressed="${f.value === d.format}">${esc(f.label)}</button>`).join('')}
      </div>
      <span class="small muted">${esc(format.hint)}</span>
    </label>

    <label class="field"><span class="lab">How far back</span>
      <div class="preset-row">
        ${ranges.map((r) => `
          <button type="button" class="btn sm" data-x="range" data-value="${esc(r.value)}"
            aria-pressed="${r.value === d.range}">${esc(r.label)}</button>`).join('')}
      </div>
      ${d.range === 'custom' ? `
        <div class="row" style="margin-top:8px;gap:8px;flex-wrap:wrap">
          <input type="date" data-x-date="from" value="${esc(d.from)}" max="${dayKeyOf()}" aria-label="From" style="flex:1 1 9rem">
          <span class="muted small">to</span>
          <input type="date" data-x-date="to" value="${esc(d.to)}" max="${dayKeyOf()}" aria-label="To" style="flex:1 1 9rem">
        </div>` : ''}
    </label>

    ${cfg.babies.length > 1 ? `
    <label class="field"><span class="lab">Whose</span>
      <div class="seg">
        <button type="button" data-x="baby" data-value="one" aria-pressed="${d.baby === 'one'}">${esc(baby?.emoji || '👶')} ${esc(baby?.name || 'This baby')}</button>
        <button type="button" data-x="baby" data-value="all" aria-pressed="${d.baby === 'all'}">Every baby</button>
      </div>
    </label>` : ''}

    <label class="field"><span class="lab">Which entries</span>
      <div class="preset-row">
        <button type="button" class="btn sm" data-x="type" data-value="all" aria-pressed="${d.types === null}">Everything</button>
        ${types.map((t) => `
          <button type="button" class="btn sm" style="${toneStyle(t.tone)}" data-x="type" data-value="${esc(t.id)}"
            aria-pressed="${d.types !== null && d.types.has(t.id)}">${esc(t.emoji)} ${esc(t.label)}</button>`).join('')}
      </div>
    </label>

    <p class="small muted" style="margin:0 0 4px">
      ${d.format === 'json'
        ? 'JSON keeps every value in the unit it was stored in.'
        : `Amounts are written in <b>${esc(systemHint(unitSystem(cfg)))}</b>, as the app is set. Dates and times are this device's local time, with the exact instant in its own column.`}
    </p>

    <div class="sheet-actions">
      <button class="btn" data-close type="button">Cancel</button>
      <button class="btn primary" data-x-go type="button">Export</button>
    </div>`;
}

async function run(cfg) {
  const d = draft;
  const baby = currentBaby();
  const babyId = d.baby === 'all' || !baby ? 'all' : baby.id;
  const { from, to } = spanOf(d);

  const params = { babyId, limit: 1000000 };
  if (from) params.since = parseDay(from).toISOString();
  const { events: all } = await api.events(params);
  const events = selectEvents(all, { from, to, typeIds: d.types, babyId });

  if (!events.length) {
    return toast({ icon: '🧸', text: 'Nothing to export in that range', tone: 'peach' });
  }

  const system = unitSystem(cfg);
  const format = FORMATS.find((f) => f.value === d.format);
  let blob;
  if (d.format === 'json') {
    blob = jsonBlob(exportDocument(cfg, events, { app: state.data?.app || null, from, to }));
  } else {
    const rows = d.format === 'daily' ? dailyRows(cfg, events, { system }) : entryRows(cfg, events, { system });
    blob = csvBlob(toCSV(rows));
  }

  // The file says what is in it: whose, which shape, and the days it covers -
  // taken from the entries, so "all time" is named by its real first day.
  const first = dayKeyOf(events.reduce((a, e) => (e.at < a ? e.at : a), events[0].at));
  const last = dayKeyOf(events.reduce((a, e) => (e.at > a ? e.at : a), events[0].at));
  const who = babyId === 'all' ? 'all-babies' : slugOf(baby.name);
  const name = `baby-tracker-${who}-${d.format}-${first}${last === first ? '' : `_to_${last}`}.${format.ext}`;

  await saveFile(blob, name);
  closeSheet();
  toast({
    icon: '⬇️',
    text: `Exported <b>${events.length.toLocaleString()}</b> ${events.length === 1 ? 'entry' : 'entries'} · ${esc(first)}${last === first ? '' : ` to ${esc(last)}`}`,
    tone: 'sky',
  });
}

/**
 * Open the sheet. `view` offers "what this screen is showing" as a range -
 * `{ label, from, to }` in local days - and `types` pre-picks some kinds, which
 * is how the Diary's export button asks for milestones only.
 */
export function openExportSheet({ view = null, types = null } = {}) {
  const cfg = config();
  draft = {
    format: 'entries',
    range: 'all',
    from: addDaysKey(dayKeyOf(), -29),
    to: dayKeyOf(),
    baby: 'one',
    types: types ? new Set(types) : null,
    view,
  };

  openSheet(sheetHTML(cfg), (sheet) => {
    const wire = () => {
      sheet.querySelectorAll('[data-x-date]').forEach((el) => {
        el.addEventListener('change', () => { draft[el.dataset.xDate] = el.value; });
      });
    };
    wire();

    sheet.addEventListener('click', async (ev) => {
      const go = ev.target.closest('[data-x-go]');
      if (go) {
        go.disabled = true;
        go.textContent = 'Reading the log…';
        try {
          await run(cfg);
        } catch (err) {
          toast({ icon: '⚠️', text: esc(err.message || 'Could not export'), tone: 'peach' });
        }
        if (go.isConnected) {
          go.disabled = false;
          go.textContent = 'Export';
        }
        return;
      }
      const b = ev.target.closest('[data-x]');
      if (!b) return;
      const { x, value } = b.dataset;
      if (x === 'type') {
        if (value === 'all') {
          draft.types = null;
        } else {
          const set = new Set(draft.types || []);
          if (set.has(value)) set.delete(value); else set.add(value);
          draft.types = set.size ? set : null;
        }
      } else {
        draft[x] = value;
      }
      // Redrawn whole rather than patched: four small groups, and a hint under
      // one of them that depends on another.
      repaintSheet(sheet, sheetHTML(cfg));
      wire();
    });
  });
}
