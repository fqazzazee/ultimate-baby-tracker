/**
 * Small SVG chart builders — no libraries, no canvas.
 *
 * House rules, applied everywhere here so the charts read as one set:
 *   · thin columns (max 24px) with a 4px rounded cap and a square baseline;
 *   · a 2px gap in the surface colour between touching marks, never a stroke;
 *   · solid hairline gridlines one step off the surface, never dashed;
 *   · one y-axis, never two — two measures mean two charts;
 *   · labels selectively (the peak, the average line), the rest in the tooltip
 *     and the table twin that every chart card carries.
 *
 * Series colours come from --viz-1 / --viz-2 in the stylesheet, which are
 * stepped separately for light and dark and validated for colour-vision
 * deficiency; they are deliberately not the pastel nursery tones, which are far
 * too pale to read as data.
 */

import { esc } from './util.js';
import { saveFile } from './api.js';

const PAD = { top: 16, right: 10, bottom: 26, left: 38 };
const MAX_BAR = 24;
const GAP = 2;          // the surface gap between touching marks
const CAP = 4;          // rounded data-end

/**
 * The smallest round number at or above `value`. The ladder is fine enough that
 * a 780-cc day tops out at 800 rather than 1,000 - a ceiling twice the tallest
 * bar wastes half the plot and flattens the very differences it is there to show.
 */
const LADDER = [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10];

export function niceMax(value) {
  if (!(value > 0)) return 1;
  const pow = 10 ** Math.floor(Math.log10(value));
  const n = value / pow;
  return (LADDER.find((x) => n <= x + 1e-9) ?? 10) * pow;
}

/**
 * A padded, round [low, high] for a measure that does not start at zero.
 *
 * The zero-based rule that governs every column chart here is about *length*
 * encoding magnitude: a truncated bar lies about the ratio between two bars. A
 * line chart encodes with position instead, so it may - and for a growth curve
 * must - leave zero out. A newborn going 3.4 to 4.6 kg is the whole story, and
 * plotted from zero it is four flat marks near the top of the plot.
 *
 * The range is widened by a tenth on each side so the marks are not welded to
 * the frame, then rounded outward to something a person would choose to write
 * on an axis.
 */
export function niceRange(low, high) {
  if (!Number.isFinite(low) || !Number.isFinite(high)) return { lo: 0, hi: 1 };
  // One reading, or several identical ones: invent a band around it rather than
  // a zero-height plot, then round it like any other.
  const pad = high === low
    ? (Math.abs(high) * 0.1 || 1)
    : (high - low) * 0.1;
  const lo = low - pad;
  const hi = high + pad;
  // A step that is round at the range's own scale, then snap both ends to it.
  const step = 10 ** Math.floor(Math.log10(hi - lo)) / 2;
  const snapped = Math.round((Math.floor(lo / step) * step) * 1e6) / 1e6;
  return {
    // Nought is a floor only for data that never goes below it - a weight or a
    // length padded to -0.2 kg should still start the axis at zero. A reading
    // that genuinely is negative, which a unit of somebody's own can easily be,
    // needs the room: clamped, its marks would be drawn outside the plot.
    lo: low < 0 ? snapped : Math.max(0, snapped),
    hi: Math.round((Math.ceil(hi / step) * step) * 1e6) / 1e6,
  };
}

/**
 * How many gridlines. A count axis wants whole numbers on its ticks - 0/1/2/3
 * beats 0/0.75/1.5/2.25 every time - so an integer ceiling looks for a divisor
 * that gives one. Otherwise settle for a step that is round at the axis's own
 * scale (0.2 rather than 0.25 when the ceiling is 1).
 */
function tickCount(max) {
  if (Number.isInteger(max) && max <= 12) {
    for (const c of [5, 4, 3, 2]) if (max % c === 0) return c;
    // A ceiling of 1 divides by nothing; unit steps are the only sane answer.
    if (max <= 6) return max;
  }
  for (const c of [4, 5]) {
    const step = max / c;
    const scale = 10 ** Math.floor(Math.log10(step));
    if (Math.abs(step / scale - Math.round(step / scale)) < 1e-9) return c;
  }
  return 4;
}

function ticks(max, count = tickCount(max)) {
  return Array.from({ length: count + 1 }, (_, i) => (max / count) * i);
}

