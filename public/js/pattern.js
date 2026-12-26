/**
 * The day-pattern chart: each day as one line across the clock.
 *
 * Every other chart on the Statistics screen adds a day up - so many feeds, so
 * many hours asleep. This one keeps the day laid out, midnight to midnight,
 * with a bar wherever the baby slept and a mark wherever they fed, and stacks
 * the days under each other. What it shows is the thing parents are actually
 * waiting for and no total can: the bars at night joining up, the naps
 * settling into the same place, the feeds thinning out after midnight.
 *
 * Two series, the same two palette slots the rest of the screen uses, and a
 * table twin that writes the same day out as times - the chart is never the
 * only way to the information.
 */

import { esc, fmtTime, fmtMinutes } from './util.js';
import { legend, tableTwin } from './charts.js';
import { milkTypeIds } from './nutrition.js';
import { dayKeyOf } from './schedule.js';

/** More rows than this and each is too thin to read; the newest are kept. */
export const PATTERN_MAX_DAYS = 14;

const PAD = { left: 46, right: 10, top: 18, bottom: 4 };
const ROW = 16;
const GAP = 5;

const startOfDay = (d) => {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
};

/** Local midnight `n` calendar days from `date` - by the calendar, not by 24 h. */
const shiftDays = (date, n) => {
  const x = new Date(date);
  x.setDate(x.getDate() + n);
  return x;
};

/**
 * The days of the range, newest first, each with its sleeps and feeds clipped
 * to its own midnight-to-midnight.
 *
 * A sleep that runs across midnight is two bars, one at the end of its first
 * row and one at the start of the next - which is the whole point: that is
 * what a night looks like on a clock.
 */
export function patternDays(cfg, {
  events = [], carry = [], days = 7, on = { feeds: true, sleep: true }, now = new Date(),
}) {
  const milk = milkTypeIds(cfg);
  const count = Math.min(Math.max(1, days), PATTERN_MAX_DAYS);
  const today = startOfDay(now);
  const out = [];
  for (let i = 0; i < count; i += 1) {
    const from = shiftDays(today, -i);
    const to = shiftDays(from, 1);
    out.push({
      from: from.getTime(),
      to: to.getTime(),
      day: dayKeyOf(from),
      label: i === 0 ? 'Today' : from.toLocaleDateString([], { weekday: 'short', day: 'numeric' }),
      full: i === 0 ? 'Today' : from.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' }),
      sleeps: [],
      feeds: [],
      sleepMin: 0,
    });
  }
  const oldest = out[out.length - 1].from;
  const newest = out[0].to;
  // A sleep still in the future half of today is cut off at now: the row is
  // today so far, and a bar running on past the present would be a guess.
  const cutoff = Math.min(newest, now.getTime());

  for (const e of [...events, ...carry]) {
    const at = new Date(e.at).getTime();
    if (!Number.isFinite(at)) continue;
    const d = e.data || {};
    if (on.sleep && e.typeId === 'sleep') {
      const mins = Number(d.duration) || 0;
      if (mins <= 0) continue;
      const end = Math.min(at + mins * 60_000, cutoff);
      if (end <= oldest || at >= newest) continue;
      for (const day of out) {
        const a = Math.max(at, day.from);
        const b = Math.min(end, day.to);
        if (b <= a) continue;
        day.sleeps.push({ a, b });
        day.sleepMin += (b - a) / 60_000;
      }
    } else if (on.feeds && milk.has(e.typeId)) {
      if (at < oldest || at >= newest) continue;
      const day = out.find((x) => at >= x.from && at < x.to);
      if (!day) continue;
      const mins = Number(d.duration) > 0 ? Number(d.duration)
        : (Number(d.leftMin) || 0) + (Number(d.rightMin) || 0);
      day.feeds.push({ a: at, b: Math.min(at + mins * 60_000, day.to) });
    }
  }
  for (const day of out) {
    day.sleeps.sort((x, y) => x.a - y.a);
    day.feeds.sort((x, y) => x.a - y.a);
  }
  return out;
}

const clock = (ms) => fmtTime(new Date(ms).toISOString());

/**
 * The chart's parts, in the shape every builder on the Statistics screen
 * returns, or null when the range has neither a timed sleep nor a feed in it.
 */
