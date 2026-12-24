/**
 * The milestone catalogue behind the Diary, and the arithmetic of a baby's age.
 *
 * WHAT A MILESTONE IS, IN STORAGE. An ordinary entry in the journal, of the
 * type `milestone`, whose `at` is the day it happened:
 *
 *     { typeId: 'milestone', at, babyId, userId, note,
 *       data: { key: 'first-smile', title: 'First smile', emoji: '😊', category: 'social' } }
 *
 * Nothing new on the server and no new verb in `api.js` - which has three
 * implementations, one of them in Kotlin behind a store review. A milestone
 * therefore travels in every backup, shows on its day in History, exports with
 * everything else, and is deleted with a tombstone like any other entry.
 *
 * `key` names the catalogue item. Two keys are not in the catalogue: `word` (a
 * new word, the word itself being the title) and `custom` (a moment of your
 * own). Only the title is ever shown, so renaming or dropping a catalogue item
 * in a later release changes nothing already written down.
 *
 * THE AGES ARE A DESCRIPTION, NOT A SCHEDULE.
 *
 * `from` and `to` are months, and they are deliberately wide. The six
 * gross-motor ones - sitting, standing with help, crawling, walking with help,
 * standing alone, walking alone - are the windows of achievement (1st to 99th
 * percentile) from the WHO Motor Development Study, part of its Multicentre
 * Growth Reference Study: 3.8-9.2, 4.8-11.4, 5.2-13.5, 5.9-13.7, 6.9-16.9 and
 * 8.2-17.6 months, each end rounded to the nearest whole month. The rest are
 * not from a table: they are loosely based on the ages in the CDC's
 * developmental milestone checklists and widened on both sides. They exist for
 * two jobs only: putting the list in a sensible order, and a quiet "often
 * around" line. Nothing in the app measures a baby against them, flags one as
 * late, or counts how many are "missing" - a list like this is where worry is
 * manufactured, and the screen that shows it says so.
 *
 * A keepsake (`keepsake: true`) has no window at all: a first haircut happens
 * when somebody books it.
 */

export const MILESTONE_TYPE = 'milestone';

export const CATEGORIES = [
  { id: 'firsts', label: 'Firsts', emoji: '🌟' },
  { id: 'social', label: 'Smiles & people', emoji: '😊' },
  { id: 'talking', label: 'Sounds & words', emoji: '💬' },
  { id: 'moving', label: 'Moving', emoji: '🤸' },
  { id: 'hands', label: 'Hands & play', emoji: '🧩' },
  { id: 'eating', label: 'Eating', emoji: '🥄' },
  { id: 'sleep', label: 'Sleep', emoji: '🌙' },
  { id: 'body', label: 'Body & health', emoji: '🦷' },
  { id: 'out', label: 'Out & about', emoji: '🧳' },
];

export const categoryOf = (id) => CATEGORIES.find((c) => c.id === id) || CATEGORIES[0];

/** The stretches of age the "coming up" list is grouped by. Months, [from, to). */
export const AGE_BANDS = [
  { id: 'b0', label: 'Birth to 3 months', from: 0, to: 3 },
  { id: 'b3', label: '3 to 6 months', from: 3, to: 6 },
  { id: 'b6', label: '6 to 9 months', from: 6, to: 9 },
  { id: 'b9', label: '9 to 12 months', from: 9, to: 12 },
  { id: 'b12', label: '12 to 18 months', from: 12, to: 18 },
  { id: 'b18', label: '18 months and beyond', from: 18, to: Infinity },
];

/** A developmental milestone: a window, and the middle of it for ordering. */
const m = (key, title, emoji, cat, from, to, extra = {}) => ({
  key, title, emoji, cat, from, to, at: extra.at ?? (from + to) / 2, ...extra,
});

/** A keepsake: no window, only roughly where in the list it belongs. */
const k = (key, title, emoji, cat, at) => ({ key, title, emoji, cat, at, keepsake: true });

