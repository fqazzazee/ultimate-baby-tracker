/**
 * History: the whole log, as far back as it goes.
 *
 * THIS SCREEN USED TO STOP AT THIRTY DAYS. It drew from the same payload as
 * the Track screen, which the server caps at ninety days and a few thousand
 * entries, so "what was she doing at this age?" - the question a second baby
 * makes you ask of the first one's log - had no answer short of a CSV export.
 *
 * It now keeps a slice of its own, the way Statistics does, fetched through
 * `api.events` only while the tab is open:
 *
 *  - a range - today, a week, a month, three months, or all of it;
 *  - or one named day, for "what happened on the 3rd of March", with a step
 *    either side of it.
 *
 * A whole log can be tens of thousands of entries. Fetching that is one
 * request and a second or two; drawing it is the part that would hurt, so the
 * list is rendered a fortnight of days at a time with a button for more.
 * Search and the type chips run over everything fetched, not over what is
 * drawn - searching "rash" finds the note from five months ago whether or not
 * you had scrolled that far.
 */

import { state, config, currentBaby, offlineBar } from './core.js';
import { api } from './api.js';
import { esc, fmtMinutes } from './util.js';
import {
  typeOf, userOf, toneStyle, activeTypes, trackedMetrics, SYSTEM_TYPES,
} from './ui.js';
import { milkTypeIds } from './nutrition.js';
import { unitSystem, fmtQty } from './units.js';
import { entryRow } from './views.js';
import { dayKeyOf, addDaysKey, parseDay } from './schedule.js';
import { ageText } from './milestones.js';

export const HISTORY_RANGES = [
  { value: 1, label: 'Today' },
  { value: 7, label: '7d' },
  { value: 30, label: '30d' },
  { value: 90, label: '90d' },
  { value: 'all', label: 'All' },
];

/** How many days of the list are drawn at first, and per "show older" tap. */
export const HISTORY_PAGE = 14;

/**
 * The most entries asked for in one go. Far above any real log - at a busy
 * forty entries a day this is thirteen years - and there so that a request can
 * never be unbounded. If it is ever reached the screen says so.
 */
const FETCH_LIMIT = 200000;

export const historyScope = () => `${state.babyId || 'all'}|${state.historyRange}|${
  state.historyRange === 'day' ? state.historyDay : ''}`;

/** The server's revision is part of it, so a new entry refetches the slice. */
export const historyKey = () => `${historyScope()}|${state.data?.rev ?? ''}`;

/** The first and last local day the current range covers; null means open. */
export function historySpan() {
  const today = dayKeyOf();
  const range = state.historyRange;
  if (range === 'day') {
    const day = parseDay(state.historyDay) ? state.historyDay : today;
    return { from: day, to: day };
  }
  if (range === 'all') return { from: null, to: today };
  const days = Math.max(1, Number(range) || 7);
  return { from: addDaysKey(today, -(days - 1)), to: today };
}

const startOf = (key) => parseDay(key);
const endOf = (key) => {
  const d = parseDay(key);
  d.setHours(23, 59, 59, 999);
  return d;
};

export async function loadHistory() {
  const key = historyKey();
  const scope = historyScope();
  const { from, to } = historySpan();
  try {
    const params = { babyId: state.babyId || 'all', limit: FETCH_LIMIT };
    if (from) params.since = startOf(from).toISOString();
    // Only a single day has a far end worth sending: every other range runs up
    // to now. The filter below repeats it, for a backend that ignores `until`.
    if (state.historyRange === 'day') params.until = endOf(to).toISOString();
    const { events: all } = await api.events(params);
    // The range was changed while this was in flight; the newer request, not
    // this one, is the one whose answer belongs on screen.
    if (scope !== historyScope()) return;
    const events = (all || []).filter((e) => {
      const day = dayKeyOf(e.at);
      return (!from || day >= from) && day <= to;
    });
    state.history = {
      key, scope, events, loading: false, error: null, capped: (all || []).length >= FETCH_LIMIT,
    };
  } catch (err) {
    state.history = { ...state.history, key, scope, loading: false, error: err.message };
  }
}

/* ---------------------------------------------------------------- filters */

/** Everything about an entry a person might type to find it, lower-cased. */
function haystack(e, cfg) {
  const type = typeOf(cfg, e.typeId);
  const preset = (type.presets || []).find((p) => p.id === e.presetId);
  // Lists count too: a visit is found by the name of a vaccine given at it.
  const values = Object.values(e.data || {}).flat()
    .filter((v) => typeof v === 'string' || typeof v === 'number');
  return [
    type.label, preset?.label, ...values, e.note, userOf(cfg, e.userId)?.name,
  ].filter((v) => v !== undefined && v !== null && v !== '').join(' ').toLowerCase();
}

/** The slice with the type chip and the search box applied. */
function filtered(cfg) {
  let list = state.history.events || [];
  if (state.babyId) list = list.filter((e) => e.babyId === state.babyId);
  if (state.historyType !== 'all') list = list.filter((e) => e.typeId === state.historyType);
  const words = state.historyQuery.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length) {
    list = list.filter((e) => {
      const hay = haystack(e, cfg);
      return words.every((w) => hay.includes(w));
    });
  }
  return list;
}

