/**
 * The Statistics screen.
 *
 * The charts here are the ones a pediatric visit actually turns on: how much
 * went in, how often, how many wet and dirty diapers came out, how much sleep,
 * and when in the day the feeds cluster. Everything is derived from the same
 * entries the History screen shows — nothing is stored twice.
 *
 * One filter row scopes every chart on the screen; each chart carries a table
 * twin so no value is reachable by colour or hover alone.
 */

import { state, config, currentBaby } from './core.js';
import { api } from './api.js';
import { esc, fmtMinutes, fmtCompound } from './util.js';
import {
  UNIT_SYSTEMS, unitSystem, unitChoice, systemHint, displayUnit, toDisplay, decimalsFor, fmtQty,
  perWeight,
} from './units.js';
import { trackedMetrics, activeTypes, careEvents } from './ui.js';
import { dayPatternChart, feedGaps } from './pattern.js';
import { isMilestone } from './milestones.js';
import { VISIT_TYPE, isVisit, visitLine } from './visits.js';
import {
  TASK_TYPE, dayKeyOf, appliesTo, planByDay, describeRepeat, presetTerms, indexCompletions,
} from './schedule.js';
import { supportsSides } from './feeding.js';
import {
  columnChart, groupedColumnChart, stackedColumnChart, lineChart, legend, tableTwin, chartCard,
} from './charts.js';
import {
  nutritionOn, shownNutrients, nutrientsOf, milkTypeIds, referenceFor, tidy,
} from './nutrition.js';

/**
 * A single day is bucketed by the hour; anything longer, by the day. Below a
 * day the log is thin enough that a chart says less than the History screen.
 */
export const STATS_RANGES = [1, 3, 7, 14, 30, 90];

/**
 * Which charts the user asked for, from Setup -> Statistics. Absent means on,
 * so a config written before these switches existed keeps every chart.
 */
function chartPrefs(cfg) {
  const want = cfg?.stats?.charts || {};
  const on = (key) => want[key] !== false;
  return {
    intake: on('intake'),
    feeds: on('feeds'),
    diapers: on('diapers'),
    sleep: on('sleep'),
    pump: on('pump'),
    clock: on('clock'),
    sides: on('sides'),
    pattern: on('pattern'),
    moments: on('moments'),
  };
}

/**
 * Whether a per-button chart is drawn.
 *
 * These are not in the shipped defaults - the keys depend on buttons that did
 * not exist when the app was installed - so the default is carried here rather
 * than in `defaultConfig()`. A button somebody made themselves is on: they made
 * it to track something, and a chart of it is the point. One of the eight that
 * ship is off until asked for, so nobody who never touched Setup finds three
 * new charts of bath times on their Statistics screen.
 */
export function customChartOn(cfg, type, metricKey) {
  // Its own branch of the config rather than a key in `stats.charts`: the
  // hand-written charts keep flat booleans there, and one of them is already
  // called `sleep` - which is also the id of a button. Nesting these under
  // `stats.buttons` keeps a chart switch and a button's chart switches from
  // ever being the same key.
  const want = cfg?.stats?.buttons?.[type.id];
  const value = want && typeof want === 'object' ? want[metricKey] : undefined;
  if (value !== undefined) return value !== false;
  // A button the calendar has a schedule for is the exception among the ones
  // that ship: putting "Bath on Sundays" in the plan is asking whether it
  // happened, and the chart that counts it is where that is answered. Only
  // that chart - its other fields are still nobody's request.
  return !type.builtin || plannedMetrics(cfg, type).has(metricKey);
}

/* ------------------------------------------------------ what the plan said */

/**
 * WHERE THE CALENDAR MEETS THE CHARTS.
 *
 * A schedule in Plan is one of two things (see schedule.js), and each reaches
 * this screen its own way:
 *
 *  - Tied to a button - "Bath on Sundays". Whether it was done is read off the
 *    log, so the button's own count chart already is its chart. All this adds
 *    is the plan behind the columns: which days it was down for.
 *  - A task of its own - "Cut nails". Done by a `task` entry, which is not care
 *    and is kept out of every total and average here. It gets a chart of its
 *    own, built with the same column chart, from those entries alone.
 *
 * Both are about days, as a schedule is: the one-day view, which is hours, has
 * neither. And both end today - a chart of what happened has nothing to say
 * about next Sunday, which is what the calendar is for.
 */

const tasksOf = (cfg) => (Array.isArray(cfg?.tasks) ? cfg.tasks.filter((t) => t && t.id) : []);

/**
 * Which of a button's charts a schedule on it belongs to.
 *
 * "Bath on Sundays" is counted by the chart of baths. "Medicine · Vitamin D"
 * is not counted by the chart of medicines - a dose of something else would
 * fill its column - but by the one that counts Vitamin D, which the button
 * already has. So a schedule whose preset asks for exactly one thing
 * (presetTerms) goes on that thing's chart, and every other on the count.
 *
 * One that asks for two things at once has no chart of its own to sit on; it
 * falls back to the count, and the score under it is still worked out the way
 * the calendar ticks it.
 */
function planMetric(type, task) {
  const terms = presetTerms(type, task.presetId);
  if (terms.length !== 1) return 'count';
  const [t] = terms;
  const metrics = chartableMetrics(type);
  const hit = t.kind === 'toggle'
    ? metrics.find((m) => m.kind === 'toggle' && m.key === t.key)
    : metrics.find((m) => m.kind === 'option' && m.field === t.key && m.option === t.value);
  return hit ? hit.key : 'count';
}

/** The schedules that belong on one of a button's charts. */
const tasksOn = (cfg, type, metricKey) => tasksOf(cfg)
  .filter((t) => t.typeId === type.id && planMetric(type, t) === metricKey);

/** The charts of this button that have a schedule drawn on them. */
export const plannedMetrics = (cfg, type) => new Set(
  tasksOf(cfg).filter((t) => t.typeId === type.id).map((t) => planMetric(type, t)),
);

/** The schedules of their own: the ones ticked with Done rather than by a button. */
export const ownTasks = (cfg) => tasksOf(cfg).filter((t) => !t.typeId);

/**
 * Whether a task of your own gets a chart.
 *
 * A repeating one does unless switched off: it was put in the calendar to be
 * kept up, and how well it was is the chart. A one-off does not unless asked -
 * a single appointment is one column, and a screen of those is a list written
 * the hard way.
 */
export function taskChartOn(cfg, task) {
  const value = cfg?.stats?.tasks?.[task.id];
  return value === undefined ? (task.repeat || 'none') !== 'none' : value !== false;
}

/** How a task is written on a chart, as the calendar writes it. */
export const taskLabel = (task) => ({ emoji: task.emoji || '📌', title: task.title || 'Task' });

/**
 * Everything logged in the range, indexed the way the calendar indexes it, so
 * "was that day kept?" gets the calendar's answer rather than a second opinion.
 */
const planIndex = (cfg, events, ticks) => indexCompletions(
  [...(events || []), ...(ticks || [])], { types: cfg.eventTypes },
);

/**
 * What these schedules had down for the days the chart shows, as
 * day -> `{ n, kept }`, or null when there is no plan to draw.
 */
function planFor(tasks, rows, plan) {
  if (!plan || !rows.length) return null;
  const mine = tasks.filter((t) => appliesTo(t, plan.babyId));
  if (!mine.length) return null;
  const days = planByDay(mine, {
    fromKey: rows[0].day, toKey: rows[rows.length - 1].day, babyId: plan.babyId, index: plan.index,
  });
  return days.size ? days : null;
}

/**
 * Lay a plan over a chart's rows: each gets `plan` and the words for its state.
 *
 * `missed` is how this chart says a planned day went by - "not done" for a
 * task, "not logged" for a button. Today is never missed, only still to do.
 */
function withPlan(data, days, missed) {
  const today = dayKeyOf();
  return data.map((r) => {
    const cell = days.get(r.day);
    const n = cell?.n || 0;
    const kept = !!n && cell.kept >= n;
    let planTip = '';
    if (kept) planTip = 'planned';
    else if (n) planTip = r.day === today ? 'planned, still to do' : `planned, ${missed}`;
    else if (r.value > 0) planTip = 'not planned';
    return { ...r, plan: n, kept, planTip, open: !!n && !kept && r.day === today };
  });
}

/**
 * The sentence under a chart with a plan on it.
 *
 * Counted in days, which is how the calendar ticks: a planned day is kept when
 * the thing was done that day at all. Today is left out of the score while it
 * is still open, for the reason it is left out of the averages - a day that is
 * not over has not been missed.
 */
function planNote(data, done) {
  // Ticks with no plan under them: the schedule was changed after they were
  // made. They are still drawn; there is just nothing to score them against.
  if (!data.some((r) => r.plan)) return 'Nothing in this range was planned as the schedule stands now.';
  const planned = data.filter((r) => r.plan && !r.open);
  const kept = planned.filter((r) => r.kept).length;
  const score = planned.length
    ? `${done} on ${kept} of ${planned.length} planned day${planned.length === 1 ? '' : 's'}`
    : '';
  const today = data.some((r) => r.open) ? 'today\'s is still to do' : '';
  const text = [score, today].filter(Boolean).join(' — ');
  return `${text.charAt(0).toUpperCase()}${text.slice(1)}. The faint columns are the days the calendar had it down for.`;
}

const planLegend = (done) => legend([
  { slot: 's1', label: done }, { slot: 'plan', label: 'Planned' },
]);

const planColumn = { label: 'Planned', get: (r) => r.plan || '—' };

/* ------------------------------------------------- charts from any button */

/**
 * Types that already have a chart written for them by hand. The generic
 * builder leaves them alone rather than drawing a second, worse version of
 * something the bespoke card already says better.
 */
function bespokeTypeIds(cfg) {
  const ids = new Set(milkTypeIds(cfg));
  ids.add('diaper');
  ids.add('sleep');
  ids.add('pump');
  return ids;
}

/**
 * What a button can be charted by, read off the fields it records.
 *
 * Every button can answer "how many a day". Beyond that, a field is chartable
 * when it is a quantity: a number to add up, a stretch of time to total, or a
 * yes/no to count the yeses.
 *
 * Choice and colour fields are deliberately absent. Charting one means a series
 * per option, and the palette here has two slots on purpose - stepped for light
 * and dark and checked for colour-vision deficiency - so an eleven-colour poop
 * chart would either repeat colours or invent unvalidated ones. Setup says this
 * out loud rather than leaving the omission to be noticed.
 */
