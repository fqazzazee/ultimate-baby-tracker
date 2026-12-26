/**
 * The Plan tab: a calendar of what is due, and the alarms one level down.
 *
 * TWO KINDS OF REMINDER, AND WHY THEY SHARE A TAB.
 *
 * An alarm is about a gap - "three hours since the last feed" - and it rings
 * until somebody answers it. A scheduled task is about a day - "bath on
 * Sundays", "cut nails every ten days", "vaccination on the 14th" - and it
 * waits quietly to be ticked. They are different enough to stay separate
 * things, and both answer "what am I supposed to be doing?", so they live
 * behind one tab with a switch between them rather than taking a slot each in
 * a bar that has room for six.
 *
 * WHAT THE CALENDAR SHOWS. A month. On each day: a mark for every task that
 * falls on it - filled when done, hollow when still to do, struck when the day
 * passed without it - a star where the Diary has a milestone, and a cake on
 * the day the baby turns another month. Tap a day and its agenda opens below.
 *
 * See schedule.js for where a schedule is stored and how "done" is worked out
 * from the log rather than kept beside it.
 */

import {
  state, config, currentBaby, currentUser, settings, openSheet, closeSheet, toast, feedback,
  refresh, saveConfig, quickLog, whenUnlocked, repaintSheet, offlineBar,
} from './core.js';
import { api } from './api.js';
import * as sound from './sound.js';
import {
  esc, uid, store, fmtTime, ringState,
} from './util.js';
import {
  typeOf, toneStyle, activeTypes, userOf,
} from './ui.js';
import { notifyState, showAlarm } from './notify.js';
import {
  TASK_TYPE, REPEATS, WEEKDAYS, dayKeyOf, parseDay, addDaysKey, weekdayOf, instantOf,
  occursOn, nextOccurrence, describeRepeat, appliesTo, indexCompletions, completionOf,
  agenda, weekStart, monthGrid, presetTerms,
} from './schedule.js';

import { isMilestone, monthBirthday } from './milestones.js';
import { VISIT_TYPE, isVisit, isVisitTask, visitLine } from './visits.js';
import { openVisitSheet } from './health.js';

/** Things parents schedule, offered as one-tap starting points. */
const SUGGESTIONS = [
  { emoji: '✂️', title: 'Cut nails' },
  { emoji: '🛁', title: 'Bath' },
  { emoji: '☀️', title: 'Vitamin D drops' },
  // These two are appointments: they pick the doctor-visit kind, so the day
  // is ticked off by recording the visit rather than by a bare "Done".
  { emoji: '🩺', title: 'Check-up', visit: true },
  { emoji: '💉', title: 'Vaccination', visit: true },
  { emoji: '⚖️', title: 'Weigh' },
  { emoji: '🧴', title: 'Moisturise' },
  { emoji: '🪥', title: 'Clean gums / brush teeth' },
  { emoji: '🧸', title: 'Tummy time' },
  { emoji: '🧺', title: 'Wash bedding' },
  { emoji: '🍼', title: 'Sterilise bottles' },
  { emoji: '👂', title: 'Clean behind ears' },
];

const TASK_EMOJI = ['📌', '✂️', '🛁', '☀️', '🩺', '💉', '⚖️', '🧴', '🪥', '🧸', '🧺', '🍼', '👂', '💊', '🚗', '📞'];

/** How far behind today the slice reaches, for "still to do" one-offs. */
const LOOK_BACK_DAYS = 45;

const tasksOf = (cfg) => (Array.isArray(cfg.tasks) ? cfg.tasks : []);

const monthNow = () => dayKeyOf().slice(0, 7);
export const planMonth = () => (/^\d{4}-\d{2}$/.test(state.planMonth || '') ? state.planMonth : monthNow());
export const planDay = () => (parseDay(state.planDay) ? state.planDay : dayKeyOf());

/* ------------------------------------------------------------------ slice */

/** The first day the slice has to cover: the grid's, or a while back from today. */
function sliceStart() {
  const grid = monthGrid(planMonth(), weekStart());
  const back = addDaysKey(dayKeyOf(), -LOOK_BACK_DAYS);
  return grid[0].key < back ? grid[0].key : back;
}

/**
 * Keyed by where the slice starts rather than by the month on screen: this
 * month and every month after it need the same entries, so stepping forward
 * through the calendar fetches nothing at all.
 */
export const planScope = () => `${state.babyId || 'all'}|${sliceStart()}`;
export const planKey = () => `${planScope()}|${state.data?.rev ?? ''}`;

/**
 * Everything logged since the top of the month on screen.
 *
 * Needed for two things: ticking tasks off (a task tied to the Bath button is
 * done on a day a bath was logged) and showing each day's milestones. A month
 * of a busy log is a thousand entries or so; a month long past pulls
 * everything since, which is more, and still one request.
 */
export async function loadPlan() {
  const key = planKey();
  const scope = planScope();
  const since = sliceStart();
  const babyId = state.babyId || 'all';
  try {
    const { events } = await api.events({
      babyId, since: parseDay(since).toISOString(), limit: 200000,
    });
    if (scope !== planScope()) return; // another baby or month was picked meanwhile
    state.plan = {
      key, scope, since, babyId, events: events || [], loading: false, error: null,
    };
  } catch (err) {
    state.plan = { ...state.plan, key, scope, loading: false, error: err.message };
  }
}

/** Whether the slice in hand is this baby's and reaches back to `day`. */
function sliceCovers(day) {
  return !state.plan.error && !!state.plan.since
    && state.plan.babyId === (state.babyId || 'all') && state.plan.since <= day;
}

/**
 * The plan slice when there is one for this baby, the Track payload otherwise.
 *
 * The fallback is a week deep, which is enough to tick off today and not
 * enough to say what was missed last month - so anything that looks further
 * back checks `sliceCovers` first.
 */
function eventsInHand() {
  const list = sliceCovers(dayKeyOf()) ? state.plan.events : (state.data?.events || []);
  return list.filter((e) => !state.babyId || e.babyId === state.babyId);
}

/* ------------------------------------------------------------ occurrences */

function taskLook(task, cfg) {
  if (task.typeId) {
    const type = typeOf(cfg, task.typeId);
    const preset = (type.presets || []).find((p) => p.id === task.presetId);
    return {
      emoji: preset?.emoji || type.emoji,
      title: task.title || (preset && preset.label !== type.label ? `${type.label} · ${preset.label}` : type.label),
      tone: type.tone,
    };
  }
  return { emoji: task.emoji || '📌', title: task.title || 'Task', tone: 'mint' };
}

