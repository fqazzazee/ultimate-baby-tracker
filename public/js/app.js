/** Entry point: shell chrome, routing, event delegation and the alarm loop. */

import {
  state, config, currentBaby, currentUser, settings,
  refresh, render, setRenderer, saveConfig, toast, closeSheet, sheetOpen,
  quickLog, openLogSheet, stopRunningTimer, cancelRunningTimer, switchFeedSide, applyTheme,
  isUnlocked, lockProfile, onRefresh, setUnlocker,
} from './core.js';
import { api, subscribe } from './api.js';
import * as sound from './sound.js';
import {
  registerWorker, showAlarm, requestPermission, notifyState, permissionText,
} from './notify.js';
import { $, esc, store, fmtClock, fmtSpan, babyAge, ringState } from './util.js';
import { toneStyle, typeOf } from './ui.js';
import {
  renderTrack, alarmsBody, openNutrientSheet,
  loadNutrition, nutritionKey,
} from './views.js';
import {
  renderHistory, wireHistory, loadHistory, historyKey, historyScope, historySpan,
  HISTORY_RANGES, HISTORY_PAGE,
} from './history.js';
import { openExportSheet } from './exportsheet.js';
import {
  renderDiary, loadDiary, diaryKey, diaryScope, openMilestoneSheet, printDiary, DIARY_VIEWS,
} from './diary.js';
import {
  renderPlan, loadPlan, planKey, planScope, planMonth, openTaskSheet, completeTask,
  checkTaskReminders, taskAlarms, answerTaskAlarm,
} from './calendar.js';
import { MILESTONE_TYPE } from './milestones.js';
import { VISIT_TYPE } from './visits.js';
import { openVisitSheet, printHealthRecord } from './health.js';
import { dayKeyOf, addDaysKey, addMonths, parseDay } from './schedule.js';
import { unitMix } from './units.js';
import {
  renderStats, loadStats, statsKey, statsScope, statsDaysShown,
} from './stats.js';
import { openReportSheet } from './report.js';
import { toggleTable, downloadChart } from './charts.js';
import { wireTips } from './tips.js';
import {
  renderSetup, wireSetup, downloadBackup, restoreBackup,
  openBabySheet, openUserSheet, openTypeSheet, openAlarmSheet, openMilkSheet,
  openUnitSheet, unlockProfile, runBackupNow,
} from './settings.js';

/*
 * Six tabs, which is as many as a phone's width will hold with a label under
 * each. Alarms used to be one of them; it is now the second half of Plan,
 * beside the calendar - both answer "what am I supposed to be doing?" - and
 * its ringing badge rides on that tab instead.
 */
const TABS = [
  { id: 'track', label: 'Track', icon: '🍼' },
  { id: 'history', label: 'History', icon: '📖' },
  { id: 'diary', label: 'Diary', icon: '📔' },
  { id: 'plan', label: 'Plan', icon: '🗓️' },
  { id: 'stats', label: 'Stats', icon: '📊' },
  { id: 'setup', label: 'Setup', icon: '⚙️' },
];

/* ------------------------------------------------------------------ chrome */

/** Baby and profile chips, merged into one strip that rides with the tabs. */
function babyChips() {
  const cfg = config();
  return cfg.babies.map((b) => `
    <button class="chip mini" style="${toneStyle(b.tone)}" data-act="pick-baby" data-id="${esc(b.id)}"
      aria-pressed="${b.id === state.babyId}" aria-label="Track ${esc(b.name)}"
      title="${esc(b.name)}${babyAge(b.birthDate) ? ` · ${esc(babyAge(b.birthDate))}` : ''}">
      <span class="avatar">${esc(b.emoji || '👶')}</span><span class="name">${esc(b.name)}</span>
    </button>`).join('');
}

function userChips() {
  const cfg = config();
  return `
    ${cfg.users.map((u) => `
      <button class="chip mini" style="${toneStyle(u.tone)}" data-act="pick-user" data-id="${esc(u.id)}"
        aria-pressed="${u.id === state.userId}" aria-label="Log as ${esc(u.name)}" title="Log as ${esc(u.name)}">
        <span class="avatar">${esc(u.emoji)}</span><span class="name">${esc(u.name)}</span>
        ${u.hasPin ? `<span class="lockmark">${isUnlocked(u.id) ? '🔓' : '🔒'}</span>` : ''}
      </button>`).join('')}
    ${currentUser().hasPin && isUnlocked(state.userId)
      ? '<button class="chip mini" data-act="lock-profile" title="Lock this profile" aria-label="Lock this profile">🔒</button>' : ''}`;
}