const CATALOG = [
  // ------------------------------------------------------ the first weeks
  k('came-home', 'Came home', '🏠', 'firsts', 0),
  k('first-hiccups', 'First hiccups', '🫢', 'firsts', 0),
  k('first-family-photo', 'First family photo', '📸', 'firsts', 0),
  k('met-the-family', 'Met the family', '👨‍👩‍👧', 'social', 0.1),
  k('first-bath', 'First bath', '🛁', 'body', 0.2),
  k('first-doctor-visit', 'First doctor visit', '🩺', 'body', 0.2),
  m('cord-stump', 'Cord stump fell off', '🩹', 'body', 0.25, 0.75),
  k('first-outing', 'First outing', '🌳', 'out', 0.5),
  k('first-book', 'First book read together', '📚', 'firsts', 0.6),
  m('looks-at-face', 'Looks at your face', '👀', 'social', 0.5, 2),
  m('first-tears', 'First real tears', '💧', 'body', 0.5, 3),
  m('first-smile', 'First smile', '😊', 'social', 1, 3),
  m('follows-with-eyes', 'Follows you with their eyes', '👁️', 'social', 1, 3),
  m('lifts-head', 'Lifts head on tummy', '💪', 'moving', 1, 3),
  m('first-coo', 'First coo', '🕊️', 'talking', 1, 4),
  k('first-vaccination', 'First vaccination', '💉', 'body', 2),
  k('first-night-own-bed', 'First night in their own bed', '🛏️', 'sleep', 2.5),

  // ---------------------------------------------------------- 3 to 6 months
  m('discovers-hands', 'Discovers their hands', '🙌', 'hands', 2, 4),
  k('stopped-swaddling', 'Stopped swaddling', '🫔', 'sleep', 3.2),
  m('head-steady', 'Holds head steady', '🙂', 'moving', 3, 5),
  m('pushes-up', 'Pushes up on forearms', '🦭', 'moving', 3, 5),
  m('holds-toy', 'Holds a toy', '🧸', 'hands', 3, 5),
  m('first-laugh', 'First laugh', '😂', 'social', 3, 6),
  k('long-night-sleep', 'Slept a long stretch at night', '🌙', 'sleep', 4.4),
  m('reaches-for-toy', 'Reaches for a toy', '🫳', 'hands', 4, 6),
  m('knows-faces', 'Knows familiar faces', '🥰', 'social', 4, 6),
  m('rolls-tummy-to-back', 'Rolls tummy to back', '🔄', 'moving', 4, 6),
  m('sits-with-support', 'Sits with support', '🪑', 'moving', 4, 6),
  m('rolls-back-to-tummy', 'Rolls back to tummy', '🔁', 'moving', 4, 7),
  m('squeals', 'Squeals and blows raspberries', '🥳', 'talking', 4, 7),
  m('mirror', 'Smiles at the mirror', '🪞', 'social', 4, 7),
  m('finds-feet', 'Finds their feet', '🦶', 'hands', 4, 8, { at: 5.6 }),
  m('first-solid-food', 'First solid food', '🥄', 'eating', 4, 7, {
    at: 5.8,
    hint: 'Most guidance says around 6 months — your pediatrician can say when to start.',
  }),

  // ---------------------------------------------------------- 6 to 9 months
  k('own-room', 'Moved to their own room', '🚪', 'sleep', 6),
  k('first-swim', 'First swim', '🏊', 'out', 6.2),
  k('first-trip', 'First trip away', '🧳', 'out', 6.4),
  k('first-cold', 'First cold', '🤧', 'body', 6.6),
  m('sits-alone', 'Sits without support', '🧘', 'moving', 4, 9),
  m('first-tooth', 'First tooth', '🦷', 'body', 4, 12, { at: 7 }),
  m('hand-to-hand', 'Passes a toy hand to hand', '🤲', 'hands', 6, 9),
  m('babbles', 'Babbles (ba-ba, ma-ma)', '🗣️', 'talking', 6, 10),
  m('responds-to-name', 'Responds to their name', '👂', 'talking', 6, 10),
  m('peekaboo', 'Plays peek-a-boo', '🙈', 'social', 6, 10),
  m('shy-with-strangers', 'Shy with strangers', '🫣', 'social', 6, 10),
  m('bangs-things', 'Bangs two things together', '🥁', 'hands', 7, 10),
  m('looks-for-dropped', 'Looks for a dropped toy', '🔎', 'hands', 7, 10),
  m('lifts-arms', 'Lifts arms to be picked up', '🤗', 'social', 7, 10),
  m('stands-holding-on', 'Stands holding on', '🧍', 'moving', 5, 11),
  m('crawls', 'Crawls', '🐛', 'moving', 5, 14, {
    hint: 'Plenty of babies shuffle, roll or go straight to walking instead.',
  }),

  // --------------------------------------------------------- 9 to 12 months
  k('first-playdate', 'First playdate', '🧒', 'social', 9),
  m('finger-feeds', 'Feeds themselves with fingers', '🍓', 'eating', 8, 12),
  m('pulls-to-stand', 'Pulls up to stand', '🧗', 'moving', 8, 12),
  m('pincer-grasp', 'Picks things up with thumb and finger', '🤏', 'hands', 8, 12),
  m('cruises', 'Walks holding the furniture', '🛋️', 'moving', 6, 14),
  m('waves', 'Waves bye-bye', '👋', 'social', 8, 13),
  m('drinks-from-cup', 'Drinks from a cup', '🥤', 'eating', 6, 15, { at: 10.8 }),
  m('claps', 'Claps hands', '👏', 'hands', 8, 15, { at: 11 }),
  m('understands-no', 'Understands "no"', '☝️', 'talking', 9, 13),
  m('pat-a-cake', 'Plays pat-a-cake', '🎶', 'social', 9, 13),
  m('puts-in-container', 'Puts things in a container', '🧺', 'hands', 9, 13),
  k('first-shoes', 'First shoes', '👟', 'out', 11.2),
  m('mama-dada', 'Says mama or dada', '💕', 'talking', 9, 14),
  m('stands-alone', 'Stands alone', '🧍‍♀️', 'moving', 7, 17, { at: 11.6 }),

  // -------------------------------------------------------- 12 to 18 months
  k('first-birthday', 'First birthday', '🎂', 'firsts', 12),
  k('first-haircut', 'First haircut', '✂️', 'body', 12.1),
  k('last-bottle', 'Last bottle', '🍼', 'eating', 12.2),
  k('first-dance', 'First dance to a song', '💃', 'firsts', 12.3),
  m('first-steps', 'First steps', '👣', 'moving', 8, 18, { at: 12.4 }),
  m('points', 'Points at things', '👉', 'talking', 9, 15, { at: 12.5 }),
  m('first-word', 'First word', '🗨️', 'talking', 10, 15, { at: 12.8 }),
  m('hugs-and-kisses', 'Gives hugs and kisses', '🫂', 'social', 12, 18),
  m('stacks-blocks', 'Stacks two blocks', '🧱', 'hands', 12, 18),
  m('follows-request', 'Follows a simple request', '🫴', 'talking', 12, 18),
  m('walks-alone', 'Walks on their own', '🚶', 'moving', 12, 18),
  m('scribbles', 'Scribbles', '🖍️', 'hands', 12, 20),
  m('climbs-sofa', 'Climbs onto the sofa', '🧗‍♀️', 'moving', 14, 20),
  m('several-words', 'Says several words', '📣', 'talking', 15, 20),

  // ------------------------------------------------------ 18 months onwards
  m('uses-spoon', 'Uses a spoon', '🥣', 'eating', 12, 24),
  m('points-to-body-part', 'Points to a body part', '👃', 'talking', 15, 24),
  m('pretend-play', 'Pretend play', '🫖', 'hands', 15, 24),
  m('runs', 'Runs', '🏃', 'moving', 15, 24),
  m('walks-up-stairs', 'Walks up stairs', '🪜', 'moving', 16, 24),
  m('kicks-ball', 'Kicks a ball', '⚽', 'moving', 18, 24),
  m('points-to-pictures', 'Points to pictures in a book', '📖', 'talking', 18, 24),
  m('two-words', 'Puts two words together', '🗯️', 'talking', 18, 26),
  k('first-potty', 'First time on the potty', '🚽', 'body', 23),
  k('second-birthday', 'Second birthday', '🎉', 'firsts', 24),
  m('jumps', 'Jumps with both feet', '🦘', 'moving', 22, 30),
];