/**
 * The line under "What" that says what will tick this schedule off.
 *
 * Spelled out because the answer changed with the choice beside it: a preset
 * that says which thing this is - a medicine's name, a wet or a dirty diaper -
 * takes an entry that says so, and any other is only what the Log button
 * will fill in.
 */
function tickHint(type, presetId) {
  const terms = presetTerms(type, presetId);
  const where = 'that day — from here or from the Track screen';
  if (!terms.length) return `Ticked off whenever <b>${esc(type.label)}</b> is logged ${where}.`;
  const what = terms.map((t) => (t.kind === 'toggle' ? t.label : t.value)).join(' and ');
  return `Ticked off only by a <b>${esc(type.label)}</b> entry that says <b>${esc(what)}</b>, logged ${where}. Pick <b>Any</b> to count every one.`;
}

/**
 * What still wants doing from before today.
 *
 * A one-off that was never ticked stays on the list until it is done or
 * deleted - an appointment does not stop mattering because its day passed. A
 * repeating task shows only its latest miss: nobody needs a queue of nine
 * unclipped nails. A task tied to a button is left out altogether, because a
 * bath logged today is today's bath and cannot be filed under last Sunday.
 */
function overdue(cfg, index, today) {
  const out = [];
  for (const task of tasksOf(cfg)) {
    // An appointment is the exception among schedules tied to a kind of entry:
    // a visit is recorded with its own date, so one written down late still
    // lands on the day it happened, and until then it is worth asking about.
    if ((task.typeId && !isVisitTask(task)) || !appliesTo(task, state.babyId)) continue;
    if ((task.repeat || 'none') === 'none') {
      if (task.start < today && occursOn(task, task.start)
        && !completionOf(task, task.start, state.babyId, index)) {
        out.push({ task, key: task.start, state: 'missed', event: null });
      }
      continue;
    }
    for (let i = 1; i <= 7; i += 1) {
      const key = addDaysKey(today, -i);
      if (!occursOn(task, key)) continue;
      if (!completionOf(task, key, state.babyId, index)) out.push({ task, key, state: 'missed', event: null });
      break;
    }
  }
  return out.sort((a, b) => a.key.localeCompare(b.key));
}

/** Today's tasks and anything still owed, for the card on the Track screen. */
export function todaysPlan() {
  const cfg = config();
  if (!state.babyId || !tasksOf(cfg).length) return { today: [], late: [] };
  const today = dayKeyOf();
  const index = indexCompletions(eventsInHand(), { types: config().eventTypes });
  return {
    today: agenda(tasksOf(cfg), {
      babyId: state.babyId, fromKey: today, toKey: today, todayKey: today, index,
    }),
    // Only with the longer slice in hand: from a week of entries, a nail trim
    // ticked off nine days late would still read as owed.
    late: sliceCovers(addDaysKey(today, -LOOK_BACK_DAYS)) ? overdue(cfg, index, today) : [],
  };
}

/**
 * What the calendar has down for each button, for its card on the Track
 * screen: typeId -> `{ state: 'due' | 'ahead', key, label }`.
 *
 * A schedule tied to a button used to be visible everywhere except on the
 * button. So the card says the one thing worth knowing at a glance: that it is
 * planned for today and not done yet, or else when it next comes round. Once
 * today's is logged the card moves on to the next one - the entry it just made
 * is already saying "done" in the line underneath.
 *
 * `label` is the preset where the schedule names one worth naming ("Vitamin D"),
 * so a card with two buttons says which of them the plan means.
 */
export function buttonPlans() {
  const cfg = config();
  const out = new Map();
  const tasks = tasksOf(cfg).filter((t) => t.typeId && !isVisitTask(t) && appliesTo(t, state.babyId));
  if (!state.babyId || !tasks.length) return out;

  const today = dayKeyOf();
  const tomorrow = addDaysKey(today, 1);
  const index = indexCompletions(eventsInHand(), { types: cfg.eventTypes });
  for (const task of tasks) {
    const due = occursOn(task, today) && !completionOf(task, today, state.babyId, index);
    // Two months is as far as "next" means anything on a card you tap daily.
    const key = due ? today : nextOccurrence(task, tomorrow, 62);
    if (!key) continue;
    const type = typeOf(cfg, task.typeId);
    const preset = (type.presets || []).find((p) => p.id === task.presetId);
    const item = {
      state: due ? 'due' : 'ahead',
      key,
      label: presetTerms(type, task.presetId).length && preset ? preset.label : '',
    };
    const had = out.get(task.typeId);
    if (!had || (item.state === 'due' && had.state !== 'due') || (item.state === had.state && key < had.key)) {
      out.set(task.typeId, item);
    }
  }
  return out;
}

/** The words for one of those, as short as a card's heading has room for. */
export function buttonPlanText(plan) {
  if (plan.state === 'due') return plan.label ? `${plan.label} today` : 'planned today';
  return `next: ${plan.label ? `${plan.label} ` : ''}${shortDay(plan.key).toLowerCase()}`;
}

/** The schedules tied to one button, for the row in Setup that owns it. */
export const schedulesFor = (cfg, typeId) => tasksOf(cfg).filter((t) => t.typeId === typeId);

/* ------------------------------------------------------------------- rows */

const shortDay = (key) => {
  const today = dayKeyOf();
  if (key === today) return 'Today';
  if (key === addDaysKey(today, 1)) return 'Tomorrow';
  if (key === addDaysKey(today, -1)) return 'Yesterday';
  return parseDay(key).toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' });
};

const clockOf = (time) => {
  const at = instantOf(dayKeyOf(), time);
  return time && at ? fmtTime(at.toISOString()) : '';
};

