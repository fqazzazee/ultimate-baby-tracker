/**
 * Doctor visits on screen: the form one is written down on, and the Health
 * page of the Diary that reads them back.
 *
 * See visits.js for what a visit is and where it is stored. Two things about
 * this half are worth saying once:
 *
 * THE FORM IS SHORT UNTIL YOU OPEN IT. Kind, day and doctor are on top, and
 * that alone is a complete entry. Vaccinations, tests, measurements, what the
 * doctor said and the next appointment are each folded under a heading that
 * says how many are ticked - a sick visit should not scroll past eighteen
 * vaccines to reach Save, and a vaccination day should not hunt for them.
 *
 * NOTHING IS KEPT TWICE WITHOUT SAYING SO. A weight taken at a check-up is
 * also written as a Growth entry, because that is what the growth curve
 * draws; the visit keeps its own copy so the record of that day reads whole.
 * The next appointment is an ordinary schedule on the calendar (visitTask),
 * ticked off - like any schedule tied to a button - on the day a visit is
 * recorded, so there is no second list of appointments to fall out of step.
 *
 * WHAT THIS PAGE DOES NOT DO. It never says a vaccine is due, late or missing,
 * and it gives no advice about a result. It is a record of what you were told
 * and what was done, in your words and the clinic's.
 */

import {
  state, config, currentBaby, currentUser, openSheet, closeSheet, toast, feedback,
  refresh, settings, whenUnlocked, saveConfig,
} from './core.js';
import { api, saveFile } from './api.js';
import * as sound from './sound.js';
import { esc, uid, fmtTime } from './util.js';
import {
  toneStyle, fieldsHTML, collectFields, wireFieldControls,
} from './ui.js';
import { fmtQty, unitSystem } from './units.js';
import {
  dayKeyOf, addDaysKey, parseDay, indexCompletions,
} from './schedule.js';
import { ageText } from './milestones.js';
import {
  VISIT_TYPE, VISIT_KINDS, VACCINES, TESTS, kindOfVisit, isVisit, isVisitTask, cleanNames,
  visitInstant, vaccineRecord, testRecord, namesSeen, visitTask, appointments,
} from './visits.js';

const MEASURES = ['weight', 'length', 'head'];

/** This baby's visits, from the Diary's slice. Newest first. */
const visitsInHand = () => (state.diary.visits || [])
  .filter((e) => isVisit(e) && (!state.babyId || e.babyId === state.babyId))
  .slice().sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));

const longDate = (iso) => new Date(iso).toLocaleDateString([], {
  weekday: 'short', day: 'numeric', month: 'short', year: 'numeric',
});
const shortDate = (iso) => new Date(iso).toLocaleDateString([], {
  day: 'numeric', month: 'short', year: 'numeric',
});

const dayWords = (key) => {
  const today = dayKeyOf();
  if (key === today) return 'Today';
  if (key === addDaysKey(today, 1)) return 'Tomorrow';
  if (key === addDaysKey(today, -1)) return 'Yesterday';
  return parseDay(key).toLocaleDateString([], {
    weekday: 'short', day: 'numeric', month: 'short', year: key.slice(0, 4) === today.slice(0, 4) ? undefined : 'numeric',
  });
};

const clockOf = (key, time) => {
  if (!/^\d{1,2}:\d{2}$/.test(String(time || ''))) return '';
  const d = parseDay(key) || new Date();
  const [h, m] = time.split(':').map(Number);
  d.setHours(h, m, 0, 0);
  return fmtTime(d.toISOString());
};

const ordinal = (n) => {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return `${n}${s[(v - 20) % 10] || s[v] || s[0]}`;
};

/** The Growth button's three fields, when this config still has them. */
function measureFields(cfg) {
  const growth = (cfg.eventTypes || []).find((t) => t.id === 'growth' && !t.archived);
  return {
    growth,
    fields: (growth?.fields || []).filter((f) => MEASURES.includes(f.key) && f.type === 'number'),
  };
}

/** "6.4 kg · 62 cm · head 41 cm", in whichever units are in force. */
function measuresText(data, cfg) {
  const { fields } = measureFields(cfg);
  const units = Object.fromEntries(fields.map((f) => [f.key, f.unit]));
  const sys = unitSystem(cfg);
  const one = (key, fallback, label = '') => {
    const v = data?.[key];
    if (v === undefined || v === null || v === '' || !Number.isFinite(Number(v))) return '';
    return `${label}${fmtQty(Number(v), units[key] || fallback, sys, 2)}`;
  };
  return [one('weight', 'kg'), one('length', 'cm'), one('head', 'cm', 'head ')].filter(Boolean).join(' · ');
}

const appointmentTitle = (task) => task.title || 'Doctor visit';

/* ------------------------------------------------------------ health page */

