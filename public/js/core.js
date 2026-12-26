/**
 * App core: shared state, server sync, user feedback (sound/visual/haptic),
 * the bottom-sheet framework, and the logging actions the views call.
 */

import { api } from './api.js';
import * as sound from './sound.js';
import {
  $, esc, store, setTimeFormat, toLocalInput, fromLocalInput,
} from './util.js';
import { setCustomUnits } from './units.js';
import {
  typeOf, userOf, babyOf, toneStyle, fieldsHTML, mergeFields, wireFieldControls,
} from './ui.js';
import {
  supportsSides, startSession, readSession, writeSession, clearSession,
  switched, finish, nextSide, sidesLine,
} from './feeding.js';

export const state = {
  data: null,                                   // last /api/state payload
  babyId: store.get('babyId', null),
  userId: store.get('userId', null),
  tab: store.get('tab', 'track'),
  historyType: 'all',
  // History keeps its own slice of the log, like Statistics below, because it
  // can look back further than /api/state carries - all the way, if asked.
  // `historyRange` is a number of days, 'all', or 'day' for the single day
  // `historyDay` names. `historyShown` is how many days of it are on screen:
  // a year of entries is fetched in one go but drawn a fortnight at a time.
  historyRange: store.get('historyRange', 7),
  historyDay: null,
  historyQuery: '',
  historyShown: 14,
  history: { key: null, scope: null, events: [], loading: true, error: null },
  // The Diary: every milestone ever written down for this baby.
  diaryView: 'timeline',
  diaryCat: 'all',
  diary: { key: null, scope: null, events: [], visits: [], loading: true, error: null },
  // The Plan tab: the calendar and, one level down, the alarms. Its slice is
  // the month on screen, for ticking off what was done on each day of it.
  planView: store.get('planView', 'calendar'),
  planMonth: null,
  planDay: null,
  plan: { key: null, scope: null, events: [], loading: true, error: null },
  statsDays: store.get('statsDays', 14),
  // 'visit' while the Stats range is "since the last doctor visit"; see stats.js.
  statsSince: store.get('statsSince', null),
  // The nutrition card on Track reads a rolling window rather than the calendar
  // day, and a month of it is more than /api/state carries - so, like the
  // Statistics screen, it keeps its own slice of the log.
  nutritionHours: store.get('nutritionHours', 24),
  nutrition: { key: null, hours: 24, events: [], loading: true, error: null },
  // The Statistics screen reads a longer window than /api/state carries, so it
  // keeps its own slice of the log, fetched only while that tab is open.
  stats: { days: 0, events: [], loading: true, error: null },
  // What the server says about its own scheduled backups. Fetched when the
  // Setup screen mounts rather than carried in /api/state, because nothing
  // outside that one card ever asks.
  backup: { loaded: false, busy: false, status: null },
  connected: true,
  ringingKey: null,
};

let renderFn = () => {};
export function setRenderer(fn) { renderFn = fn; }
export function render() { renderFn(); }

export const config = () => state.data?.config || { babies: [], users: [], eventTypes: [], alarms: [], tasks: [], settings: {} };
export const settings = () => config().settings || {};
export const currentBaby = () => babyOf(config(), state.babyId);
export const currentUser = () => userOf(config(), state.userId);

/** The strip every screen shows while the server cannot be reached. */
export function offlineBar() {
  return state.connected ? '' : '<div class="offline-bar">Offline — changes will retry</div>';
}

/* --------------------------------------------------------------- server sync */

let refreshing = null;

/**
 * Work that has to follow a successful refresh but cannot live in this module -
 * the Statistics screen fetches its own, longer slice of the log, and importing
 * it here would close an import cycle. app.js registers it at boot.
 */
const afterRefresh = [];
export function onRefresh(fn) { afterRefresh.push(fn); }

/**
 * Set when refresh() is called while one is already in flight. That request
 * may have been answered before the change the caller is reacting to - a
 * quickLog's own refresh, or the event-stream ping for it - so simply awaiting
 * it can leave the screen showing the old state until the next poll, and a tap
 * that seems not to register invites a second one. Instead the running refresh
 * goes round once more when it finishes. However many calls arrive meanwhile,
 * that is one extra request, not one each.
 */