/** One occurrence as a row: what, when, and the one thing to do about it. */
export function taskRow(item, cfg, { showDay = false } = {}) {
  const { task, key } = item;
  const look = taskLook(task, cfg);
  const today = dayKeyOf();
  const when = [
    showDay ? shortDay(key) : '',
    clockOf(task.time),
    describeRepeat(task) === 'Once' ? '' : describeRepeat(task),
  ].filter(Boolean).join(' · ');

  let action;
  if (item.state === 'done') {
    const who = item.event ? userOf(cfg, item.event.userId) : null;
    action = `<button class="btn sm ghost" data-act="edit-event" data-id="${esc(item.event?.id || '')}"
      title="Open the entry that ticked this off">✓ ${item.event ? esc(fmtTime(item.event.at)) : 'done'}${who ? ` · ${esc(who.name)}` : ''}</button>`;
  } else if (key > today) {
    action = '<span class="small muted">ahead</span>';
  } else if (isVisitTask(task)) {
    action = `<button class="btn sm primary" data-act="task-done" data-id="${esc(task.id)}" data-day="${esc(key)}">🩺 Record</button>`;
  } else if (task.typeId && key < today) {
    action = '<span class="small muted">not logged</span>';
  } else {
    action = `<button class="btn sm primary" data-act="task-done" data-id="${esc(task.id)}" data-day="${esc(key)}">${
      task.typeId ? `${esc(look.emoji)} Log` : '✓ Done'}</button>`;
  }

  return `
    <div class="list-item task ${item.state}" style="${toneStyle(look.tone)}">
      <button class="task-ico" data-act="edit-task" data-id="${esc(task.id)}" title="Edit this schedule"
        aria-label="Edit ${esc(look.title)}">${esc(look.emoji)}</button>
      <div class="grow">
        <b>${esc(look.title)}</b>
        ${when || task.note ? `<div class="small muted">${esc(when)}${task.note ? `${when ? ' · ' : ''}${esc(task.note)}` : ''}</div>` : ''}
      </div>
      ${action}
    </div>`;
}

/* --------------------------------------------------------------- calendar */

function monthHTML(cfg, baby, index, milestoneDays, visitDays = new Set()) {
  const first = weekStart();
  const month = planMonth();
  const grid = monthGrid(month, first);
  const today = dayKeyOf();
  const selected = planDay();
  const title = parseDay(`${month}-01`).toLocaleDateString([], { month: 'long', year: 'numeric' });
  const heads = Array.from({ length: 7 }, (_, i) => WEEKDAYS[(first + i) % 7]);

  const items = agenda(tasksOf(cfg), {
    babyId: state.babyId, fromKey: grid[0].key, toKey: grid[grid.length - 1].key, todayKey: today, index,
  });
  const byDay = new Map();
  for (const it of items) {
    if (!byDay.has(it.key)) byDay.set(it.key, []);
    byDay.get(it.key).push(it);
  }

  const cells = grid.map(({ key, inMonth }) => {
    const list = byDay.get(key) || [];
    const stars = milestoneDays.get(key) || 0;
    const seen = visitDays.has(key);
    const cake = baby?.birthDate ? monthBirthday(baby.birthDate, parseDay(key)) : 0;
    // Three marks at most, then a count: a cell is a thumb wide.
    const marks = list.slice(0, 3).map((it) => `<i class="mark ${it.state}"></i>`).join('');
    const more = list.length > 3 ? `<i class="more">+${list.length - 3}</i>` : '';
    const label = [
      parseDay(key).toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' }),
      list.length ? `${list.length} planned, ${list.filter((it) => it.state === 'done').length} done` : '',
      stars ? `${stars} milestone${stars === 1 ? '' : 's'}` : '',
      seen ? 'doctor visit' : '',
      cake ? `${cake} month${cake === 1 ? '' : 's'} old` : '',
    ].filter(Boolean).join(', ');
    return `
      <button class="cal-day${inMonth ? '' : ' out'}${key === today ? ' today' : ''}"
        data-act="plan-day" data-day="${key}" aria-pressed="${key === selected}" aria-label="${esc(label)}">
        <span class="n">${Number(key.slice(8, 10))}</span>
        <span class="marks">${marks}${more}</span>
        ${stars || cake || seen ? `<span class="flags">${cake ? '🎂' : ''}${seen ? '🩺' : ''}${stars ? '⭐' : ''}</span>` : ''}
      </button>`;
  }).join('');

  // A month further back than the slice reaches is drawn at once and dimmed
  // until its entries arrive, rather than showing every past task as missed.
  const waiting = !sliceCovers(grid[0].key < today ? grid[0].key : today) && !state.plan.error;

  return `
    <div class="card cal${waiting ? ' waiting' : ''}">
      <div class="cal-head">
        <button class="icon-btn sm" data-act="plan-month" data-step="-1" aria-label="Previous month">‹</button>
        <h3>${esc(title)}</h3>
        <button class="icon-btn sm" data-act="plan-month" data-step="1" aria-label="Next month">›</button>
        ${month === monthNow() && selected === today ? '' : '<button class="btn sm" data-act="plan-month" data-step="today">Today</button>'}
      </div>
      <div class="cal-grid" role="group" aria-label="${esc(title)}">
        ${heads.map((h) => `<span class="cal-wd">${h}</span>`).join('')}
        ${cells}
      </div>
      <div class="cal-key small muted">
        <span><i class="mark done"></i> done</span>
        <span><i class="mark due"></i> to do</span>
        <span><i class="mark missed"></i> missed</span>
        <span>⭐ milestone</span>
        ${grid.some((g) => visitDays.has(g.key)) ? '<span>🩺 doctor visit</span>' : ''}
        ${baby?.birthDate ? '<span>🎂 a month older</span>' : ''}
      </div>
    </div>`;
}