export function chartableMetrics(type) {
  const fields = type.fields || [];
  // A field that is another's smaller unit is not a measure of its own: ounces
  // beside pounds are one weight, and charting them separately asks the reader
  // to add 7 and 4.9 in their head and get 7.31.
  const minors = new Set(fields.filter((f) => minorOf(f, fields)).map((f) => f.minor.key));

  const out = [{ key: 'count', label: 'How many', kind: 'count', unit: '', agg: 'count' }];
  for (const f of fields) {
    if (minors.has(f.key)) continue;
    if (f.type === 'number') {
      out.push({
        key: f.key, label: f.label, kind: 'number', unit: f.unit || '', agg: aggOf(f),
        minor: minorOf(f, fields),
      });
    } else if (f.type === 'duration') {
      out.push({ key: f.key, label: f.label, kind: 'duration', unit: 'min', agg: aggOf(f) });
    } else if (f.type === 'toggle') {
      out.push({ key: f.key, label: f.label, kind: 'toggle', unit: '', agg: 'count' });
    } else if (f.type === 'select') {
      // One metric per option, each its own single-series chart.
      //
      // This is what was missing when choice fields were left unplotted: the
      // objection was never to charting them, it was to putting every option on
      // one chart, which needs a colour per option and the palette has two.
      // Counted separately there is no such problem - each is one series in the
      // first slot - and two of them can still pair through the combine switch,
      // because both are counts of the same thing.
      const seen = new Set();
      for (const o of f.options || []) {
        const name = typeof o === 'string' ? o : o?.name;
        if (!name || seen.has(name)) continue;
        seen.add(name);
        out.push({
          key: optionKey(f.key, name, f.options),
          label: `${f.label}: ${name}`,
          kind: 'option',
          unit: '',
          agg: 'count',
          field: f.key,
          option: name,
        });
      }
    }
  }
  return out;
}

/**
 * A config-safe key for one option of a choice field.
 *
 * Slugged rather than used raw, because the key becomes a path segment in
 * `stats.buttons.<typeId>.<key>` and a dot in "Vit. D" would silently nest an
 * object where a boolean belongs.
 *
 * The slug keeps only a-z and 0-9, so on its own it is not unique: "左" and
 * "右", "💧" and "💩", "Left" and "Left!" all slug alike, and options that
 * share a key share a count, a Setup switch and a DOM id. When `options` (the
 * field's whole list) is passed, every option whose slug is taken by another
 * gets a short hash of its own name appended - except the one that sorts first
 * by name, which keeps the bare slug. That keeps every key that was already
 * unique, which is every Latin-script option anybody has, exactly as it was, so
 * nobody's chart switches reset; and it does not depend on the order the
 * options are listed in, so dragging them about in Setup moves nothing.
 */
export function optionKey(fieldKey, option, options = null) {
  const slug = optionSlug(option);
  const key = `opt_${fieldKey}_${slug}`;
  if (!Array.isArray(options)) return key;
  const rivals = [...new Set(options
    .map((o) => (typeof o === 'string' ? o : o?.name))
    .filter((name) => name && optionSlug(name) === slug))].sort();
  if (rivals.length < 2 || rivals[0] === String(option)) return key;
  // An underscore, which no slug contains, so this can never land on another
  // option's bare key.
  return `${key}_${shortHash(String(option))}`;
}

const optionSlug = (option) => String(option).toLowerCase()
  .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'x';

/** FNV-1a over UTF-16 units, base 36: short, stable, and dot-free. */
function shortHash(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36);
}

/** Aggregations a number can be charted by, and what each is for. */
export const AGGREGATIONS = [
  { value: 'sum', label: 'Total', hint: 'Added up over the day — for amounts' },
  { value: 'avg', label: 'Average', hint: 'The mean of the day\'s entries' },
  { value: 'last', label: 'Latest', hint: 'The last one that day — for measurements' },
];

/**
 * How a field's numbers combine over a day.
 *
 * The default is `sum`, which is right for anything you are accumulating - cc
 * of milk, minutes of tummy time - and badly wrong for anything you are
 * measuring. Three weigh-ins added up says a 7 lb baby weighs 21 lb, which is
 * not a chart with a rough edge, it is a chart that lies. A field can say which
 * it is; the field editor in Setup offers the choice.
 */
function aggOf(field) {
  return ['sum', 'avg', 'last'].includes(field.agg) ? field.agg : 'sum';
}

/**
 * The field holding this one's smaller unit, when it names a real one.
 *
 * `{ minor: { key: 'weight_ounces', per: 16 } }` on a pounds field says the two
 * are one quantity. Validated rather than trusted: a config naming a field that
 * has since been deleted, or a nonsense `per`, falls back to the plain number
 * instead of charting a NaN.
 */
function minorOf(field, fields) {
  const m = field?.minor;
  if (!m || !m.key) return null;
  const target = (fields || []).find((f) => f.key === m.key && f.type === 'number');
  const per = Number(m.per);
  if (!target || !Number.isFinite(per) || per <= 0) return null;
  return { key: m.key, unit: m.unit || target.unit || '', per };
}

/** One entry's value for a metric, with a smaller unit folded in if it has one. */
function numberOf(metric, data) {
  const major = Number(data[metric.key]);
  if (!metric.minor) return Number.isFinite(major) ? major : null;
  const minor = Number(data[metric.minor.key]);
  const hasMajor = Number.isFinite(major);
  const hasMinor = Number.isFinite(minor);
  // "0 lb 12 oz" is a reading; both absent is not.
  if (!hasMajor && !hasMinor) return null;
  return (hasMajor ? major : 0) + (hasMinor ? minor : 0) / metric.minor.per;
}

/** typeId -> its chartable metrics, for the tally pass. */
function customMetricMap(cfg) {
  return new Map(customChartTypes(cfg).map((x) => [x.type.id, x.metrics]));
}

/** The buttons the generic builder is responsible for, with their metrics. */
export function customChartTypes(cfg) {
  const bespoke = bespokeTypeIds(cfg);
  return activeTypes(cfg)
    .filter((t) => !bespoke.has(t.id))
    .map((t) => ({ type: t, metrics: chartableMetrics(t) }))
    .filter((x) => x.metrics.length);
}

/* ------------------------------------------------------------- date walking */

/**
 * Midnight `n` days back, walked as calendar dates.
 *
 * Stepping by 86,400,000 ms looks equivalent and is not: across a daylight
 * saving change one day is 23 or 25 hours, so fixed-millisecond arithmetic
 * lands at 23:00 the evening before and quietly duplicates or skips a day.
 */
function startOfDay(d = new Date()) {
  const out = new Date(d);
  out.setHours(0, 0, 0, 0);
  return out;
}

function addDays(date, n) {
  const out = new Date(date);
  out.setDate(out.getDate() + n);
  out.setHours(0, 0, 0, 0);
  return out;
}

/**
 * Whole calendar days between two midnights, DST included. `cap` stops the walk
 * once the answer can no longer change the caller's decision - the first entry
 * may be years back, and counting all of it to then clamp to 90 is wasted work.
 */
function daysBetween(from, to, cap = 4000) {
  let n = 0;
  const cursor = new Date(from);
  while (cursor < to && n < cap) {
    cursor.setDate(cursor.getDate() + 1);
    n += 1;
  }
  return n;
}