export function fmtTick(v) {
  if (v >= 10000) return `${Math.round(v / 1000)}k`;
  if (v >= 1000) return `${(v / 1000).toFixed(1)}k`;
  return String(Math.round(v * 100) / 100);
}

/**
 * A column with a rounded top and a square foot: the data-end is the only part
 * that gets a radius, so the mark still reads as anchored to the baseline.
 */
function columnPath(x, y, w, h) {
  const r = Math.min(CAP, w / 2, h);
  if (h <= 0.5) return '';
  return `M${x} ${y + h}V${y + r}a${r} ${r} 0 0 1 ${r} -${r}h${w - 2 * r}a${r} ${r} 0 0 1 ${r} ${r}V${y + h}Z`;
}

/**
 * The day a band stands for, where it stands for one.
 *
 * A row that carries `day` (`YYYY-MM-DD`) can be opened: app.js takes a tap on
 * its band to that day in History, which is where a column that looks wrong
 * gets explained. Hours, and the hour-of-day chart, have no day to open.
 */
const dayAttr = (r) => (r?.day ? ` data-day="${esc(r.day)}"` : '');

function axisFrom(lo, hi, w, h, count = 4) {
  return Array.from({ length: count + 1 }, (_, i) => lo + ((hi - lo) / count) * i).map((t) => {
    const y = PAD.top + h - ((t - lo) / (hi - lo)) * h;
    return `<line class="viz-grid" x1="${PAD.left}" y1="${y.toFixed(1)}" x2="${(PAD.left + w).toFixed(1)}" y2="${y.toFixed(1)}"></line>
      <text class="viz-tick" x="${PAD.left - 6}" y="${(y + 3.5).toFixed(1)}" text-anchor="end">${esc(fmtTick(t))}</text>`;
  }).join('');
}

function axis(max, w, h) {
  return ticks(max).map((t) => {
    const y = PAD.top + h - (t / max) * h;
    return `<line class="viz-grid" x1="${PAD.left}" y1="${y.toFixed(1)}" x2="${(PAD.left + w).toFixed(1)}" y2="${y.toFixed(1)}"></line>
      <text class="viz-tick" x="${PAD.left - 6}" y="${(y + 3.5).toFixed(1)}" text-anchor="end">${esc(fmtTick(t))}</text>`;
  }).join('');
}

/**
 * `role="group"` rather than `role="img"`: the bands inside are focusable and
 * individually labelled, and an img role would hide them from assistive tech.
 * The table twin on every card is the tabular path to the same numbers.
 */
function frame(width, height, title, inner, rows = []) {
  const strip = momentStrip(rows, width);
  if (!strip) {
    return `<svg class="viz" viewBox="0 0 ${width} ${height}" width="100%" height="${height}"
      role="group" aria-label="${esc(title)}" preserveAspectRatio="xMidYMid meet">${inner}</svg>`;
  }
  return `<svg class="viz" viewBox="0 0 ${width} ${height + STRIP}" width="100%" height="${height + STRIP}"
    role="group" aria-label="${esc(title)}" preserveAspectRatio="xMidYMid meet">${strip}<g
    transform="translate(0 ${STRIP})">${inner}</g></svg>`;
}

/** The height of the row of diary marks above a plot that has any. */
const STRIP = 16;

/**
 * What else happened on a day, above the plot.
 *
 * A row may carry `marks`: `[{ emoji, text }]` for a milestone, a doctor visit
 * or a vaccination on that day. They sit in a strip of their own over the
 * band, not on the plot: they are not on the y-axis and must not look as if
 * they were, and up there they cannot collide with a peak label or a
 * reference line. One glyph a day - the first, which the caller puts in order
 * of how much it is likely to explain - and every one of them in the tooltip.
 * The Stats screen lists the same days in words, so the strip is never the
 * only way to learn of them.
 *
 * A chart with no marked day in its range gets no strip and is exactly the
 * height it always was.
 */
function momentStrip(rows, width) {
  if (!rows.some((r) => r.marks?.length)) return '';
  const band = (width - PAD.left - PAD.right) / rows.length;
  return rows.map((r, i) => {
    if (!r.marks?.length) return '';
    const x = PAD.left + band * i + band / 2;
    const tip = `${r.full || r.label}: ${r.marks.map((m) => `${m.emoji} ${m.text}`).join(' · ')}`;
    return `<g class="viz-band viz-moment" tabindex="0" role="img" aria-label="${esc(tip)}" data-tip="${esc(tip)}"${dayAttr(r)}>
      <rect class="viz-hit" x="${(x - 9).toFixed(1)}" y="0" width="18" height="${STRIP}"></rect>
      <text class="viz-moment-glyph" x="${x.toFixed(1)}" y="12" text-anchor="middle">${esc(r.marks[0].emoji)}</text>
    </g>`;
  }).join('');
}