function dayHTML(cfg, baby, index, events) {
  const key = planDay();
  const today = dayKeyOf();
  const list = agenda(tasksOf(cfg), {
    babyId: state.babyId, fromKey: key, toKey: key, todayKey: today, index,
  });
  const dayEvents = events.filter((e) => dayKeyOf(e.at) === key);
  const stars = dayEvents.filter(isMilestone);
  // A visit that answers an appointment is already on its row, ticked; one
  // recorded without an appointment gets a row of its own.
  const answered = new Set(list.map((it) => it.event?.id).filter(Boolean));
  const seen = dayEvents.filter((e) => isVisit(e) && !answered.has(e.id));
  const logged = dayEvents.filter((e) => !isMilestone(e) && !isVisit(e) && e.typeId !== TASK_TYPE).length;
  const cake = baby?.birthDate ? monthBirthday(baby.birthDate, parseDay(key)) : 0;
  const title = parseDay(key).toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' });

  return `
    <div class="section-title">${esc(title)}${key === today ? ' · today' : ''}</div>
    ${cake ? `<div class="list-item" style="${toneStyle(baby.tone)}"><div style="font-size:1.5rem">🎂</div>
      <div class="grow"><b>${esc(baby.name)} ${key > today ? 'turns' : key === today ? 'is' : 'turned'} ${
        cake % 12 === 0 ? `${cake / 12} year${cake === 12 ? '' : 's'}` : `${cake} month${cake === 1 ? '' : 's'}`} old</b></div></div>` : ''}
    ${stars.map((e) => `
      <div class="list-item" data-act="edit-event" data-id="${esc(e.id)}" role="button" tabindex="0" style="${toneStyle('lemon')}">
        <div style="font-size:1.5rem">${esc(e.data?.emoji || '⭐')}</div>
        <div class="grow"><b>${esc(e.data?.key === 'word' ? `“${e.data?.title || ''}”` : e.data?.title || 'Milestone')}</b>
          <div class="small muted">In the diary${e.note ? ` · ${esc(e.note)}` : ''}</div></div>
      </div>`).join('')}
    ${seen.map((e) => `
      <div class="list-item" data-act="edit-event" data-id="${esc(e.id)}" role="button" tabindex="0" style="${toneStyle('sky')}">
        <div style="font-size:1.5rem">${esc(e.data?.emoji || '🩺')}</div>
        <div class="grow"><b>${esc(e.data?.title || 'Doctor visit')}</b>
          <div class="small muted">${esc(visitLine(e) || 'Doctor visit')}</div></div>
      </div>`).join('')}
    ${list.map((it) => taskRow(it, cfg)).join('')}
    ${!list.length && !stars.length && !seen.length && !cake ? '<p class="small muted" style="margin:0 4px 10px">Nothing planned for this day.</p>' : ''}
    <div class="row" style="gap:8px;margin-top:4px">
      <button class="btn primary" style="flex:1" data-act="add-task" data-day="${key}">➕ Plan something</button>
      ${logged && key <= today ? `<button class="btn" style="flex:1" data-act="history-day" data-day="${key}">📖 ${logged} logged</button>` : ''}
    </div>`;
}

function listsHTML(cfg, index) {
  const today = dayKeyOf();
  const late = overdue(cfg, index, today);
  const schedules = tasksOf(cfg).filter((t) => appliesTo(t, state.babyId));
  // Each schedule once, at its next turn. Listing every occurrence would make
  // a daily vitamin drop fourteen rows and bury the appointment on the 9th.
  const tomorrow = addDaysKey(today, 1);
  const horizon = addDaysKey(today, 30);
  const ahead = schedules
    .map((task) => ({ task, key: nextOccurrence(task, tomorrow, 30), state: 'ahead', event: null }))
    .filter((it) => it.key && it.key <= horizon)
    .sort((a, b) => (a.key === b.key
      ? String(a.task.time || '').localeCompare(String(b.task.time || ''))
      : a.key.localeCompare(b.key)));

  return `
    ${late.length ? `
      <div class="section-title">Still to do</div>
      ${late.map((it) => taskRow(it, cfg, { showDay: true })).join('')}` : ''}
    ${ahead.length ? `
      <div class="section-title">Coming up</div>
      ${ahead.map((it) => taskRow(it, cfg, { showDay: true })).join('')}` : ''}
    ${schedules.length ? `
      <details class="fold" style="margin-top:14px">
        <summary>Everything scheduled <span class="small muted">· ${schedules.length}</span></summary>
        ${schedules.map((task) => {
          const look = taskLook(task, cfg);
          const next = nextOccurrence(task, today);
          return `
            <div class="list-item" style="${toneStyle(look.tone)}">
              <div style="font-size:1.4rem">${esc(look.emoji)}</div>
              <div class="grow"><b>${esc(look.title)}</b>
                <div class="small muted">${esc(describeRepeat(task))}${clockOf(task.time) ? ` · ${esc(clockOf(task.time))}` : ''} · ${
                  next ? `next ${esc(shortDay(next).toLowerCase())}` : 'finished'}</div></div>
              <button class="btn sm" data-act="edit-task" data-id="${esc(task.id)}">Edit</button>
            </div>`;
        }).join('')}
      </details>` : `
      <div class="empty" style="padding-top:18px"><span class="big">🗓️</span>
        Nothing scheduled yet.<br>Bath on Sundays, nails every ten days, the
        next vaccination — plan it once and it turns up on the right day.
      </div>`}`;
}

/** `alarmsBody` is handed in by app.js: views.js imports this module, not the reverse. */
export function renderPlan(alarmsBody = () => '') {
  const cfg = config();
  const baby = currentBaby();
  const due = (state.data?.alarms || []).filter((a) => ringState(a).ringing).length;

  const seg = `
    <div class="seg" style="margin-bottom:12px">
      <button data-act="plan-view" data-view="calendar" aria-pressed="${state.planView !== 'alarms'}">🗓️ Calendar</button>
      <button data-act="plan-view" data-view="alarms" aria-pressed="${state.planView === 'alarms'}">⏰ Alarms${
        due ? ` <span class="pill alert">${due}</span>` : ''}</button>
    </div>`;

  if (state.planView === 'alarms') {
    return `${offlineBar()}<div class="wrap">${seg}${alarmsBody()}</div>`;
  }
  if (!baby) {
    return `<div class="wrap">${seg}<div class="empty"><span class="big">🗓️</span>Add a baby and the calendar opens.</div></div>`;
  }

  const events = eventsInHand();
  const index = indexCompletions(events, { types: cfg.eventTypes });
  const milestoneDays = new Map();
  const visitDays = new Set();
  for (const e of events) {
    if (isVisit(e)) visitDays.add(dayKeyOf(e.at));
    if (!isMilestone(e)) continue;
    const key = dayKeyOf(e.at);
    milestoneDays.set(key, (milestoneDays.get(key) || 0) + 1);
  }

  return `
    ${offlineBar()}
    <div class="wrap">
      ${seg}
      ${state.plan.error ? `<div class="notice">Could not read the log for this month: ${esc(state.plan.error)}</div>` : ''}
      ${monthHTML(cfg, baby, index, milestoneDays, visitDays)}
      ${dayHTML(cfg, baby, index, events)}
      ${listsHTML(cfg, index)}
    </div>`;
}

/* ----------------------------------------------------------- doing a task */

/**
 * Tick an occurrence off.
 *
 * A task tied to a button logs that button, through the same path a tap on
 * the Track screen takes - so a timed one starts its timer and a measurement
 * opens its form. A task of its own writes one `task` entry naming the
 * occurrence it answers, which is what makes "✓ Cut nails" appear in History.
 */