const bucketKey = (date) => `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;

/* ------------------------------------------------------------------- data */

/** Which baby and range a slice is for. */
export const statsScope = () => `${state.babyId || 'all'}|${state.statsSince || ''}|${state.statsDays}`;

/**
 * How many days the screen is showing.
 *
 * Usually the range that was picked. With "since the last visit" picked it is
 * however long ago that was, which is only known once the slice that looked the
 * visit up has arrived - until then, and for a baby with no visit on record,
 * the picked range stands in.
 */
export function statsDaysShown() {
  return state.stats.scope === statsScope() && state.stats.days ? state.stats.days : state.statsDays;
}

/** The longest range any chart here is drawn over. */
const MAX_DAYS = STATS_RANGES[STATS_RANGES.length - 1];

/**
 * The last doctor visit before today, as `{ day, title, ago }`, or null.
 *
 * Before today, because the range it sets is for the appointment you are about
 * to walk into: "since the last visit" asked in the waiting room must not mean
 * "since the one I recorded ten minutes ago". Today's becomes the last visit
 * tomorrow.
 */
async function lastVisitBefore(babyId, today = dayKeyOf()) {
  const { events } = await api.events({ babyId, typeId: VISIT_TYPE, limit: 20 });
  // Checked again here rather than trusted to the filter: an edition whose
  // store ignores `typeId` must find no visit, not mistake a bottle for one.
  const hit = (events || []).find((e) => isVisit(e) && dayKeyOf(e.at) < today);
  if (!hit) return null;
  const day = dayKeyOf(hit.at);
  return {
    babyId, day, title: hit.data?.title || 'Doctor visit',
    ago: daysBetween(startOfDay(new Date(hit.at)), startOfDay()),
  };
}

/**
 * Identifies the slice currently held, so a stale one can be spotted.
 *
 * The server's revision is part of it. Without it a bottle logged on Track did
 * not reach this screen until the next minute's refresh or a change of range:
 * the slice was for the right baby and the right days, so it counted as fresh.
 */
export const statsKey = () => `${statsScope()}|${state.data?.rev ?? ''}`;

/**
 * How far before a range the slice reaches, for timed entries that began
 * before it and ran into it. A day: no sleep runs longer, and a range's first
 * morning is exactly where last night's sleep would otherwise go missing.
 */
const MAX_SPAN_MIN = 24 * 60;

/**
 * Minutes a timed entry ran for, or 0 for an entry that is a moment.
 *
 * `duration` is the wall clock a timer writes when it stops. A nursing entry
 * logged by hand may have only its sides, and then those are its length.
 */
function spanMinutes(event) {
  const d = event.data || {};
  const dur = Number(d.duration);
  if (Number.isFinite(dur) && dur > 0) return dur;
  const sides = (Number(d.leftMin) || 0) + (Number(d.rightMin) || 0);
  return sides > 0 ? sides : 0;
}

/**
 * A range's entries, and separately the timed ones that started before it and
 * ran on into it - `carry`.
 *
 * An entry's `at` is when it began, so asking the server for everything since
 * midnight leaves out the sleep that started at nine last night and ended at
 * six this morning: the one-day view's "Sleep today" showed only the naps.
 * The carried entries are kept apart rather than mixed in because only the
 * part of them inside the range counts - their feed, their diaper, their place
 * on the hour-of-day chart all belong to a day the range does not show.
 */
export async function fetchSlice(babyId, days) {
  const since = addDays(startOfDay(), -(days - 1)).getTime();
  const { events: all } = await api.events({
    babyId,
    since: new Date(since - MAX_SPAN_MIN * 60_000).toISOString(),
    limit: 20000,
  });
  const events = [];
  const carry = [];
  // Diary moments and ticked-off tasks are in the same log and are not care:
  // nothing here should count one, on a chart or in an average.
  for (const e of careEvents(all)) {
    const at = new Date(e.at).getTime();
    if (at >= since) events.push(e);
    else if (at + spanMinutes(e) * 60_000 > since) carry.push(e);
  }
  // The ticks are handed back apart for exactly that reason: they draw the
  // charts of the calendar's own tasks and touch nothing else. A tick is never
  // made ahead of its day, so one that answers a day in the range was written
  // inside it and is already in this slice.
  const ticks = (all || []).filter((e) => e.typeId === TASK_TYPE && e.data?.taskId && e.data?.taskDue);
  // And the Diary's days - milestones and doctor visits - which are counted
  // nowhere and only marked: see momentsOf.
  const moments = (all || []).filter((e) => (isMilestone(e) || isVisit(e))
    && new Date(e.at).getTime() >= since);
  return { events, carry, ticks, moments };
}

/**
 * The days of a range on which something else happened, newest first, as
 * `{ day, emoji, text }`.
 *
 * A chart of sleep cannot say why the night of the 14th was a bad one, and the
 * Diary can: that was the day of the two-month vaccinations. A vaccination
 * comes first on its day, then a visit, then a milestone - the order of how
 * likely each is to be the reason a column looks the way it does.
 */
export function momentsOf(events) {
  const rank = (e) => (isVisit(e) ? ((e.data?.vaccines || []).length ? 0 : 1) : 2);
  return (events || [])
    .slice()
    .sort((a, b) => (dayKeyOf(b.at).localeCompare(dayKeyOf(a.at)) || rank(a) - rank(b)))
    .map((e) => {
      if (isVisit(e)) {
        const line = visitLine(e);
        return {
          day: dayKeyOf(e.at),
          emoji: (e.data?.vaccines || []).length ? '💉' : '🩺',
          text: `${e.data?.title || 'Doctor visit'}${line ? ` · ${line}` : ''}`,
        };
      }
      return { day: dayKeyOf(e.at), emoji: '⭐', text: e.data?.title || 'Milestone' };
    });
}

/** Rows with each day's moments on them, for the strip above a plot. */
function withMoments(rows, moments) {
  if (!moments.length) return rows;
  const byDay = new Map();
  for (const m of moments) {
    if (!byDay.has(m.day)) byDay.set(m.day, []);
    byDay.get(m.day).push(m);
  }
  return rows.map((r) => (byDay.has(r.day) ? { ...r, marks: byDay.get(r.day) } : r));
}

/** Pull the range's entries once; every chart on the screen reads this slice. */
export async function loadStats() {
  const key = statsKey();
  const scope = statsScope();
  const babyId = state.babyId || 'all';
  try {
    // Looked up every time, not only when the range asks for it: whether there
    // is a visit to count from is what decides if the button is offered at all.
    const lastVisit = state.babyId ? await lastVisitBefore(babyId) : null;
    // From the visit's own day through today, so the day of the appointment
    // is the first column - and no further back than any other range goes.
    const days = state.statsSince === 'visit' && lastVisit
      ? Math.min(MAX_DAYS, lastVisit.ago + 1)
      : state.statsDays;
    const { events, carry, ticks, moments } = await fetchSlice(babyId, days);
    if (scope !== statsScope()) return; // another baby or range was picked meanwhile
    state.stats = {
      key, scope, days, events, carry, ticks, moments, lastVisit, loading: false, error: null,
    };
  } catch (err) {
    state.stats = { ...state.stats, key, scope, days: state.statsDays, loading: false, error: err.message };
  }
}

const emptyBucket = () => ({
  values: {
    ml: 0, feeds: 0, wet: 0, dirty: 0, sleepMin: 0, longestSleep: 0, unmeasured: 0,
    pumpMl: 0, pumps: 0, leftMin: 0, rightMin: 0, nursedMin: 0,
  },
  nutrients: {},
  // "<typeId>.<metricKey>" -> running total, for the charts built from a
  // button's own fields rather than from a hand-written one.
  custom: {},
});

/** Fold one entry into whichever bucket its timestamp falls in. */
function tally(cfg, milkIds, bucket, event) {
  const d = event.data || {};
  const v = bucket.values;

  if (milkIds.has(event.typeId)) {
    v.feeds += 1;
    const ml = Number(d.amount) || 0;
    if (ml > 0) {
      v.ml += ml;
      const n = nutrientsOf(cfg, event);
      if (n) {
        for (const [k, val] of Object.entries(n.values)) {
          bucket.nutrients[k] = (bucket.nutrients[k] || 0) + val;
        }
      }
    } else {
      v.unmeasured += 1;
    }
  }
  if (event.typeId === 'diaper') {
    if (d.pee) v.wet += 1;
    if (d.poop) v.dirty += 1;
  }
  // Pumping is milk coming out, never in: it is counted here and nowhere near
  // the intake or nutrient totals.
  if (event.typeId === 'pump') {
    v.pumps += 1;
    v.pumpMl += Number(d.amount) || 0;
  }
  // Minutes of sleep and of nursing are not here: they are spread over the
  // buckets the entry actually ran through, by tallySpan.
}

/**
 * Fold the part of a timed entry that fell in this bucket into it.
 *
 * `share` is that part as a fraction of the whole entry. Only quantities that
 * accrue with the clock are split this way - minutes asleep, minutes at the
 * breast, a timer's own total on a button of your own. A feed is still one
 * feed in the bucket it began in, and its millilitres go with it, because a
 * bottle is not drunk evenly across midnight in any sense the chart could use.
 *
 * The longest stretch is the whole stretch, in every bucket it touched: a
 * nine-hour night is a nine-hour night on both of the days it spans, not
 * three hours on one and six on the other.
 */
function tallySpan(metrics, bucket, event, share) {
  const d = event.data || {};
  const v = bucket.values;
  if (event.typeId === 'sleep') {
    const mins = Number(d.duration) || 0;
    v.sleepMin += mins * share;
    v.longestSleep = Math.max(v.longestSleep, mins);
  }
  // Time at the breast, split by side. Counted off the entry's own fields, so
  // a feed logged or corrected by hand counts exactly like a timed one.
  const left = Number(d.leftMin) || 0;
  const right = Number(d.rightMin) || 0;
  if (left || right) {
    v.leftMin += left * share;
    v.rightMin += right * share;
    v.nursedMin += (left + right) * share;
  }
  for (const m of metrics.get(event.typeId) || []) {
    if (!spreads(m)) continue;
    const n = numberOf(m, d);
    if (n === null) continue;
    const id = `${event.typeId}.${m.key}`;
    const cell = bucket.custom[id] || (bucket.custom[id] = { n: 0, sum: 0, last: 0, at: '' });
    cell.n += 1;
    cell.sum += n * share;
  }
}

/**
 * Whether a generic metric is a timer's running total, and so spread over the
 * hours it ran rather than credited to the one it started in. Only the field a
 * timer writes - `duration` - and only when it is being added up; a duration
 * field somebody types in ("screen time: 30 min") says nothing about when.
 */
const spreads = (m) => m.kind === 'duration' && m.key === 'duration' && m.agg === 'sum';

/**
 * Hand each timed entry's minutes to the buckets it ran through.
 *
 * Buckets carry `from` and `to` in milliseconds. A part that runs on past the
 * last bucket - an entry logged with its start time a little in the future, or
 * the hour still in progress - is given to the last bucket rather than lost,
 * so a total can only move between columns and never shrink. A part before the
 * first bucket belongs to a day the range does not show.
 */
function spreadTimed(metrics, rows, entries) {
  if (!rows.length) return;
  const last = rows[rows.length - 1];
  for (const e of entries) {
    const mins = spanMinutes(e);
    if (!mins) continue;
    const start = new Date(e.at).getTime();
    const end = start + mins * 60_000;
    for (const r of rows) {
      const lo = Math.max(start, r.from);
      const hi = r === last ? end : Math.min(end, r.to);
      if (hi > lo) tallySpan(metrics, r, e, (hi - lo) / (end - start));
    }
  }
}

/**
 * Fold one entry into whatever generic metrics its button declares.
 *
 * Each cell keeps the count, the running total and the latest value with its
 * timestamp, so the same pass answers "total", "average" and "latest" without
 * knowing in advance which of them a chart is going to ask for.
 */
function tallyCustom(metrics, bucket, event) {
  const list = metrics.get(event.typeId);
  if (!list) return;
  const d = event.data || {};
  for (const m of list) {
    if (spreads(m)) continue; // see tallySpan
    const id = `${event.typeId}.${m.key}`;
    const cell = bucket.custom[id] || (bucket.custom[id] = { n: 0, sum: 0, last: 0, at: '' });
    if (m.kind === 'count') {
      cell.n += 1;
    } else if (m.kind === 'toggle') {
      if (d[m.key]) cell.n += 1;
    } else if (m.kind === 'option') {
      if (d[m.field] === m.option) cell.n += 1;
    } else {
      const n = numberOf(m, d);
      if (n === null) continue;
      cell.n += 1;
      cell.sum += n;
      // Entries arrive newest-first, so only an older one may overwrite.
      if (!cell.at || event.at > cell.at) { cell.last = n; cell.at = event.at; }
    }
  }
}

/** One number out of a cell, according to what the metric asked for. */
export function metricValue(metric, cell) {
  if (!cell) return 0;
  if (metric.agg === 'count') return cell.n;
  if (metric.agg === 'avg') return cell.n ? cell.sum / cell.n : 0;
  if (metric.agg === 'last') return cell.last;
  return cell.sum;
}

/**
 * One row per calendar day in the range, oldest first, gaps filled with zeros.
 *
 * A 90-day window over three weeks of log would spend two thirds of the plot on
 * days that never existed, squashing the part worth reading - so the axis starts
 * at the first entry when that falls inside the range. Days with genuinely
 * nothing in them still get their empty column; only the run before the log
 * began is dropped.
 */
function dailyRows(cfg, events, days, carry = []) {
  const milkIds = milkTypeIds(cfg);
  const metrics = customMetricMap(cfg);
  const today = startOfDay();
  const oldest = events.reduce((a, e) => (a === null || e.at < a ? e.at : a), null);
  let span = days;
  // Something that ran into the range from before it means the log reaches
  // back past the range, so the whole range is real.
  if (oldest && !carry.length) {
    span = Math.max(1, Math.min(days, daysBetween(startOfDay(new Date(oldest)), today, days) + 1));
  }

  const rows = new Map();
  for (let i = span - 1; i >= 0; i -= 1) {
    const d = addDays(today, -i);
    rows.set(bucketKey(d), {
      date: d,
      // The same key the calendar and History name a day by.
      day: dayKeyOf(d),
      from: d.getTime(),
      to: addDays(d, 1).getTime(),
      label: d.toLocaleDateString([], { day: 'numeric', month: 'numeric' }),
      full: d.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' }),
      ...emptyBucket(),
    });
  }

  for (const e of events) {
    const row = rows.get(bucketKey(new Date(e.at)));
    if (row) { tally(cfg, milkIds, row, e); tallyCustom(metrics, row, e); }
  }
  spreadTimed(metrics, [...rows.values()], [...carry, ...events]);
  return [...rows.values()];
}

/**
 * One row per hour of today, for the one-day range.
 *
 * Hours that have not happened yet are dropped rather than drawn as zeros - a
 * flat run of empty columns to midnight reads as "the baby stopped eating",
 * which is the opposite of what an 11 a.m. chart means.
 */
function hourlyBuckets(cfg, events, width, carry = []) {
  const milkIds = milkTypeIds(cfg);
  const metrics = customMetricMap(cfg);
  const step = width < 420 ? 2 : 1;
  const start = startOfDay();
  const nowHour = new Date().getHours();
  const rows = [];
  // Set on the calendar rather than added in milliseconds, for the reason
  // startOfDay gives: on a clock-change day an hour is missing or doubled.
  const at = (h) => { const x = new Date(start); x.setHours(h, 0, 0, 0); return x.getTime(); };

  for (let h = 0; h < 24; h += step) {
    if (h > nowHour) break;
    const to = Math.min(23, h + step - 1);
    rows.push({
      hour: h,
      from: at(h),
      to: h + step >= 24 ? addDays(start, 1).getTime() : at(h + step),
      label: h % (step === 1 ? 3 : 2) === 0 ? `${h}` : '',
      full: step === 1
        ? `${String(h).padStart(2, '0')}:00–${String(h).padStart(2, '0')}:59`
        : `${String(h).padStart(2, '0')}:00–${String(to).padStart(2, '0')}:59`,
      ...emptyBucket(),
    });
  }

  for (const e of events) {
    const when = new Date(e.at);
    if (when < start) continue;
    const row = rows[Math.floor(when.getHours() / step)];
    if (row) { tally(cfg, milkIds, row, e); tallyCustom(metrics, row, e); }
  }
  spreadTimed(metrics, rows, [...carry, ...events.filter((e) => new Date(e.at) >= start)]);
  return rows;
}

/**
 * Feeds by hour of day, across the whole range. On a narrow screen 24 bands
 * would each be thinner than a fingertip, so they pair up into two-hour blocks -
 * the shape of the day survives, and every bar stays tappable.
 */
function clockRows(cfg, events, width) {
  const milkIds = milkTypeIds(cfg);
  const step = width < 420 ? 2 : 1;
  const counts = new Array(24 / step).fill(0);
  for (const e of events) {
    if (milkIds.has(e.typeId)) counts[Math.floor(new Date(e.at).getHours() / step)] += 1;
  }
  return counts.map((value, i) => {
    const from = i * step;
    const to = from + step - 1;
    return {
      label: `${from}`,
      full: step === 1
        ? `${String(from).padStart(2, '0')}:00–${String(from).padStart(2, '0')}:59`
        : `${String(from).padStart(2, '0')}:00–${String(to).padStart(2, '0')}:59`,
      value,
    };
  });
}

/**
 * Per-bucket means.
 *
 * Over more than one day the last bucket is today, still filling up, and letting
 * a half-finished day drag the mean down is the fastest way to make a chart lie -
 * so it is excluded. Buckets with nothing at all in them are excluded from the
 * denominator too, which keeps a range that reaches back before the log began
 * from reporting an average diluted by days that never existed.
 *
 * Every figure here uses the same denominator, so the headline tiles and the
 * reference lines on the charts can never disagree about what "per day" means.
 */
function averages(rows, hourly, metricsByKey = new Map()) {
  // Today is left out even when it is the only day there is. It used to be
  // kept then, and the summary called it "Daily average over 1 full day" on
  // the first morning of use; summaryCard shows today's totals instead.
  const done = hourly ? rows : rows.slice(0, -1);
  // A day whose only entry was on a button of your own is still a day with
  // something in it; leaving it out would divide that button's own chart by a
  // denominator that pretends the day never happened.
  const withData = done.filter((r) => r.values.feeds || r.values.wet
    || r.values.dirty || r.values.sleepMin || r.values.pumps
    || Object.values(r.custom).some((c) => c && c.n));
  const base = withData.length || 1;
  const sum = (pick) => done.reduce((a, r) => a + pick(r), 0);

  const nutrients = {};
  for (const r of done) {
    for (const [k, v] of Object.entries(r.nutrients)) nutrients[k] = (nutrients[k] || 0) + v;
  }
  for (const k of Object.keys(nutrients)) nutrients[k] /= base;

  // Every generic metric gets the same denominator as everything else, so a
  // per-day figure on a custom chart means what it means everywhere else. The
  // mean is taken over each day's *resolved* value, so the average line under a
  // "latest weight" chart is the average of the daily weights rather than of
  // some total nobody asked for.
  const custom = {};
  for (const r of done) {
    for (const [k, cell] of Object.entries(r.custom)) {
      const m = metricsByKey.get(k);
      if (!m) continue;
      const bin = custom[k] || (custom[k] = { total: 0, days: 0 });
      bin.total += metricValue(m, cell);
      // A "latest" or "average" metric skips days it never happened on rather
      // than averaging a zero in, which would drag a weight chart towards nil.
      if (m.agg === 'sum' || m.agg === 'count' || cell.n) bin.days += 1;
    }
  }
  for (const k of Object.keys(custom)) {
    const m = metricsByKey.get(k);
    custom[k] = (m.agg === 'sum' || m.agg === 'count')
      ? custom[k].total / base
      : custom[k].total / (custom[k].days || 1);
  }

  return {
    buckets: withData.length,
    partial: !hourly,
    custom,
    leftMin: sum((r) => r.values.leftMin) / base,
    rightMin: sum((r) => r.values.rightMin) / base,
    nursedMin: sum((r) => r.values.nursedMin) / base,
    ml: sum((r) => r.values.ml) / base,
    feeds: sum((r) => r.values.feeds) / base,
    wet: sum((r) => r.values.wet) / base,
    dirty: sum((r) => r.values.dirty) / base,
    sleepMin: sum((r) => r.values.sleepMin) / base,
    pumpMl: sum((r) => r.values.pumpMl) / base,
    pumps: sum((r) => r.values.pumps) / base,
    longestSleep: Math.max(0, ...done.map((r) => r.values.longestSleep)),
    nutrients,
    kcal: nutrients.kcal || 0,
  };
}

/** Totals across the whole slice, which is what a one-day view wants to show. */
function totals(rows) {
  const out = {
    ml: 0, feeds: 0, wet: 0, dirty: 0, sleepMin: 0, longestSleep: 0, unmeasured: 0,
    pumpMl: 0, pumps: 0, leftMin: 0, rightMin: 0, nursedMin: 0,
    nutrients: {}, custom: {},
  };
  for (const r of rows) {
    for (const k of ['ml', 'feeds', 'wet', 'dirty', 'sleepMin', 'unmeasured', 'pumpMl',
      'pumps', 'leftMin', 'rightMin', 'nursedMin']) out[k] += r.values[k];
    out.longestSleep = Math.max(out.longestSleep, r.values.longestSleep);
    for (const [k, v] of Object.entries(r.nutrients)) out.nutrients[k] = (out.nutrients[k] || 0) + v;
    for (const [k, cell] of Object.entries(r.custom)) {
      const bin = out.custom[k] || (out.custom[k] = { n: 0, sum: 0, last: 0, at: '' });
      bin.n += cell.n;
      bin.sum += cell.sum;
      if (!bin.at || cell.at > bin.at) { bin.last = cell.last; bin.at = cell.at; }
    }
  }
  return out;
}

/* ----------------------------------------------------------------- render */

/** Chart width in CSS pixels, so text inside the viewBox renders at its stated size. */
function chartWidth() {
  const wrap = document.querySelector('#view .wrap');
  const outer = wrap?.clientWidth || Math.min(760, window.innerWidth || 760);
  return Math.max(270, Math.round(outer - 28 - 34));
}

function statTile(label, value, hint) {
  return `<div class="stat">
    <div class="v">${esc(value)}</div>
    <div class="k">${esc(label)}</div>
    ${hint ? `<div class="small muted" style="margin-top:2px">${esc(hint)}</div>` : ''}
  </div>`;
}

/**
 * The range picker, and beside it the unit system.
 *
 * The same setting as the one in Setup - one action, one config key - put where
 * the numbers it governs actually are. Reading a chart is when you want the
 * other notation, and going to Setup and back to get it loses your place.
 *
 * Report sits here too rather than at the foot of the screen: it takes its own
 * range and its own notation, so the row that sets those for the screen is
 * where somebody looks for it.
 */
function rangeRow(hourly, cfg) {
  const choice = unitChoice(cfg);
  // The mix of the two is set up in Setup, row by row; here it is one more
  // button, and only for a household that has one.
  const systems = cfg.settings?.unitMix || choice === 'custom'
    ? [...UNIT_SYSTEMS, { value: 'custom', label: 'Mix', hint: systemHint(unitSystem({ settings: { ...cfg.settings, units: 'custom' } })) }]
    : UNIT_SYSTEMS;
  // "Since the last visit" is offered once there is a visit to count from, and
  // it is a range like the others: picking it un-presses the day counts.
  const visit = state.stats.lastVisit?.babyId === state.babyId ? state.stats.lastVisit : null;
  const since = state.statsSince === 'visit' && !!visit;
  return `<div class="viz-filter">
    <div class="seg">
      ${STATS_RANGES.map((d) => `
        <button data-act="stats-range" data-days="${d}" aria-pressed="${!since && state.statsDays === d}">${d}d</button>`).join('')}
    </div>
    ${visit ? `<div class="seg mini">
      <button data-act="stats-range" data-since="visit" aria-pressed="${since}"
        title="From the ${esc(visit.title.toLowerCase())} on ${esc(longDay(visit.day))} to today">🩺 Since visit</button>
    </div>` : ''}
    <div class="seg mini" role="group" aria-label="Measurement system">
      ${systems.map((u) => `
        <button data-act="set-units" data-value="${u.value}" aria-pressed="${choice === u.value}"
          title="Show amounts in ${esc(u.hint)}">${esc(u.label)}</button>`).join('')}
    </div>
    <button class="btn sm" data-act="report" title="Build a printable report from these charts">📋 Report</button>
    <span class="small muted">${hourly
      ? 'Today, hour by hour. Every chart below covers it.'
      : `${since ? `${esc(sinceLine(visit))} ` : ''}Every chart below covers this range. Tap a day on one, then tap it again, to open that day in History.`}</span>
  </div>`;
}

const longDay = (key) => {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' });
};

/** What "since the last visit" came to, and where it had to stop. */
function sinceLine(visit) {
  const days = visit.ago + 1;
  const what = `Since the ${visit.title.toLowerCase()} on ${longDay(visit.day)}`;
  return days > MAX_DAYS
    ? `${what}, which was ${visit.ago} days ago — the charts reach back ${MAX_DAYS}.`
    : `${what} — ${days} days.`;
}

/**
 * The Diary's days in this range, in words.
 *
 * The charts mark them with a glyph over the day; this is the same list where
 * it can be read, which a glyph and a tooltip cannot promise on a touchscreen
 * or to a screen reader. Each line opens its day in History. Six, newest
 * first: past that it is the Diary's job, and the marks are still on the plots.
 */
export function momentsCard(moments, { links = true } = {}) {
  if (!moments.length) return '';
  const shown = moments.slice(0, 6);
  const more = moments.length - shown.length;
  const line = (m) => `${esc(m.emoji)} <b>${esc(longDay(m.day))}</b> · ${esc(m.text)}`;
  return `
    <div class="card">
      <b>📖 Also in this range</b>
      <div class="range-days">
        ${shown.map((m) => (links
          ? `<button type="button" class="range-day" data-act="history-day" data-day="${esc(m.day)}">${line(m)}</button>`
          : `<div class="range-day">${line(m)}</div>`)).join('')}
      </div>
      <p class="small muted" style="margin:8px 0 0">
        ${more > 0 ? `And ${more} earlier. ` : ''}Each is marked above its day on the charts below — none of them is counted in any figure.
      </p>
    </div>`;
}

export function renderStats() {
  const cfg = config();
  const baby = currentBaby();
  if (!baby) {
    return `<div class="wrap"><div class="empty"><span class="big">📊</span>Add a baby and log a few entries — the charts fill themselves in.</div></div>`;
  }

  const days = statsDaysShown();
  const hourly = days === 1;

  if (state.stats.error) {
    return `<div class="wrap">${rangeRow(hourly, cfg)}<div class="empty"><span class="big">⚠️</span>${esc(state.stats.error)}</div></div>`;
  }
  if (state.stats.loading) {
    return `<div class="wrap">${rangeRow(hourly, cfg)}<div class="empty"><span class="big">📊</span>Reading the log…</div></div>`;
  }
  const carry = state.stats.carry || [];
  const ticks = state.stats.ticks || [];
  if (!state.stats.events.length && !carry.length && !ticks.length) {
    return `<div class="wrap">
      ${rangeRow(hourly, cfg)}
      <div class="empty"><span class="big">🧸</span>Nothing logged ${hourly ? 'today' : `in the last ${days} days`} yet.</div>
    </div>`;
  }

  const { rows, avg, sum } = analyse(cfg, state.stats.events, days, chartWidth(), carry);
  const charts = chartPrefs(cfg);
  const moments = hourly || !charts.moments ? [] : momentsOf(state.stats.moments);
  const sections = chartSections(cfg, {
    rows, avg, sum, events: state.stats.events, days, baby, width: chartWidth(), carry, ticks, moments,
  });
  const on = trackedMetrics(cfg);

  return `
    <div class="wrap">
      <div class="section-title">Statistics · ${esc(baby.name)}</div>
      ${rangeRow(hourly, cfg)}
      ${summaryCard(cfg, { rows, avg, sum, baby, hourly, events: state.stats.events })}
      ${momentsCard(moments)}
      ${groupedHTML(sections.filter((x) => x.on))}
      ${untrackedNote({ ...on, sides: sections.some((x) => x.id === 'viz-sides') }, charts)}

      <div class="notice" style="border-color:color-mix(in srgb,var(--muted) 40%,transparent);background:var(--surface-2);color:var(--text)">
        <b>📋 What to bring to the appointment</b>
        These are the numbers a pediatrician usually asks for: intake, feeds, wet
        and dirty diapers, sleep, the nutrients those feeds carried, and the
        shape of the day. They describe what you logged and nothing more — they
        are not a diagnosis, and a reference line on a chart is not a target to
        hit. Anything that worries you is a phone call, not a chart.
      </div>
    </div>`;
}

/**
 * The sections, with a heading wherever the group changes.
 *
 * The screen prints them in order; the report prints its own selection through
 * the same function, so a group heading cannot end up over the wrong charts in
 * one of the two.
 */
function groupedHTML(sections) {
  let group = null;
  return sections.map((x) => {
    const head = x.group === group ? '' : groupHeading(x.group);
    group = x.group;
    return head + x.html;
  }).join('');
}

/** The heading and standfirst that introduce a group of charts. */
function groupHeading(group) {
  if (group === 'Nutrients') {
    return `<div class="section-title">Nutrients</div>
      <p class="small muted" style="margin:-4px 4px 10px">
        Only feeds with a recorded volume can be counted — a nursing session you
        timed but did not measure has no volume to scale. Choose which nutrients
        appear in Setup → Nutrition.
      </p>`;
  }
  if (group === 'Your own buttons') {
    return `<div class="section-title">Your own buttons</div>
      <p class="small muted" style="margin:-4px 4px 10px">
        Drawn from the fields each button records. Choose which of them appear —
        and whether they share a chart — in Setup → Statistics.
      </p>`;
  }
  if (group === 'From the calendar') {
    return `<div class="section-title">From the calendar</div>
      <p class="small muted" style="margin:-4px 4px 10px">
        The tasks of your own in Plan, a column for each day one was ticked off
        and a faint one behind it for each day it was planned. Choose which of
        them appear in Setup → Statistics.
      </p>`;
  }
  return '';
}

/**
 * One pass over the range, shared by the screen and the report.
 *
 * Returned rather than recomputed at each call site, because the headline tiles
 * and the reference line on a chart have to agree about what "per day" means -
 * and they can only be certain to if they came out of the same pass.
 */
export function analyse(cfg, events, days, width, carry = []) {
  const hourly = days === 1;
  const rows = hourly ? hourlyBuckets(cfg, events, width, carry) : dailyRows(cfg, events, days, carry);
  const metricsByKey = new Map(
    customChartTypes(cfg).flatMap(({ type, metrics }) => metrics.map((m) => [`${type.id}.${m.key}`, m])),
  );
  return { rows, avg: averages(rows, hourly, metricsByKey), sum: totals(rows), hourly };
}

/** The figures a check-up asks for, above the charts that explain them. */
export function summaryCard(cfg, { rows, avg, sum, baby, hourly, events = null }) {
  const sys = unitSystem(cfg);
  // Not a per-day figure, so it comes from the entries rather than the rows:
  // how long, on average, from one feed starting to the next.
  const gaps = events ? feedGaps(cfg, events) : null;
  const weight = Number(baby.weightKg) || 0;
  const perW = perWeight(sys);
  const vol = displayUnit('cc', sys);
  const volDp = decimalsFor('cc', sys, 0);
  const on = trackedMetrics(cfg);
  const nutrition = nutritionOn(cfg) && on.feeds;
  const nursing = activeTypes(cfg).some(supportsSides)
    && rows.some((r) => r.values.nursedMin > 0);

  // A one-day view reports today's totals; a longer one reports the daily mean
  // - unless today is all there is yet, when there is no mean to report and
  // today's totals, called that, are more use than a row of dashes.
  const todayOnly = !hourly && rows.length === 1;
  const totalsView = hourly || todayOnly;
  const head = totalsView
    ? { ml: sum.ml, feeds: sum.feeds, wet: sum.wet, dirty: sum.dirty, sleepMin: sum.sleepMin,
        pumpMl: sum.pumpMl, longestSleep: sum.longestSleep, kcal: sum.nutrients.kcal || 0,
        nursedMin: sum.nursedMin, leftMin: sum.leftMin, rightMin: sum.rightMin }
    : avg;
  const per = totalsView ? 'today' : '/ day';

  let scope;
  if (hourly) {
    scope = 'Totals so far today — hours that have not happened yet are left off the charts.';
  } else if (todayOnly) {
    scope = 'Only today has entries so far, so these are today\'s totals — a daily average needs a full day behind it.';
  } else {
    scope = `${avg.buckets ? `Daily average over ${avg.buckets} full day${avg.buckets === 1 ? '' : 's'}`
      : 'No full days yet'}${avg.partial ? ' — today is still in progress and is left out of the averages' : ''}.`;
  }

  return `
      <div class="card">
        <div class="stat-grid kpi">
          ${on.feeds ? statTile(`${vol} ${per}`, head.ml ? Number(toDisplay(head.ml, 'cc', sys).toFixed(volDp)) : '—', weight && head.ml ? `${(toDisplay(head.ml, 'cc', sys) / perW.of(weight)).toFixed(1)} ${vol}/${perW.unit}` : '') : ''}
          ${on.feeds ? statTile(`Feeds ${per}`, head.feeds ? head.feeds.toFixed(totalsView ? 0 : 1) : '—', '') : ''}
          ${on.feeds && gaps ? statTile('Between feeds', fmtMinutes(Math.round(gaps.mean)), `longest ${fmtMinutes(Math.round(gaps.longest))}`) : ''}
          ${on.sleep ? statTile(`Sleep ${per}`, head.sleepMin ? fmtMinutes(Math.round(head.sleepMin)) : '—', head.longestSleep ? `best ${fmtMinutes(head.longestSleep)}` : '') : ''}
          ${on.diapers ? statTile(`Wet ${per}`, head.wet ? head.wet.toFixed(totalsView ? 0 : 1) : '—', '') : ''}
          ${on.diapers ? statTile(`Dirty ${per}`, head.dirty ? head.dirty.toFixed(totalsView ? 0 : 1) : '—', '') : ''}
          ${on.pump ? statTile(`${vol} pumped ${per}`, head.pumpMl ? Number(toDisplay(head.pumpMl, 'cc', sys).toFixed(volDp)) : '—', '') : ''}
          ${nursing ? statTile(`Nursing ${per}`, head.nursedMin ? fmtMinutes(Math.round(head.nursedMin)) : '—',
            head.nursedMin ? `${Math.round((head.leftMin / head.nursedMin) * 100)}% left` : '') : ''}
          ${nutrition ? statTile(`kcal ${per}`, head.kcal ? Math.round(head.kcal) : '—', weight && head.kcal ? `${(head.kcal / perW.of(weight)).toFixed(0)} kcal/${perW.unit}` : '') : ''}
        </div>
        <p class="small muted" style="margin:12px 0 0">
          ${esc(scope)}
          ${weight ? `Per-${perW.unit === 'lb' ? 'pound' : 'kilo'} figures use ${esc(fmtQty(weight, 'kg', sys, 2))} from ${esc(baby.name)}'s profile.` : `Add a weight in Setup → Babies for per-${perW.unit === 'lb' ? 'pound' : 'kilo'} figures.`}
        </p>
      </div>`;
}

/**
 * Every chart this screen can draw for a range, in order, as
 * `{ id, group, label, on, html }`.
 *
 * One list, read by two callers. The screen prints the entries whose `on` is
 * true; the report offers all of them and pre-ticks the same ones. Built this
 * way round rather than as two sequences of `if`s because the alternative -
 * which this replaced - was a template in `renderStats` that a report would
 * have had to reproduce, and reproduce again every time a chart was added.
 *
 * `on` is Setup's answer, not the data's: a chart with nothing in the range
 * never gets an entry at all, because its builder returns an empty string. So
 * everything here is a chart that could genuinely be drawn, and `on` is only
 * whether the screen was asked to.
 */
export function chartSections(cfg, {
  rows: plain, avg, sum, events, days, baby, width, carry = [], ticks = [], moments = [],
}) {
  const hourly = days === 1;
  // The Diary's days ride on the rows, so every chart built from them carries
  // the same marks over the same days without knowing it does.
  const rows = hourly ? plain : withMoments(plain, moments);
  const sys = unitSystem(cfg);
  const weight = Number(baby.weightKg) || 0;
  const on = trackedMetrics(cfg);
  const want = chartPrefs(cfg);
  const nutrition = nutritionOn(cfg) && on.feeds;
  const nursing = activeTypes(cfg).some(supportsSides)
    && rows.some((r) => r.values.nursedMin > 0);

  const out = [];
  // `parts` is what a builder returns: the title, the plot, the note and the
  // table twin, before either assembler has decided what to wrap them in. The
  // screen wants a card; the report wants an expandable section. Handing both
  // the same parts is what stops one of them quietly rendering something the
  // other does not.
  const add = (id, label, wanted, parts, group = '') => {
    if (parts) out.push({ id, label, group, on: !!wanted, parts, html: chartCard(parts) });
  };

  if (on.feeds) add('viz-intake', 'Milk in', want.intake, intakeChart(rows, avg, width, weight, hourly, sys));
  if (on.feeds) add('viz-feeds', 'Feeds', want.feeds, feedCountChart(rows, avg, width, hourly));
  if (on.diapers) add('viz-diapers', 'Diapers', want.diapers, diaperChart(rows, width, hourly));
  if (on.sleep) add('viz-sleep', 'Sleep', want.sleep, sleepChart(rows, avg, width, hourly));
  // A day against the clock needs more than one day under it to say anything.
  if ((on.sleep || on.feeds) && !hourly) {
    add('viz-pattern', 'Day pattern', want.pattern, dayPatternChart(cfg, {
      events, carry, days, width, on: { sleep: on.sleep, feeds: on.feeds },
    }));
  }
  if (on.pump) add('viz-pump', 'Pumped', want.pump, pumpChart(rows, avg, width, hourly, sys));
  if (nursing) add('viz-sides', 'Nursing by side', want.sides, sidesChart(rows, avg, width, hourly));
  if (nutrition) {
    for (const n of nutrientCards(cfg, rows, avg, width, baby, hourly)) {
      add(n.id, n.label, true, n.parts, 'Nutrients');
    }
  }
  // Hour of day against a range of one day would plot today against today.
  if (on.feeds && !hourly) add('viz-clock', 'When feeds happen', want.clock, clockChart(cfg, events, width));
  // Schedules are about days, so the one-day view - which is hours - has no
  // plan on its charts and no charts of the calendar's own tasks.
  const plan = hourly ? null : { babyId: baby.id, index: planIndex(cfg, events, ticks) };
  for (const c of customCards(cfg, rows, avg, width, hourly, plan)) {
    add(c.id, c.label, true, c.parts, 'Your own buttons');
  }
  for (const c of taskCards(cfg, rows, width, plan)) {
    add(c.id, c.label, true, c.parts, 'From the calendar');
  }
  return out;
}

/**
 * Say plainly which charts are missing, and which of the two switches did it -
 * a metric nobody is tracking, or a chart turned off on a screen that was
 * getting long. Either way the entries are still there.
 */
function untrackedNote(on, charts) {
  const list = (items) => (items.length === 1
    ? items[0]
    : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`);

  const off = [];
  if (!on.feeds) off.push('feeds');
  if (!on.diapers) off.push('diapers');
  if (!on.sleep) off.push('sleep');
  if (!on.pump) off.push('pumping');

  // Named as the switches in Setup name them, so the sentence points at a row
  // the reader can actually find.
  const hidden = [];
  if (on.feeds && !charts.intake) hidden.push('Milk in');
  if (on.feeds && !charts.feeds) hidden.push('Feeds');
  if (on.diapers && !charts.diapers) hidden.push('Diapers');
  if (on.sleep && !charts.sleep) hidden.push('Sleep');
  if (on.pump && !charts.pump) hidden.push('Pumped');
  if (on.feeds && !charts.clock) hidden.push('When feeds happen');
  if ((on.feeds || on.sleep) && !charts.pattern) hidden.push('Day pattern');
  // Every other row here is guarded by whether the metric is tracked at all.
  // Unguarded, this one told a household with no nursing button that a chart it
  // could never have was switched off.
  if (on.sides && !charts.sides) hidden.push('Nursing by side');

  return `
    ${off.length ? `<p class="small muted" style="margin:0 4px 8px">
      Charts for ${esc(list(off))} are hidden because those metrics are switched off in
      Setup → Tracked metrics. Tick them back on and they return, history included.
    </p>` : ''}
    ${hidden.length ? `<p class="small muted" style="margin:0 4px 8px">
      The ${esc(list(hidden))} chart${hidden.length === 1 ? ' is' : 's are'} switched off in
      Setup → Statistics. Nothing stopped being recorded — only the drawing is gone.
    </p>` : ''}`;
}

