/** Shared rendering helpers: tones, event summaries, and the field renderer. */

import { esc, fmtMinutes, fmtCompound } from './util.js';
import {
  unitSystem, displayUnit, toDisplay, fromDisplay, roundCanonical, decimalsFor,
  stepFor, fmtQty, isCompound, splitPounds, joinPounds,
} from './units.js';
import { milkEnabled, milkTypeIds, findMilk } from './nutrition.js';
import { MILESTONE_TYPE } from './milestones.js';
import { TASK_TYPE } from './schedule.js';
import { VISIT_TYPE, visitLine } from './visits.js';

export const TONES = ['pink', 'sky', 'mint', 'lemon', 'lavender', 'peach'];

export const GENDER_TEMPLATES = {
  girl: { label: 'Girl', tone: 'pink', emoji: '👶' },
  boy: { label: 'Boy', tone: 'sky', emoji: '👶' },
  surprise: { label: 'Surprise', tone: 'mint', emoji: '🐣' },
};

export const BABY_EMOJI = ['👶', '🍼', '🧸', '🐣', '🐻', '🐰', '🦊', '🐨', '🌸', '⭐', '🌙', '🐧'];
export const PERSON_EMOJI = ['🤱', '🧔', '👩', '👨', '👵', '👴', '🧑‍🍼', '👩‍⚕️', '🧑', '💜'];
export const TYPE_EMOJI = ['🍼', '🤱', '🧷', '💩', '💦', '😴', '🛁', '💊', '🌡️', '⚖️', '📝', '🚼', '🫙', '🧴', '🪥', '🎵', '🚗', '☀️'];

export function toneStyle(tone) {
  return `--tone: var(--${TONES.includes(tone) ? tone : 'pink'});`;
}

export const byId = (list, id) => (list || []).find((x) => x.id === id) || null;

/**
 * Entry types the app itself writes, which are not buttons.
 *
 * A milestone in the Diary, a ticked-off task in the calendar and a doctor
 * visit are all ordinary entries in the journal - that is what puts them in
 * History, in a backup and in an export with no new plumbing - but none is
 * something to log in one tap, reorder in Setup or point an alarm at. So they
 * are described here rather than in `config.eventTypes`: nothing to migrate,
 * and nothing for somebody to delete by accident and orphan a diary with.
 *
 * Each carries its own `title` and `emoji` in the entry's data, so a row reads
 * "😊 First smile · Milestone" from the entry alone. The field has the same key
 * and the same label on all of them, so an export puts them in one "Title"
 * column rather than filing a nail trim under a heading that says "Moment".
 *
 * A visit's fields are listed for the export's sake - they are its columns.
 * The form it is written on is its own (health.js), because two of them are
 * lists and one is a page of text, which the field renderer does not do. Its
 * measurements share their keys and units with the Growth button's, so a
 * spreadsheet gets one Weight column, not two.
 */
export const SYSTEM_TYPES = {
  [MILESTONE_TYPE]: {
    id: MILESTONE_TYPE, label: 'Milestone', emoji: '🌟', tone: 'lemon', system: true, mode: 'form',
    fields: [{ key: 'title', label: 'Title', type: 'text' }], presets: [],
  },
  [TASK_TYPE]: {
    id: TASK_TYPE, label: 'Done', emoji: '✅', tone: 'mint', system: true, mode: 'form',
    fields: [{ key: 'title', label: 'Title', type: 'text' }], presets: [],
  },
  [VISIT_TYPE]: {
    id: VISIT_TYPE, label: 'Doctor visit', emoji: '🩺', tone: 'sky', system: true, mode: 'form',
    fields: [
      { key: 'title', label: 'Title', type: 'text' },
      { key: 'doctor', label: 'Doctor', type: 'text' },
      { key: 'place', label: 'Clinic', type: 'text' },
      { key: 'reason', label: 'Reason', type: 'text' },
      { key: 'vaccines', label: 'Vaccinations', type: 'text' },
      { key: 'tests', label: 'Tests and checks', type: 'text' },
      { key: 'weight', label: 'Weight', type: 'number', unit: 'kg' },
      { key: 'length', label: 'Length', type: 'number', unit: 'cm' },
      { key: 'head', label: 'Head circumference', type: 'number', unit: 'cm' },
      { key: 'summary', label: 'What the doctor said', type: 'text' },
      { key: 'next', label: 'Next visit', type: 'text' },
    ],
    presets: [],
  },
};