export async function completeTask(taskId, key) {
  const cfg = config();
  const task = tasksOf(cfg).find((t) => t.id === taskId);
  const baby = currentBaby();
  if (!task || !baby) return;
  const today = dayKeyOf();
  const day = parseDay(key) ? key : today;

  // An appointment is answered by recording the visit, on the visit's own form.
  if (isVisitTask(task)) return openVisitSheet({ taskId: task.id, day });

  if (task.typeId) {
    if (!cfg.eventTypes.some((t) => t.id === task.typeId)) {
      return toast({ icon: '🤷', text: 'The button this was tied to has been deleted — edit the schedule to pick another', tone: 'peach' });
    }
    return quickLog(task.typeId, task.presetId || null);
  }

  const look = taskLook(task, cfg);
  const user = currentUser();
  const save = async () => {
    try {
      const { event } = await api.addEvent({
        babyId: baby.id,
        userId: user.id,
        typeId: TASK_TYPE,
        presetId: null,
        data: { taskId: task.id, taskDue: day, title: look.title, emoji: look.emoji },
      });
      feedback({ mark: look.emoji, soundName: 'success' });
      toast({
        icon: look.emoji,
        text: `<b>${esc(look.title)}</b> done${day === today ? '' : ` · for ${esc(shortDay(day).toLowerCase())}`}`,
        tone: 'mint',
        actions: [{
          label: 'Undo',
          run: async () => {
            try {
              await api.deleteEvent(event.id);
              sound.play('undo');
              await refresh();
            } catch (err) {
              toast({ icon: '⚠️', text: esc(err.message), tone: 'peach' });
            }
          },
        }],
      });
      await refresh();
    } catch (err) {
      sound.play('error');
      toast({ icon: '⚠️', text: esc(err.message), tone: 'peach' });
    }
  };
  return whenUnlocked(user.id, save);
}

/* ------------------------------------------------------------- task sheet */