/* --------------------------------------------------------------- the charts */

const xLabel = (hourly) => (hourly ? 'hour' : 'day');

function intakeChart(rows, avg, width, weight, hourly, sys) {
  const vol = displayUnit('cc', sys);
  const dp = decimalsFor('cc', sys, 0);
  const perW = perWeight(sys);
  const data = rows.map((r) => ({ ...r, value: toDisplay(r.values.ml, 'cc', sys) }));
  const missed = rows.reduce((a, r) => a + r.values.unmeasured, 0);
  return ({
    id: 'viz-intake',
    title: `Milk in per ${xLabel(hourly)}`,
    subtitle: `${vol} from bottles and measured feeds${!hourly && weight && avg.ml ? ` · ${(toDisplay(avg.ml, 'cc', sys) / perW.of(weight)).toFixed(1)} ${vol}/${perW.unit}/day on average` : ''}`,
    svg: columnChart({
      rows: data, width, unit: vol, title: 'Milk in', decimals: dp,
      avg: hourly ? null : toDisplay(avg.ml, 'cc', sys), avgDecimals: dp,
    }),
    note: missed
      ? `${missed} feed${missed === 1 ? '' : 's'} in this range recorded no volume, so the real intake is higher than the bars.`
      : '',
    table: tableTwin({
      id: 'viz-intake',
      rows: data,
      columns: [
        { label: vol, get: (r) => Number(toDisplay(r.values.ml, 'cc', sys).toFixed(dp)) },
        { label: 'Feeds', get: (r) => r.values.feeds },
      ],
    }),
  });
}