export const isSystemType = (id) => Object.prototype.hasOwnProperty.call(SYSTEM_TYPES, id);

/** The entries that are a baby's care log, with the app's own kinds left out. */
export const careEvents = (events) => (events || []).filter((e) => !isSystemType(e.typeId));

export function typeOf(config, id) {
  return byId(config.eventTypes, id) || SYSTEM_TYPES[id]
    || { id, label: id, emoji: '❓', tone: 'pink', fields: [], presets: [] };
}

/** The icon for one entry: its own where it carries one, its type's otherwise. */
export function iconOf(event, type) {
  return (type?.system && event?.data?.emoji) || type?.emoji || '❓';
}

export function userOf(config, id) {
  return byId(config.users, id) || { id, name: 'Someone', emoji: '🧑', tone: 'mint' };
}

export function babyOf(config, id) {
  return byId(config.babies, id) || null;
}

export function activeTypes(config) {
  return (config.eventTypes || [])
    .filter((t) => !t.archived)
    .sort((a, b) => (a.order ?? 999) - (b.order ?? 999));
}

/**
 * Which metrics Setup is currently tracking.
 *
 * The Track hero, the Statistics tiles and the charts all read this, so a
 * button switched off in Setup -> Tracked metrics disappears from every one of
 * them at once rather than leaving an empty "Sleep --" tile behind.
 */
export function trackedMetrics(config) {
  const active = new Set(activeTypes(config).map((t) => t.id));
  const milk = [...milkTypeIds(config)].filter((id) => active.has(id));
  return {
    milk: new Set(milk),
    feeds: milk.length > 0,
    diapers: active.has('diaper'),
    sleep: active.has('sleep'),
    pump: active.has('pump'),
  };
}

/** Look up a colour field option (poop colours carry an alert note). */
export function colorOption(field, value) {
  const opts = field?.options || [];
  return opts.find((o) => (typeof o === 'string' ? o : o.name) === value) || null;
}

/**
 * Human sentence for one logged event's data, e.g. "60 cc · Formula" or
 * "Wet + poop · [swatch] Mustard". Returns HTML (values are escaped).
 */
export function summarize(event, type, cfg = null) {
  const data = event.data || {};
  // A new word is a milestone whose title is the word itself, and reads better
  // said than listed.
  if (event.typeId === MILESTONE_TYPE && data.key === 'word') {
    return [
      `new word “${esc(data.title || '')}”`,
      event.note ? `<span class="muted">${esc(event.note)}</span>` : '',
    ].filter(Boolean).join(' · ');
  }
  // A visit is said in a line - who, what was given, what was checked - not
  // listed field by field with a page of the doctor's notes on the end.
  if (event.typeId === VISIT_TYPE) {
    return [
      esc(visitLine(event)),
      event.note ? `<span class="muted">${esc(event.note)}</span>` : '',
    ].filter(Boolean).join(' · ');
  }
  const parts = [];
  const diaperBits = [];
  const fields = type.fields || [];
  // A field that is another's smaller unit is printed with it, not after it:
  // "7 lb 4.9 oz", never "7 lb · 4.9 oz".
  const minors = new Set(
    fields.filter((f) => f.minor?.key && Number(f.minor.per) > 0).map((f) => f.minor.key),
  );

  for (const field of fields) {
    if (minors.has(field.key)) continue;
    const v = data[field.key];
    const minorValue = field.minor?.key ? data[field.minor.key] : undefined;
    // The whole may be absent while the part is not - 0 lb 12 oz.
    const empty = (x) => x === undefined || x === null || x === '' || x === false;
    if (empty(v) && empty(minorValue)) continue;

    if (field.type === 'number' && field.minor?.key && Number(field.minor.per) > 0) {
      const whole = (Number(v) || 0) + (Number(minorValue) || 0) / Number(field.minor.per);
      const unit = field.minor.unit
        || fields.find((f) => f.key === field.minor.key)?.unit
        || '';
      parts.push(esc(fmtCompound(whole, field.unit || '', unit, Number(field.minor.per))));
      continue;
    }
    if (empty(v)) continue;

    if (field.type === 'toggle') {
      diaperBits.push(field.label.replace(/\s*\(.*\)$/, ''));
      continue;
    }
    if (field.type === 'color') {
      const opt = colorOption(field, v);
      const hex = opt && typeof opt === 'object' ? opt.hex : '#ccc';
      parts.push(`<span class="swatch" style="background:${esc(hex)}"></span>${esc(v)}`);
      continue;
    }
    // A field with an `abbr` says which number it is. Without one, a nursing
    // entry reads "Both · 19m · 8m · 11m" and nothing on the row says that the
    // last two are the halves of the first.
    const abbr = field.abbr ? `${esc(field.abbr)} ` : '';
    if (field.type === 'duration') {
      parts.push(`${abbr}${esc(fmtMinutes(v))}`);
      continue;
    }
    if (field.type === 'number') {
      parts.push(`${abbr}${esc(fmtQty(v, field.unit, unitSystem(cfg), 2))}`);
      continue;
    }
    parts.push(esc(v));
  }

  if (diaperBits.length) parts.unshift(esc(diaperBits.join(' + ')));
  if (event.note) parts.push(`<span class="muted">${esc(event.note)}</span>`);
  return parts.join(' · ');
}

