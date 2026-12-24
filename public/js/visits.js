/**
 * Doctor visits: what one is, the names offered on its form, and the record
 * that falls out of a list of them. Pure - no DOM, no network - so every
 * edition shares it and a test can run it under plain Node.
 *
 * WHERE A VISIT IS STORED. Nowhere new. A visit is an ordinary entry in the
 * journal with the system type `visit` (see SYSTEM_TYPES in ui.js), which is
 * what puts it in History, in every backup and in an export with no new
 * plumbing:
 *
 *   { typeId: 'visit', at: <the day, and the time if one was given>,
 *     data: { title: 'Check-up', emoji: '🩺', kind: 'checkup',
 *             doctor, place, reason,
 *             vaccines: ['DTaP', 'Hib'], tests: ['Hearing screening'],
 *             weight, length, head,        // kg and cm, as the Growth button stores them
 *             summary,                     // what the doctor or the clinic's portal said
 *             next, nextTime, nextTaskId,  // the follow-up, and the calendar entry made for it
 *             growthId },                  // the Growth entry written beside it
 *     note: <your own notes> }
 *
 * Vaccines and tests are stored BY NAME, the way a medicine is: a name is what
 * a person reads back in five years, and it survives any later change to the
 * lists below.
 *
 * THE LISTS ARE NAMES, NOT A SCHEDULE. There is not an age, an interval or a
 * number of doses anywhere in this file, and there must never be. Which
 * vaccines a baby is given, when, and how many times is set by the national
 * programme of the country they live in and by their doctor, and it differs
 * from one country to the next and from one year to the next. An app that
 * said what was "due" would be making that call for them - and would be wrong
 * somewhere. This file exists so that what WAS given is a tap instead of
 * twelve letters typed in a car park, and so that it can be read back as a
 * record. Nothing here says what is missing.
 *
 * A dose number is never stored either. "Second DTaP" is read off the record -
 * the second entry that names it - so correcting a date or adding a dose that
 * was forgotten renumbers nothing by hand.
 */

import { dayKeyOf, instantOf, nextOccurrence, completionOf, appliesTo } from './schedule.js';

export const VISIT_TYPE = 'visit';

/** What kind of appointment it was. The label is what the entry is titled. */
export const VISIT_KINDS = [
  { id: 'checkup', label: 'Check-up', emoji: '🩺' },
  { id: 'vaccination', label: 'Vaccination', emoji: '💉' },
  { id: 'sick', label: 'Sick visit', emoji: '🤒' },
  { id: 'specialist', label: 'Specialist', emoji: '🧑‍⚕️' },
  { id: 'urgent', label: 'Urgent care', emoji: '🚑' },
  { id: 'dentist', label: 'Dentist', emoji: '🦷' },
  { id: 'other', label: 'Other', emoji: '🏥' },
];

export const kindOfVisit = (id) => VISIT_KINDS.find((k) => k.id === id) || VISIT_KINDS[0];

/**
 * Vaccines a baby is commonly given somewhere in the world in the first two
 * years. `name` is what is stored and shown; `covers` is the plain-language
 * line under it. Names only - see the top of this file.
 *
 * The combined ones are listed as well as their parts because a booklet says
 * whichever the clinic used, and a parent should be able to tick what the
 * booklet says without working out what was inside it.
 */
export const VACCINES = [
  { name: 'Hepatitis B', covers: 'HepB' },
  { name: 'Rotavirus', covers: 'drops by mouth' },
  { name: 'DTaP', covers: 'diphtheria, tetanus, whooping cough' },
  { name: 'Hib', covers: 'Haemophilus influenzae type b' },
  { name: 'Polio', covers: 'IPV, or drops by mouth' },
  { name: 'Pneumococcal', covers: 'PCV' },
  { name: '6-in-1', covers: 'DTaP, polio, Hib and hepatitis B in one' },
  { name: '5-in-1', covers: 'a combined DTaP shot' },
  { name: 'Meningococcal B', covers: 'MenB' },
  { name: 'Meningococcal ACWY', covers: 'MenACWY or MenC' },
  { name: 'Flu', covers: 'influenza' },
  { name: 'MMR', covers: 'measles, mumps, rubella' },
  { name: 'Chickenpox', covers: 'varicella' },
  { name: 'MMRV', covers: 'MMR and chickenpox in one' },
  { name: 'Hepatitis A', covers: 'HepA' },
  { name: 'BCG', covers: 'tuberculosis' },
  { name: 'RSV antibody', covers: 'an antibody shot rather than a vaccine' },
  { name: 'COVID-19', covers: '' },
];

/** Tests and checks a baby commonly has. Names only, as above. */
export const TESTS = [
  'Newborn blood spot (heel prick)',
  'Hearing screening',
  'Jaundice / bilirubin check',
  'Heart screening (pulse oximetry)',
  'Hip check',
  'Eye / vision check',
  'Developmental check',
  'Blood test',
  'Iron / hemoglobin',
  'Lead screening',
  'Urine test',
  'Swab (throat or nose)',
  'Ear check',
  'Allergy test',
  'Ultrasound',
  'X-ray',
];

export const isVisit = (e) => e?.typeId === VISIT_TYPE;

/** A list of names as typed or ticked: trimmed, de-duplicated, order kept. */
export function cleanNames(list, max = 40) {
  const seen = new Set();
  const out = [];
  for (const raw of Array.isArray(list) ? list : []) {
    const name = String(raw ?? '').replace(/\s+/g, ' ').trim().slice(0, 80);
    const key = name.toLowerCase();
    if (!name || seen.has(key)) continue;
    seen.add(key);
    out.push(name);
    if (out.length >= max) break;
  }
  return out;
}