function feedCountChart(rows, avg, width, hourly) {
  const data = rows.map((r) => ({ ...r, value: r.values.feeds }));
  return ({
    id: 'viz-feeds',
    title: `Feeds per ${xLabel(hourly)}`,
    subtitle: 'Every breastfeed and bottle, measured or not',
    svg: columnChart({
      rows: data, width, unit: 'feeds', title: 'Feeds',
      avg: hourly ? null : avg.feeds, avgDecimals: 1,
    }),
    table: tableTwin({
      id: 'viz-feeds',
      rows: data,
      columns: [{ label: 'Feeds', get: (r) => r.values.feeds }],
    }),
  });
}

function diaperChart(rows, width, hourly) {
  const series = [
    { key: 'wet', label: 'Wet', slot: 's1' },
    { key: 'dirty', label: 'Dirty', slot: 's2' },
  ];
  return ({
    id: 'viz-diapers',
    title: `Diapers per ${xLabel(hourly)}`,
    subtitle: 'Wet nappies are the everyday hydration check',
    legendHTML: legend(series),
    svg: groupedColumnChart({ rows, series, width, title: 'Diapers' }),
    note: hourly ? '' : 'Once the milk is in, six or more wet diapers a day is the number most pediatricians quote for a well-hydrated newborn.',
    table: tableTwin({
      id: 'viz-diapers',
      rows,
      columns: [
        { label: 'Wet', get: (r) => r.values.wet },
        { label: 'Dirty', get: (r) => r.values.dirty },
      ],
    }),
  });
}