/**
 * One measure over an ordered set of bands (days, hours).
 *
 * `rows`: [{ label, full, value }]. `avg` draws a reference line, `unit` rides
 * the tooltip, and the tallest column is direct-labelled — the one value worth
 * naming without flooding the plot.
 *
 * A row may also carry `plan`: how much the calendar had down for that band.
 * It is drawn as a pale column in a lighter step of the series' own hue,
 * behind the real one, so a day that was kept reads as a filled column, a day
 * that was not reads as an empty mould, and a day nobody planned has neither.
 * No outline round it - a stroke is data-weight ink that is not data - and no
 * second colour, because it is the same quantity on the same axis. `planTip`
 * is the words for that band's state, added to its tooltip; the card says the
 * rest in its legend and its table.
 */
export function columnChart({
  rows, width = 640, height = 190, unit = '', title = '', avg = null, decimals = 0,
  // A count axis wants whole bars but a mean of 7.5 feeds; let them differ.
  avgDecimals = null, refs = [],
}) {
  if (!rows.length) return '';
  const w = width - PAD.left - PAD.right;
  const h = height - PAD.top - PAD.bottom;
  const lines = [
    ...(avg > 0 ? [{ value: avg, label: `avg ${avg.toFixed(avgDecimals ?? decimals)}` }] : []),
    ...refs.filter((r) => r.value > 0),
  ];
  const max = niceMax(Math.max(
    ...rows.map((r) => r.value), ...rows.map((r) => r.plan || 0), ...lines.map((l) => l.value),
  ));
  const band = w / rows.length;
  const barW = Math.min(MAX_BAR, Math.max(3, band - GAP - Math.min(10, band * 0.25)));
  const peak = rows.reduce((best, r, i) => (r.value > rows[best].value ? i : best), 0);
  const showEvery = Math.ceil(rows.length / 8);

  const marks = rows.map((r, i) => {
    const x = PAD.left + band * i + (band - barW) / 2;
    const barH = max ? (r.value / max) * h : 0;
    const y = PAD.top + h - barH;
    const tip = `${r.full || r.label}: ${r.value.toFixed(decimals)}${unit ? ` ${unit}` : ''}${
      r.planTip ? ` · ${r.planTip}` : ''}`;
    const planH = r.plan > 0 ? (r.plan / max) * h : 0;
    const planned = planH
      ? `<path class="viz-plan" d="${columnPath(x, PAD.top + h - planH, barW, planH)}"></path>`
      : '';
    // The peak is direct-labelled, except when it *is* the ceiling: there the
    // label would sit in the top padding, clipped and on top of the average
    // line's own label. Nothing is lost - the top gridline already states the
    // number. A yes/no counted per day hits this every time.
    const label = i === peak && r.value > 0 && r.value < max
      ? `<text class="viz-value" x="${(x + barW / 2).toFixed(1)}" y="${(y - 5).toFixed(1)}" text-anchor="middle">${esc(r.value.toFixed(decimals))}</text>`
      : '';
    const tick = i % showEvery === 0
      ? `<text class="viz-tick" x="${(x + barW / 2).toFixed(1)}" y="${height - 8}" text-anchor="middle">${esc(r.label)}</text>`
      : '';
    return `<g class="viz-band" tabindex="0" role="img" aria-label="${esc(tip)}" data-tip="${esc(tip)}"${dayAttr(r)}>
      <rect class="viz-hit" x="${(PAD.left + band * i).toFixed(1)}" y="${PAD.top}" width="${band.toFixed(1)}" height="${h}"></rect>
      ${planned}<path class="viz-mark s1" d="${columnPath(x, y, barW, barH)}"></path>
      ${label}${tick}</g>`;
  }).join('');

  /*
   * Reference lines run *under* the marks, so the bars stay the loudest thing on
   * the plot; their labels go on top, in the left gutter on a patch of surface,
   * so they stay readable wherever the tall bars happen to fall. Labels are
   * nudged apart when two lines land close together.
   */
  const placed = [];
  const drawn = lines
    .filter((l) => l.value <= max)
    .map((l) => {
      const y = PAD.top + h - (l.value / max) * h;
      let labelY = y - 4;
      while (placed.some((p) => Math.abs(p - labelY) < 13)) labelY -= 13;
      placed.push(labelY);
      return { ...l, y, labelY };
    });

  const refLines = drawn.map((l) => `<line class="viz-ref"
    x1="${PAD.left}" y1="${l.y.toFixed(1)}" x2="${PAD.left + w}" y2="${l.y.toFixed(1)}"></line>`).join('');

  const refLabels = drawn.map((l) => `
    <rect class="viz-ref-bg" x="${PAD.left + 2}" y="${(l.labelY - 10).toFixed(1)}"
      width="${l.label.length * 6 + 8}" height="13" rx="4"></rect>
    <text class="viz-ref-label" x="${PAD.left + 6}" y="${l.labelY.toFixed(1)}">${esc(l.label)}</text>`).join('');

  return frame(width, height, title, `${axis(max, w, h)}${refLines}${marks}${refLabels}`, rows);
}