let refreshAgain = false;

export function refresh() {
  if (refreshing) {
    refreshAgain = true;
    return refreshing;
  }
  refreshing = (async () => {
    try {
      do {
        refreshAgain = false;
        await refreshOnce();
      } while (refreshAgain);
    } finally {
      refreshing = null;
    }
  })();
  return refreshing;
}

async function refreshOnce() {
  try {
    // A week, always: enough for the Track screen's "last fed" and next-side
    // hints. Every screen that looks further back fetches its own slice.
    const data = await api.state(state.babyId || 'all', 7);
    state.data = data;
    state.connected = true;
    reconcileSelections();
    applySettings();
    for (const fn of afterRefresh) {
      try { await fn(); } catch (err) { console.warn('[refresh hook]', err.message); }
    }
    render();
  } catch (err) {
    state.connected = false;
    console.warn('[refresh]', err.message);
    render();
  }
}

/** Keep the selected baby/person pointing at something that still exists. */
function reconcileSelections() {
  const cfg = config();
  if (!cfg.babies.some((b) => b.id === state.babyId)) {
    state.babyId = cfg.babies[0]?.id || null;
    store.set('babyId', state.babyId);
  }
  if (!cfg.users.some((u) => u.id === state.userId)) {
    state.userId = cfg.users[0]?.id || null;
    store.set('userId', state.userId);
  }
}

function applySettings() {
  const s = settings();
  sound.configure({ sound: s.sound !== false, volume: s.volume ?? 0.6 });
  setTimeFormat(s.timeFormat || '12h');
  // Before anything renders, and on every refresh: a unit pair declared on one
  // phone reaches this one the moment the config does, and one deleted stops
  // converting at the same instant. See the header of units.js for why this is
  // a registry rather than an argument.
  setCustomUnits(config().customUnits);
  applyTheme(s.theme || 'auto');
}

/*
 * Config saves go out one at a time, in order. The copy each one edits carries
 * the `configRev` it was built from, and the server refuses (409) a copy that
 * is out of date - which a second quick change on this same phone would be,
 * since it was cloned before the first one's answer arrived. `ownSaves` maps a
 * revision this page sent to the one its save produced, so a change queued
 * behind our own is brought forward; one made on another device is not.
 */
let configSaving = Promise.resolve();
const ownSaves = new Map();

/** Persist a config change. `mutate` receives a deep copy to edit in place. */
export async function saveConfig(mutate) {
  const next = structuredClone(config());
  mutate(next);
  state.data = { ...state.data, config: next }; // optimistic
  applySettings();
  render();
  const send = async () => {
    while (ownSaves.has(next.configRev)) next.configRev = ownSaves.get(next.configRev);
    try {
      const sent = next.configRev;
      const res = await api.saveConfig(next);
      if (Number.isInteger(sent) && Number.isInteger(res?.configRev)) ownSaves.set(sent, res.configRev);
    } catch (err) {
      if (err.status === 409) {
        // Someone else saved Setup since this phone last loaded it. Writing
        // ours anyway would undo theirs, and replaying it on top of theirs is
        // not safe for every edit (some address a list by position), so the
        // refresh below puts their version on screen and the person redoes it.
        toast({ icon: '🔄', text: 'Setup was just changed on another device, so this change was <b>not saved</b>. The screen now shows the latest setup — please make your change again.', tone: 'peach', ms: 9000 });
      } else {
        toast({ icon: '⚠️', text: `Could not save: ${esc(err.message)}`, tone: 'peach' });
      }
    }
  };
  configSaving = configSaving.then(send);
  await configSaving;
  return refresh();
}

/* ---------------------------------------------------------------- theming */

let themeMedia = null;

export function applyTheme(pref) {
  const resolve = () => {
    if (pref === 'light' || pref === 'dark' || pref === 'oled') return pref;
    return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  };
  document.documentElement.dataset.theme = resolve();
  const meta = $('meta[name="theme-color"]');
  if (meta) {
    meta.content = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim() || '#fdf7f4';
  }
  if (!themeMedia && window.matchMedia) {
    themeMedia = window.matchMedia('(prefers-color-scheme: dark)');
    themeMedia.addEventListener('change', () => {
      if ((settings().theme || 'auto') === 'auto') applyTheme('auto');
    });
  }
}