/** Add a schedule, or change one. `day` pre-fills the start for a new one. */
export function openTaskSheet(taskId = null, { day = null, visit = false, typeId = '' } = {}) {
  const cfg = config();
  const existing = taskId ? tasksOf(cfg).find((t) => t.id === taskId) : null;
  const baby = currentBaby();
  const types = activeTypes(cfg);
  const startDay = existing?.start || (parseDay(day) ? day : dayKeyOf());

  const draft = {
    typeId: existing?.typeId || (visit ? VISIT_TYPE : typeId || ''),
    presetId: existing?.presetId || '',
    title: existing?.title || '',
    emoji: existing?.emoji || '📌',
    babyId: existing?.babyId || (baby?.id ?? 'all'),
    start: startDay,
    time: existing?.time || '',
    repeat: existing?.repeat || 'none',
    every: existing?.every || 3,
    weekdays: Array.isArray(existing?.weekdays) && existing.weekdays.length
      ? existing.weekdays.map(Number) : [weekdayOf(startDay)],
    until: existing?.until || '',
    remind: existing ? existing.remind !== false : true,
    ring: existing?.ring === true,
    note: existing?.note || '',
  };

  const body = () => {
    const type = draft.typeId ? typeOf(cfg, draft.typeId) : null;
    const presets = type?.presets?.length > 1 ? type.presets : [];
    const appointment = draft.typeId === VISIT_TYPE;
    const first = weekStart();
    const order = Array.from({ length: 7 }, (_, i) => (first + i) % 7);
    return `
    <h3>${appointment ? '🩺' : '🗓️'} ${existing ? (appointment ? 'Edit appointment' : 'Edit schedule') : (appointment ? 'Plan a doctor visit' : 'Plan something')}</h3>

    <label class="field"><span class="lab">What</span>
      <div class="preset-row">
        <button type="button" class="btn sm" data-t-type="" aria-pressed="${!draft.typeId}">✏️ Something of my own</button>
        ${types.map((t) => `
          <button type="button" class="btn sm" style="${toneStyle(t.tone)}" data-t-type="${esc(t.id)}"
            aria-pressed="${draft.typeId === t.id}">${esc(t.emoji)} ${esc(t.label)}</button>`).join('')}
        <button type="button" class="btn sm" style="${toneStyle('sky')}" data-t-type="${VISIT_TYPE}"
          aria-pressed="${appointment}">🩺 Doctor visit</button>
      </div>
      <span class="small muted">${appointment
        ? 'An appointment. On the day, <b>Record</b> opens the visit form — vaccinations, tests, what the doctor said.'
        : type
        ? tickHint(type, draft.presetId)
        : 'Pick one of your buttons to plan something you already track, or write your own.'}</span>
    </label>

    ${appointment ? `
    <label class="field"><span class="lab">What for (optional)</span>
      <input type="text" data-t="title" maxlength="60" value="${esc(draft.title)}" placeholder="Six-month check-up">
      <div class="preset-row" style="margin-top:8px">
        ${['Check-up', 'Vaccination', 'Follow-up', 'Specialist', 'Dentist'].map((s) => `
          <button type="button" class="btn sm" data-t-title="${esc(s)}">${esc(s)}</button>`).join('')}
      </div>
    </label>` : type ? (presets.length ? `
    <label class="field"><span class="lab">Which</span>
      <div class="preset-row">
        <button type="button" class="btn sm" data-t-preset="" aria-pressed="${!draft.presetId}">Any</button>
        ${presets.map((p) => `
          <button type="button" class="btn sm" data-t-preset="${esc(p.id)}"
            aria-pressed="${draft.presetId === p.id}">${esc(p.emoji || type.emoji)} ${esc(p.label)}</button>`).join('')}
      </div>
    </label>` : '') : `
    <label class="field"><span class="lab">Name</span>
      <input type="text" data-t="title" maxlength="60" value="${esc(draft.title)}" placeholder="Cut nails">
      <div class="preset-row" style="margin-top:8px">
        ${SUGGESTIONS.map((s, i) => `
          <button type="button" class="btn sm" data-t-suggest="${i}">${esc(s.emoji)} ${esc(s.title)}</button>`).join('')}
      </div>
    </label>
    <label class="field"><span class="lab">Picture</span>
      <div class="preset-row">
        ${[...new Set([draft.emoji, ...TASK_EMOJI])].slice(0, 16).map((e) => `
          <button type="button" class="btn sm" data-t-emoji="${esc(e)}" aria-pressed="${e === draft.emoji}"
            style="font-size:1.25rem">${esc(e)}</button>`).join('')}
      </div>
    </label>`}

    ${cfg.babies.length > 1 ? `
    <label class="field"><span class="lab">For</span>
      <div class="preset-row">
        ${cfg.babies.map((b) => `
          <button type="button" class="btn sm" data-t-baby="${esc(b.id)}"
            aria-pressed="${draft.babyId === b.id}">${esc(b.emoji || '👶')} ${esc(b.name)}</button>`).join('')}
        <button type="button" class="btn sm" data-t-baby="all" aria-pressed="${draft.babyId === 'all'}">Every baby</button>
      </div>
    </label>` : ''}

    <div class="row" style="gap:10px;flex-wrap:wrap">
      <label class="field" style="flex:1 1 9rem"><span class="lab">${draft.repeat === 'none' ? 'On' : 'Starting'}</span>
        <input type="date" data-t="start" value="${esc(draft.start)}">
      </label>
      <label class="field" style="flex:1 1 7rem"><span class="lab">At (optional)</span>
        <input type="time" data-t="time" value="${esc(draft.time)}">
      </label>
    </div>

    <label class="field"><span class="lab">Repeats</span>
      <div class="seg">
        ${REPEATS.map((r) => `
          <button type="button" data-t-repeat="${r.value}" aria-pressed="${draft.repeat === r.value}">${esc(r.label)}</button>`).join('')}
      </div>
      ${draft.repeat === 'days' ? `
        <div class="row" style="gap:8px;margin-top:10px;align-items:center">
          <span>Every</span>
          <input type="number" data-t="every" min="1" max="365" step="1" inputmode="numeric" value="${Number(draft.every) || 1}" style="width:5.5rem">
          <span>day${Number(draft.every) === 1 ? '' : 's'}</span>
        </div>
        <div class="preset-row" style="margin-top:8px">
          ${[[1, 'Daily'], [2, 'Every other day'], [7, 'Weekly'], [10, '10 days'], [14, 'Fortnightly']].map(([n, l]) => `
            <button type="button" class="btn sm" data-t-every="${n}" aria-pressed="${Number(draft.every) === n}">${l}</button>`).join('')}
        </div>` : ''}
      ${draft.repeat === 'weekly' ? `
        <div class="preset-row" style="margin-top:10px">
          ${order.map((d) => `
            <button type="button" class="btn sm" data-t-wd="${d}"
              aria-pressed="${draft.weekdays.includes(d)}">${WEEKDAYS[d]}</button>`).join('')}
        </div>` : ''}
      ${draft.repeat === 'monthly' ? `<span class="small muted" style="margin-top:8px;display:block">${esc(describeRepeat(draft))}. In a shorter month, its last day.</span>` : ''}
    </label>

    ${draft.repeat === 'none' ? '' : `
    <label class="field"><span class="lab">Until (optional)</span>
      <input type="date" data-t="until" value="${esc(draft.until)}" min="${esc(draft.start)}">
    </label>`}

    ${draft.time ? `
    <label class="switch">
      <input type="checkbox" data-t-remind ${draft.remind ? 'checked' : ''}>
      <span class="track"></span>
      <span class="txt"><b>Remind me</b><span class="small muted">A chime and a note at that time, on any device with the app open</span></span>
    </label>
    ${draft.remind && !appointment ? `
    <label class="switch">
      <input type="checkbox" data-t-ring ${draft.ring ? 'checked' : ''}>
      <span class="track"></span>
      <span class="txt"><b>Keep ringing until it is done</b><span class="small muted">Rings like an alarm from that time until it is ${
        type ? 'logged' : 'ticked off'} — or snoozed or dismissed, which each device does for itself</span></span>
    </label>` : ''}` : ''}

    <label class="field"><span class="lab">Note</span>
      <input type="text" data-t="note" maxlength="120" value="${esc(draft.note)}" placeholder="${appointment ? 'Dr. Patel · bring the vaccination booklet' : 'Bring the red book'}">
    </label>

    <div class="sheet-actions">
      <button class="btn" data-close type="button">Cancel</button>
      <button class="btn primary" data-t-save type="button">${existing ? 'Save' : 'Add to the calendar'}</button>
    </div>
    ${existing ? '<button class="btn danger wide" data-t-delete type="button" style="margin-top:10px">Delete this schedule</button>' : ''}`;
  };

  /** Read what has been typed, so a rebuild of the sheet does not lose it. */
  const read = (sheet) => {
    sheet.querySelectorAll('[data-t]').forEach((el) => {
      const key = el.dataset.t;
      draft[key] = key === 'every' ? Math.min(365, Math.max(1, Math.round(Number(el.value)) || 1)) : el.value;
    });
    const remind = sheet.querySelector('[data-t-remind]');
    if (remind) draft.remind = remind.checked;
    const ring = sheet.querySelector('[data-t-ring]');
    if (ring) draft.ring = ring.checked;
  };

  openSheet(body(), (sheet) => {
    const repaint = () => {
      repaintSheet(sheet, body());
      wire();
    };
    // Showing or hiding the reminder switch follows the time being set at all.
    const wire = () => {
      sheet.querySelector('[data-t="time"]')?.addEventListener('change', () => { read(sheet); repaint(); });
      // And the ringing switch follows the reminder being on.
      sheet.querySelector('[data-t-remind]')?.addEventListener('change', () => { read(sheet); repaint(); });
    };
    wire();

    sheet.addEventListener('click', (ev) => {
      const b = ev.target.closest('button');
      if (!b || b.dataset.close !== undefined) return;
      const ds = b.dataset;
      if ('tSave' in ds) return save();
      if ('tDelete' in ds) return remove();
      let changed = true;
      read(sheet);
      if ('tType' in ds) {
        // Leaving or entering the appointment kind starts its name afresh: a
        // nail trim is not what a doctor visit is for.
        if ((ds.tType === VISIT_TYPE) !== (draft.typeId === VISIT_TYPE)) draft.title = '';
        draft.typeId = ds.tType;
        draft.presetId = '';
      }
      else if ('tPreset' in ds) draft.presetId = ds.tPreset;
      else if ('tTitle' in ds) draft.title = ds.tTitle;
      else if ('tSuggest' in ds) {
        const s = SUGGESTIONS[Number(ds.tSuggest)];
        draft.title = s.title;
        draft.emoji = s.emoji;
        if (s.visit) { draft.typeId = VISIT_TYPE; draft.presetId = ''; }
      }
      else if ('tEmoji' in ds) draft.emoji = ds.tEmoji;
      else if ('tBaby' in ds) draft.babyId = ds.tBaby;
      else if ('tRepeat' in ds) draft.repeat = ds.tRepeat;
      else if ('tEvery' in ds) draft.every = Number(ds.tEvery);
      else if ('tWd' in ds) {
        const d = Number(ds.tWd);
        const set = new Set(draft.weekdays);
        if (set.has(d)) set.delete(d); else set.add(d);
        // A weekly task on no day is not a task; the last one stays pressed.
        if (set.size) draft.weekdays = [...set].sort((a, c) => a - c);
      } else changed = false;
      if (changed) repaint();
    });

    async function save() {
      read(sheet);
      if (!draft.typeId && !draft.title.trim()) {
        sheet.querySelector('[data-t="title"]')?.focus();
        return toast({ icon: '✏️', text: 'Give it a name first', tone: 'peach', ms: 2500 });
      }
      if (!parseDay(draft.start)) {
        return toast({ icon: '🗓️', text: 'Pick a day', tone: 'peach', ms: 2500 });
      }
      const type = draft.typeId ? typeOf(cfg, draft.typeId) : null;
      const task = {
        id: existing?.id || uid('task'),
        // An appointment keeps what it is for; a schedule tied to a button is
        // named by its button.
        title: draft.typeId && draft.typeId !== VISIT_TYPE ? '' : draft.title.trim(),
        emoji: draft.typeId ? '' : draft.emoji,
        typeId: draft.typeId || null,
        // None is a choice: "any bath", ticked by whichever one is logged.
        presetId: draft.typeId && (type?.presets || []).some((p) => p.id === draft.presetId)
          ? draft.presetId : null,
        babyId: draft.babyId || 'all',
        start: draft.start,
        time: /^\d{2}:\d{2}$/.test(draft.time) ? draft.time : '',
        repeat: draft.repeat,
        every: draft.repeat === 'days' ? Math.max(1, Number(draft.every) || 1) : null,
        weekdays: draft.repeat === 'weekly' ? draft.weekdays : null,
        until: draft.repeat !== 'none' && parseDay(draft.until) && draft.until >= draft.start ? draft.until : '',
        remind: draft.remind !== false,
        // Only with a time to ring at and a reminder to turn into a ring.
        ring: draft.ring === true && draft.remind !== false && /^\d{2}:\d{2}$/.test(draft.time)
          && draft.typeId !== VISIT_TYPE,
        note: draft.note.trim(),
      };
      // An appointment typed in a moment ago is not news to the device it was
      // typed on, so that one is not told about it again today.
      if (isVisitTask(task)) {
        const today = dayKeyOf();
        const stored = store.get(REMINDED_KEY, {});
        const said = stored && typeof stored === 'object' ? stored : {};
        said[`${task.id}|eve|${today}`] = Date.now();
        said[`${task.id}|day|${today}`] = Date.now();
        store.set(REMINDED_KEY, said);
      }
      closeSheet();
      sound.play('success');
      // Land on the day it was planned for, so the new mark is on screen.
      const next = nextOccurrence(task, task.start < dayKeyOf() ? dayKeyOf() : task.start) || task.start;
      state.planDay = next;
      state.planMonth = next.slice(0, 7);
      await saveConfig((c) => {
        const list = Array.isArray(c.tasks) ? c.tasks : [];
        const i = list.findIndex((t) => t.id === task.id);
        if (i >= 0) list[i] = task; else list.push(task);
        c.tasks = list;
      });
      toast({ icon: '🗓️', text: `<b>${esc(taskLook(task, cfg).title)}</b> · ${esc(describeRepeat(task).toLowerCase())}`, tone: 'mint', ms: 3000 });
    }

    async function remove() {
      if (settings().confirmDelete !== false
        && !confirm('Delete this schedule? What was already ticked off stays in History.')) return;
      closeSheet();
      sound.play('undo');
      await saveConfig((c) => { c.tasks = (c.tasks || []).filter((t) => t.id !== existing.id); });
    }
  });
}