/**
 * Two or three measures side by side per band. Identity is carried by the
 * legend the card draws above the plot, never by colour alone.
 */
export function groupedColumnChart({
  rows, series, width = 640, height = 190, unit = '', title = '', decimals = 0,
}) {
  if (!rows.length || !series.length) return '';
  const w = width - PAD.left - PAD.right;
  const h = height - PAD.top - PAD.bottom;
  const max = niceMax(Math.max(1, ...rows.flatMap((r) => series.map((s) => r.values[s.key] || 0))));
  const band = w / rows.length;
  const inner = Math.min(band - 8, MAX_BAR * series.length + GAP * (series.length - 1));
  const barW = Math.max(3, (inner - GAP * (series.length - 1)) / series.length);
  const showEvery = Math.ceil(rows.length / 8);

  const marks = rows.map((r, i) => {
    const left = PAD.left + band * i + (band - inner) / 2;
    const bars = series.map((s, k) => {
      const v = r.values[s.key] || 0;
      const barH = (v / max) * h;
      const x = left + k * (barW + GAP);
      const tip = `${r.full || r.label} · ${s.label}: ${v.toFixed(decimals)}${unit ? ` ${unit}` : ''}`;
      return `<g class="viz-band" tabindex="0" role="img" aria-label="${esc(tip)}" data-tip="${esc(tip)}"${dayAttr(r)}>
        <rect class="viz-hit" x="${(x - GAP / 2).toFixed(1)}" y="${PAD.top}" width="${(barW + GAP).toFixed(1)}" height="${h}"></rect>
        <path class="viz-mark ${s.slot}" d="${columnPath(x, PAD.top + h - barH, barW, barH)}"></path>
      </g>`;
    }).join('');
    const tick = i % showEvery === 0
      ? `<text class="viz-tick" x="${(PAD.left + band * i + band / 2).toFixed(1)}" y="${height - 8}" text-anchor="middle">${esc(r.label)}</text>`
      : '';
    return bars + tick;
  }).join('');

  return frame(width, height, title, `${axis(max, w, h)}${marks}`, rows);
}

/**
 * Two or three measures stacked into one column, where the height is the total.
 *
 * The difference from `groupedColumnChart` is an assertion, not a layout: a
 * stack says these parts add up to something worth reading off the axis. That
 * is true of left and right minutes at the breast and false of a high and a low
 * temperature, so nothing here decides it - the caller does, and Setup makes the
 * user say it.
 *
 * Segments are separated by the same 2px gap in the surface colour the rest of
 * these charts use between touching marks, and only the topmost gets the
 * rounded cap, so a stack still reads as one column anchored to the baseline.
 */