function sleepChart(rows, avg, width, hourly) {
  const data = rows.map((r) => ({ ...r, value: r.values.sleepMin / 60 }));
  return ({
    id: 'viz-sleep',
    title: `Sleep per ${xLabel(hourly)}`,
    subtitle: 'Hours from timed sleeps only',
    svg: columnChart({
      rows: data, width, unit: 'h', title: 'Sleep', decimals: 1,
      avg: hourly ? null : avg.sleepMin / 60,
    }),
    note: 'Naps you did not time are invisible here, so treat this as a floor rather than a total.',
    table: tableTwin({
      id: 'viz-sleep',
      rows: data,
      columns: [
        { label: 'Total', get: (r) => fmtMinutes(Math.round(r.values.sleepMin)) },
        { label: 'Longest stretch', get: (r) => (r.values.longestSleep ? fmtMinutes(r.values.longestSleep) : '—') },
      ],
    }),
  });
}

/**
 * One chart per nutrient the user chose to show, each with the reference intake
 * for a baby this age drawn across it where such a figure exists.
 *
 * The reference is a line, not a target: for the first six months most of these
 * are Adequate Intakes, the observed average of exclusively breastfed infants.
 * The note under each chart says so, and the line is drawn in the same recessive
 * grey as the average rather than in a colour that would read as a threshold.
 */
function nutrientCards(cfg, rows, avg, width, baby, hourly) {
  return shownNutrients(cfg).map((n) => {
    const data = rows.map((r) => ({ ...r, value: r.nutrients[n.key] || 0 }));
    if (!data.some((r) => r.value > 0)) return null;

    const ref = referenceFor(n.key, baby);
    const refs = ref?.value ? [{ value: ref.value, label: `${ref.kind === 'RDA' ? 'RDA' : 'ref'} ${tidy(ref.value)}` }] : [];
    const mean = avg.nutrients[n.key] || 0;
    const weight = Number(baby.weightKg) || 0;

    const pw = perWeight(unitSystem(cfg));
    const perKg = n.key === 'kcal' && weight && mean
      ? ` · ${(mean / pw.of(weight)).toFixed(0)} kcal/${pw.unit}/day on average` : '';

    return { id: `viz-n-${n.key}`, label: n.label, parts: ({
      id: `viz-n-${n.key}`,
      title: `${n.label} per ${xLabel(hourly)}`,
      subtitle: `${n.emoji} ${n.unit} from the milk profile on each feed${perKg}`,
      svg: columnChart({
        rows: data, width, unit: n.unit, title: n.label, decimals: n.dp,
        avg: hourly ? null : mean, refs,
      }),
      note: [
        ref?.value
          ? `The line is the ${esc(ref.kind || 'reference')} for ${esc(ref.basis)} — a description of well-fed babies, not a bar to clear.`
          : 'There is no reference intake for this one in infancy.',
        // Iron and vitamin D both look alarming against their reference for
        // reasons that have nothing to do with the baby; say why here rather
        // than only in the tile's sheet.
        ref?.note ? esc(ref.note) : '',
      ].filter(Boolean).join(' '),
      table: tableTwin({
        id: `viz-n-${n.key}`,
        rows: data,
        columns: [{ label: `${n.label} (${n.unit})`, get: (r) => (r.value ? r.value.toFixed(n.dp) : '0') }],
      }),
    }) };
  }).filter(Boolean);
}

/**
 * What came out rather than what went in.
 *
 * Pumped milk is deliberately kept off the intake chart: the bottle it becomes
 * is logged separately, and adding both would count the same milk twice.
 */