function appointmentRow({ task, key }, { passed = false } = {}) {
  const when = [dayWords(key), clockOf(key, task.time)].filter(Boolean).join(' · ');
  const today = dayKeyOf();
  return `
    <div class="list-item task ${passed ? 'missed' : 'ahead'}" style="${toneStyle('sky')}">
      <button class="task-ico" data-act="edit-task" data-id="${esc(task.id)}" title="Edit this appointment"
        aria-label="Edit ${esc(appointmentTitle(task))}">🩺</button>
      <div class="grow">
        <b>${esc(appointmentTitle(task))}</b>
        <div class="small muted">${esc(when)}${task.note ? ` · ${esc(task.note)}` : ''}</div>
      </div>
      ${key <= today
        ? `<button class="btn sm primary" data-act="add-visit" data-task="${esc(task.id)}" data-day="${esc(key)}">🩺 Record</button>`
        : `<button class="btn sm" data-act="edit-task" data-id="${esc(task.id)}">Edit</button>`}
    </div>`;
}

function recordRows(rows, baby, { icon, unit, describe = () => '' }) {
  return rows.map((row) => `
    <div class="list-item">
      <div style="font-size:1.4rem">${icon}</div>
      <div class="grow">
        <b>${esc(row.name)}</b>${describe(row.name) ? ` <span class="small muted">${esc(describe(row.name))}</span>` : ''}
        <div class="small muted">${row.doses.map((d, i) => `${row.doses.length > 1 ? `${ordinal(i + 1)} · ` : ''}${
          esc(shortDate(d.at))}${baby.birthDate ? ` (${esc(ageText(baby.birthDate, new Date(d.at)))})` : ''}`).join('<br>')}</div>
      </div>
      ${unit && row.doses.length > 1 ? `<span class="pill">${row.doses.length} ${unit}</span>` : ''}
    </div>`).join('');
}

function visitRow(e, baby, cfg) {
  const d = e.data || {};
  const kind = kindOfVisit(d.kind);
  const vaccines = cleanNames(d.vaccines);
  const tests = cleanNames(d.tests);
  const measured = measuresText(d, cfg);
  const age = baby.birthDate ? ageText(baby.birthDate, new Date(e.at)) : '';
  return `
    <div class="moment visit" data-act="edit-event" data-id="${esc(e.id)}" role="button" tabindex="0"
      style="${toneStyle('sky')}">
      <div class="ico">${esc(d.emoji || kind.emoji)}</div>
      <div class="body">
        <div class="title">${esc(d.title || kind.label)}${d.doctor ? ` <span class="muted" style="font-weight:600">· ${esc(d.doctor)}</span>` : ''}</div>
        <div class="meta">${esc(longDate(e.at))}${age ? ` · ${esc(age)}` : ''}${d.place ? ` · ${esc(d.place)}` : ''}</div>
        ${d.reason ? `<div class="note">${esc(d.reason)}</div>` : ''}
        ${vaccines.length || tests.length ? `<div class="pill-row">
          ${vaccines.map((v) => `<span class="pill">💉 ${esc(v)}</span>`).join('')}
          ${tests.map((t) => `<span class="pill">🔬 ${esc(t)}</span>`).join('')}
        </div>` : ''}
        ${measured ? `<div class="small" style="margin-top:4px">📏 ${esc(measured)}</div>` : ''}
        ${d.summary ? `<div class="note clamp">${esc(d.summary)}</div>` : ''}
        ${e.note ? `<div class="note clamp"><span class="muted">Your notes:</span> ${esc(e.note)}</div>` : ''}
        ${d.next ? `<div class="small muted" style="margin-top:4px">Next visit planned for ${esc(shortDate(parseDay(d.next) || d.next))}</div>` : ''}
      </div>
    </div>`;
}