export function dayPatternChart(cfg, {
  events, carry, days, width = 640, on,
}) {
  const rows = patternDays(cfg, { events, carry, days, on });
  if (!rows.some((r) => r.sleeps.length || r.feeds.length)) return null;

  const w = width - PAD.left - PAD.right;
  const height = PAD.top + rows.length * (ROW + GAP) + PAD.bottom;
  // Position by the share of the day elapsed, so a 23- or 25-hour day still
  // fills its row from edge to edge.
  const xOf = (ms, day) => PAD.left + ((ms - day.from) / (day.to - day.from)) * w;

  const hours = [0, 6, 12, 18, 24];
  const grid = hours.map((h) => {
    const x = PAD.left + (h / 24) * w;
    const label = h === 0 || h === 24 ? '12a' : h === 12 ? '12p' : h < 12 ? `${h}a` : `${h - 12}p`;
    return `<line class="viz-grid" x1="${x.toFixed(1)}" x2="${x.toFixed(1)}" y1="${PAD.top - 3}" y2="${height - PAD.bottom}"></line>
      <text class="viz-tick" x="${x.toFixed(1)}" y="10" text-anchor="${h === 0 ? 'start' : h === 24 ? 'end' : 'middle'}">${label}</text>`;
  }).join('');

  const bands = rows.map((day, i) => {
    const y = PAD.top + i * (ROW + GAP);
    const sleeps = day.sleeps.map((s) => {
      const x = xOf(s.a, day);
      const bw = Math.max(1.5, xOf(s.b, day) - x);
      return `<rect class="viz-mark s1" x="${x.toFixed(1)}" y="${y}" width="${bw.toFixed(1)}" height="${ROW}" rx="3"></rect>`;
    }).join('');
    // A feed is a moment or a few minutes; either way it gets a mark wide
    // enough to see, drawn a little short of the row so it reads as on top.
    const feeds = day.feeds.map((f) => {
      const x = xOf(f.a, day);
      const bw = Math.max(3, xOf(f.b, day) - x);
      return `<rect class="viz-mark s2" x="${x.toFixed(1)}" y="${y + 3}" width="${bw.toFixed(1)}" height="${ROW - 6}" rx="1.5"></rect>`;
    }).join('');
    const tip = [
      day.full,
      on.sleep ? `${fmtMinutes(Math.round(day.sleepMin))} asleep` : '',
      on.feeds ? `${day.feeds.length} feed${day.feeds.length === 1 ? '' : 's'}` : '',
    ].filter(Boolean).join(' · ');
    return `<g class="viz-band" tabindex="0" role="img" aria-label="${esc(tip)}" data-tip="${esc(tip)}" data-day="${esc(day.day)}">
      <rect class="viz-hit" x="0" y="${y - GAP / 2}" width="${width}" height="${ROW + GAP}"></rect>
      <rect class="viz-track" x="${PAD.left}" y="${y}" width="${w}" height="${ROW}" rx="3"></rect>
      <text class="viz-tick" x="${PAD.left - 6}" y="${y + ROW - 4}" text-anchor="end">${esc(day.label)}</text>
      ${sleeps}${feeds}
    </g>`;
  }).join('');

  const title = 'Day pattern';
  const svg = `<svg class="viz" viewBox="0 0 ${width} ${height}" width="100%" height="${height}"
    role="group" aria-label="${esc(title)}" preserveAspectRatio="xMidYMid meet">${grid}${bands}</svg>`;

  const series = [
    on.sleep ? { slot: 's1', label: 'Asleep' } : null,
    on.feeds ? { slot: 's2', label: 'Feed' } : null,
  ].filter(Boolean);

  const spans = (list) => list.map((s) => `${clock(s.a)}–${clock(s.b)}`).join(', ') || '—';
  const columns = [];
  if (on.sleep) {
    columns.push({ label: 'Asleep', get: (r) => (r.sleepMin ? fmtMinutes(Math.round(r.sleepMin)) : '—') });
    columns.push({ label: 'Sleeps', get: (r) => spans(r.sleeps) });
  }
  if (on.feeds) {
    columns.push({ label: 'Feeds', get: (r) => r.feeds.length });
    columns.push({ label: 'Fed at', get: (r) => r.feeds.map((f) => clock(f.a)).join(', ') || '—' });
  }

  return {
    id: 'viz-pattern',
    title,
    subtitle: `Midnight to midnight, one row per day${days > PATTERN_MAX_DAYS ? ` · the latest ${PATTERN_MAX_DAYS} days of the range` : ''}`,
    svg,
    legendHTML: legend(series),
    note: 'Read it downwards: bars lining up under each other are a routine forming. Only timed sleeps are drawn, so an untimed nap is a gap here, not a wakeful hour.',
    table: tableTwin({ id: 'viz-pattern', rows, columns }),
  };
}

/**
 * The gap between one feed starting and the next, over a set of entries.
 *
 * Start to start, because that is how "every three hours" is meant when a
 * midwife says it. Returns null until there are three feeds: one gap is an
 * anecdote, not an average.
 */
export function feedGaps(cfg, events) {
  const milk = milkTypeIds(cfg);
  const times = (events || [])
    .filter((e) => milk.has(e.typeId))
    .map((e) => new Date(e.at).getTime())
    .filter(Number.isFinite)
    .sort((a, b) => a - b);
  const gaps = [];
  for (let i = 1; i < times.length; i += 1) {
    const mins = (times[i] - times[i - 1]) / 60_000;
    // Two taps a minute apart are one feed logged twice, not a one-minute gap.
    if (mins >= 5) gaps.push(mins);
  }
  if (gaps.length < 2) return null;
  const mean = gaps.reduce((a, b) => a + b, 0) / gaps.length;
  return { mean, longest: Math.max(...gaps), count: gaps.length };
}