function contextStrip() {
  const cfg = config();
  if (!cfg.babies.length) return '';
  return `
    <div class="ctx-strip">
      <div class="ctx-group" role="group" aria-label="Baby">${babyChips()}</div>
      <span class="ctx-div" aria-hidden="true"></span>
      <div class="ctx-group" role="group" aria-label="Who is logging">${userChips()}</div>
    </div>`;
}

function tabbar() {
  const dueCount = ringable().filter((a) => ringState(a).ringing).length;
  return `
    <nav class="tabbar">
      ${TABS.map((t) => `
        <button data-act="tab" data-tab="${t.id}" aria-current="${state.tab === t.id ? 'page' : 'false'}">
          <span class="ico">${t.icon}</span>${t.label}
          ${t.id === 'plan' && dueCount ? `<span class="badge">${dueCount}</span>` : ''}
        </button>`).join('')}
    </nav>`;
}

function viewHTML() {
  switch (state.tab) {
    case 'history': return renderHistory();
    case 'diary': return renderDiary();
    case 'plan': return renderPlan(alarmsBody);
    case 'stats': return renderStats();
    case 'setup': return renderSetup();
    default: return renderTrack();
  }
}

function brandRow() {
  const app = state.data?.app || {};
  const theme = settings().theme || 'auto';
  const icon = { dark: '🌙', light: '☀️', oled: '🌃' }[theme] || '🌗';
  return `
    <div class="topbar-inner">
      <div class="brand">
        <span class="logo">🍼</span>
        <span class="brand-name">${esc(app.name || 'Ultimate Baby Tracker')}</span>
        ${app.version ? `<span class="ver">v${esc(app.version)}</span>` : ''}
      </div>
      <div class="spacer"></div>
      <button class="icon-btn" data-act="theme-cycle" title="Theme (${esc(theme)})"
        aria-label="Switch theme">${icon}</button>
    </div>`;
}

function renderAll() {
  if (!state.data) return;
  const scrollY = window.scrollY;
  const ctxScroll = $('.ctx-strip')?.scrollLeft ?? null;
  const focus = heldFocus();
  $('#chrome').innerHTML = `
    ${brandRow()}
    <div class="navbar">
      ${tabbar()}
      ${contextStrip()}
    </div>`;
  $('#view').innerHTML = viewHTML();
  if (state.tab === 'setup') wireSetup($('#view'));
  if (state.tab === 'history') wireHistory($('#view'), { onDay: showHistoryDay });
  measureHeader();
  window.scrollTo(0, scrollY);
  restoreChipScroll(ctxScroll);
  restoreFocus(focus);
  tick();
}

/**
 * Remember which field of the view has the keyboard, and where the caret is.
 *
 * The view is rewritten wholesale on every render, and one arrives from the
 * background refresh every twenty seconds whether or not anybody asked. A
 * search box that lost its focus mid-word each time would be unusable, so a
 * field that carries an `id` gets its focus and its caret handed back.
 */
function heldFocus() {
  const el = document.activeElement;
  if (!el || !el.id || !$('#view')?.contains(el)) return null;
  let start = null;
  let end = null;
  // Reading a selection off a date or number field throws in some browsers.
  try { start = el.selectionStart; end = el.selectionEnd; } catch { /* no caret to keep */ }
  return { id: el.id, start, end };
}

function restoreFocus(held) {
  if (!held) return;
  const el = document.getElementById(held.id);
  if (!el) return;
  el.focus({ preventScroll: true });
  if (held.start !== null) {
    try { el.setSelectionRange(held.start, held.end); } catch { /* not a text field */ }
  }
}

/**
 * Keep the chip strip where the reader left it, and open on the baby in use.
 *
 * The header is rewritten wholesale on every render - including the one the
 * background refresh fires every twenty seconds - which resets the strip to
 * `scrollLeft: 0`. With three babies that is its own small betrayal: you scroll
 * across to reach Grandmother, the poll lands, and the strip snaps back under
 * your thumb. The page's own scroll position is already preserved a few lines
 * up for exactly this reason; the strip gets the same treatment.
 *
 * `null` means there was no strip to read - the first paint, or a baby was just
 * added - and that is the one time the strip is positioned rather than
 * restored: on the selected baby, which is otherwise off the right-hand edge
 * with no indication that the app is pointed at it.
 */
function restoreChipScroll(previous) {
  const strip = $('.ctx-strip');
  if (!strip) return;
  if (previous !== null) {
    strip.scrollLeft = previous;
    return;
  }
  const chip = strip.querySelector('[data-act="pick-baby"][aria-pressed="true"]');
  if (!chip) return;
  const box = strip.getBoundingClientRect();
  const it = chip.getBoundingClientRect();
  if (it.left >= box.left && it.right <= box.right) return;
  // Nudge by the smallest amount that brings it fully inside, with a little
  // air on the leading edge so it does not read as clipped.
  strip.scrollLeft += (it.left < box.left)
    ? it.left - box.left - 8
    : it.right - box.right + 8;
}