/** Any alert text attached to the chosen colour (e.g. "call your doctor"). */
export function alertFor(event, type) {
  for (const field of type.fields || []) {
    if (field.type !== 'color') continue;
    const opt = colorOption(field, (event.data || {})[field.key]);
    if (opt && typeof opt === 'object' && opt.alert) return opt.alert;
  }
  return null;
}

/* ------------------------------------------------------------ field inputs */

const QUICK_MINUTES = [5, 10, 15, 20, 30, 45];

function optionName(o) {
  return typeof o === 'string' ? o : o.name;
}

/**
 * Some fields draw their choices from the config rather than from a fixed list -
 * `optionsFrom: 'milks'` follows whatever profiles exist in Setup -> Nutrition,
 * so adding a formula there adds it to the bottle picker with no migration.
 */
export function resolveOptions(field, cfg, current = null, currentId = null) {
  if (field.options && current && !field.optionsFrom) {
    // A value typed through "Other", or one from a list since edited, stays on
    // screen as its own chip - otherwise opening an old entry silently drops
    // what it said.
    const names = field.options.map((o) => (typeof o === 'string' ? o : o?.name));
    if (!names.includes(current)) return [...field.options, current];
  }
  if (field.optionsFrom === 'milks') {
    // A profile switched off in Setup stops being offered, but an entry that
    // already names it keeps its choice on screen - otherwise editing an old
    // bottle would silently drop what was in it.
    // The id rides along so the chip can record it beside the name; see the
    // twin input in fieldHTML.
    return (cfg?.nutrition?.milks || [])
      .filter((m) => milkEnabled(m) || m.name === current || m.id === current || m.id === currentId)
      .map((m) => ({ name: m.name, emoji: m.emoji, id: m.id }));
  }
  return field.options || [];
}