/* ----------------------------------------------------------- profile locks */

/**
 * A person may protect their profile with a 4-digit PIN so entries are not
 * logged under their name by accident. An unlock lasts for the browser tab's
 * session; closing the tab re-locks it.
 */
const UNLOCK_KEY = 'bt.unlocked';

function unlockedIds() {
  try { return JSON.parse(sessionStorage.getItem(UNLOCK_KEY) || '[]'); } catch { return []; }
}

function writeUnlocked(ids) {
  try { sessionStorage.setItem(UNLOCK_KEY, JSON.stringify(ids)); } catch { /* private mode */ }
}

/** True when this profile needs no PIN, or has already been unlocked here. */
export function isUnlocked(userId) {
  const user = (config().users || []).find((u) => u.id === userId);
  if (!user || !user.hasPin) return true;
  return unlockedIds().includes(userId);
}

export function markUnlocked(userId) {
  const ids = unlockedIds();
  if (!ids.includes(userId)) writeUnlocked([...ids, userId]);
}

export function lockProfile(userId) {
  writeUnlocked(unlockedIds().filter((id) => id !== userId));
}

/**
 * The PIN pad lives in settings.js, which imports this module; importing it
 * back would close a cycle, so app.js hands it over at boot - the same
 * arrangement as onRefresh. Called as (userId, onSuccess, onCancel).
 */
let unlocker = null;
export function setUnlocker(fn) { unlocker = fn; }

/** Run `then` as `userId`, asking for their PIN first if the profile is locked. */
export function whenUnlocked(userId, then, onCancel) {
  if (isUnlocked(userId)) return then();
  if (unlocker) return unlocker(userId, then, onCancel);
  toast({ icon: '🔒', text: 'That profile is locked', tone: 'peach' });
}

/* --------------------------------------------------------------- feedback */

export function toast({ icon = '✅', text, tone = 'mint', actions = [], ms = 5000 }) {
  const host = $('#toasts');
  if (!host) return;
  const el = document.createElement('div');
  el.className = 'toast';
  el.style.cssText = toneStyle(tone);
  el.innerHTML = `
    <span class="ico">${esc(icon)}</span>
    <span class="grow" style="flex:1">${text}</span>
    ${actions.map((a, i) => `<button class="btn sm" data-toast-action="${i}">${esc(a.label)}</button>`).join('')}
  `;
  const close = () => {
    el.classList.add('leaving');
    setTimeout(() => el.remove(), 250);
  };
  el.addEventListener('click', (ev) => {
    const btn = ev.target.closest('[data-toast-action]');
    if (!btn) return;
    close();
    actions[Number(btn.dataset.toastAction)]?.run();
  });
  host.appendChild(el);
  setTimeout(close, ms);
  return close;
}

/** Big stamped emoji so a tap is unmistakable from across the room. */
export function splash(mark) {
  const el = document.createElement('div');
  el.className = 'splash';
  el.innerHTML = `<div class="mark">${esc(mark)}</div>`;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 750);
}

export function feedback({ mark, soundName }) {
  if (mark) splash(mark);
  if (soundName) sound.play(soundName);
  if (settings().haptics !== false) sound.buzz([14, 40, 14]);
}

/* ------------------------------------------------------------------ sheets */

let sheetCleanup = null;

export function openSheet(html, onMount) {
  closeSheet();
  const back = document.createElement('div');
  back.className = 'sheet-backdrop';
  back.innerHTML = `<div class="sheet" role="dialog" aria-modal="true"><div class="grab"></div>${html}</div>`;
  back.addEventListener('click', (ev) => { if (ev.target === back) closeSheet(); });
  document.body.appendChild(back);
  document.body.style.overflow = 'hidden';
  const sheet = back.querySelector('.sheet');
  sheetCleanup = () => {
    sheet.dispatchEvent(new CustomEvent('sheet-closed'));
    back.remove();
    document.body.style.overflow = '';
  };
  onMount?.(sheet);
  sheet.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', closeSheet));
  return sheet;
}