/* ------------------------------------------------------------------ header */

/** Sticky day headings need to know how tall the pinned header actually is. */
function measureHeader() {
  document.documentElement.style.setProperty('--header-h', `${$('#chrome').offsetHeight}px`);
}

/**
 * Shrink the header once reading has started, and restore it at the top.
 *
 * The two thresholds are deliberately different: compacting the header removes
 * a row of its own height, and a single boundary would sit right where that
 * removal puts you, flipping the class on every frame.
 */
function watchHeaderScroll() {
  const chrome = $('#chrome');
  let compact = false;
  const onScroll = () => {
    const next = window.scrollY > (compact ? 24 : 72);
    if (next === compact) return;
    compact = next;
    chrome.classList.toggle('compact', compact);
  };
  window.addEventListener('scroll', onScroll, { passive: true });
  // The header changes height while the transition runs, so measure it as it
  // moves rather than once at either end.
  new ResizeObserver(measureHeader).observe(chrome);
  onScroll();
}

/* ----------------------------------------------------- one-second heartbeat */

function tick() {
  const now = Date.now();
  document.querySelectorAll('[data-clock]').forEach((el) => {
    el.textContent = fmtClock(now - new Date(el.dataset.clock).getTime());
  });
  document.querySelectorAll('[data-countdown]').forEach((el) => {
    const target = new Date(el.dataset.countdown).getTime();
    el.textContent = target > now ? fmtSpan(target - now) : `${fmtSpan(now - target)} ago`;
    el.classList.toggle('over', target <= now);
  });
  checkAlarms();
  if (state.data) checkTaskReminders(now);
}

/* ------------------------------------------------------------------ alarms */

/**
 * Everything that can ring: the alarms the server worked out, and the timed
 * tasks set to ring until done, which the page works out for itself - see
 * taskAlarms in calendar.js. An alarm comes first when both are due.
 */
function ringable() {
  return [...(state.data?.alarms || []), ...(state.data ? taskAlarms() : [])];
}

function ringingInstance() {
  return ringable().find((a) => ringState(a).ringing) || null;
}

function checkAlarms() {
  const inst = ringingInstance();
  const key = inst ? `${inst.key}|${inst.dueAt}` : null;
  if (key === state.ringingKey) return;
  state.ringingKey = key;
  if (inst) startRing(inst); else stopRing();
}

let notified = null;

function startRing(inst) {
  sound.startRinging();
  sound.buzz([200, 120, 200, 120, 400]);
  showRingOverlay(inst);
  if (document.hidden && notifyState() === 'granted' && notified !== inst.key) {
    notified = inst.key;
    // Through the service worker where there is one (Android insists), and
    // the plain constructor otherwise; see notify.js. It logs its own failures.
    showAlarm(`${inst.emoji} ${inst.label}`, { body: `${inst.babyName} — it's time.`, tag: inst.key });
  }
}

function stopRing() {
  sound.stopRinging();
  notified = null;
  document.querySelector('.ring-overlay')?.remove();
}

function showRingOverlay(inst) {
  document.querySelector('.ring-overlay')?.remove();
  const cfg = config();
  const firstType = inst.typeIds?.[0] ? typeOf(cfg, inst.typeIds[0]) : null;
  if (inst.taskId) return showTaskRing(inst, firstType);
  const el = document.createElement('div');
  el.className = 'ring-overlay';
  el.innerHTML = `
    <div class="ring-box">
      <div class="big">${esc(inst.emoji)}</div>
      <h2 style="margin:12px 0 4px">${esc(inst.label)}</h2>
      <p class="muted" style="margin:0">${esc(inst.babyName)} · due <span data-countdown="${esc(inst.dueAt)}">now</span></p>
      <div class="ring-actions">
        ${firstType ? `<button class="btn primary wide" data-ring="done">${esc(firstType.emoji)} Log ${esc(firstType.label)} now</button>` : ''}
        <button class="btn wide" data-ring="snooze">😴 Snooze ${inst.snoozeMinutes} min</button>
        <button class="btn wide" data-ring="dismiss">Dismiss</button>
      </div>
    </div>`;

  el.addEventListener('click', async (ev) => {
    const btn = ev.target.closest('[data-ring]');
    if (!btn) return;
    const action = btn.dataset.ring;
    sound.stopRinging();
    el.remove();
    try {
      if (action === 'snooze') {
        await api.snoozeAlarm(inst.key, inst.snoozeMinutes);
        toast({ icon: '😴', text: `Snoozed ${inst.snoozeMinutes} min`, tone: 'lavender' });
      } else {
        await api.dismissAlarm(inst.key, inst.dueAt);
        if (action === 'done' && firstType) {
          const prevBaby = state.babyId;
          state.babyId = inst.babyId;         // log against the alarm's baby
          await quickLog(firstType.id, firstType.presets?.[0]?.id);
          state.babyId = prevBaby;
        }
      }
    } catch (err) {
      toast({ icon: '⚠️', text: esc(err.message), tone: 'peach' });
    }
    state.ringingKey = null;
    await refresh();
  });

  document.body.appendChild(el);
}

