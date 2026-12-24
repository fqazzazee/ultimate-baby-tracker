/**
 * The calendar's arithmetic: when a scheduled task falls due, and whether it
 * was done.
 *
 * WHERE A SCHEDULE LIVES. `config.tasks` - a list of definitions, saved through
 * the same `saveConfig` everything else in Setup goes through:
 *
 *     { id, title, emoji, typeId, presetId, babyId, start, time,
 *       repeat: 'none' | 'days' | 'weekly' | 'monthly', every, weekdays,
 *       until, remind, note }
 *
 * `start` and `until` are local calendar days, `YYYY-MM-DD`, and `time` is
 * `HH:MM` or empty for "some time that day". A task either names one of your
 * buttons (`typeId` - "Bath on Wednesdays and Sundays") or is a line of its own
 * ("Cut nails").
 *
 * WHERE "DONE" LIVES. In the journal, not in the schedule:
 *
 *  - A task tied to a button is done on a day when that button was logged for
 *    that baby that day. However it was logged: from the calendar, from the
 *    Track screen, by somebody who never opened the calendar at all. The bath
 *    is the fact; the tick is read off it.
 *  - A task of its own is done by an entry of the type `task` that names it:
 *    `{ typeId: 'task', data: { taskId, taskDue, title, emoji } }`. That entry
 *    is what History shows - "✅ Cut nails" - and deleting it un-ticks the day.
 *
 * So there is no second store of completions to drift out of step with the
 * log, nothing new for the server to learn, and "when did we last cut her
 * nails?" is answered by the same History everything else is in.
 *
 * Days are compared as `YYYY-MM-DD` strings and counted through UTC, never by
 * adding 86,400,000 ms to a local date - the day a clock changes is 23 or 25
 * hours long, and an "every 3 days" task must not slip because of it.
 */

export const TASK_TYPE = 'task';

const pad = (v) => String(v).padStart(2, '0');

/** A Date's local calendar day as `YYYY-MM-DD`. */
export function dayKeyOf(date = new Date()) {
  const d = new Date(date);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Local midnight for a day key, or null when it is not one. */
export function parseDay(key) {
  const mt = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(key || ''));
  if (!mt) return null;
  const d = new Date(Number(mt[1]), Number(mt[2]) - 1, Number(mt[3]));
  return Number.isNaN(d.getTime()) ? null : d;
}

/** The day number a key stands for, counted in whole days, immune to DST. */
function dayNumber(key) {
  const mt = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(key || ''));
  if (!mt) return NaN;
  return Math.round(Date.UTC(Number(mt[1]), Number(mt[2]) - 1, Number(mt[3])) / 86_400_000);
}

/** Whole days from one key to another; negative when `to` is earlier. */
export function daysBetweenKeys(from, to) {
  return dayNumber(to) - dayNumber(from);
}