/** Render one editable field. Values are collected back by collectFields(). */
export function fieldHTML(field, value, cfg = null, data = null) {
  const key = esc(field.key);
  const lab = esc(field.label || field.key);
  const showIf = field.showIf ? ` data-showif="${esc(field.showIf)}"` : '';
  let body = '';

  switch (field.type) {
    case 'toggle':
      return `<div class="wrapfield"${showIf}>
        <label class="switch">
          <input type="checkbox" data-field="${key}" data-kind="toggle" ${value ? 'checked' : ''}>
          <span class="track"></span>
          <span class="txt"><b>${lab}</b></span>
        </label>
      </div>`;

    case 'select': {
      /*
       * The milk picker records the profile's id beside its name, in a hidden
       * twin field (`milk` -> `milkId`). The name is what the log shows and
       * what older entries have; the id is what survives the profile being
       * renamed or deleted, which used to quietly recount every past feed as
       * some other milk. An entry that predates the id gets it filled in from
       * its name here, so editing one pins it to the profile it counts as now.
       */
      const milkPicker = field.optionsFrom === 'milks';
      const twinKey = `${field.key}Id`;
      const curId = milkPicker
        ? (data?.[twinKey] || findMilk(cfg, { name: value ?? null })?.id || '')
        : '';
      const opts = resolveOptions(field, cfg, value ?? null, curId || null);
      const cur = value ?? '';
      const isOn = (o) => {
        if (milkPicker && curId && typeof o === 'object' && o.id) return o.id === curId;
        return optionName(o) === cur;
      };
      body = `<input type="hidden" data-field="${key}" data-kind="text" value="${esc(cur)}">
        ${milkPicker ? `<input type="hidden" data-field="${esc(twinKey)}" data-kind="text"
          data-twin-of="${key}" value="${esc(curId)}">` : ''}
        <div class="preset-row" data-choices="${key}">
          ${opts.map((o) => {
            const name = optionName(o);
            const on = isOn(o);
            const lead = typeof o === 'object' && o.emoji ? `${esc(o.emoji)} ` : '';
            const id = typeof o === 'object' && o.id ? ` data-id="${esc(o.id)}"` : '';
            return `<button type="button" class="btn sm" data-choose="${key}" data-value="${esc(name)}"${id}
              aria-pressed="${on}" style="${on ? 'border-color:var(--pink);background:color-mix(in srgb,var(--pink) 22%,var(--surface-2))' : ''}">${lead}${esc(name)}</button>`;
          }).join('')}
          ${field.allowOther ? `<button type="button" class="btn sm" data-other="${key}">✏️ Other…</button>` : ''}
          ${cur ? `<button type="button" class="btn sm" data-choose="${key}" data-value="">Clear</button>` : ''}
        </div>
        ${field.allowOther ? `<input type="text" class="hidden" data-otherbox="${key}"
          placeholder="Type it instead" value="">` : ''}`;
      break;
    }

    case 'color': {
      const opts = resolveOptions(field, cfg);
      const cur = value ?? '';
      body = `<input type="hidden" data-field="${key}" data-kind="text" value="${esc(cur)}">
        <div class="swatch-grid" data-choices="${key}">
          ${opts.map((o) => {
            const name = optionName(o);
            const hex = typeof o === 'object' ? o.hex : '#ddd';
            return `<button type="button" class="swatch-opt" data-choose="${key}" data-value="${esc(name)}"
              aria-pressed="${name === cur}" title="${esc(name)}" style="background:${esc(hex)}"></button>`;
          }).join('')}
        </div>
        <div class="small muted" data-colorname="${key}" style="margin-top:6px">${esc(cur)}</div>`;
      break;
    }

    case 'duration':
      body = `<div class="row">
          <input type="number" data-field="${key}" data-kind="number" inputmode="numeric"
                 min="0" step="1" value="${esc(value ?? '')}" placeholder="minutes">
          <span class="muted small">min</span>
        </div>
        <div class="preset-row" style="margin-top:8px">
          ${QUICK_MINUTES.map((m) => `<button type="button" class="btn sm" data-setnum="${key}" data-value="${m}">${m}m</button>`).join('')}
        </div>`;
      break;

    case 'number': {
      const sys = unitSystem(cfg);
      /*
       * A weight read in pounds and ounces is typed that way too: two boxes,
       * because nobody standing at the scales converts 7 lb 12 oz to 7.75 in
       * their head. What is stored is still the one number in kilograms, and
       * the untouched-value guard below covers both boxes together.
       *
       * A field that names a smaller unit of its own (`minor`) has already
       * said how it is split, and is left to do it its way.
       */
      if (isCompound(field.unit, sys) && !field.minor) {
        const has = !(value === undefined || value === null || value === '');
        const parts = has ? splitPounds(toDisplay(value, field.unit, sys)) : { lb: '', oz: '' };
        body = `<div class="row compound">
          <input type="number" data-field="${key}" data-kind="number" data-compound="lboz" inputmode="numeric"
                 data-unit="${esc(field.unit || '')}" data-shown="${parts.lb}"
                 data-canonical="${esc(value ?? '')}"
                 min="0" step="1" value="${parts.lb}" placeholder="0" aria-label="${lab}, pounds">
          <span class="muted small">lb</span>
          <input type="number" data-minor-of="${key}" inputmode="decimal" data-shown="${parts.oz}"
                 min="0" max="15.9" step="0.1" value="${parts.oz}" placeholder="0" aria-label="${lab}, ounces">
          <span class="muted small">oz</span>
        </div>`;
        break;
      }
      const step = stepFor(field.unit, sys, field.step);
      const dp = decimalsFor(field.unit, sys, 2);
      const shown = value === undefined || value === null || value === ''
        ? ''
        : Number(toDisplay(value, field.unit, sys).toFixed(dp));
      const bound = (v) => (v === undefined ? undefined : Number(toDisplay(v, field.unit, sys).toFixed(dp)));
      /*
       * `data-canonical` is what stops a round trip drifting. 30 cc shows as
       * 1 fl oz; converting that back gives 29.57, so merely opening an entry
       * and saving it would shave a little off every convertible number every
       * time. collectFields compares what is in the box against what was put
       * there, and when they match it returns the stored value untouched.
       */
      body = `<div class="row">
          <button type="button" class="btn sm" data-bump="${key}" data-value="-${step}">−</button>
          <input type="number" data-field="${key}" data-kind="number" inputmode="decimal"
                 data-unit="${esc(field.unit || '')}" data-shown="${shown}"
                 data-canonical="${esc(value ?? '')}"
                 ${field.min !== undefined ? `min="${bound(field.min)}"` : ''}
                 ${field.max !== undefined ? `max="${bound(field.max)}"` : ''}
                 step="${step}" value="${shown}">
          <button type="button" class="btn sm" data-bump="${key}" data-value="${step}">+</button>
          ${field.unit ? `<span class="muted small">${esc(displayUnit(field.unit, sys))}</span>` : ''}
        </div>`;
      break;
    }

    default:
      body = `<input type="text" data-field="${key}" data-kind="text" value="${esc(value ?? '')}" placeholder="${lab}">`;
  }

  return `<label class="field"${showIf}><span class="lab">${lab}</span>${body}</label>`;
}