/**
 * The overlay for a task that rings until it is done.
 *
 * The same box an alarm gets, with the task's own way of being answered: the
 * first button does the thing - logs the button it is tied to, or ticks it
 * off - through the path the calendar's own row takes. Snooze and Dismiss are
 * kept on this device; see taskAlarms.
 */
function showTaskRing(inst, type) {
  const el = document.createElement('div');
  el.className = 'ring-overlay';
  el.innerHTML = `
    <div class="ring-box">
      <div class="big">${esc(inst.emoji)}</div>
      <h2 style="margin:12px 0 4px">${esc(inst.label)}</h2>
      <p class="muted" style="margin:0">${esc(inst.babyName)} · due <span data-countdown="${esc(inst.dueAt)}">now</span></p>
      <div class="ring-actions">
        <button class="btn primary wide" data-ring="done">${type ? `${esc(type.emoji)} Log ${esc(type.label)} now` : '✓ Done'}</button>
        <button class="btn wide" data-ring="snooze">😴 Snooze ${inst.snoozeMinutes} min</button>
        <button class="btn wide" data-ring="dismiss">Not today</button>
      </div>
    </div>`;

  el.addEventListener('click', async (ev) => {
    const btn = ev.target.closest('[data-ring]');
    if (!btn) return;
    const action = btn.dataset.ring;
    sound.stopRinging();
    el.remove();
    if (action === 'dismiss') {
      answerTaskAlarm(inst, 'dismiss');
    } else {
      // Doing it may open a form - a measurement, a timer to stop - so the
      // ring stands down while that is filled in. Once the entry exists the
      // task is done and there is nothing left to ring; if the form is
      // abandoned, it comes back.
      answerTaskAlarm(inst, 'snooze', action === 'done' ? 3 : inst.snoozeMinutes);
      if (action === 'snooze') toast({ icon: '😴', text: `Snoozed ${inst.snoozeMinutes} min`, tone: 'lavender' });
      else await completeTask(inst.taskId, inst.day);
    }
    state.ringingKey = null;
    render();
  });

  document.body.appendChild(el);
  return undefined;
}

/* -------------------------------------------------------------- delegation */

/** The line printed under an exported chart, so the file explains itself. */
function chartFooter() {
  const baby = currentBaby();
  const days = statsDaysShown();
  return `${baby ? `${baby.name} · ` : ''}last ${days} day${days === 1 ? '' : 's'}`
    + ` · exported ${new Date().toLocaleDateString()} · ${state.data?.app?.name || 'Ultimate Baby Tracker'}`;
}

/** Fetch the Statistics slice if what we hold is for another baby or range. */
async function ensureStats() {
  if (state.tab !== 'stats' || state.stats.key === statsKey()) return;
  // Another baby or range has nothing worth showing until it arrives. The same
  // one at a newer revision - something was logged since - is refetched behind
  // the charts already drawn, rather than blanking them for a moment.
  if (state.stats.scope !== statsScope() || state.stats.error) {
    state.stats = { ...state.stats, loading: true, error: null };
    render();
  }
  await loadStats();
  render();
}

/** The same, for the window the Nutrition card on Track is showing. */
async function ensureNutrition() {
  if (state.tab !== 'track' || state.nutrition.key === nutritionKey()) return;
  state.nutrition = { ...state.nutrition, loading: true, error: null };
  render();
  await loadNutrition();
  render();
}

/**
 * The same again for the three newer screens that keep a slice of their own.
 * One helper, since they differ only in which slot of `state` they fill.
 */
async function ensureSlice(slot, keyNow, scopeNow, load) {
  if (state[slot].key === keyNow()) return;
  if (state[slot].scope !== scopeNow() || state[slot].error) {
    state[slot] = { ...state[slot], loading: true, error: null };
    render();
  }
  await load();
  render();
}

const ensureHistory = () => (state.tab === 'history'
  ? ensureSlice('history', historyKey, historyScope, loadHistory) : null);
const ensureDiary = () => (state.tab === 'diary'
  ? ensureSlice('diary', diaryKey, diaryScope, loadDiary) : null);
/** The Track screen wants it too, but only once something has been planned. */
const wantsPlan = () => state.tab === 'plan'
  || (state.tab === 'track' && (config().tasks || []).length > 0);
const ensurePlan = () => (wantsPlan() ? ensureSlice('plan', planKey, planScope, loadPlan) : null);