export function addDaysKey(key, n) {
  const d = new Date(dayNumber(key) * 86_400_000);
  d.setUTCDate(d.getUTCDate() + n);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

/** 0 for Sunday through 6 for Saturday. */
export function weekdayOf(key) {
  return new Date(dayNumber(key) * 86_400_000).getUTCDay();
}

/** The local instant a day key and an optional `HH:MM` stand for. */
export function instantOf(key, time = '') {
  const d = parseDay(key);
  if (!d) return null;
  const mt = /^(\d{1,2}):(\d{2})$/.exec(String(time || ''));
  if (mt) d.setHours(Number(mt[1]), Number(mt[2]), 0, 0);
  else d.setHours(12, 0, 0, 0);
  return d;
}

/* ------------------------------------------------------------- recurrence */

export const REPEATS = [
  { value: 'none', label: 'Once' },
  { value: 'days', label: 'Every…' },
  { value: 'weekly', label: 'Weekly' },
  { value: 'monthly', label: 'Monthly' },
];

export const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** The weekdays a weekly task falls on; its start day's when none were picked. */
function weekdaysOf(task) {
  const picked = (Array.isArray(task.weekdays) ? task.weekdays : [])
    .map(Number).filter((n) => Number.isInteger(n) && n >= 0 && n <= 6);
  return picked.length ? picked : [weekdayOf(task.start)];
}

/** Whether `task` falls due on the day `key`. */
export function occursOn(task, key) {
  if (!task || !parseDay(task.start) || !parseDay(key)) return false;
  if (key < task.start) return false;
  if (task.until && parseDay(task.until) && key > task.until) return false;

  switch (task.repeat) {
    case 'days': {
      const every = Math.max(1, Math.round(Number(task.every)) || 1);
      return daysBetweenKeys(task.start, key) % every === 0;
    }
    case 'weekly':
      return weekdaysOf(task).includes(weekdayOf(key));
    case 'monthly': {
      // The 31st of a month that has no 31st is its last day, so a task set up
      // on the 31st is monthly rather than seven times a year.
      const want = Number(task.start.slice(8, 10));
      const [y, mo, d] = key.split('-').map(Number);
      const last = new Date(Date.UTC(y, mo, 0)).getUTCDate();
      return d === Math.min(want, last);
    }
    default:
      return key === task.start;
  }
}

/** Every day in [fromKey, toKey] the task falls due on, oldest first. */
export function occurrences(task, fromKey, toKey) {
  const out = [];
  if (!task || !parseDay(fromKey) || !parseDay(toKey)) return out;
  // A one-off is its own answer; walking a year of days to find it is waste.
  if ((task.repeat || 'none') === 'none') {
    if (task.start >= fromKey && task.start <= toKey && occursOn(task, task.start)) out.push(task.start);
    return out;
  }
  const span = Math.min(daysBetweenKeys(fromKey, toKey), 800);
  for (let i = 0; i <= span; i += 1) {
    const key = addDaysKey(fromKey, i);
    if (occursOn(task, key)) out.push(key);
  }
  return out;
}

/** The first day at or after `fromKey` the task falls due on, or null. */
export function nextOccurrence(task, fromKey, horizon = 400) {
  if ((task?.repeat || 'none') === 'none') {
    return task && task.start >= fromKey && occursOn(task, task.start) ? task.start : null;
  }
  for (let i = 0; i <= horizon; i += 1) {
    const key = addDaysKey(fromKey, i);
    if (occursOn(task, key)) return key;
  }
  return null;
}

/** "Once", "Every day", "Every 3 days", "Mon, Thu", "Monthly on the 12th". */
export function describeRepeat(task) {
  const ordinal = (n) => {
    const tens = n % 100;
    if (tens >= 11 && tens <= 13) return `${n}th`;
    return `${n}${['th', 'st', 'nd', 'rd'][n % 10] || 'th'}`;
  };
  switch (task?.repeat) {
    case 'days': {
      const every = Math.max(1, Math.round(Number(task.every)) || 1);
      if (every === 1) return 'Every day';
      if (every === 7) return 'Every week';
      if (every === 14) return 'Every 2 weeks';
      return `Every ${every} days`;
    }
    case 'weekly': {
      const days = weekdaysOf(task).slice().sort((a, b) => a - b);
      return days.length === 7 ? 'Every day' : `Every ${days.map((d) => WEEKDAYS[d]).join(', ')}`;
    }
    case 'monthly':
      return `Monthly on the ${ordinal(Number(String(task.start || '').slice(8, 10)) || 1)}`;
    default:
      return 'Once';
  }
}

/* ------------------------------------------------------------- completion */

/** Whether a task is for this baby: its own, or one set for every baby. */
export function appliesTo(task, babyId) {
  return !task?.babyId || task.babyId === 'all' || task.babyId === babyId;
}

/**
 * Entries indexed for answering "was this done that day?" many times over.
 *
 * A month grid asks it for every task on every day, and scanning the log each
 * time would be tasks x days x entries. One pass builds both lookups:
 * `byType` for tasks tied to a button, `byTask` for tasks of their own.
 */
export function indexCompletions(events, dayOf = (e) => dayKeyOf(e.at)) {
  const byType = new Map();
  const byTask = new Map();
  for (const e of events || []) {
    if (!e) continue;
    if (e.typeId === TASK_TYPE) {
      const id = e.data?.taskId;
      const due = e.data?.taskDue;
      if (id && due) byTask.set(`${id}|${due}|${e.babyId}`, e);
      continue;
    }
    const key = `${e.typeId}|${dayOf(e)}|${e.babyId}`;
    // Newest-first input: keep the first seen, which is the latest that day.
    if (!byType.has(key)) byType.set(key, e);
  }
  return { byType, byTask };
}

/** The entry that makes this occurrence done, or null. */
export function completionOf(task, key, babyId, index) {
  if (!task || !index) return null;
  if (task.typeId) return index.byType.get(`${task.typeId}|${key}|${babyId}`) || null;
  return index.byTask.get(`${task.id}|${key}|${babyId}`) || null;
}

/**
 * One baby's agenda for a span of days: every occurrence, with its state.
 *
 * `state` is `done`, `due` (today, not done yet), `missed` (a past day nobody
 * ticked) or `ahead`. Sorted by day, then by time with the all-day ones first.
 */
export function agenda(tasks, { babyId, fromKey, toKey, todayKey, index }) {
  const out = [];
  for (const task of Array.isArray(tasks) ? tasks : []) {
    if (!task || !task.id || !appliesTo(task, babyId)) continue;
    for (const key of occurrences(task, fromKey, toKey)) {
      const done = completionOf(task, key, babyId, index);
      let state = 'ahead';
      if (done) state = 'done';
      else if (key === todayKey) state = 'due';
      else if (key < todayKey) state = 'missed';
      out.push({ task, key, state, event: done });
    }
  }
  return out.sort((a, b) => (a.key === b.key
    ? String(a.task.time || '').localeCompare(String(b.task.time || ''))
    : a.key.localeCompare(b.key)));
}

/**
 * Which day a week starts on, 0 for Sunday or 1 for Monday.
 *
 * Asked of the browser where it can say (`Intl.Locale#getWeekInfo`), and
 * otherwise read off the region: Sunday in the Americas, Japan and a handful
 * of others, Monday nearly everywhere else.
 */
export function weekStart(locale = (typeof navigator !== 'undefined' ? navigator.language : 'en-GB')) {
  try {
    const loc = new Intl.Locale(locale);
    const info = typeof loc.getWeekInfo === 'function' ? loc.getWeekInfo() : loc.weekInfo;
    // Intl counts Monday as 1 and Sunday as 7; Date counts Sunday as 0.
    if (info && Number.isInteger(info.firstDay)) return info.firstDay % 7;
    const region = (loc.maximize?.().region || loc.region || '').toUpperCase();
    return ['US', 'CA', 'MX', 'BR', 'JP', 'IL', 'IN', 'PH', 'ZA', 'AU', 'KR', 'TW', 'HK', 'SA'].includes(region) ? 0 : 1;
  } catch {
    return 1;
  }
}

/** The 42 days a month grid shows: whole weeks covering `YYYY-MM`. */
export function monthGrid(monthKey, firstDay = 1) {
  const mt = /^(\d{4})-(\d{2})$/.exec(String(monthKey || ''));
  const base = mt ? `${mt[1]}-${mt[2]}-01` : `${dayKeyOf().slice(0, 7)}-01`;
  const lead = (weekdayOf(base) - firstDay + 7) % 7;
  const start = addDaysKey(base, -lead);
  const month = base.slice(0, 7);
  const days = [];
  for (let i = 0; i < 42; i += 1) {
    const key = addDaysKey(start, i);
    days.push({ key, inMonth: key.slice(0, 7) === month });
  }
  // A month that fits in five rows does not need a sixth of someone else's days.
  return days[35].inMonth ? days : days.slice(0, 35);
}

export function addMonths(monthKey, n) {
  const [y, mo] = String(monthKey).split('-').map(Number);
  const d = new Date(Date.UTC(y, mo - 1 + n, 1));
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}`;
}