export function stackedColumnChart({
  rows, series, width = 640, height = 190, unit = '', title = '', decimals = 0,
}) {
  if (!rows.length || !series.length) return '';
  const w = width - PAD.left - PAD.right;
  const h = height - PAD.top - PAD.bottom;
  const totalOf = (r) => series.reduce((a, s) => a + (r.values[s.key] || 0), 0);
  const max = niceMax(Math.max(1, ...rows.map(totalOf)));
  const band = w / rows.length;
  const barW = Math.min(MAX_BAR, Math.max(3, band - GAP - Math.min(10, band * 0.25)));
  const peak = rows.reduce((best, r, i) => (totalOf(r) > totalOf(rows[best]) ? i : best), 0);
  const showEvery = Math.ceil(rows.length / 8);

  const marks = rows.map((r, i) => {
    const x = PAD.left + band * i + (band - barW) / 2;
    const total = totalOf(r);
    const present = series.filter((s) => (r.values[s.key] || 0) > 0);
    let below = 0;

    const segments = series.map((s) => {
      const v = r.values[s.key] || 0;
      if (v <= 0) return '';
      const full = (v / max) * h;
      const y = PAD.top + h - (below + full);
      below += full;
      // The gap sits under each segment except the lowest, which keeps the
      // column's foot flat on the baseline.
      const bottom = s === present[0] ? 0 : GAP;
      const segH = Math.max(0.5, full - bottom);
      const capped = s === present[present.length - 1];
      const d = capped
        ? columnPath(x, y, barW, segH)
        : `M${x} ${(y + segH).toFixed(1)}V${y.toFixed(1)}h${barW.toFixed(1)}v${segH.toFixed(1)}Z`;
      const tip = `${r.full || r.label} · ${s.label}: ${v.toFixed(decimals)}${unit ? ` ${unit}` : ''}`;
      return `<g class="viz-band" tabindex="0" role="img" aria-label="${esc(tip)}" data-tip="${esc(tip)}"${dayAttr(r)}>
        <path class="viz-mark ${s.slot}" d="${d}"></path></g>`;
    }).join('');

    // The total is the thing a stack exists to show, so the tallest one is
    // labelled - the same treatment the single-series chart gives its peak.
    const label = i === peak && total > 0
      ? `<text class="viz-value" x="${(x + barW / 2).toFixed(1)}" y="${(PAD.top + h - (total / max) * h - 5).toFixed(1)}" text-anchor="middle">${esc(total.toFixed(decimals))}</text>`
      : '';
    const tick = i % showEvery === 0
      ? `<text class="viz-tick" x="${(x + barW / 2).toFixed(1)}" y="${height - 8}" text-anchor="middle">${esc(r.label)}</text>`
      : '';
    return segments + label + tick;
  }).join('');

  return frame(width, height, title, `${axis(max, w, h)}${marks}`, rows);
}

/**
 * A measured quantity over time: dots on a line, with a baseline that need not
 * be zero.
 *
 * The one chart here that is not columns, and the reason is the encoding. A
 * column says "this much", so its length has to start at zero or it lies about
 * the ratio between two of them. A dot says "this high", so the axis is free to
 * frame the part of the range the data actually occupies - which for a growth
 * curve is the whole point, since 3.4 to 4.6 kg drawn from zero is four marks
 * in a row near the top.
 *
 * `rows` may be sparse: a weekly weigh-in across daily buckets leaves most days
 * empty, and those are gaps rather than zeros. The line joins the readings that
 * exist and simply skips the rest, because a baby does not weigh nothing on the
 * days nobody put her on the scales.
 */
export function lineChart({
  rows, width = 640, height = 190, unit = '', title = '', decimals = 1, format = null,
}) {
  const points = rows.map((r, i) => ({ ...r, i })).filter((r) => r.value !== null && r.value !== undefined);
  if (!points.length) return '';

  const w = width - PAD.left - PAD.right;
  const h = height - PAD.top - PAD.bottom;
  const values = points.map((p) => p.value);
  const { lo, hi } = niceRange(Math.min(...values), Math.max(...values));
  const band = w / rows.length;
  const at = (p) => ({
    x: PAD.left + band * p.i + band / 2,
    y: PAD.top + h - ((p.value - lo) / (hi - lo || 1)) * h,
  });
  const say = (v) => (format ? format(v) : `${v.toFixed(decimals)}${unit ? ` ${unit}` : ''}`);

  const path = points.map((p, k) => {
    const { x, y } = at(p);
    return `${k ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`;
  }).join(' ');

  const dots = points.map((p) => {
    const { x, y } = at(p);
    const tip = `${p.full || p.label}: ${say(p.value)}`;
    return `<g class="viz-band" tabindex="0" role="img" aria-label="${esc(tip)}" data-tip="${esc(tip)}"${dayAttr(p)}>
      <rect class="viz-hit" x="${(x - band / 2).toFixed(1)}" y="${PAD.top}" width="${band.toFixed(1)}" height="${h}"></rect>
      <circle class="viz-dot-mark s1" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="3.5"></circle>
    </g>`;
  }).join('');

  // The latest reading is the one worth naming: on a growth curve it is the
  // number somebody is actually looking for.
  const last = points[points.length - 1];
  const lastAt = at(last);
  const label = `<text class="viz-value" x="${Math.min(lastAt.x, PAD.left + w - 2).toFixed(1)}" y="${(lastAt.y - 8).toFixed(1)}"
    text-anchor="${lastAt.x > PAD.left + w - 30 ? 'end' : 'middle'}">${esc(say(last.value))}</text>`;

  const showEvery = Math.ceil(rows.length / 8);
  const ticksRow = rows.map((r, i) => (i % showEvery === 0
    ? `<text class="viz-tick" x="${(PAD.left + band * i + band / 2).toFixed(1)}" y="${height - 8}" text-anchor="middle">${esc(r.label)}</text>`
    : '')).join('');

  return frame(width, height, title, `${axisFrom(lo, hi, w, h)}
    <path class="viz-line s1" d="${path}"></path>${dots}${label}${ticksRow}`, rows);
}