export function fieldsHTML(type, data = {}, cfg = null) {
  return (type.fields || []).map((f) => fieldHTML(f, data[f.key], cfg, data)).join('');
}

/**
 * Read every [data-field] back into a plain object, in the units it is stored
 * in.
 *
 * A number in a convertible unit was rendered converted, so it converts back -
 * unless it is untouched, in which case the value that was stored is returned
 * exactly. That guard is not a nicety: without it, opening an entry in US units
 * and pressing Save would store 29.57 where 30 had been, and again on the next
 * edit, and again.
 *
 * A field that applyShowIf() has hidden is skipped. Its box still holds
 * whatever it held - untick Poop on a Mustard diaper and the colour is still
 * Mustard underneath - and saving it would make History read "Wet · Mustard"
 * and keep the colour's alert pill showing for a wet nappy.
 */
export function collectFields(root, cfg = null) {
  const sys = unitSystem(cfg);
  const out = {};
  root.querySelectorAll('[data-field]').forEach((el) => {
    if (hiddenByShowIf(el)) return;
    const key = el.dataset.field;
    if (el.dataset.kind === 'toggle') {
      if (el.checked) out[key] = true;
    } else if (el.dataset.kind === 'number' && el.dataset.compound === 'lboz') {
      // Pounds in this box, ounces in its neighbour, one weight between them.
      const minor = root.querySelector(`[data-minor-of="${CSS.escape(key)}"]`);
      const oz = minor ? minor.value : '';
      if (el.value === '' && oz === '') return;
      const unit = el.dataset.unit || '';
      const untouched = el.value === el.dataset.shown && (!minor || oz === minor.dataset.shown);
      if (untouched && el.dataset.canonical !== '') {
        out[key] = Number(el.dataset.canonical);
      } else {
        out[key] = roundCanonical(fromDisplay(joinPounds(el.value, oz), unit, sys), unit, sys);
      }
    } else if (el.dataset.kind === 'number') {
      if (el.value === '') return;
      const unit = el.dataset.unit || '';
      const untouched = el.dataset.shown !== undefined && el.value === el.dataset.shown;
      if (untouched && el.dataset.canonical !== '') {
        out[key] = Number(el.dataset.canonical);
      } else {
        out[key] = roundCanonical(fromDisplay(el.value, unit, sys), unit, sys);
      }
    } else if (el.value !== '') {
      out[key] = el.value;
    }
  });
  return out;
}

/**
 * An entry's data after an edit: what it held before, with every field the
 * form rendered replaced by what the form now says.
 *
 * An entry carries more than its button's fields - every breastfeed stores
 * `firstSide`, which the next-side hint reads - and an entry whose button has
 * since been deleted renders no fields at all. Saving collectFields() alone
 * dropped all of that. So only a key the form actually showed can change or
 * disappear: cleared, or hidden by show-if (collectFields leaves those out,
 * and the old value must not survive underneath).
 */