/** Every catalogue item, in the order a first two years tend to go. */
export function catalog() {
  return CATALOG.slice().sort((a, b) => a.at - b.at);
}

export const catalogItem = (key) => CATALOG.find((x) => x.key === key) || null;

/** The band an age in months falls in. */
export function bandOf(months) {
  return AGE_BANDS.find((b) => months >= b.from && months < b.to) || AGE_BANDS[AGE_BANDS.length - 1];
}

const WEEKS_PER_MONTH = 4.345;

/**
 * "1–3 weeks", "2 weeks – 3 months", "6–10 months".
 *
 * Weeks while the whole window sits inside the first two months, because
 * "0.25–0.75 months" is not how anybody has ever described a cord stump.
 */
export function windowText(item) {
  if (!item || item.keepsake || !Number.isFinite(item.from) || !Number.isFinite(item.to)) return '';
  const weeks = (months) => Math.max(1, Math.round(months * WEEKS_PER_MONTH));
  if (item.to <= 2) return `${weeks(item.from)}–${weeks(item.to)} weeks`;
  if (item.from < 1) return `${weeks(item.from)} weeks – ${item.to} months`;
  return `${item.from}–${item.to} months`;
}

/* ------------------------------------------------------------------- ages */

/** Local midnight for a `YYYY-MM-DD` birthday, or null when it is not one. */
function birthday(birthDate) {
  if (!birthDate) return null;
  const d = new Date(`${birthDate}T00:00:00`);
  return Number.isNaN(d.getTime()) ? null : d;
}