/** Swatch + name pairs. Always drawn when a chart carries two or more series. */
export function legend(series) {
  return `<div class="viz-legend">
    ${series.map((s) => `<span class="viz-key"><i class="viz-dot ${s.slot}"></i>${esc(s.label)}</span>`).join('')}
  </div>`;
}

/** The table twin: every chart's values, reachable without seeing colour. */
export function tableTwin({ rows, columns, id }) {
  return `<div class="viz-table" id="${esc(id)}" hidden>
    <table>
      <thead><tr><th scope="col">When</th>${columns.map((c) => `<th scope="col">${esc(c.label)}</th>`).join('')}</tr></thead>
      <tbody>
        ${rows.map((r) => `<tr><th scope="row">${esc(r.full || r.label)}</th>${
          columns.map((c) => `<td>${esc(c.get(r))}</td>`).join('')}</tr>`).join('')}
      </tbody>
    </table>
  </div>`;
}

/**
 * One chart card: title, optional subtitle and legend, the plot, a table
 * toggle, and the table itself. The toggle is delegated, not wired here.
 *
 * The subtitle is plain text and is escaped here, in the one place every card
 * passes through. It is assembled from things people typed - a choice option,
 * a field label, a unit - and the builders that assemble it cannot all be
 * trusted to remember; an option named `<img onerror=...>` ran on the Stats
 * screen for everyone who opened it. `note` stays HTML: its builders escape
 * what they interpolate, and one of them needs a little markup.
 */
export function chartCard({
  id, title, subtitle = '', svg, legendHTML = '', table = '', note = '',
}) {
  if (!svg) {
    return `<div class="card viz-card"><div class="viz-head"><h3>${esc(title)}</h3></div>
      <p class="small muted" style="margin:8px 0 0">Nothing logged in this range yet.</p></div>`;
  }
  return `<div class="card viz-card" data-chart-card="${esc(id)}" data-chart-title="${esc(title)}"
      data-chart-sub="${esc(subtitle)}">
    <div class="viz-head">
      <div class="grow" style="flex:1;min-width:0">
        <h3>${esc(title)}</h3>
        ${subtitle ? `<div class="small muted">${esc(subtitle)}</div>` : ''}
      </div>
      <div class="viz-tools">
        <button class="btn sm" data-act="viz-table" data-viz-table="${esc(id)}"
          aria-expanded="false" aria-controls="${esc(id)}">Table</button>
        <button class="icon-btn sm" data-act="viz-download" data-viz-download="${esc(id)}"
          title="Download this chart as an image" aria-label="Download ${esc(title)} as an image">⬇️</button>
      </div>
    </div>
    ${legendHTML}
    <div class="viz-plot">${svg}</div>
    ${note ? `<p class="small muted" style="margin:8px 0 0">${note}</p>` : ''}
    ${table}
  </div>`;
}

/* --------------------------------------------------------------- download */

/** Properties that actually decide how a mark looks, copied onto the clone. */
const PAINT = [
  'fill', 'fill-opacity', 'stroke', 'stroke-width', 'stroke-opacity',
  'opacity', 'font-family', 'font-size', 'font-weight', 'text-anchor',
];