/** The Health view of the Diary. */
export function healthHTML(baby) {
  const cfg = config();
  const visits = visitsInHand();
  const today = dayKeyOf();
  const { ahead, unrecorded } = appointments(cfg.tasks, {
    babyId: baby.id, todayKey: today, index: indexCompletions(visits),
  });
  const vaccines = vaccineRecord(visits, baby.id);
  const tests = testRecord(visits, baby.id);
  const covers = (name) => VACCINES.find((v) => v.name.toLowerCase() === name.toLowerCase())?.covers || '';

  const top = `
    <div class="row" style="gap:8px;margin-bottom:12px">
      <button class="btn primary" style="flex:1" data-act="add-visit">🩺 Record a visit</button>
      <button class="btn" style="flex:1" data-act="plan-visit">🗓️ Plan a visit</button>
    </div>`;

  const planned = ahead.length || unrecorded.length ? `
    <div class="section-title">Appointments</div>
    ${unrecorded.map((it) => appointmentRow(it, { passed: true })).join('')}
    ${ahead.map((it) => appointmentRow(it)).join('')}` : '';

  if (!visits.length) {
    return `
      ${top}
      ${planned}
      <div class="empty"><span class="big">🩺</span>
        No visits written down yet.<br>
        After a check-up, record who you saw, which vaccinations were given,
        what was checked and what the doctor said — and when to come back.
      </div>`;
  }

  return `
    ${top}
    ${planned}

    <div class="section-title">Vaccinations given</div>
    ${vaccines.length ? recordRows(vaccines, baby, { icon: '💉', unit: 'doses', describe: covers })
      : '<p class="small muted" style="margin:0 4px 10px">None recorded yet. Tick them on the visit they were given at.</p>'}
    <p class="small muted" style="margin:6px 4px 0">
      A record of what was given, as you wrote it down — not a schedule. Which
      vaccines are due, and when, is for your doctor and your country's
      programme to say.
    </p>

    ${tests.length ? `
      <details class="fold" style="margin-top:14px">
        <summary>Tests and checks <span class="small muted">· ${tests.length}</span></summary>
        ${recordRows(tests, baby, { icon: '🔬', unit: 'times' })}
      </details>` : ''}

    <div class="section-title">Visits</div>
    <div class="timeline">${visits.map((e) => visitRow(e, baby, cfg)).join('')}</div>

    <div class="btn-stack" style="margin-top:16px">
      <button class="btn wide stacked" data-act="visit-print">🖨️ Printable health record<span class="small muted">Vaccinations, tests and every visit on one page — for a new doctor, daycare or travel</span></button>
      <button class="btn wide stacked" data-act="visit-export">⬇️ Export the visits<span class="small muted">A spreadsheet, one row per visit</span></button>
    </div>`;
}

/** The slim card on the Track screen: the next appointment, and the way in. */
export function visitCard() {
  const cfg = config();
  const baby = currentBaby();
  if (!baby || settings().visitCard === false) return '';
  const today = dayKeyOf();
  const mine = (state.data?.events || []).filter((e) => isVisit(e) && e.babyId === baby.id);
  // Without the whole record in hand nothing here says an appointment was
  // missed - only what is still ahead, which the schedule alone can answer.
  const { ahead } = appointments(cfg.tasks, {
    babyId: baby.id, todayKey: today, index: indexCompletions(mine),
  });
  const next = ahead[0];
  const last = mine[0];
  const line = next
    ? `next: ${esc(dayWords(next.key).toLowerCase())}${clockOf(next.key, next.task.time) ? ` · ${esc(clockOf(next.key, next.task.time))}` : ''}${next.task.title ? ` · ${esc(next.task.title)}` : ''}`
    : last
      ? `${esc(dayWords(dayKeyOf(new Date(last.at))).toLowerCase())} · ${esc(last.data?.title || 'recorded')}`
      : 'vaccinations, tests, what the doctor said';
  return `
    <div class="type-card" style="${toneStyle('sky')}">
      <div class="type-head">
        <div class="emoji">🩺</div>
        <div class="grow" style="flex:1;min-width:0">
          <div class="label">Doctor visit</div>
          <div class="since">${line}</div>
        </div>
      </div>
      <div class="preset-row">
        <button class="tap" data-act="add-visit"${next && next.key === today ? ` data-task="${esc(next.task.id)}" data-day="${esc(today)}"` : ''}>
          <span class="ico">🩺</span>Record</button>
        <button class="tap" data-act="plan-visit"><span class="ico">🗓️</span>Plan</button>
        <button class="tap ghost" data-act="open-health" title="Health record" aria-label="Open the health record">⋯</button>
      </div>
    </div>`;
}

/* ------------------------------------------------------------------ sheet */

const chip = (attr, name, on, title = '') => `
  <button type="button" class="btn sm" ${attr}="${esc(name)}" aria-pressed="${on}"${
    title ? ` title="${esc(title)}"` : ''}>${esc(name)}</button>`;

/** A tickable list with a box for anything that is not on it. */
function pickList({ attr, names, picked, placeholder }) {
  const extra = picked.filter((p) => !names.some((n) => n.name.toLowerCase() === p.toLowerCase()));
  const has = (name) => picked.some((p) => p.toLowerCase() === name.toLowerCase());
  return `
    <div class="preset-row" data-list="${attr}">
      ${names.map((n) => chip(attr, n.name, has(n.name), n.covers)).join('')}
      ${extra.map((n) => chip(attr, n, true)).join('')}
    </div>
    <div class="row" style="gap:8px;margin-top:8px">
      <input type="text" data-add-to="${attr}" maxlength="80" placeholder="${esc(placeholder)}" style="flex:1;min-width:0">
      <button type="button" class="btn sm" data-add="${attr}">Add</button>
    </div>`;
}

/**
 * Record a visit, or change one.
 *
 * `task` is the appointment being answered, when the sheet was opened from
 * one: its day, time and name fill the form in, and if the visit turns out to
 * have happened on another day the appointment moves with it rather than
 * sitting on the calendar unanswered.
 */