/**
 * How old a baby was on a given day, as calendar months and leftover days.
 *
 * Counted on the calendar rather than divided out of milliseconds: "3 months
 * old" is the day of the month coming round a third time, which 91.3 days is
 * only an approximation of. A baby born on the 31st turns a month older on the
 * last day of a shorter month.
 */
export function ageAt(birthDate, when = new Date()) {
  const born = birthday(birthDate);
  if (!born) return null;
  const day = new Date(when);
  if (Number.isNaN(day.getTime())) return null;
  day.setHours(0, 0, 0, 0);
  const days = Math.round((Date.UTC(day.getFullYear(), day.getMonth(), day.getDate())
    - Date.UTC(born.getFullYear(), born.getMonth(), born.getDate())) / 86_400_000);
  if (days < 0) return { days, months: 0, extraDays: 0, before: true };

  let months = (day.getFullYear() - born.getFullYear()) * 12 + (day.getMonth() - born.getMonth());
  const anniversary = (n) => {
    const y = born.getFullYear() + Math.floor((born.getMonth() + n) / 12);
    const mo = (born.getMonth() + n) % 12;
    const last = new Date(y, mo + 1, 0).getDate();
    return new Date(y, mo, Math.min(born.getDate(), last));
  };
  if (anniversary(months) > day) months -= 1;
  const from = anniversary(months);
  const extraDays = Math.round((Date.UTC(day.getFullYear(), day.getMonth(), day.getDate())
    - Date.UTC(from.getFullYear(), from.getMonth(), from.getDate())) / 86_400_000);
  return { days, months, extraDays, before: false };
}

/** An age as a fraction of months, for placing a baby among the bands. */
export function ageMonths(birthDate, when = new Date()) {
  const age = ageAt(birthDate, when);
  if (!age || age.before) return null;
  return age.months + age.extraDays / 30.44;
}

/** "6 days old", "7 weeks old", "4 months, 12 days old", "1 year, 2 months old". */
export function ageText(birthDate, when = new Date()) {
  const age = ageAt(birthDate, when);
  if (!age) return '';
  if (age.before) return 'before the birthday';
  const { days, months, extraDays } = age;
  const n = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;
  if (days === 0) return 'on the day they were born';
  if (days < 14) return `${n(days, 'day')} old`;
  if (months < 2) {
    const w = Math.floor(days / 7);
    const d = days % 7;
    return d ? `${n(w, 'week')}, ${n(d, 'day')} old` : `${n(w, 'week')} old`;
  }
  if (months < 24) return extraDays ? `${n(months, 'month')}, ${n(extraDays, 'day')} old` : `${n(months, 'month')} old`;
  const y = Math.floor(months / 12);
  const mo = months % 12;
  return mo ? `${n(y, 'year')}, ${n(mo, 'month')} old` : `${n(y, 'year')} old`;
}

/**
 * Whether a day is one of the baby's month-birthdays, and which.
 *
 * Returns the number of months (12 on the first birthday), or 0. The calendar
 * marks these, because "four months old on Thursday" is a date people look up.
 */
export function monthBirthday(birthDate, when) {
  const age = ageAt(birthDate, when);
  if (!age || age.before || age.days === 0) return 0;
  return age.extraDays === 0 ? age.months : 0;
}

/* -------------------------------------------------------------- the entries */

export const isMilestone = (event) => event?.typeId === MILESTONE_TYPE;
export const isWord = (event) => isMilestone(event) && event.data?.key === 'word';

/**
 * Catalogue key -> the entry that records it, for one baby.
 *
 * The earliest wins when there are two: a "first smile" written down twice is
 * one first smile, and the first of them is the one that was.
 */
export function achieved(events, babyId) {
  const out = new Map();
  for (const e of events || []) {
    if (!isMilestone(e) || (babyId && e.babyId !== babyId)) continue;
    const key = e.data?.key;
    if (!key || key === 'word' || key === 'custom') continue;
    const cur = out.get(key);
    if (!cur || e.at < cur.at) out.set(key, e);
  }
  return out;
}

/**
 * The instant to file a milestone under, from a `YYYY-MM-DD` the form gave.
 *
 * Today is now, so the entry sorts where it was written in History. Any other
 * day is noon local time: a date has no time of its own, and midnight would
 * put the entry a day early for anybody who later opens the log in a timezone
 * to the west.
 */
export function instantFor(dateKey, now = new Date()) {
  const pad = (v) => String(v).padStart(2, '0');
  const today = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  if (!dateKey || dateKey === today) return now.toISOString();
  const d = new Date(`${dateKey}T12:00:00`);
  return Number.isNaN(d.getTime()) ? now.toISOString() : d.toISOString();
}