export function closeSheet() {
  sheetCleanup?.();
  sheetCleanup = null;
}

/**
 * Redraw an open sheet in place.
 *
 * For a sheet whose questions depend on each other's answers - pick "Weekly"
 * and the weekdays appear. Opening a fresh sheet would do it too, and would
 * also replay the slide-in and throw the reader back to the top on every tap.
 * Listeners on the sheet element itself survive; anything wired to an element
 * inside it has to be wired again by the caller.
 */
export function repaintSheet(sheet, html) {
  const top = sheet.scrollTop;
  sheet.innerHTML = `<div class="grab"></div>${html}`;
  sheet.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', closeSheet));
  sheet.scrollTop = top;
}

export function sheetOpen() {
  return sheetCleanup !== null;
}

/* ------------------------------------------------------------ log actions */

/** Defaults declared on the type's fields, used when logging in one tap. */
function defaultsFor(type) {
  const out = {};
  for (const f of type.fields || []) if (f.default !== undefined) out[f.key] = f.default;
  return out;
}

export function runningTimer(typeId) {
  return (state.data?.timers || []).find(
    (t) => t.typeId === typeId && t.babyId === state.babyId,
  ) || null;
}

/**
 * The one-tap path. Instant types log immediately; timer types start (and the
 * second tap stops) a running timer. Everything gives sound + splash + toast.
 */
export async function quickLog(typeId, presetId) {
  const cfg = config();
  const type = typeOf(cfg, typeId);
  const preset = (type.presets || []).find((p) => p.id === presetId) || type.presets?.[0] || { id: null, label: type.label, data: {} };
  const baby = currentBaby();
  const user = currentUser();

  if (!baby) {
    toast({ icon: '👶', text: 'Add a baby first', tone: 'peach' });
    return;
  }

  // The remembered profile can still be a locked one - the PIN pad shown at
  // boot closes on Escape - and a one-tap log must not go under that name.
  if (!isUnlocked(user.id)) return whenUnlocked(user.id, () => quickLog(typeId, presetId));

  // A measurement is numbers you have to type, so the button opens the form
  // rather than saving an empty entry you then have to go and fix.
  if (type.mode === 'form') return openLogSheet({ typeId, presetId: preset.id });

  if (type.mode === 'timer') {
    const running = runningTimer(typeId);
    if (running) return stopRunningTimer(running.id);
    const sides = supportsSides(type);
    // Which breast this feed opens on. A Left or Right button says so outright;
    // the Both button - and a bare tap on the card - takes the alternation the
    // card is already showing, so the common case is one tap and no thinking.
    const asked = preset.data?.side;
    const opening = sides
      ? ((asked === 'Left' || asked === 'Right') ? asked : suggestedSide(typeId) || 'Left')
      : null;
    try {
      const { timer } = await api.startTimer({
        babyId: baby.id,
        userId: user.id,
        typeId,
        presetId: preset.id,
        data: sides
          ? { ...preset.data, side: opening, firstSide: opening }
          : { ...preset.data },
      });
      if (sides && timer) startSession(timer, opening);
      feedback({ mark: '⏱️', soundName: 'ding' });
      const which = sides ? ` · ${esc(opening.toLowerCase())} side` : '';
      toast({ icon: '⏱️', text: `<b>${esc(type.label)}</b> started${which || (preset.label && preset.label !== type.label ? ` · ${esc(preset.label)}` : '')}`, tone: type.tone });
      await refresh();
    } catch (err) {
      toast({ icon: '⚠️', text: esc(err.message), tone: 'peach' });
      // Most often a 409: another phone is already timing this. Refreshing puts
      // its timer on this card, where the next tap stops it.
      await refresh();
    }
    return;
  }

  const data = { ...defaultsFor(type), ...(preset.data || {}) };
  try {
    const { event } = await api.addEvent({
      babyId: baby.id, userId: user.id, typeId, presetId: preset.id, data,
    });
    feedback({ mark: preset.emoji || type.emoji, soundName: type.sound || 'chime' });
    toast({
      icon: preset.emoji || type.emoji,
      text: `<b>${esc(preset.label || type.label)}</b> · ${esc(user.name)} · ${esc(baby.name)}`,
      tone: type.tone,
      actions: [
        { label: 'Details', run: () => openLogSheet({ event }) },
        { label: 'Undo', run: () => undoEvent(event.id) },
      ],
    });
    await refresh();
  } catch (err) {
    sound.play('error');
    toast({ icon: '⚠️', text: esc(err.message), tone: 'peach' });
  }
}