export function mergeFields(previous, root, cfg = null) {
  const out = { ...(previous || {}) };
  root.querySelectorAll('[data-field]').forEach((el) => { delete out[el.dataset.field]; });
  return { ...out, ...collectFields(root, cfg) };
}

/** True when `el` sits inside a field applyShowIf() has hidden. */
function hiddenByShowIf(el) {
  return el.closest('[data-showif].hidden') !== null;
}

/**
 * Hide fields whose `showIf` dependency is currently falsy.
 *
 * Only the toggles are read. A `showIf` names a yes/no field by construction,
 * and running the whole of collectFields here would need the config to know
 * which system the number boxes were rendered in - which this has no way to be
 * handed, and would only ever use to compute values it then throws away.
 */
export function applyShowIf(root) {
  const ticked = new Set();
  root.querySelectorAll('[data-kind="toggle"]').forEach((el) => {
    if (el.checked) ticked.add(el.dataset.field);
  });
  root.querySelectorAll('[data-showif]').forEach((el) => {
    el.classList.toggle('hidden', !ticked.has(el.dataset.showif));
  });
}

/**
 * Wire the button-driven inputs (choice chips, steppers, quick minutes) inside
 * a container. Returns nothing; listeners live for the container's lifetime.
 */
export function wireFieldControls(root, onChange = () => {}) {
  root.addEventListener('click', (ev) => {
    const choose = ev.target.closest('[data-choose]');
    if (choose) {
      const key = choose.dataset.choose;
      const input = root.querySelector(`[data-field="${CSS.escape(key)}"]`);
      if (input) input.value = choose.dataset.value;
      // The milk picker's id travels with its name; "Clear" has no id and
      // empties both.
      const twin = root.querySelector(`[data-twin-of="${CSS.escape(key)}"]`);
      if (twin) twin.value = choose.dataset.id || '';
      root.querySelectorAll(`[data-choose="${CSS.escape(key)}"]`).forEach((b) => {
        const on = b.dataset.value === choose.dataset.value && b.dataset.value !== '';
        b.setAttribute('aria-pressed', String(on));
        if (b.classList.contains('btn')) {
          b.style.borderColor = on ? 'var(--pink)' : '';
          b.style.background = on ? 'color-mix(in srgb,var(--pink) 22%,var(--surface-2))' : '';
        }
      });
      const nameEl = root.querySelector(`[data-colorname="${CSS.escape(key)}"]`);
      if (nameEl) nameEl.textContent = choose.dataset.value;
      applyShowIf(root);
      onChange();
      return;
    }

    // "Other" reveals a text box that writes straight into the field, so a
    // curated list never becomes a cage.
    const other = ev.target.closest('[data-other]');
    if (other) {
      const key = other.dataset.other;
      const box = root.querySelector(`[data-otherbox="${CSS.escape(key)}"]`);
      if (box) {
        box.classList.remove('hidden');
        box.focus();
        box.oninput = () => {
          const input = root.querySelector(`[data-field="${CSS.escape(key)}"]`);
          if (input) input.value = box.value;
          // Typed text names no profile, so it must not keep a chip's id.
          const twin = root.querySelector(`[data-twin-of="${CSS.escape(key)}"]`);
          if (twin) twin.value = '';
          onChange();
        };
      }
      return;
    }

    const bump = ev.target.closest('[data-bump]');
    if (bump) {
      const input = root.querySelector(`[data-field="${CSS.escape(bump.dataset.bump)}"]`);
      if (input) {
        const step = Number(bump.dataset.value);
        const next = (Number(input.value) || 0) + step;
        // Rounded to the step's own precision. Binary floating point turns
        // 0.1 + 0.2 into 0.30000000000000004, and a stepper that writes that
        // into the box looks broken however right the stored value is.
        const dp = (String(Math.abs(step)).split('.')[1] || '').length;
        const floor = input.min === '' ? 0 : Number(input.min);
        input.value = String(Math.max(floor, Number(next.toFixed(dp))));
      }
      onChange();
      return;
    }

    const setnum = ev.target.closest('[data-setnum]');
    if (setnum) {
      const input = root.querySelector(`[data-field="${CSS.escape(setnum.dataset.setnum)}"]`);
      if (input) input.value = setnum.dataset.value;
      onChange();
    }
  });

  root.addEventListener('change', () => { applyShowIf(root); onChange(); });
  applyShowIf(root);
}