/** Whatever the tab now on screen needs that it does not have yet. */
const ensureAll = () => Promise.all([
  ensureStats(), ensureNutrition(), ensureHistory(), ensureDiary(), ensurePlan(),
]);

function goTab(tab) {
  state.tab = tab;
  store.set('tab', tab);
  render();
  window.scrollTo(0, 0);
  return ensureAll();
}

/** Open History on one named day - from its own date box, or from the calendar. */
function showHistoryDay(day) {
  if (!parseDay(day)) return null;
  state.historyRange = 'day';
  state.historyDay = day > dayKeyOf() ? dayKeyOf() : day;
  state.historyShown = HISTORY_PAGE;
  if (state.tab !== 'history') return goTab('history');
  render();
  return ensureHistory();
}

/** An entry by id, from whichever screen's slice happens to hold it. */
function findEvent(id) {
  const pools = [
    state.data?.events, state.history.events, state.diary.events, state.diary.visits, state.plan.events,
  ];
  for (const pool of pools) {
    const hit = (pool || []).find((x) => x.id === id);
    if (hit) return hit;
  }
  return null;
}

const ACTIONS = {
  tab: (el) => goTab(el.dataset.tab),
  'stats-range': (el) => {
    // "Since the last visit" is a range of its own; a day count turns it off
    // and is remembered for when there is no visit to count from.
    if (el.dataset.since) {
      state.statsSince = el.dataset.since;
    } else {
      state.statsSince = null;
      state.statsDays = Number(el.dataset.days);
      store.set('statsDays', state.statsDays);
    }
    store.set('statsSince', state.statsSince);
    return ensureStats();
  },
  /** How far back the Nutrition card on Track looks: 24h, 3d, 7d or 30d. */
  'nutrition-range': (el) => {
    state.nutritionHours = Number(el.dataset.hours);
    store.set('nutritionHours', state.nutritionHours);
    sound.play('pop');
    return ensureNutrition();
  },
  'pick-baby': async (el) => {
    state.babyId = el.dataset.id;
    store.set('babyId', state.babyId);
    sound.play('pop');
    await refresh();
    await ensureAll();
  },
  'pick-user': (el) => {
    const id = el.dataset.id;
    const select = () => {
      state.userId = id;
      store.set('userId', id);
      sound.play('pop');
      render();
    };
    if (isUnlocked(id)) return select();
    unlockProfile(id, select);
  },
  /**
   * Locking has to move the app off this person too. Clearing the unlock alone
   * left them selected, and every one-tap log went on going under their name
   * with no PIN until a reload. The app moves to someone it may log as; when
   * there is nobody, the PIN pad asks for one.
   */
  'lock-profile': () => {
    const locked = state.userId;
    lockProfile(locked);
    sound.play('undo');
    const next = config().users.find((u) => u.id !== locked && isUnlocked(u.id));
    if (next) {
      state.userId = next.id;
      store.set('userId', next.id);
    }
    toast({
      icon: '🔒',
      text: next ? `Profile locked · logging as <b>${esc(next.name)}</b>` : 'Profile locked',
      tone: 'lavender',
      ms: 2500,
    });
    render();
    if (!next) ensureProfileUnlocked();
  },
  'theme-cycle': () => {
    const order = ['auto', 'light', 'dark', 'oled'];
    const next = order[(order.indexOf(settings().theme || 'auto') + 1) % order.length];
    saveConfig((cfg) => { cfg.settings.theme = next; });
    applyTheme(next);
    sound.play('pop');
  },
  'set-theme': (el) => {
    saveConfig((cfg) => { cfg.settings.theme = el.dataset.value; });
    applyTheme(el.dataset.value);
  },
  'set-timefmt': (el) => saveConfig((cfg) => { cfg.settings.timeFormat = el.dataset.value; }),
  /**
   * Metric, US, or a mix of the two. A display choice: no stored value is
   * touched. The first time Custom is picked it starts from whatever was in
   * force, so nothing on screen changes until one row of it is.
   */
  'set-units': (el) => saveConfig((cfg) => {
    const next = el.dataset.value;
    if (next === 'custom' && !cfg.settings.unitMix) cfg.settings.unitMix = unitMix(cfg);
    cfg.settings.units = next;
  }),
  'set-unit-mix': (el) => saveConfig((cfg) => {
    cfg.settings.unitMix = { ...unitMix(cfg), [el.dataset.kind]: el.dataset.value === 'us' ? 'us' : 'metric' };
    cfg.settings.units = 'custom';
  }),
  'set-weight-style': (el) => {
    const on = el.checked;
    return saveConfig((cfg) => { cfg.settings.weightStyle = on ? 'lboz' : 'decimal'; });
  },
  'add-unit': () => openUnitSheet(-1),
  'edit-unit': (el) => openUnitSheet(Number(el.dataset.index)),

  quick: (el) => quickLog(el.dataset.type, el.dataset.preset || null),
  details: (el) => openLogSheet({ typeId: el.dataset.type }),
  'edit-event': (el) => {
    const ev = findEvent(el.dataset.id);
    if (!ev) return;
    // A milestone has a date and no time, and a sheet of its own to match.
    if (ev.typeId === MILESTONE_TYPE) return openMilestoneSheet({ event: ev });
    // So has a doctor visit: lists of vaccines and a page of notes.
    if (ev.typeId === VISIT_TYPE) return openVisitSheet({ event: ev });
    openLogSheet({ event: ev });
  },
  'stop-timer': (el) => stopRunningTimer(el.dataset.id),
  'cancel-timer': (el) => cancelRunningTimer(el.dataset.id),
  'switch-side': (el) => switchFeedSide(el.dataset.id, el.dataset.side),

  'filter-type': (el) => {
    state.historyType = el.dataset.type;
    state.historyShown = HISTORY_PAGE;
    render();
  },
  'history-range': (el) => {
    const asked = el.dataset.range === 'all' ? 'all' : Number(el.dataset.range);
    state.historyRange = HISTORY_RANGES.some((r) => r.value === asked) ? asked : 7;
    state.historyDay = null;
    state.historyShown = HISTORY_PAGE;
    store.set('historyRange', state.historyRange);
    render();
    return ensureHistory();
  },
  /** A day either side of the one on screen; from a range, back from today. */
  'history-step': (el) => {
    const from = state.historyRange === 'day' && parseDay(state.historyDay) ? state.historyDay : dayKeyOf();
    return showHistoryDay(addDaysKey(from, Number(el.dataset.step) || -1));
  },
  'history-day': (el) => showHistoryDay(el.dataset.day),
  'history-more': () => { state.historyShown += 30; render(); },
  'history-clear': () => {
    state.historyType = 'all';
    state.historyQuery = '';
    render();
  },

  'diary-view': (el) => {
    state.diaryView = DIARY_VIEWS.some((v) => v.value === el.dataset.view) ? el.dataset.view : 'timeline';
    render();
  },
  'diary-cat': (el) => { state.diaryCat = el.dataset.cat || 'all'; render(); },
  'add-milestone': (el) => openMilestoneSheet({ key: el.dataset.key || null }),
  'add-word': () => openMilestoneSheet({ word: true }),
  'diary-print': () => printDiary(),
  'diary-export': () => openExportSheet({ types: [MILESTONE_TYPE] }),

  'add-visit': (el) => openVisitSheet({ taskId: el.dataset.task || null, day: el.dataset.day || null }),
  'plan-visit': () => openTaskSheet(null, { visit: true }),
  /** The health record lives in the Diary; this is the Track card's way in. */
  'open-health': () => {
    state.diaryView = 'health';
    return goTab('diary');
  },
  'visit-print': () => printHealthRecord(),
  'visit-export': () => openExportSheet({ types: [VISIT_TYPE] }),

  'plan-view': (el) => {
    state.planView = el.dataset.view === 'alarms' ? 'alarms' : 'calendar';
    store.set('planView', state.planView);
    render();
    return ensurePlan();
  },
  /** Alarms live inside Plan now; this is the Track strip's way in. */
  'open-alarms': () => {
    state.planView = 'alarms';
    store.set('planView', 'alarms');
    return goTab('plan');
  },
  /** A button's schedule pill on Track: the calendar, on the day it names. */
  'plan-open': (el) => {
    if (!parseDay(el.dataset.day)) return null;
    state.planDay = el.dataset.day;
    state.planMonth = el.dataset.day.slice(0, 7);
    state.planView = 'calendar';
    store.set('planView', 'calendar');
    return goTab('plan');
  },
  /** Setup's way in: plan the button whose row this is. */
  'plan-type': (el) => openTaskSheet(null, { typeId: el.dataset.id }),
  'plan-month': (el) => {
    if (el.dataset.step === 'today') {
      state.planMonth = null;
      state.planDay = null;
    } else {
      state.planMonth = addMonths(planMonth(), Number(el.dataset.step) || 0);
      // Land on today when the month holds it, on the 1st otherwise.
      const today = dayKeyOf();
      state.planDay = today.slice(0, 7) === state.planMonth ? today : `${state.planMonth}-01`;
    }
    render();
    return ensurePlan();
  },
  'plan-day': (el) => {
    if (!parseDay(el.dataset.day)) return null;
    state.planDay = el.dataset.day;
    // A tap on a greyed day at the edge of the grid turns the page to it.
    state.planMonth = el.dataset.day.slice(0, 7);
    render();
    return ensurePlan();
  },
  'add-task': (el) => openTaskSheet(null, { day: el.dataset.day || null }),
  'edit-task': (el) => openTaskSheet(el.dataset.id),
  'task-done': (el) => completeTask(el.dataset.id, el.dataset.day),

  'viz-table': (el) => toggleTable($('#view'), el.dataset.vizTable),
  'viz-download': async (el) => {
    await downloadChart($('#view'), el.dataset.vizDownload, { footer: chartFooter() });
    toast({ icon: '⬇️', text: 'Chart saved as a PNG', tone: 'sky', ms: 2500 });
  },
  'nutrient-info': (el) => openNutrientSheet(el.dataset.key),
  report: () => openReportSheet(),

  /**
   * From History the sheet offers "this view" - the range and the type chip
   * on screen - as its first choice; from Setup it opens on everything.
   */
  export: () => {
    if (state.tab !== 'history') return openExportSheet();
    const { from, to } = historySpan();
    return openExportSheet({
      view: state.historyRange === 'all' ? null : {
        label: state.historyRange === 'day' ? 'This day' : 'This view', from: from || '', to: to || '',
      },
      types: state.historyType === 'all' ? null : [state.historyType],
    });
  },
  backup: () => downloadBackup(),
  restore: () => restoreBackup(),

  'backup-run': () => runBackupNow(),
  'backup-every': (el) => saveConfig((cfg) => {
    cfg.backup = { ...cfg.backup, everyHours: Number(el.dataset.value) };
  }),
  'backup-keep': (el) => saveConfig((cfg) => {
    cfg.backup = { ...cfg.backup, keep: Number(el.dataset.value) };
  }),

  'add-baby': () => openBabySheet(),
  'edit-baby': (el) => openBabySheet(el.dataset.id),
  'add-user': () => openUserSheet(),
  'edit-user': (el) => {
    const id = el.dataset.id;
    if (isUnlocked(id)) return openUserSheet(id);
    unlockProfile(id, () => openUserSheet(id));
  },
  'add-type': () => openTypeSheet(),
  'edit-type': (el) => openTypeSheet(el.dataset.id),
  /** The tracked-metric tick: `archived` is what hides a card everywhere else. */
  'toggle-type': (el) => {
    const tracked = el.checked;
    sound.play(tracked ? 'pop' : 'undo');
    return saveConfig((cfg) => {
      const t = cfg.eventTypes.find((x) => x.id === el.dataset.id);
      if (t) t.archived = !tracked;
    });
  },
  /**
   * Whether a profile is still offered. Switching one off leaves every entry
   * that named it alone; it only stops appearing on the Bottle card.
   */
  'toggle-milk': (el) => {
    const on = el.checked;
    const milks = config().nutrition?.milks || [];
    if (!on && milks.filter((m) => m.enabled !== false).length <= 1) {
      el.checked = true;
      return toast({ icon: '🍼', text: 'Keep at least one milk on offer', tone: 'peach' });
    }
    sound.play(on ? 'pop' : 'undo');
    return saveConfig((cfg) => {
      const milk = cfg.nutrition.milks.find((m) => m.id === el.dataset.id);
      if (!milk) return;
      milk.enabled = on;
      // The fallback has to be something a bottle can actually be logged as.
      if (!on && cfg.nutrition.defaultMilkId === milk.id) {
        cfg.nutrition.defaultMilkId = cfg.nutrition.milks.find((m) => m.enabled !== false)?.id || null;
      }
    });
  },
  'add-milk': () => openMilkSheet(),
  'edit-milk': (el) => openMilkSheet(el.dataset.id),
  'set-default-milk': (el) => saveConfig((cfg) => { cfg.nutrition.defaultMilkId = el.dataset.id; }),
  'toggle-nutrient': (el) => {
    const key = el.dataset.key;
    const on = el.checked;
    return saveConfig((cfg) => {
      const shown = new Set(cfg.nutrition.show || []);
      if (on) shown.add(key); else shown.delete(key);
      cfg.nutrition.show = [...shown];
    });
  },

  'add-alarm': () => openAlarmSheet(),
  'edit-alarm': (el) => openAlarmSheet(el.dataset.id),
  'toggle-alarm': (el) => {
    const on = el.checked;
    saveConfig((cfg) => {
      const a = cfg.alarms.find((x) => x.id === el.dataset.id);
      if (a) a.enabled = on;
    }).then(() => {
      // Arming from "off" restarts the countdown from now.
      if (!on) return;
      const insts = (state.data?.alarms || []).filter((i) => i.alarmId === el.dataset.id);
      return Promise.all(insts.map((i) => api.armAlarm(i.key))).then(refresh);
    });
    if (on && notifyState() === 'default') requestPermission().then(render);
    sound.play(on ? 'success' : 'undo');
  },
  'snooze-alarm': async (el) => {
    await api.snoozeAlarm(el.dataset.key, Number(el.dataset.min) || 10);
    state.ringingKey = null;
    sound.stopRinging();
    await refresh();
  },
  'reset-alarm': async (el) => {
    await api.armAlarm(el.dataset.key);
    state.ringingKey = null;
    sound.stopRinging();
    sound.play('ding');
    await refresh();
  },
  'ask-notify': async () => {
    const res = await requestPermission();
    const on = res === 'granted';
    toast({ icon: on ? '🔔' : '🔕', text: esc(permissionText(res)), tone: on ? 'mint' : 'peach' });
    render();
  },
};