export async function undoEvent(id) {
  try {
    await api.deleteEvent(id);
    sound.play('undo');
    toast({ icon: '↩️', text: 'Removed', tone: 'lavender', ms: 2500 });
    await refresh();
  } catch (err) {
    toast({ icon: '⚠️', text: esc(err.message), tone: 'peach' });
  }
}

/** Which breast to offer next on this button, from the entries already in hand. */
export function suggestedSide(typeId) {
  return nextSide(state.data?.events || [], typeId);
}

/** The timer object behind a running timer's id, or null. */
function timerById(id) {
  return (state.data?.timers || []).find((t) => t.id === id) || null;
}

/**
 * Bank the breast that has been nursing and start the other one.
 *
 * The timer is re-issued rather than patched: every backend replaces a running
 * timer for the same baby and button, and every one of them keeps a
 * `startedAt` it is handed - so the session's own clock carries on untouched
 * while the side it reports changes. See feeding.js for why there is no verb
 * for this.
 */
export async function switchFeedSide(timerId, toSide) {
  const timer = timerById(timerId);
  if (!timer) return;
  const type = typeOf(config(), timer.typeId);
  if (!supportsSides(type)) return;

  const current = readSession(timer)
    || startSession(timer, timer.data?.side === 'Right' ? 'Right' : 'Left');
  const next = switched(current, toSide);

  try {
    const { timer: reissued } = await api.startTimer({
      babyId: timer.babyId,
      userId: timer.userId,
      typeId: timer.typeId,
      presetId: timer.presetId,
      startedAt: timer.startedAt,
      // Names the timer being re-issued, so a server that has since seen it
      // stopped on another phone refuses rather than bringing it back.
      replaces: timer.id,
      data: { ...timer.data, side: toSide, firstSide: next.firstSide },
    });
    writeSession(reissued || timer, next);
    feedback({ mark: toSide === 'Left' ? '⬅️' : '➡️', soundName: 'pop' });
    await refresh();
  } catch (err) {
    toast({ icon: '⚠️', text: esc(err.message), tone: 'peach' });
    await refresh(); // a refusal means this card is out of date; show what is true
  }
}

export async function stopRunningTimer(id) {
  const timer = timerById(id);
  const type = timer ? typeOf(config(), timer.typeId) : null;
  // Missing when the feed was started in another browser: the entry then gets
  // the total and the side it began on, exactly as it did before sides existed.
  const session = type && supportsSides(type) ? readSession(timer) : null;

  try {
    // No userId: the entry stays with whoever started the timer. Mom starts a
    // feed and Dad's tablet stops it - it is still Mom's feed. Sending the
    // stopper here made the server file it under them; reassigning it is what
    // the Details sheet is for.
    const extra = {};
    if (session) extra.data = finish(session);
    const { event } = await api.stopTimer(id, extra);
    if (session) clearSession(timer);
    const finished = typeOf(config(), event.typeId);
    const mins = event.data?.duration ?? 0;
    const split = session ? sidesLine(event.data) : '';
    feedback({ mark: '✅', soundName: 'success' });
    toast({
      icon: finished.emoji,
      text: `<b>${esc(finished.label)}</b> · ${mins} min${split ? ` · ${esc(split)}` : ''}`,
      tone: finished.tone,
      actions: [{ label: 'Details', run: () => openLogSheet({ event }) }],
    });
    await refresh();
  } catch (err) {
    toast({ icon: '⚠️', text: esc(err.message), tone: 'peach' });
  }
}


export async function cancelRunningTimer(id) {
  await api.cancelTimer(id);
  sound.play('undo');
  await refresh();
}