/* -------------------------------------------------------------- reminders */

/**
 * A TIMED TASK THAT RINGS.
 *
 * "Vitamin D at nine" can be said two ways in this app: as an alarm at a time
 * of day, which rings until answered but knows nothing about whether the drops
 * were given, or as a task, which knows - and used to say so once, quietly,
 * and never again. A task with `ring` on is both: from its time it rings in
 * the same overlay an alarm does, and it stops by itself the moment the thing
 * is logged, from any device.
 *
 * It is worked out here, in the page, from what the page already holds - the
 * schedule and the day's entries - so the server has nothing new to learn and
 * the editions without a server behave the same. The price is that Snooze and
 * Dismiss are this device's own (`RING_KEY`): "done" is in the log and reaches
 * every phone, "not now" is not. The planner says so beside the switch.
 *
 * Only for the baby on screen, because only that baby's entries are in hand to
 * say whether it was done; a task for another baby keeps its one nudge. And
 * only on its own day: an occurrence that passed un-done is a line under
 * "Still to do", not a ring at breakfast the day after.
 */
const RING_KEY = 'taskRings';
const RING_SNOOZE_MIN = 10;
let ringIndex = { stamp: null, index: null };

function ringStore(today) {
  const stored = store.get(RING_KEY, {});
  const rings = stored && typeof stored === 'object' ? stored : {};
  // Yesterday's snoozes and dismissals have nothing left to answer.
  const kept = Object.fromEntries(Object.entries(rings).filter(([key]) => key.endsWith(`|${today}`)));
  if (Object.keys(kept).length !== Object.keys(rings).length) store.set(RING_KEY, kept);
  return kept;
}

/**
 * Today's ringing tasks as alarm instances, in the shape `ringState` and the
 * ring overlay already read. Not due yet, snoozed and dismissed ones are all
 * in the list - `ringState` is what says which of them is ringing.
 */
export function taskAlarms(now = Date.now()) {
  const cfg = config();
  const baby = currentBaby();
  if (!baby) return [];
  const tasks = tasksOf(cfg).filter((t) => t.ring === true && t.remind !== false && t.time
    && !isVisitTask(t) && appliesTo(t, baby.id));
  if (!tasks.length) return [];

  const today = dayKeyOf(new Date(now));
  const rings = ringStore(today);
  // Asked once a second by the clock that rings alarms, so the index is kept
  // until something is logged or another baby is picked.
  const stamp = `${state.data?.rev ?? ''}|${state.plan.key ?? ''}|${baby.id}`;
  if (ringIndex.stamp !== stamp) {
    ringIndex = { stamp, index: indexCompletions(eventsInHand(), { types: cfg.eventTypes }) };
  }
  const { index } = ringIndex;
  const out = [];
  for (const task of tasks) {
    if (!occursOn(task, today) || completionOf(task, today, baby.id, index)) continue;
    const due = instantOf(today, task.time);
    if (!due) continue;
    const look = taskLook(task, cfg);
    const mine = rings[`${task.id}|${baby.id}|${today}`] || {};
    const dueAt = due.toISOString();
    out.push({
      key: `task:${task.id}::${baby.id}`,
      taskId: task.id,
      day: today,
      babyId: baby.id,
      babyName: baby.name,
      label: look.title,
      emoji: look.emoji,
      typeIds: task.typeId ? [task.typeId] : [],
      snoozeMinutes: RING_SNOOZE_MIN,
      quietHours: null,
      dueAt,
      snoozedUntil: mine.snoozedUntil || null,
      dismissedForDueAt: mine.dismissed ? dueAt : null,
    });
  }
  return out;
}