const narrowed = () => state.historyType !== 'all' || state.historyQuery.trim() !== '';

/* ------------------------------------------------------------ day summary */

/**
 * One day in a line:
 * "6 feeds · 540 ml · 180 ml pumped · 5 wet · 2 dirty · 13h 20m sleep".
 *
 * The figures the Track screen's overview shows for today, for every day - so
 * scrolling back through a month is a way of reading it, not just of finding
 * one entry. Only what Setup is tracking, and only what is not zero.
 *
 * Pumped milk is a figure of its own and says so: it came out, and the bottle
 * it becomes is counted as a feed when it is given. Before 1.15.0 the Pump
 * chip was how a day's pumped total was read off this screen, and this is
 * where that total lives now.
 */
function daySummary(list, cfg, on, milk, sys) {
  let feeds = 0; let ml = 0; let wet = 0; let dirty = 0; let sleep = 0; let pumped = 0;
  for (const e of list) {
    const d = e.data || {};
    if (e.typeId === 'pump') pumped += Number(d.amount) || 0;
    if (milk.has(e.typeId)) {
      feeds += 1;
      ml += Number(d.amount) || 0;
    }
    if (e.typeId === 'diaper') {
      if (d.pee) wet += 1;
      if (d.poop) dirty += 1;
    }
    if (e.typeId === 'sleep') sleep += Number(d.duration) || 0;
  }
  return [
    on.feeds && feeds ? `${feeds} feed${feeds === 1 ? '' : 's'}` : '',
    on.feeds && ml ? fmtQty(ml, 'cc', sys, 0) : '',
    on.pump && pumped ? `${fmtQty(pumped, 'cc', sys, 0)} pumped` : '',
    on.diapers && wet ? `${wet} wet` : '',
    on.diapers && dirty ? `${dirty} dirty` : '',
    on.sleep && sleep ? `${fmtMinutes(sleep)} sleep` : '',
  ].filter(Boolean).join(' · ');
}

/** "Wed 3 Mar 2026" - with the year, because this list can cross several. */
function dayTitle(key) {
  const today = dayKeyOf();
  if (key === today) return 'Today';
  if (key === addDaysKey(today, -1)) return 'Yesterday';
  const d = parseDay(key);
  const sameYear = key.slice(0, 4) === today.slice(0, 4);
  return d.toLocaleDateString([], {
    weekday: 'short', day: 'numeric', month: 'short', ...(sameYear ? {} : { year: 'numeric' }),
  });
}

/* ----------------------------------------------------------------- render */

/**
 * The list itself, apart from the controls above it.
 *
 * Separate so the search box can redraw it on every keystroke without
 * redrawing itself - which would throw the keyboard away mid-word.
 */
export function historyListHTML() {
  const cfg = config();
  const baby = currentBaby();
  const list = filtered(cfg);
  const total = (state.history.events || []).filter((e) => !state.babyId || e.babyId === state.babyId);

  if (!list.length) {
    if (narrowed() && total.length) {
      return `<div class="empty"><span class="big">🔎</span>Nothing in this range matches.
        <div style="margin-top:12px"><button class="btn sm" data-act="history-clear">Clear the filter</button></div></div>`;
    }
    return `<div class="empty"><span class="big">🧸</span>Nothing logged ${
      state.historyRange === 'day' ? 'on this day' : 'in this range'} yet.</div>`;
  }

  // Newest first, as the slice is. A Map keeps the days in that order.
  const groups = new Map();
  for (const e of list) {
    const key = dayKeyOf(e.at);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(e);
  }
  // The unfiltered day, for its summary line: a day's feeds are its feeds
  // whether or not the list is currently showing only diapers.
  const whole = new Map();
  if (!narrowed()) {
    for (const [key, items] of groups) whole.set(key, items);
  } else {
    for (const e of total) {
      const key = dayKeyOf(e.at);
      if (!groups.has(key)) continue;
      if (!whole.has(key)) whole.set(key, []);
      whole.get(key).push(e);
    }
  }

  const on = trackedMetrics(cfg);
  const milk = milkTypeIds(cfg);
  const sys = unitSystem(cfg);
  const days = [...groups.entries()];
  const shown = days.slice(0, state.historyShown);
  const rest = days.length - shown.length;

  const body = shown.map(([key, items]) => {
    const all = whole.get(key) || items;
    const count = narrowed()
      ? `${items.length} of ${all.length}`
      : `${items.length} ${items.length === 1 ? 'entry' : 'entries'}`;
    const summary = daySummary(all, cfg, on, milk, sys);
    const age = baby?.birthDate && key !== dayKeyOf() ? ageText(baby.birthDate, parseDay(key)) : '';
    return `
      <div class="day-head">
        <span>${esc(dayTitle(key))}</span>
        <span class="muted small">${esc(count)}${age ? ` · ${esc(age)}` : ''}</span>
      </div>
      ${summary ? `<div class="day-sum small muted">${esc(summary)}</div>` : ''}
      ${items.map((e) => entryRow(e, cfg, { ago: key >= addDaysKey(dayKeyOf(), -1) })).join('')}`;
  }).join('');

  return `
    ${body}
    ${rest > 0 ? `
      <button class="btn wide" data-act="history-more" style="margin-top:8px">
        Show older days <span class="small muted">· ${rest} more</span>
      </button>` : ''}`;
}