/**
 * The full editor for one entry - opened from "Details", from a history row,
 * or from the "+ more" button on a card (with `event` omitted for a new one).
 */
export function openLogSheet({ event = null, typeId = null, presetId = null, draft = null }) {
  const cfg = config();
  const tid = event?.typeId || typeId;
  const type = typeOf(cfg, tid);
  const preset = (type.presets || []).find((p) => p.id === (event?.presetId ?? presetId));
  const data = event?.data || { ...defaultsFor(type), ...(preset?.data || {}) };
  const isNew = !event;
  // `draft` is the sheet's own half-finished state, handed back when it is
  // reopened after the PIN pad (which, being a sheet itself, replaced it).
  const shown = draft?.data ?? data;
  const chosenUser = draft?.userId || event?.userId || state.userId;
  const chosenBaby = draft?.babyId || event?.babyId || state.babyId;
  const chosenAt = draft?.at ?? event?.at;
  const chosenNote = draft?.note ?? event?.note ?? '';
  // The PIN guards against logging as the wrong *active* profile by accident,
  // so it is only asked when the sheet would save under the remembered
  // profile while that one is still locked (the boot PIN pad closes on
  // Escape). Picking someone under Who is deliberate - a caregiver handing a
  // feed or diaper over to the person who did it - and needs no PIN. The
  // entry's own person is exempt too: putting an edit back is not new.
  const needsPin = (userId) => userId === state.userId && userId !== event?.userId && !isUnlocked(userId);

  const html = `
    <h3>${esc(type.emoji)} ${esc(isNew ? `Log ${type.label}` : `Edit ${type.label}`)}</h3>

    <label class="field">
      <span class="lab">Who</span>
      <div class="preset-row" data-choices="userId">
        ${cfg.users.map((u) => `
          <button type="button" class="btn sm" data-choose="userId" data-value="${esc(u.id)}"
            aria-pressed="${u.id === chosenUser}"
            style="${u.id === chosenUser ? 'border-color:var(--pink);background:color-mix(in srgb,var(--pink) 22%,var(--surface-2))' : ''}">
            ${esc(u.emoji)} ${esc(u.name)}
          </button>`).join('')}
      </div>
      <input type="hidden" data-meta="userId" value="${esc(chosenUser || '')}">
    </label>

    ${cfg.babies.length > 1 ? `
    <label class="field">
      <span class="lab">Baby</span>
      <div class="preset-row" data-choices="babyId">
        ${cfg.babies.map((b) => `
          <button type="button" class="btn sm" data-choose="babyId" data-value="${esc(b.id)}"
            aria-pressed="${b.id === chosenBaby}"
            style="${b.id === chosenBaby ? 'border-color:var(--pink);background:color-mix(in srgb,var(--pink) 22%,var(--surface-2))' : ''}">
            ${esc(b.emoji || '👶')} ${esc(b.name)}
          </button>`).join('')}
      </div>
      <input type="hidden" data-meta="babyId" value="${esc(chosenBaby || '')}">
    </label>` : `<input type="hidden" data-meta="babyId" value="${esc(chosenBaby || '')}">`}

    <label class="field">
      <span class="lab">When</span>
      <input type="datetime-local" data-meta="at" value="${toLocalInput(chosenAt)}">
      <div class="preset-row" style="margin-top:8px">
        <button type="button" class="btn sm" data-nudge="-15">−15m</button>
        <button type="button" class="btn sm" data-nudge="-5">−5m</button>
        <button type="button" class="btn sm" data-nudge="now">Now</button>
        <button type="button" class="btn sm" data-nudge="5">+5m</button>
      </div>
    </label>

    <div data-fields>${fieldsHTML(type, shown, cfg)}</div>

    <label class="field">
      <span class="lab">Note</span>
      <textarea data-meta="note" placeholder="Anything worth remembering…">${esc(chosenNote)}</textarea>
    </label>

    <div class="sheet-actions">
      <button class="btn" data-close type="button">Cancel</button>
      <button class="btn primary" data-save type="button">${isNew ? 'Log it' : 'Save'}</button>
    </div>
    ${isNew ? '' : '<button class="btn danger wide" data-delete type="button" style="margin-top:10px">Delete entry</button>'}
  `;

  openSheet(html, (sheet) => {
    wireFieldControls(sheet);

    // Chip groups that write into a hidden [data-meta] input.
    sheet.addEventListener('click', (ev) => {
      const choose = ev.target.closest('[data-choose]');
      if (choose && ['userId', 'babyId'].includes(choose.dataset.choose)) {
        const key = choose.dataset.choose;
        sheet.querySelector(`[data-meta="${key}"]`).value = choose.dataset.value;
        sheet.querySelectorAll(`[data-choose="${key}"]`).forEach((b) => {
          const on = b.dataset.value === choose.dataset.value;
          b.setAttribute('aria-pressed', String(on));
          b.style.borderColor = on ? 'var(--pink)' : '';
          b.style.background = on ? 'color-mix(in srgb,var(--pink) 22%,var(--surface-2))' : '';
        });
      }

      const nudge = ev.target.closest('[data-nudge]');
      if (nudge) {
        const input = sheet.querySelector('[data-meta="at"]');
        if (nudge.dataset.nudge === 'now') {
          input.value = toLocalInput();
        } else {
          const base = input.value ? new Date(input.value) : new Date();
          input.value = toLocalInput(new Date(base.getTime() + Number(nudge.dataset.nudge) * 60000).toISOString());
        }
      }
    });

    /**
     * The data to save: what the sheet opened with - the entry's own, or the
     * button's defaults and preset for a new one - with the fields on screen
     * laid over it. See mergeFields for why it is not the form alone.
     */
    const savedData = () => {
      const out = mergeFields(data, sheet.querySelector('[data-fields]'), cfg);
      // `firstSide` outranks `side` when the next-side hint is worked out, and
      // the merge now keeps it. A feed corrected by hand to one breast began on
      // that breast, or the hint would go on alternating from the old one.
      if (supportsSides(type) && out.side !== data.side && (out.side === 'Left' || out.side === 'Right')) {
        out.firstSide = out.side;
      }
      return out;
    };

    /** Everything typed so far, to survive the sheet being replaced. */
    function readDraft() {
      return {
        userId: sheet.querySelector('[data-meta="userId"]').value,
        babyId: sheet.querySelector('[data-meta="babyId"]').value,
        at: fromLocalInput(sheet.querySelector('[data-meta="at"]').value),
        note: sheet.querySelector('[data-meta="note"]').value,
        data: savedData(),
      };
    }

    sheet.querySelector('[data-save]').addEventListener('click', async () => {
      const who = sheet.querySelector('[data-meta="userId"]').value;
      // Catches a new entry opened while the remembered profile is still a
      // locked one; a person chosen under Who goes through without a PIN.
      if (needsPin(who)) {
        const held = readDraft();
        return whenUnlocked(who, () => openLogSheet({ event, typeId, presetId, draft: held }));
      }
      const payload = {
        babyId: sheet.querySelector('[data-meta="babyId"]').value,
        userId: sheet.querySelector('[data-meta="userId"]').value,
        typeId: type.id,
        presetId: event?.presetId ?? presetId ?? null,
        at: fromLocalInput(sheet.querySelector('[data-meta="at"]').value),
        note: sheet.querySelector('[data-meta="note"]').value.trim(),
        data: savedData(),
      };
      try {
        if (isNew) {
          await api.addEvent(payload);
          feedback({ mark: type.emoji, soundName: type.sound || 'chime' });
        } else {
          await api.editEvent(event.id, payload);
          sound.play('success');
        }
        closeSheet();
        toast({ icon: type.emoji, text: `<b>${esc(type.label)}</b> saved`, tone: type.tone, ms: 2500 });
        await refresh();
      } catch (err) {
        toast({ icon: '⚠️', text: esc(err.message), tone: 'peach' });
      }
    });

    sheet.querySelector('[data-delete]')?.addEventListener('click', async () => {
      if (settings().confirmDelete !== false && !confirm('Delete this entry?')) return;
      closeSheet();
      await undoEvent(event.id);
    });
  });
}