function onClick(ev) {
  const el = ev.target.closest('[data-act]');
  if (!el) return;
  const fn = ACTIONS[el.dataset.act];
  if (!fn) return;
  // Checkbox actions must keep their native toggle behaviour.
  if (el.tagName !== 'INPUT') ev.preventDefault();
  Promise.resolve(fn(el)).catch((err) => {
    console.error(err);
    toast({ icon: '⚠️', text: esc(err.message || 'Something went wrong'), tone: 'peach' });
  });
}

/**
 * If the remembered profile is PIN-locked, ask for it before anything can be
 * logged under that name. Cancelling falls back to an unlocked profile; when
 * every profile has a PIN there is nowhere to fall back to, so the pad stays.
 */
function ensureProfileUnlocked() {
  const cfg = config();
  if (!cfg.users.length || isUnlocked(state.userId)) return;
  const open = cfg.users.find((u) => !u.hasPin);
  unlockProfile(state.userId, render, () => {
    if (!open) return ensureProfileUnlocked();
    state.userId = open.id;
    store.set('userId', open.id);
    render();
  });
}

/* -------------------------------------------------------------------- boot */

async function boot() {
  setRenderer(renderAll);
  setUnlocker(unlockProfile);
  registerWorker();
  applyTheme('auto');
  onRefresh(() => (state.tab === 'stats' ? loadStats() : null));
  onRefresh(() => (state.tab === 'track' ? loadNutrition() : null));
  onRefresh(() => (state.tab === 'history' ? loadHistory() : null));
  onRefresh(() => (state.tab === 'diary' ? loadDiary() : null));
  onRefresh(() => (wantsPlan() ? loadPlan() : null));

  // A phone that last had the Alarms tab open comes back to where they went.
  if (state.tab === 'alarms') {
    state.tab = 'plan';
    state.planView = 'alarms';
  }
  if (!TABS.some((t) => t.id === state.tab)) state.tab = 'track';
  if (!HISTORY_RANGES.some((r) => r.value === state.historyRange)) state.historyRange = 7;

  document.addEventListener('click', (ev) => {
    const input = ev.target.closest('input[data-act]');
    if (input) return; // handled by the change listener below
    onClick(ev);
  });
  document.addEventListener('change', (ev) => {
    if (ev.target.matches('input[data-act]')) onClick(ev);
  });
  document.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape' && sheetOpen()) closeSheet();
  });
  // A day on a chart opens that day in History. A mouse has already seen the
  // tooltip by hovering, so a click goes straight there. A finger has not: its
  // first tap is what shows the tooltip, and only a second tap on the same day
  // goes - otherwise no value on a phone could be read without leaving the
  // screen. Enter does it from the keyboard, where focus showed the tooltip.
  let dayArmed = null;
  const dayBand = (target) => (state.tab === 'stats' ? target.closest?.('.viz-band[data-day]') : null);
  document.addEventListener('pointerdown', (ev) => {
    const band = dayBand(ev.target);
    dayArmed = band && (ev.pointerType === 'mouse' || document.activeElement === band) ? band : null;
  }, true);
  document.addEventListener('click', (ev) => {
    const band = dayBand(ev.target);
    if (band && band === dayArmed) showHistoryDay(band.dataset.day);
    dayArmed = null;
  });
  document.addEventListener('keydown', (ev) => {
    if (ev.key !== 'Enter') return;
    const band = dayBand(ev.target);
    if (band) showHistoryDay(band.dataset.day);
  });
  // Charts are laid out in CSS pixels, so a width change needs a redraw.
  let resizeTimer = null;
  window.addEventListener('resize', () => {
    if (state.tab !== 'stats') return;
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(render, 150);
  });
  // Browsers need a gesture before they will let us make a sound.
  document.addEventListener('pointerdown', () => sound.unlock(), { once: true });
  wireTips();

  await refresh();
  if (!config().babies.length) state.tab = 'track';
  render();
  watchHeaderScroll();
  ensureProfileUnlocked();

  setInterval(tick, 1000);
  subscribe({
    onChange: refresh,
    onStatus: (ok) => {
      if (ok !== state.connected) {
        state.connected = ok;
        render();
      }
    },
    pollSeconds: settings().refreshSeconds || 20,
  });
}

boot();