/** The count line under the controls: what the list below is a list of. */
function scopeLine() {
  const total = (state.history.events || []).filter((e) => !state.babyId || e.babyId === state.babyId);
  if (!total.length) return '';
  const first = total[total.length - 1];
  const fmt = (iso) => new Date(iso).toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' });
  const days = new Set(total.map((e) => dayKeyOf(e.at))).size;
  if (state.historyRange === 'all') {
    return `${total.length.toLocaleString()} entries on ${days.toLocaleString()} day${days === 1 ? '' : 's'}, going back to ${fmt(first.at)}.`;
  }
  if (state.historyRange === 'day' || state.historyRange === 1) return '';
  return `${total.length.toLocaleString()} entries on ${days} day${days === 1 ? '' : 's'}.`;
}

export function renderHistory() {
  const cfg = config();
  const baby = currentBaby();
  const today = dayKeyOf();
  const range = state.historyRange;
  const day = range === 'day' && parseDay(state.historyDay) ? state.historyDay : '';

  // Chips for the buttons in use, plus the app's own kinds once there is one
  // of them to find - a filter for milestones on a log that has none is noise.
  const present = new Set((state.history.events || []).map((e) => e.typeId));
  const chipTypes = [
    ...activeTypes(cfg),
    ...Object.values(SYSTEM_TYPES).filter((t) => present.has(t.id) || state.historyType === t.id),
  ];

  const controls = `
    <div class="seg" style="margin-bottom:10px">
      ${HISTORY_RANGES.map((r) => `
        <button data-act="history-range" data-range="${r.value}"
          aria-pressed="${range === r.value}">${r.label}</button>`).join('')}
    </div>
    <div class="hist-tools">
      <div class="hist-day" role="group" aria-label="Jump to a day">
        <button class="icon-btn sm" data-act="history-step" data-step="-1"
          title="The day before" aria-label="The day before">‹</button>
        <input type="date" id="history-day" data-history-day max="${today}" value="${esc(day)}"
          aria-label="Jump to a day">
        <button class="icon-btn sm" data-act="history-step" data-step="1" ${!day || day >= today ? 'disabled' : ''}
          title="The day after" aria-label="The day after">›</button>
      </div>
      <input type="search" id="history-search" data-history-search class="hist-search"
        placeholder="Search notes and entries…" value="${esc(state.historyQuery)}"
        aria-label="Search this range" autocomplete="off">
    </div>
    <div class="chip-strip" style="padding-left:0;padding-right:0">
      <button class="chip" data-act="filter-type" data-type="all" aria-pressed="${state.historyType === 'all'}">All</button>
      ${chipTypes.map((t) => `
        <button class="chip" style="${toneStyle(t.tone)}" data-act="filter-type" data-type="${esc(t.id)}"
          aria-pressed="${state.historyType === t.id}">${esc(t.emoji)} ${esc(t.system ? `${t.label}${t.id === 'milestone' ? 's' : ''}` : t.label)}</button>`).join('')}
    </div>`;

  let body;
  if (state.history.error) {
    body = `<div class="empty"><span class="big">⚠️</span>${esc(state.history.error)}</div>`;
  } else if (state.history.loading || state.history.scope !== historyScope()) {
    // The second half covers the instant between asking for another range and
    // the request for it starting: without it the old range's entries sit
    // under the new range's heading for a frame.
    body = '<div class="empty"><span class="big">📖</span>Reading the log…</div>';
  } else {
    const line = scopeLine();
    body = `
      ${line ? `<p class="small muted" style="margin:0 4px 6px">${esc(line)}</p>` : ''}
      ${state.history.capped ? `
        <div class="notice">Only the newest ${FETCH_LIMIT.toLocaleString()} entries are listed.
          Pick a shorter range, or jump to a day, to see older ones.</div>` : ''}
      <div id="history-list">${historyListHTML()}</div>`;
  }

  return `
    ${offlineBar()}
    <div class="wrap">
      <div class="section-title">History${baby ? ` · ${esc(baby.name)}` : ''}</div>
      ${controls}
      ${body}
      <button class="btn wide" data-act="export" style="margin-top:14px">⬇️ Export…
        <span class="small muted">· a spreadsheet or JSON, any range, all time</span></button>
    </div>`;
}

/**
 * The two controls a delegated click cannot serve: typing and picking a date.
 * Called by app.js after every render of this tab.
 */
export function wireHistory(root, { onDay }) {
  const search = root.querySelector('[data-history-search]');
  search?.addEventListener('input', () => {
    state.historyQuery = search.value;
    // A search starts from the top of what it found.
    state.historyShown = HISTORY_PAGE;
    const list = root.querySelector('#history-list');
    if (list) list.innerHTML = historyListHTML();
  });
  const day = root.querySelector('[data-history-day]');
  day?.addEventListener('change', () => { if (day.value) onDay(day.value); });
}