const listOf = (e, key) => cleanNames(e?.data?.[key]);

/**
 * The instant a visit is filed under.
 *
 * With a time, that time. Without one, today's visit is "now" - so it sorts
 * where it was written, after the feed before it - and any other day's is
 * noon, which keeps it on its own day in every timezone anybody is likely to
 * read the log from.
 */
export function visitInstant(dateKey, time = '', now = new Date()) {
  if (/^\d{1,2}:\d{2}$/.test(String(time || ''))) {
    const at = instantOf(dateKey, time);
    if (at) return at.toISOString();
  }
  if (!dateKey || dateKey === dayKeyOf(now)) return now.toISOString();
  const noon = instantOf(dateKey, '');
  return noon ? noon.toISOString() : now.toISOString();
}

const oldestFirst = (a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0);

/**
 * What was given or done, and on which days: one row per name, each with its
 * doses in date order. Rows follow `order` (the lists above) and anything
 * typed by hand comes after, alphabetically.
 */
function record(visits, key, order, babyId = null) {
  const rows = new Map();
  const list = (visits || []).filter((e) => isVisit(e) && (!babyId || e.babyId === babyId))
    .slice().sort(oldestFirst);
  for (const e of list) {
    for (const name of listOf(e, key)) {
      const id = name.toLowerCase();
      if (!rows.has(id)) rows.set(id, { name, doses: [] });
      rows.get(id).doses.push({ at: e.at, id: e.id });
    }
  }
  const rank = new Map(order.map((n, i) => [n.toLowerCase(), i]));
  return [...rows.values()].sort((a, b) => {
    const ra = rank.has(a.name.toLowerCase()) ? rank.get(a.name.toLowerCase()) : Infinity;
    const rb = rank.has(b.name.toLowerCase()) ? rank.get(b.name.toLowerCase()) : Infinity;
    return ra === rb ? a.name.localeCompare(b.name) : ra - rb;
  });
}

export const vaccineRecord = (visits, babyId = null) => record(
  visits, 'vaccines', VACCINES.map((v) => v.name), babyId,
);
export const testRecord = (visits, babyId = null) => record(visits, 'tests', TESTS, babyId);

/** Doctors and clinics already named, most recent first, for one-tap reuse. */
export function namesSeen(visits, key) {
  const list = (visits || []).filter(isVisit).slice().sort((a, b) => -oldestFirst(a, b));
  return cleanNames(list.map((e) => e.data?.[key]), 6);
}

/**
 * One visit in a line, for a row in History: who, what was given, what was
 * checked. Plain text - the caller escapes it.
 */
export function visitLine(e) {
  const d = e?.data || {};
  const vaccines = listOf(e, 'vaccines');
  const tests = listOf(e, 'tests');
  return [
    d.doctor,
    d.reason,
    vaccines.length ? `💉 ${vaccines.join(', ')}` : '',
    tests.length ? `🔬 ${tests.length > 2 ? `${tests.length} tests` : tests.join(', ')}` : '',
  ].map((x) => String(x ?? '').trim()).filter(Boolean).join(' · ');
}

/* ------------------------------------------------------------ appointments */

/** Whether a schedule in `config.tasks` is a doctor's appointment. */
export const isVisitTask = (task) => task?.typeId === VISIT_TYPE;

/**
 * The calendar entry for an appointment: an ordinary schedule tied to the
 * visit type, so it is ticked off - like any schedule tied to a button - on
 * the day a visit is recorded.
 */
export function visitTask({
  id, babyId, day, time = '', title = '', note = '',
}) {
  return {
    id,
    title: String(title || '').trim().slice(0, 60),
    emoji: '',
    typeId: VISIT_TYPE,
    presetId: null,
    babyId: babyId || 'all',
    start: day,
    time: /^\d{2}:\d{2}$/.test(String(time || '')) ? time : '',
    repeat: 'none',
    every: null,
    weekdays: null,
    until: '',
    remind: true,
    note: String(note || '').trim().slice(0, 120),
  };
}

/**
 * This baby's appointments: the ones still ahead, soonest first, and the ones
 * whose day passed with no visit recorded.
 *
 * A passed appointment is not called "missed". Nobody knows from here whether
 * it was moved, cancelled or simply not written down - it is offered for
 * recording, and that is all.
 */
export function appointments(tasks, { babyId, todayKey, index = null }) {
  const ahead = [];
  const unrecorded = [];
  for (const task of Array.isArray(tasks) ? tasks : []) {
    if (!isVisitTask(task) || !task.id || !appliesTo(task, babyId)) continue;
    const next = nextOccurrence(task, todayKey);
    if (next && !(next === todayKey && index && completionOf(task, next, babyId, index))) {
      ahead.push({ task, key: next });
    }
    if ((task.repeat || 'none') === 'none' && task.start < todayKey
      && index && !completionOf(task, task.start, babyId, index)) {
      unrecorded.push({ task, key: task.start });
    }
  }
  const byDay = (a, b) => (a.key === b.key
    ? String(a.task.time || '').localeCompare(String(b.task.time || ''))
    : a.key.localeCompare(b.key));
  return { ahead: ahead.sort(byDay), unrecorded: unrecorded.sort(byDay) };
}