export function openVisitSheet({ event = null, day = null, taskId = null } = {}) {
  const cfg = config();
  const baby = (event && cfg.babies.find((b) => b.id === event.babyId)) || currentBaby();
  if (!baby) return toast({ icon: '👶', text: 'Add a baby first', tone: 'peach' });

  const d = event?.data || {};
  const today = dayKeyOf();
  const task = taskId ? (cfg.tasks || []).find((t) => t.id === taskId && isVisitTask(t)) : null;
  // An appointment called "Vaccination" is one; anything else it was called is
  // what the visit was for.
  const taskKind = task ? VISIT_KINDS.find((k) => k.label.toLowerCase() === (task.title || '').trim().toLowerCase()) : null;
  const picked = {
    kind: d.kind || taskKind?.id || 'checkup',
    vaccines: cleanNames(d.vaccines),
    tests: cleanNames(d.tests),
  };
  const fromDay = parseDay(day) && day <= today ? day : today;
  const startDay = event ? dayKeyOf(new Date(event.at)) : fromDay;
  const startTime = event
    ? (d.timed ? new Date(event.at).toTimeString().slice(0, 5) : '')
    : (task?.time || '');
  const known = state.diary.visits || [];
  const doctors = namesSeen(known, 'doctor');
  const places = namesSeen(known, 'place');
  const { growth, fields } = measureFields(cfg);
  const measured = Object.fromEntries(MEASURES.filter((k) => d[k] !== undefined).map((k) => [k, d[k]]));
  const tomorrow = addDaysKey(today, 1);

  const count = (n, word) => (n ? ` <span class="small muted">· ${n} ${word}</span>` : '');
  const html = `
    <h3>🩺 ${event ? 'Edit visit' : 'Doctor visit'}</h3>

    <label class="field"><span class="lab">What kind</span>
      <div class="preset-row">
        ${VISIT_KINDS.map((k) => `
          <button type="button" class="btn sm" data-v-kind="${k.id}"
            aria-pressed="${k.id === picked.kind}">${esc(k.emoji)} ${esc(k.label)}</button>`).join('')}
      </div>
    </label>

    <div class="row" style="gap:10px;flex-wrap:wrap">
      <label class="field" style="flex:1 1 9rem"><span class="lab">When</span>
        <input type="date" data-v="date" value="${esc(startDay)}" max="${today}">
      </label>
      <label class="field" style="flex:1 1 7rem"><span class="lab">At (optional)</span>
        <input type="time" data-v="time" value="${esc(startTime)}">
      </label>
    </div>
    <span class="small muted" data-v-age style="display:block;margin:-4px 4px 10px"></span>

    <label class="field"><span class="lab">Doctor</span>
      <input type="text" data-v="doctor" maxlength="80" value="${esc(d.doctor || '')}" placeholder="Dr. Patel" autocomplete="off">
      ${doctors.length ? `<div class="preset-row" style="margin-top:8px">
        ${doctors.map((n) => `<button type="button" class="btn sm" data-v-fill="doctor" data-value="${esc(n)}">${esc(n)}</button>`).join('')}
      </div>` : ''}
    </label>

    <label class="field"><span class="lab">Clinic or hospital (optional)</span>
      <input type="text" data-v="place" maxlength="80" value="${esc(d.place || '')}" placeholder="Riverside Pediatrics" autocomplete="off">
      ${places.length ? `<div class="preset-row" style="margin-top:8px">
        ${places.map((n) => `<button type="button" class="btn sm" data-v-fill="place" data-value="${esc(n)}">${esc(n)}</button>`).join('')}
      </div>` : ''}
    </label>

    <label class="field"><span class="lab">What it was for (optional)</span>
      <input type="text" data-v="reason" maxlength="120" placeholder="Four-month check-up · fever and a rash"
        value="${esc(d.reason ?? (task && !taskKind ? task.title : ''))}">
    </label>

    <details class="fold" ${picked.vaccines.length || picked.kind === 'vaccination' ? 'open' : ''}>
      <summary>💉 Vaccinations given<span data-v-count="vaccines">${count(picked.vaccines.length, 'ticked')}</span></summary>
      ${pickList({ attr: 'data-v-vaccine', names: VACCINES, picked: picked.vaccines, placeholder: 'Another one, as the booklet names it' })}
      <span class="small muted" data-v-covers style="display:block;margin-top:8px"></span>
      <span class="small muted" style="display:block;margin-top:6px">Tick what was given today. The list is names, not a schedule — what is due is your doctor's call.</span>
    </details>

    <details class="fold" ${picked.tests.length ? 'open' : ''}>
      <summary>🔬 Tests and checks<span data-v-count="tests">${count(picked.tests.length, 'ticked')}</span></summary>
      ${pickList({ attr: 'data-v-test', names: TESTS.map((name) => ({ name })), picked: picked.tests, placeholder: 'Another test or check' })}
      <span class="small muted" style="display:block;margin-top:8px">Write results under “What the doctor said”.</span>
    </details>

    ${fields.length ? `
    <details class="fold" ${Object.keys(measured).length ? 'open' : ''}>
      <summary>📏 Measurements</summary>
      <div data-v-measures>${fieldsHTML({ fields }, measured, cfg)}</div>
      <span class="small muted" style="display:block">${event
        ? 'The visit’s own copy. The Growth entry written with it is updated to match.'
        : `Also saved as a <b>${esc(growth.label)}</b> entry, so the growth curve gets the point.`}</span>
    </details>` : ''}

    <details class="fold" ${d.summary || event?.note ? 'open' : ''}>
      <summary>📝 What the doctor said</summary>
      <label class="field"><span class="lab">From the doctor or the clinic</span>
        <textarea data-v="summary" rows="5" maxlength="8000"
          placeholder="Paste the after-visit summary from the clinic's portal, or type what you were told: results, advice, prescriptions…">${esc(d.summary || '')}</textarea>
      </label>
      <label class="field"><span class="lab">Your own notes</span>
        <textarea data-v="note" rows="2" maxlength="2000"
          placeholder="How it went, questions for next time…">${esc(event?.note || '')}</textarea>
      </label>
    </details>

    <details class="fold" ${d.next ? 'open' : ''}>
      <summary>🗓️ Next visit<span data-v-count="next">${d.next ? ` <span class="small muted">· ${esc(dayWords(d.next).toLowerCase())}</span>` : ''}</span></summary>
      <div class="row" style="gap:10px;flex-wrap:wrap">
        <label class="field" style="flex:1 1 9rem"><span class="lab">On</span>
          <input type="date" data-v="next" value="${esc(d.next || '')}" min="${tomorrow}">
        </label>
        <label class="field" style="flex:1 1 7rem"><span class="lab">At (optional)</span>
          <input type="time" data-v="nextTime" value="${esc(d.nextTime || '')}">
        </label>
      </div>
      <div class="preset-row" style="margin-bottom:8px">
        ${[[14, 'In 2 weeks'], [30, 'In a month'], [61, 'In 2 months'], [91, 'In 3 months'], [182, 'In 6 months']].map(([n, l]) => `
          <button type="button" class="btn sm" data-v-next="${n}">${l}</button>`).join('')}
        <button type="button" class="btn sm" data-v-next="0">None</button>
      </div>
      <label class="field"><span class="lab">What for (optional)</span>
        <input type="text" data-v="nextTitle" maxlength="60" value="${esc(d.nextTitle || '')}" placeholder="Six-month check-up">
      </label>
      <span class="small muted" style="display:block">Goes on the calendar, with a reminder the day before and on the day.</span>
    </details>

    <div class="sheet-actions">
      <button class="btn" data-close type="button">Cancel</button>
      <button class="btn primary" data-v-save type="button">${event ? 'Save' : 'Save the visit'}</button>
    </div>
    ${event ? '<button class="btn danger wide" data-v-delete type="button" style="margin-top:10px">Delete this visit</button>' : ''}`;

  openSheet(html, (sheet) => {
    const $v = (key) => sheet.querySelector(`[data-v="${key}"]`);
    const dateEl = $v('date');
    const ageEl = sheet.querySelector('[data-v-age]');
    const showAge = () => {
      ageEl.textContent = baby.birthDate && dateEl.value
        ? `${baby.name} was ${ageText(baby.birthDate, parseDay(dateEl.value))}.` : '';
    };
    showAge();
    dateEl.addEventListener('input', showAge);
    const measuresEl = sheet.querySelector('[data-v-measures]');
    if (measuresEl) wireFieldControls(measuresEl);

    const pressed = (attr) => [...sheet.querySelectorAll(`[${attr}][aria-pressed="true"]`)]
      .map((b) => b.getAttribute(attr));
    const recount = () => {
      picked.vaccines = pressed('data-v-vaccine');
      picked.tests = pressed('data-v-test');
      sheet.querySelector('[data-v-count="vaccines"]').innerHTML = count(picked.vaccines.length, 'ticked');
      sheet.querySelector('[data-v-count="tests"]').innerHTML = count(picked.tests.length, 'ticked');
      // Say what the ticked ones are for: "DTaP" is a word only a nurse reads easily.
      sheet.querySelector('[data-v-covers]').textContent = picked.vaccines
        .map((name) => {
          const covers = VACCINES.find((v) => v.name === name)?.covers;
          return covers ? `${name}: ${covers}` : '';
        }).filter(Boolean).join(' · ');
    };
    recount();

    const addTo = (attr) => {
      const box = sheet.querySelector(`[data-add-to="${attr}"]`);
      const [name] = cleanNames([box.value]);
      if (!name) return box.focus();
      const list = sheet.querySelector(`[data-list="${attr}"]`);
      const twin = [...list.querySelectorAll(`[${attr}]`)]
        .find((b) => b.getAttribute(attr).toLowerCase() === name.toLowerCase());
      if (twin) twin.setAttribute('aria-pressed', 'true');
      else list.insertAdjacentHTML('beforeend', chip(attr, name, true));
      box.value = '';
      recount();
    };
    sheet.querySelectorAll('[data-add-to]').forEach((box) => box.addEventListener('keydown', (ev) => {
      if (ev.key !== 'Enter') return;
      ev.preventDefault();
      addTo(box.dataset.addTo);
    }));

    sheet.addEventListener('click', (ev) => {
      const b = ev.target.closest('button');
      if (!b) return;
      if (b.dataset.vKind) {
        picked.kind = b.dataset.vKind;
        sheet.querySelectorAll('[data-v-kind]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
        if (picked.kind === 'vaccination') sheet.querySelector('[data-list="data-v-vaccine"]').closest('details').open = true;
      } else if (b.hasAttribute('data-v-vaccine') || b.hasAttribute('data-v-test')) {
        b.setAttribute('aria-pressed', String(b.getAttribute('aria-pressed') !== 'true'));
        recount();
      } else if (b.dataset.add) {
        addTo(b.dataset.add);
      } else if (b.dataset.vFill) {
        $v(b.dataset.vFill).value = b.dataset.value;
      } else if (b.dataset.vNext !== undefined) {
        const n = Number(b.dataset.vNext);
        $v('next').value = n ? addDaysKey(dateEl.value && parseDay(dateEl.value) ? dateEl.value : today, n) : '';
        // A date worked out from a past visit can land in the past too.
        if ($v('next').value && $v('next').value <= today) $v('next').value = addDaysKey(today, n);
      }
    });

    sheet.querySelector('[data-v-save]').addEventListener('click', () => {
      const dateNow = parseDay(dateEl.value) ? dateEl.value : today;
      if (dateNow > today) {
        return toast({ icon: '🗓️', text: 'That day has not come yet — use <b>Plan a visit</b> for an appointment', tone: 'peach', ms: 4000 });
      }
      // Anything typed into an "another one" box and not yet added still counts.
      ['data-v-vaccine', 'data-v-test'].forEach((attr) => {
        if (sheet.querySelector(`[data-add-to="${attr}"]`).value.trim()) addTo(attr);
      });
      const kind = kindOfVisit(picked.kind);
      const time = /^\d{2}:\d{2}$/.test($v('time').value) ? $v('time').value : '';
      const sameMoment = event && dateNow === startDay && time === startTime;
      const measuredNow = measuresEl ? collectFields(measuresEl, cfg) : measured;
      const next = parseDay($v('next').value) && $v('next').value > today ? $v('next').value : '';
      const nextTime = next && /^\d{2}:\d{2}$/.test($v('nextTime').value) ? $v('nextTime').value : '';
      const nextTitle = next ? $v('nextTitle').value.trim().slice(0, 60) : '';
      const doctor = $v('doctor').value.trim();

      // The calendar entry for the follow-up: the one this visit already made,
      // or one already sitting on that day, before a new one.
      const tasks = Array.isArray(cfg.tasks) ? cfg.tasks : [];
      const linked = d.nextTaskId && tasks.some((t) => t.id === d.nextTaskId) ? d.nextTaskId : null;
      const sameDay = next ? tasks.find((t) => isVisitTask(t) && t.start === next
        && (t.babyId === baby.id || t.babyId === 'all') && (t.repeat || 'none') === 'none') : null;
      const nextTaskId = next ? (linked || sameDay?.id || uid('task')) : null;

      const data = {
        ...d,
        title: kind.label,
        emoji: kind.emoji,
        kind: kind.id,
        doctor,
        place: $v('place').value.trim(),
        reason: $v('reason').value.trim(),
        vaccines: cleanNames(picked.vaccines),
        tests: cleanNames(picked.tests),
        summary: $v('summary').value.trim(),
        timed: !!time,
        next,
        nextTime,
        nextTitle,
        nextTaskId,
      };
      MEASURES.forEach((k) => { delete data[k]; });
      Object.assign(data, measuredNow);
      // Empty things are left out rather than stored as blanks.
      for (const k of Object.keys(data)) {
        const v = data[k];
        if (v === '' || v === null || v === undefined || v === false || (Array.isArray(v) && !v.length)) delete data[k];
      }

      const at = sameMoment ? event.at : visitInstant(dateNow, time);
      const payload = {
        babyId: baby.id,
        userId: event?.userId || state.userId,
        typeId: VISIT_TYPE,
        presetId: null,
        at,
        note: $v('note').value.trim(),
        data,
      };

      const save = async () => {
        try {
          const has = Object.keys(measuredNow).length > 0;
          if (growth && has && !event) {
            // The growth curve draws Growth entries, so the visit writes one.
            try {
              const made = await api.addEvent({
                babyId: baby.id, userId: payload.userId, typeId: growth.id, presetId: growth.presets?.[0]?.id || null,
                at, data: { ...measuredNow },
              });
              if (made?.event?.id) payload.data.growthId = made.event.id;
            } catch { /* the visit is still worth saving without it */ }
          } else if (growth && event && d.growthId
            && MEASURES.some((k) => measuredNow[k] !== measured[k])) {
            await syncGrowth(d.growthId, baby.id, growth.id, measuredNow);
          }

          if (event) await api.editEvent(event.id, payload);
          else await api.addEvent(payload);

          // One save for everything the calendar needs to hear about.
          const moved = task && (task.repeat || 'none') === 'none' && task.start !== dateNow ? task.id : null;
          const dropped = !next && linked ? linked : null;
          if (next || moved || dropped) {
            await saveConfig((c) => {
              let list = Array.isArray(c.tasks) ? c.tasks : [];
              if (dropped) list = list.filter((t) => t.id !== dropped);
              if (moved) list = list.map((t) => (t.id === moved ? { ...t, start: dateNow } : t));
              if (next) {
                const made = visitTask({
                  id: nextTaskId, babyId: baby.id, day: next, time: nextTime, title: nextTitle,
                  note: doctor ? `with ${doctor}` : '',
                });
                const i = list.findIndex((t) => t.id === nextTaskId);
                if (i >= 0) list[i] = { ...list[i], ...made }; else list.push(made);
              }
              c.tasks = list;
            });
          }

          closeSheet();
          if (event) sound.play('success'); else feedback({ mark: kind.emoji, soundName: 'success' });
          toast({
            icon: kind.emoji,
            text: `<b>${esc(kind.label)}</b> saved${next ? ` · next visit ${esc(dayWords(next).toLowerCase())} is on the calendar` : ''}`,
            tone: 'sky',
            ms: 3500,
          });
          await refresh();
        } catch (err) {
          sound.play('error');
          toast({ icon: '⚠️', text: esc(err.message), tone: 'peach' });
        }
      };
      // A new visit goes under the remembered profile, which may still be a
      // locked one; an edit keeps the name it was written under.
      if (event) return save();
      return whenUnlocked(currentUser().id, save);
    });

    sheet.querySelector('[data-v-delete]')?.addEventListener('click', async () => {
      if (settings().confirmDelete !== false
        && !confirm('Delete this visit? Any Growth entry and calendar appointment it made are kept.')) return;
      closeSheet();
      try {
        await api.deleteEvent(event.id);
        sound.play('undo');
        toast({ icon: '↩️', text: 'Visit deleted', tone: 'lavender', ms: 2500 });
        await refresh();
      } catch (err) {
        toast({ icon: '⚠️', text: esc(err.message), tone: 'peach' });
      }
    });
  });
}

/**
 * Bring the Growth entry a visit wrote into line with an edit to the visit.
 *
 * An edit replaces an entry's data whole, so the entry is read first and only
 * the three measurements are changed in it - a Growth button somebody has
 * added a field of their own to keeps that field. If the entry has since been
 * deleted there is nothing to update, and that is fine.
 */
async function syncGrowth(growthId, babyId, typeId, measuredNow) {
  try {
    const { events } = await api.events({ babyId, typeId, limit: 20000 });
    const entry = (events || []).find((e) => e.id === growthId);
    if (!entry) return;
    const data = { ...(entry.data || {}) };
    MEASURES.forEach((k) => { delete data[k]; });
    await api.editEvent(growthId, { data: { ...data, ...measuredNow } });
  } catch { /* the visit's own copy is saved either way */ }
}

/* ---------------------------------------------------------- printable page */

/**
 * The health record as one self-contained page: no script beyond the Print
 * button, no network. Something to hand a new doctor, a daycare or a border
 * official - and to read in ten years when the app is long gone.
 */
function recordPageHTML(baby, visits, cfg) {
  const date = (iso) => new Date(iso).toLocaleDateString([], { day: 'numeric', month: 'long', year: 'numeric' });
  const age = (iso) => (baby.birthDate ? ageText(baby.birthDate, new Date(iso)) : '');
  const vaccines = vaccineRecord(visits, baby.id);
  const tests = testRecord(visits, baby.id);
  const oldest = visits.slice().sort((a, b) => (a.at < b.at ? -1 : 1));
  const doctorOn = new Map(visits.map((e) => [e.id, e.data?.doctor || '']));

  const table = (rows, head) => `
    <table><thead><tr><th>${head}</th><th>Given</th><th>Age</th><th>By</th></tr></thead><tbody>
      ${rows.map((row) => row.doses.map((dose, i) => `
        <tr>${i === 0 ? `<th rowspan="${row.doses.length}">${esc(row.name)}</th>` : ''}
          <td>${esc(date(dose.at))}</td><td>${esc(age(dose.at))}</td><td>${esc(doctorOn.get(dose.id) || '')}</td></tr>`).join('')).join('')}
    </tbody></table>`;

  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(baby.name)} — health record</title>
<style>
  body { font: 15px/1.5 system-ui, -apple-system, 'Segoe UI', sans-serif; color: #23212b; background: #f7f8fb; margin: 0; }
  main { max-width: 760px; margin: 0 auto; padding: 36px 24px 64px; }
  header { border-bottom: 2px solid #d9e2ef; padding-bottom: 16px; margin-bottom: 8px; }
  h1 { font-size: 28px; margin: 0 0 4px; }
  header p { margin: 0; color: #5e6675; }
  h2 { font-size: 14px; letter-spacing: .08em; text-transform: uppercase; color: #3b6aa0; margin: 30px 0 10px; }
  table { width: 100%; border-collapse: collapse; background: #fff; }
  th, td { text-align: left; padding: 7px 10px; border: 1px solid #dfe5ee; vertical-align: top; }
  thead th { background: #eef3f9; font-size: 13px; }
  article { background: #fff; border: 1px solid #dfe5ee; border-radius: 8px; padding: 12px 16px; margin-bottom: 10px; break-inside: avoid; }
  article h3 { font-size: 17px; margin: 0; }
  article p { margin: 4px 0 0; }
  .when { color: #5e6675; font-size: 13px; }
  .said { white-space: pre-wrap; }
  .lab { color: #5e6675; }
  footer { margin-top: 36px; color: #8a909c; font-size: 12px; }
  button { font: inherit; padding: 8px 16px; border-radius: 999px; border: 1px solid #c3cddc; background: #fff; cursor: pointer; }
  @media print { body { background: #fff; } button { display: none; } main { padding: 0; } }
</style></head>
<body><main>
  <header>
    <h1>${esc(baby.name)} — health record</h1>
    <p>${baby.birthDate && parseDay(baby.birthDate) ? `Born ${esc(date(parseDay(baby.birthDate)))} · ` : ''}${visits.length} visit${visits.length === 1 ? '' : 's'} recorded</p>
    <p style="margin-top:12px"><button type="button" onclick="window.print()">🖨️ Print</button></p>
  </header>

  <h2>Vaccinations given</h2>
  ${vaccines.length ? table(vaccines, 'Vaccine') : '<p class="lab">None recorded.</p>'}

  ${tests.length ? `<h2>Tests and checks</h2>${table(tests, 'Test')}` : ''}

  <h2>Visits</h2>
  ${oldest.map((e) => {
    const d = e.data || {};
    const measured = measuresText(d, cfg);
    return `
    <article>
      <h3>${esc(d.title || 'Visit')}${d.doctor ? ` · ${esc(d.doctor)}` : ''}</h3>
      <p class="when">${esc(date(e.at))}${age(e.at) ? ` · ${esc(age(e.at))}` : ''}${d.place ? ` · ${esc(d.place)}` : ''}</p>
      ${d.reason ? `<p><span class="lab">For:</span> ${esc(d.reason)}</p>` : ''}
      ${cleanNames(d.vaccines).length ? `<p><span class="lab">Vaccinations:</span> ${esc(cleanNames(d.vaccines).join(', '))}</p>` : ''}
      ${cleanNames(d.tests).length ? `<p><span class="lab">Tests and checks:</span> ${esc(cleanNames(d.tests).join(', '))}</p>` : ''}
      ${measured ? `<p><span class="lab">Measured:</span> ${esc(measured)}</p>` : ''}
      ${d.summary ? `<p class="said">${esc(d.summary)}</p>` : ''}
      ${e.note ? `<p class="said"><span class="lab">Parent's notes:</span> ${esc(e.note)}</p>` : ''}
    </article>`;
  }).join('')}

  <footer>
    A parent's own record, written down with ${esc(state.data?.app?.name || 'Ultimate Baby Tracker')} and saved ${esc(date(new Date()))}.
    It is not an official immunisation certificate.
  </footer>
</main></body></html>`;
}

export async function printHealthRecord() {
  const baby = currentBaby();
  const visits = visitsInHand();
  if (!baby || !visits.length) return toast({ icon: '🩺', text: 'No visits recorded yet', tone: 'peach' });
  const slug = String(baby.name || 'baby').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'baby';
  await saveFile(
    new Blob([recordPageHTML(baby, visits, config())], { type: 'text/html;charset=utf-8' }),
    `${slug}-health-record-${dayKeyOf()}.html`,
  );
  toast({ icon: '🖨️', text: 'Health record saved — open the file and print it, or keep it as it is', tone: 'sky' });
}