function pumpChart(rows, avg, width, hourly, sys) {
  const vol = displayUnit('cc', sys);
  const dp = decimalsFor('cc', sys, 0);
  const data = rows.map((r) => ({ ...r, value: toDisplay(r.values.pumpMl, 'cc', sys) }));
  const sessions = rows.reduce((a, r) => a + r.values.pumps, 0);
  if (!sessions) return null;
  const blank = sessions - rows.reduce((a, r) => a + (r.values.pumpMl > 0 ? r.values.pumps : 0), 0);

  return ({
    id: 'viz-pump',
    title: `Pumped per ${xLabel(hourly)}`,
    subtitle: `${vol} expressed, from the amount on each pump entry`,
    svg: columnChart({
      rows: data, width, unit: vol, title: 'Pumped', decimals: dp,
      avg: hourly ? null : toDisplay(avg.pumpMl, 'cc', sys), avgDecimals: dp,
    }),
    note: blank
      ? 'Sessions logged without an amount leave no bar behind, so the real total is higher than this.'
      : '',
    table: tableTwin({
      id: 'viz-pump',
      rows: data,
      columns: [
        { label: vol, get: (r) => Number(toDisplay(r.values.pumpMl, 'cc', sys).toFixed(dp)) },
        { label: 'Sessions', get: (r) => r.values.pumps },
      ],
    }),
  });
}

/**
 * Left against right, and with it how long the baby actually spent nursing.
 *
 * Two series and one axis, which is what the palette here is built for. The
 * question it answers is the one a nursing parent is usually asked at a
 * check-up and cannot answer from a stack of durations: is one side being
 * favoured, and is it getting worse.
 */
function sidesChart(rows, avg, width, hourly) {
  const sessions = rows.reduce((a, r) => a + (r.values.nursedMin > 0 ? 1 : 0), 0);
  if (!sessions) return null;

  const series = [
    { key: 'leftMin', label: 'Left', slot: 's1' },
    { key: 'rightMin', label: 'Right', slot: 's2' },
  ];
  const left = rows.reduce((a, r) => a + r.values.leftMin, 0);
  const right = rows.reduce((a, r) => a + r.values.rightMin, 0);
  const total = left + right;
  // A split is only worth remarking on once there is enough of it to mean
  // something; under an hour a single long feed swings it entirely.
  const skew = total >= 60 ? Math.round((Math.max(left, right) / total) * 100) : null;

  return ({
    id: 'viz-sides',
    title: `Nursing by side per ${xLabel(hourly)}`,
    subtitle: `Minutes at the breast${skew !== null && skew >= 60
      ? ` · ${skew}% on the ${left > right ? 'left' : 'right'}`
      : ''}`,
    legendHTML: legend(series),
    svg: groupedColumnChart({ rows, series, width, unit: 'min', title: 'Nursing by side' }),
    note: [
      'Only feeds whose sides were timed appear here — a nursing session logged as one total has no split to draw.',
      skew !== null && skew >= 65
        ? 'A lasting preference for one side is worth mentioning at your next visit; it is common, usually harmless, and occasionally worth looking at.'
        : '',
    ].filter(Boolean).join(' '),
    table: tableTwin({
      id: 'viz-sides',
      rows,
      columns: [
        { label: 'Left', get: (r) => (r.values.leftMin ? fmtMinutes(Math.round(r.values.leftMin)) : '—') },
        { label: 'Right', get: (r) => (r.values.rightMin ? fmtMinutes(Math.round(r.values.rightMin)) : '—') },
        { label: 'Total', get: (r) => (r.values.nursedMin ? fmtMinutes(Math.round(r.values.nursedMin)) : '—') },
      ],
    }),
  });
}

/**
 * Whether a button's metrics share one chart instead of getting one each.
 *
 * Off by default: combining is only ever right for measures that belong on the
 * same axis, and the app cannot know that a "Left" and a "Right" you invented
 * are two halves of one thing rather than two unrelated numbers. You know, so
 * you say - Setup -> Charts from your own buttons.
 */
export function combineCharts(cfg, type) {
  return cfg?.stats?.combine?.[type.id] === true;
}

/**
 * Whether a combined pair is stacked into a total rather than set side by side.
 *
 * A second switch, not a mode of the first, because it is a second and stronger
 * claim: side by side says these two are comparable, stacking says they add up
 * to something worth reading off the axis. True of minutes in the pram and
 * minutes carried, false of a morning and an evening temperature - and only the
 * person who invented the fields knows which.
 */
export function stackCharts(cfg, type) {
  return cfg?.stats?.stack?.[type.id] === true;
}

/**
 * What may share an axis, and in what order.
 *
 * Two metrics can share a chart only when they agree about *both* things a y-axis
 * asserts: the unit the numbers are in, and how a day of them was reduced to one
 * number. Millilitres beside minutes is the "one y-axis, never two" rule broken;
 * a daily total beside a daily latest is subtler and worse, because the axis
 * looks fine and the columns mean different things.
 *
 * Groups are then cut into pairs, because the chart palette has two slots. They
 * are stepped separately for light and dark and checked for colour-vision
 * deficiency, and a third colour invented here would be neither. Three
 * compatible metrics therefore give one paired chart and one single, rather than
 * one crowded chart in colours nobody has checked.
 */
export function chartGroups(cfg, type, metrics) {
  const on = metrics.filter((m) => customChartOn(cfg, type, m.key));
  if (!combineCharts(cfg, type)) return on.map((m) => [m]);

  const buckets = new Map();
  for (const m of on) {
    // A reading never pairs: see canShareChart. A key of its own keeps it a
    // single chart in the place it would otherwise have taken.
    const key = canShareChart(m) ? `${m.agg}|${m.unit || ''}` : `solo|${m.key}`;
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key).push(m);
  }
  const out = [];
  for (const bucket of buckets.values()) {
    for (let i = 0; i < bucket.length; i += 2) out.push(bucket.slice(i, i + 2));
  }
  return out;
}

/**
 * Whether a metric may share a chart with another at all.
 *
 * Not a "latest" or an "average". A pair is drawn as columns, and a reading
 * drawn as a column is a bar of nought on every day nobody measured - which
 * under US units became a °C pair plotting 32 °F on empty days. Alone, a
 * reading is a line with gaps (measuredCard); a line of two series is a chart
 * this app does not draw, so readings stay one to a chart.
 */
export const canShareChart = (m) => !isMeasured(m);

/** Minutes are stored, hours read better once a day's worth piles up. */
function asHoursScale(metrics, peak) {
  return metrics.every((m) => m.kind === 'duration' && m.agg !== 'count') && peak >= 120;
}

/**
 * The sentence under the title, saying which summary these columns are.
 *
 * The unit is the one the chart is drawn in, not the one the value is stored
 * in. Quoting `m.unit` raw put "· cc" under an axis labelled fl oz whenever
 * Measurements was set to US, which reads as a bug in the conversion rather
 * than in the caption.
 */
function summaryLine(type, m, hourly, sys) {
  if (m.kind === 'count') return `Every ${type.label.toLowerCase()} logged`;
  if (m.kind === 'option') return `How often "${m.option}" was the one given`;
  if (m.kind === 'toggle') return `How often "${m.label}" was ticked`;
  const unit = metricUnit(m, sys);
  const tail = unit ? ` · ${unit}` : '';
  return {
    sum: `Added up over the ${xLabel(hourly)}${tail}`,
    avg: `Average of the ${xLabel(hourly)}'s entries${tail}`,
    last: `The last one recorded each ${xLabel(hourly)}${tail}`,
  }[m.agg];
}

/**
 * What to call a metric on screen. The count metric is called "How many" in the
 * settings list, where it sits under the button's own heading - on a chart it
 * has to carry the button's name itself, or a pair reads "How many and Rained".
 */
const labelOf = (type, m) => {
  if (m.kind === 'count') return type.label;
  if (m.kind === 'option') return m.option;
  return m.label;
};

/**
 * A metric's value as a person reads it: compound where the field says so,
 * a duration as "1h 20m", anything else as a rounded number.
 */
function readValue(m, value, { duration = false, sys = 'metric' } = {}) {
  if (!value) return duration || m.minor ? '—' : 0;
  // A field that declares its own smaller unit has already said how it wants
  // to be read; the system toggle does not second-guess it.
  if (m.minor) return fmtCompound(value, m.unit, m.minor.unit, m.minor.per);
  if (duration) return fmtMinutes(Math.round(value));
  const shown = toDisplay(value, m.unit, sys);
  return Math.round(shown * 100) / 100;
}

/** A metric's unit as this system writes it, and how many decimals it wants. */
const metricUnit = (m, sys) => (m.minor ? m.unit : displayUnit(m.unit, sys));
const metricDp = (m, sys) => (m.minor ? 1 : decimalsFor(m.unit, sys, 0));
/** A stored value in the unit the chart is drawn in. */
const metricShown = (m, v, sys) => (m.minor ? v : toDisplay(v, m.unit, sys));

const cardId = (type, metrics) =>
  `viz-c-${type.id}-${metrics.map((m) => m.key).join('-')}`.replace(/[^a-zA-Z0-9-]/g, '-');

/**
 * Whether a metric is measured rather than accumulated.
 *
 * The distinction decides the mark, not just the maths. A total or a count is a
 * quantity, drawn as a column from zero because its length is the encoding. A
 * latest or an average is a *reading* - a weight, a length, a temperature - and
 * columns are the wrong instrument for it twice over: they demand a zero
 * baseline, which flattens the only part of a growth curve worth seeing, and
 * they draw a bar on days nobody measured anything.
 */
const isMeasured = (m) => m.agg === 'last' || m.agg === 'avg';

/** One metric, one chart. The shape this screen had before combining existed. */
function singleCard(cfg, type, m, rows, avg, width, hourly, plan = null) {
  const sys = unitSystem(cfg);
  const id = `${type.id}.${m.key}`;
  // `has` is whether anything was recorded that day, which is not the same
  // question as whether the number came out above nought. A temperature of 0 °C
  // and a fridge log of -3 are readings; testing the value instead threw the
  // whole chart away for any field whose readings are not strictly positive.
  const data = rows.map((r) => ({
    ...r, value: metricValue(m, r.custom[id]), has: !!r.custom[id]?.n,
  }));
  // What the calendar had this button down for, on the chart that counts it -
  // see planMetric. Only ever a chart of how many: a planned bath is one bath,
  // which is a number on a count axis and nothing at all on an axis of minutes.
  const days = m.agg === 'count' ? planFor(tasksOn(cfg, type, m.key), rows, plan) : null;
  // A planned day with nothing logged is the day this overlay exists to show,
  // so a range of nothing but those still draws.
  if (!data.some((r) => r.has) && !days) return null;

  if (isMeasured(m)) return measuredCard(cfg, type, m, data, width, hourly);
  if (days) return plannedCountCard(type, m, withPlan(data, days, 'not logged'), avg.custom[id] || 0, width);

  const mean = avg.custom[id] || 0;
  const duration = m.kind === 'duration' && m.agg !== 'count';
  const asHours = asHoursScale([m], Math.max(...data.map((r) => r.value)));
  const scaled = asHours
    ? data.map((r) => ({ ...r, value: r.value / 60 }))
    : data.map((r) => ({ ...r, value: metricShown(m, r.value, sys) }));
  const unit = asHours ? 'h' : (m.kind === 'count' || m.kind === 'toggle' ? '' : metricUnit(m, sys));
  const vizId = cardId(type, [m]);

  return ({
    id: vizId,
    title: `${type.emoji} ${m.kind === 'count' ? type.label : m.label} per ${xLabel(hourly)}`,
    subtitle: summaryLine(type, m, hourly, sys),
    svg: columnChart({
      rows: scaled,
      width,
      unit,
      title: m.label,
      decimals: asHours ? 1 : metricDp(m, sys),
      avg: hourly ? null : (asHours ? mean / 60 : metricShown(m, mean, sys)),
      avgDecimals: 1,
    }),
    table: tableTwin({
      id: vizId,
      rows: data,
      columns: [{
        label: duration ? 'Time' : (metricUnit(m, sys) || 'Count'),
        get: (r) => readValue(m, r.value, { duration, sys }),
      }],
    }),
  });
}