/** Put a ringing task off, or silence it for the day, on this device. */
export function answerTaskAlarm(inst, action, minutes = RING_SNOOZE_MIN) {
  const rings = ringStore(inst.day);
  const key = `${inst.taskId}|${inst.babyId}|${inst.day}`;
  rings[key] = action === 'dismiss'
    ? { dismissed: true }
    : { snoozedUntil: new Date(Date.now() + minutes * 60_000).toISOString() };
  store.set(RING_KEY, rings);
}

const REMINDED_KEY = 'taskReminded';
/** Past this, a reminder is news about earlier, not a reminder. */
const REMIND_WINDOW_MS = 2 * 60 * 60_000;
let lastCheck = 0;

/**
 * Chime for a timed task whose moment has come.
 *
 * Like an alarm, this runs in the page: a phone that has put the tab to sleep
 * cannot be reached, and it says so in the manual rather than pretending.
 * Unlike an alarm it does not ring until answered - a toast, a chime and,
 * where allowed, a notification, once per device per occurrence. The record of
 * "already said" is this device's own, so two phones each get their nudge.
 *
 * Whether it was done already is only knowable for the baby on screen, whose
 * entries this page holds. A task set for one particular other baby is
 * therefore reminded regardless; one set for "every baby" is reminded for the
 * baby in view.
 *
 * A doctor's appointment is told differently, because hearing about one at the
 * minute it starts is no use to anybody: it is mentioned once the day before,
 * and once on the day from whenever the app is first open - time or no time.
 */
export function checkTaskReminders(now = Date.now()) {
  if (now - lastCheck < 20_000) return;
  lastCheck = now;
  const cfg = config();
  const tasks = tasksOf(cfg).filter((t) => t.remind !== false && (t.time || isVisitTask(t)));
  if (!tasks.length || !cfg.babies?.length) return;

  const today = dayKeyOf(new Date(now));
  let said = store.get(REMINDED_KEY, {});
  if (!said || typeof said !== 'object') said = {};
  let dirty = false;
  // Yesterday's records have nothing left to stop.
  for (const key of Object.keys(said)) {
    if (!key.endsWith(`|${today}`)) { delete said[key]; dirty = true; }
  }

  let index = null;
  const tomorrow = addDaysKey(today, 1);
  for (const task of tasks) {
    if (isVisitTask(task)) {
      const when = occursOn(task, today) ? today : occursOn(task, tomorrow) ? tomorrow : null;
      if (!when) continue;
      const mark = `${task.id}|${when === today ? 'day' : 'eve'}|${today}`;
      if (said[mark]) continue;
      const forOther = task.babyId && task.babyId !== 'all' && task.babyId !== state.babyId;
      if (when === today) {
        const at = task.time ? instantOf(today, task.time)?.getTime() : null;
        if (at && now - at > REMIND_WINDOW_MS) continue;
        if (!forOther) {
          index = index || indexCompletions(eventsInHand(), { types: config().eventTypes });
          if (completionOf(task, today, state.babyId, index)) continue;
        }
      }
      said[mark] = now;
      dirty = true;
      const look = taskLook(task, cfg);
      const baby = cfg.babies.find((b) => b.id === (forOther ? task.babyId : state.babyId));
      const clock = clockOf(task.time);
      const line = `${when === today ? 'today' : 'tomorrow'}${clock ? ` at ${clock}` : ''}`;
      sound.play('ding');
      toast({
        icon: look.emoji,
        text: `<b>${esc(look.title)}</b> · ${esc(line)}${baby && cfg.babies.length > 1 ? ` · ${esc(baby.name)}` : ''}${task.note ? ` · ${esc(task.note)}` : ''}`,
        tone: 'sky',
        ms: 15000,
        actions: when === today && !forOther ? [{ label: 'Record', run: () => completeTask(task.id, today) }] : [],
      });
      if (document.hidden && notifyState() === 'granted') {
        showAlarm(`${look.emoji} ${look.title}`, {
          body: `${baby ? `${baby.name} — ` : ''}${line}.${task.note ? ` ${task.note}` : ''}`,
          tag: `task-${mark}`,
        });
      }
      continue;
    }
    if (!occursOn(task, today)) continue;
    const at = instantOf(today, task.time)?.getTime();
    if (!at || now < at || now - at > REMIND_WINDOW_MS) continue;
    const mark = `${task.id}|${today}`;
    if (said[mark]) continue;

    const forOther = task.babyId && task.babyId !== 'all' && task.babyId !== state.babyId;
    // One that rings is rung, not nudged - see taskAlarms. For another baby it
    // cannot ring, so there it falls back to this.
    if (task.ring && !forOther) continue;
    if (!forOther) {
      index = index || indexCompletions(eventsInHand(), { types: config().eventTypes });
      if (completionOf(task, today, state.babyId, index)) continue;
    }
    said[mark] = now;
    dirty = true;

    const look = taskLook(task, cfg);
    const baby = cfg.babies.find((b) => b.id === (forOther ? task.babyId : state.babyId));
    sound.play('ding');
    toast({
      icon: look.emoji,
      text: `<b>${esc(look.title)}</b> · planned for ${esc(clockOf(task.time))}${baby && cfg.babies.length > 1 ? ` · ${esc(baby.name)}` : ''}`,
      tone: 'lemon',
      ms: 15000,
      actions: forOther ? [] : [{ label: task.typeId ? 'Log' : 'Done', run: () => completeTask(task.id, today) }],
    });
    if (document.hidden && notifyState() === 'granted') {
      showAlarm(`${look.emoji} ${look.title}`, {
        body: `${baby ? `${baby.name} — ` : ''}planned for ${clockOf(task.time)}.`,
        tag: `task-${mark}`,
      });
    }
  }
  if (dirty) store.set(REMINDED_KEY, said);
}