/**
 * Export one chart as a PNG.
 *
 * The plot is styled entirely by the stylesheet, so a serialised `<svg>` on its
 * own would come out unpainted - every var() and class is gone the moment it
 * leaves the document. The clone therefore carries the *computed* value of each
 * paint property, read element by element from the live chart. Title, subtitle
 * and a footer are drawn onto the canvas afterwards, so the file is readable on
 * its own rather than being an unlabelled rectangle.
 */
export async function downloadChart(root, id, { footer = '' } = {}) {
  const card = root.querySelector(`[data-chart-card="${CSS.escape(id)}"]`);
  const live = card?.querySelector('svg.viz');
  if (!live) return;

  const clone = live.cloneNode(true);
  const from = [live, ...live.querySelectorAll('*')];
  const to = [clone, ...clone.querySelectorAll('*')];
  from.forEach((el, i) => {
    const cs = getComputedStyle(el);
    // A transparent hit rect computes to rgba(0,0,0,0), which serialises and
    // renders correctly - no special case needed for it.
    const decl = PAINT.map((p) => `${p}:${cs.getPropertyValue(p)}`).join(';');
    to[i].setAttribute('style', decl);
    to[i].removeAttribute('class');
    to[i].removeAttribute('tabindex');
  });
  const box = live.viewBox.baseVal;
  const w = box.width || live.clientWidth;
  const h = box.height || live.clientHeight;
  clone.setAttribute('width', w);
  clone.setAttribute('height', h);
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');

  const styles = getComputedStyle(card);
  const surface = styles.backgroundColor;
  const ink = styles.color;
  const font = styles.fontFamily;
  const title = card.dataset.chartTitle || '';
  const sub = card.dataset.chartSub || '';

  const scale = 2;
  const padX = 18;
  const head = sub ? 54 : 36;
  const foot = footer ? 26 : 10;

  const svgURL = URL.createObjectURL(new Blob(
    [new XMLSerializer().serializeToString(clone)],
    { type: 'image/svg+xml;charset=utf-8' },
  ));

  try {
    const img = await loadImage(svgURL);
    const canvas = document.createElement('canvas');
    canvas.width = (w + padX * 2) * scale;
    canvas.height = (h + head + foot) * scale;
    const ctx = canvas.getContext('2d');
    ctx.scale(scale, scale);

    ctx.fillStyle = surface;
    ctx.fillRect(0, 0, w + padX * 2, h + head + foot);

    ctx.fillStyle = ink;
    ctx.font = `800 15px ${font}`;
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(title, padX, 22);
    if (sub) {
      ctx.fillStyle = mix(ink, surface);
      ctx.font = `600 11px ${font}`;
      ctx.fillText(sub, padX, 40);
    }

    ctx.drawImage(img, padX, head, w, h);

    if (footer) {
      ctx.fillStyle = mix(ink, surface);
      ctx.font = `600 10px ${font}`;
      ctx.fillText(footer, padX, h + head + 16);
    }

    const blob = await new Promise((res) => canvas.toBlob(res, 'image/png'));
    await saveFile(blob, `${slug(title)}-${new Date().toISOString().slice(0, 10)}.png`);
  } finally {
    URL.revokeObjectURL(svgURL);
  }
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not render the chart to an image.'));
    img.src = src;
  });
}

/** Halfway between two colours, for the muted text in an exported image. */
function mix(a, b) {
  const nums = (c) => (c.match(/[\d.]+/g) || [0, 0, 0]).slice(0, 3).map(Number);
  const [r1, g1, b1] = nums(a);
  const [r2, g2, b2] = nums(b);
  return `rgb(${Math.round((r1 + r2) / 2)},${Math.round((g1 + g2) / 2)},${Math.round((b1 + b2) / 2)})`;
}

export function slug(text) {
  return String(text).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'chart';
}



/**
 * The table toggle. Delegated from app.js's action map, so nothing here has to
 * be re-wired on every render; tooltips come from the shared tips module.
 */
export function toggleTable(root, id) {
  const table = root.querySelector(`#${CSS.escape(id)}`);
  const btn = root.querySelector(`[data-viz-table="${CSS.escape(id)}"]`);
  if (!table || !btn) return;
  const open = table.hasAttribute('hidden');
  table.toggleAttribute('hidden', !open);
  btn.setAttribute('aria-expanded', String(open));
  btn.textContent = open ? 'Hide table' : 'Table';
}