/**
 * A reading over time: a line with a free baseline, and gaps where there is no
 * reading rather than zeros.
 *
 * A weekly weigh-in leaves six days in seven empty. Those are days nobody put
 * the baby on the scales, not days she weighed nothing, so they are holes in the
 * line - and the axis frames the range the readings actually occupy.
 */
function measuredCard(cfg, type, m, data, width, hourly) {
  const sys = unitSystem(cfg);
  const points = data.map((r) => ({
    ...r, value: r.has ? metricShown(m, r.value, sys) : null,
  }));
  const readings = points.filter((r) => r.value !== null).length;
  const duration = m.kind === 'duration';
  // The points are already in display units, so the formatter must not convert
  // a second time - it is handed the shown value and only has to dress it.
  const say = (v) => (m.minor
    ? String(readValue(m, v, { duration }))
    : `${Number(v.toFixed(metricDp(m, sys)))}${metricUnit(m, sys) ? ` ${metricUnit(m, sys)}` : ''}`);
  const vizId = cardId(type, [m]);

  const shownUnit = metricUnit(m, sys);
  const what = m.agg === 'last'
    ? `The last reading each ${xLabel(hourly)}${shownUnit ? ` · ${shownUnit}` : ''}`
    : `The ${xLabel(hourly)}'s average${shownUnit ? ` · ${shownUnit}` : ''}`;

  return ({
    id: vizId,
    title: `${type.emoji} ${labelOf(type, m)}`,
    subtitle: what,
    svg: lineChart({
      rows: points,
      width,
      unit: shownUnit,
      title: labelOf(type, m),
      decimals: m.minor ? 2 : Math.max(1, metricDp(m, sys)),
      format: (v) => say(v),
    }),
    note: readings < 2
      ? 'One reading so far — the shape of this only means anything once there are a few.'
      : 'Days with no reading are gaps, not zeros, and the axis frames the range rather than starting at nought — this is a curve to read, not bars to compare.',
    table: tableTwin({
      id: vizId,
      rows: points.filter((r) => r.value !== null),
      columns: [{ label: shownUnit || 'Reading', get: (r) => say(r.value) }],
    }),
  });
}

/**
 * Two metrics on one chart, side by side.
 *
 * Grouped rather than stacked, which is the same choice the diaper and nursing
 * charts made. Stacking asserts that the two add up to something - fine for
 * left and right minutes at the breast, wrong for a high and a low temperature,
 * and this code cannot tell which pair it has been handed. Side by side asserts
 * only that they are comparable, which is exactly what sharing a unit and an
 * aggregation guarantees.
 *
 * No average line: it belongs to one series, and drawn across two it would
 * silently pick one and look like it described both.
 */
function pairCard(cfg, type, pair, rows, avg, width, hourly, stacked = false) {
  const sys = unitSystem(cfg);
  const ids = pair.map((m) => `${type.id}.${m.key}`);
  const values = (r) => Object.fromEntries(
    pair.map((m, k) => [m.key, metricValue(m, r.custom[ids[k]])]),
  );
  const raw = rows.map((r) => ({ ...r, values: values(r) }));
  // As in singleCard: presence is whether a value was recorded, not whether it
  // landed above zero.
  if (!raw.some((r) => pair.some((m, k) => r.custom[ids[k]]?.n))) return null;

  const peak = Math.max(...raw.flatMap((r) => pair.map((m) => r.values[m.key])));
  const asHours = asHoursScale(pair, peak);
  const data = raw.map((r) => ({
    ...r,
    values: Object.fromEntries(pair.map((m) => [
      m.key,
      asHours ? r.values[m.key] / 60 : metricShown(m, r.values[m.key], sys),
    ])),
  }));

  const duration = pair.every((m) => m.kind === 'duration' && m.agg !== 'count');
  const unit = asHours ? 'h' : (pair[0].kind === 'count' || pair[0].kind === 'toggle' ? '' : metricUnit(pair[0], sys));
  const series = pair.map((m, k) => ({ key: m.key, label: labelOf(type, m), slot: `s${k + 1}` }));
  const vizId = cardId(type, pair);

  // Both halves share an aggregation by construction, so one sentence covers
  // the pair - and it is the pair's sentence, not the first one's.
  const how = pair[0].agg === 'count'
    ? 'Counted per'
    : { sum: 'Added up over the', avg: "Average of the", last: 'The last one recorded each' }[pair[0].agg];
  const tail = pair[0].agg === 'count'
    ? `${xLabel(hourly)}`
    : `${xLabel(hourly)}${metricUnit(pair[0], sys) ? ` · ${metricUnit(pair[0], sys)}` : ''}`;

  const decimals = asHours || pair.some((m) => m.minor) ? 1 : metricDp(pair[0], sys);
  const draw = stacked ? stackedColumnChart : groupedColumnChart;
  const total = (r) => pair.reduce((a, m) => a + (r.values[m.key] || 0), 0);

  return ({
    id: vizId,
    title: `${type.emoji} ${pair.map((m) => labelOf(type, m)).join(stacked ? ' + ' : ' and ')} per ${xLabel(hourly)}`,
    subtitle: `${how} ${tail}${stacked ? ' · the column is the total' : ''}`,
    legendHTML: legend(series),
    svg: draw({
      rows: data,
      series,
      width,
      unit,
      title: pair.map((m) => labelOf(type, m)).join(' and '),
      decimals,
    }),
    // Stacked, the total is the thing the chart asserts, so the table states it
    // rather than leaving the reader to add two columns back up.
    table: tableTwin({
      id: vizId,
      rows: raw,
      columns: [
        ...pair.map((m) => ({
          label: `${labelOf(type, m)}${metricUnit(m, sys) && !duration ? ` (${metricUnit(m, sys)})` : ''}`,
          get: (r) => readValue(m, r.values[m.key], { duration, sys }),
        })),
        ...(stacked ? [{
          label: 'Total',
          get: (r) => readValue(pair[0], total(r), { duration, sys }),
        }] : []),
      ],
    }),
  });
}

/**
 * The charts for buttons of your own.
 *
 * Built from each button's own fields, so a "Tummy time" button with a duration
 * on it gets minutes a day and a "Weight" button with a number gets its own
 * column chart, with no chart code written for either. A metric with nothing in
 * the range draws nothing rather than a row of zeros.
 */
function customCards(cfg, rows, avg, width, hourly, plan) {
  return customChartTypes(cfg).flatMap(({ type, metrics }) =>
    chartGroups(cfg, type, metrics).map((group) => {
      const parts = group.length > 1
        ? pairCard(cfg, type, group, rows, avg, width, hourly, stackCharts(cfg, type))
        : singleCard(cfg, type, group[0], rows, avg, width, hourly, plan);
      if (!parts) return null;
      return {
        id: cardId(type, group),
        label: `${type.label} · ${group.map((m) => labelOf(type, m)).join(' and ')}`,
        parts,
      };
    })).filter(Boolean);
}

/**
 * A button's count chart with the calendar's plan behind it.
 *
 * The same columns and the same average line as the chart it replaces - a
 * schedule does not change what was logged - plus the faint columns, a legend
 * now that there are two things on the plot, and a Planned column in the table.
 */
function plannedCountCard(type, m, data, mean, width) {
  const vizId = cardId(type, [m]);
  const what = labelOf(type, m);
  return ({
    id: vizId,
    title: `${type.emoji} ${what} per day`,
    subtitle: m.kind === 'count'
      ? `Every ${type.label.toLowerCase()} logged, against the days it was planned`
      : `${summaryLine(type, m, false)}, against the days it was planned`,
    legendHTML: planLegend('Logged'),
    svg: columnChart({
      rows: data, width, unit: '', title: what, avg: mean, avgDecimals: 1,
    }),
    note: esc(planNote(data, 'logged')),
    table: tableTwin({
      id: vizId,
      rows: data,
      columns: [{ label: 'Count', get: (r) => r.value }, planColumn],
    }),
  });
}

/**
 * The charts for the calendar's own tasks - "Cut nails", "Wash bedding".
 *
 * One per task, a column on each day it was ticked off. The day is the one the
 * tick was *for*, not the one it was made on: nails owed since Sunday and cut
 * on Tuesday are Sunday's on the calendar, and a chart that filed them under
 * Tuesday would show a miss and a stray where the calendar shows a tick.
 *
 * A day is done or it is not - two devices ticking the same day at once is
 * still one trim - so the column is 0 or 1 and there is no average line: the
 * plan behind it is the better thing to read it against.
 */
function taskCards(cfg, rows, width, plan) {
  if (!plan || !rows.length) return [];
  const ticked = (task, day) => plan.index.byTask.has(`${task.id}|${day}|${plan.babyId}`);

  return ownTasks(cfg)
    .filter((task) => appliesTo(task, plan.babyId) && taskChartOn(cfg, task))
    .map((task) => {
      const days = planFor([task], rows, plan) || new Map();
      const counted = rows.map((r) => ({ ...r, value: ticked(task, r.day) ? 1 : 0 }));
      if (!days.size && !counted.some((r) => r.value)) return null;

      const data = withPlan(counted, days, 'not done');
      const { emoji, title } = taskLabel(task);
      const vizId = `viz-t-${task.id}`.replace(/[^a-zA-Z0-9-]/g, '-');
      return {
        id: vizId,
        label: title,
        parts: {
          id: vizId,
          title: `${emoji} ${title}`,
          subtitle: `${describeRepeat(task)} · each tick counted on the day it was for`,
          legendHTML: planLegend('Done'),
          svg: columnChart({ rows: data, width, unit: '', title }),
          note: esc(planNote(data, 'done')),
          table: tableTwin({
            id: vizId,
            rows: data,
            columns: [{ label: 'Done', get: (r) => r.value }, planColumn],
          }),
        },
      };
    })
    .filter(Boolean);
}

function clockChart(cfg, events, width) {
  const rows = clockRows(cfg, events, width);
  if (!rows.some((r) => r.value)) return null;
  return ({
    id: 'viz-clock',
    title: 'When feeds happen',
    subtitle: 'Every feed in the range, by hour of the day',
    svg: columnChart({ rows, width, unit: 'feeds', title: 'Feeds by hour of day' }),
    note: 'The shape of this one is what tells you whether nights are settling — a thinning band between midnight and 5 a.m. is the thing to watch.',
    table: tableTwin({
      id: 'viz-clock',
      rows: rows.filter((r) => r.value),
      columns: [{ label: 'Feeds', get: (r) => r.value }],
    }),
  });
}
