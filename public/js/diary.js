/**
 * The Diary: a baby book that fills itself in as you go.
 *
 * Three views of one list of milestones (see milestones.js for what one is),
 * and a fourth of the doctor visits (see health.js) - the page of a baby book
 * that holds the vaccination card:
 *
 *  - TIMELINE - what has been written down, newest first, each with how old
 *    the baby was that day. This is the page people come back to.
 *  - COMING UP - the catalogue with everything already written down taken
 *    out, opening on the stretch of months the baby is in now. A tap on a
 *    line opens it ready to save for today; the sheet is there for another
 *    date, or a few words about it.
 *  - WORDS - every new word in the order it arrived, numbered, because "how
 *    many words does she have?" is asked at every check-up from one year on.
 *
 * WHAT THIS SCREEN DOES NOT DO. It never says a baby is late, never counts
 * what is "missing", and shows no progress bar. The catalogue's ages order the
 * list and nothing else. A screen that scored a child against a list would be
 * read at 3 a.m. by somebody already worried, and the list is not good enough
 * to deserve that reading: the ages are wide on purpose, and plenty of
 * healthy children skip a line altogether.
 *
 * NO PHOTOS. The app stores plain text and nothing else, which is what makes
 * its data folder something you can read, diff and back up in a second. A
 * diary entry is words; the photo stays in your camera roll.
 */

import {
  state, config, currentBaby, currentUser, openSheet, closeSheet, toast, feedback,
  refresh, settings, whenUnlocked, offlineBar,
} from './core.js';
import { api, saveFile } from './api.js';
import * as sound from './sound.js';
import { esc } from './util.js';
import { toneStyle } from './ui.js';
import { dayKeyOf, addDaysKey, parseDay } from './schedule.js';
import { VISIT_TYPE, isVisit } from './visits.js';
import { healthHTML } from './health.js';
import {
  MILESTONE_TYPE, CATEGORIES, AGE_BANDS, categoryOf, catalog, catalogItem, bandOf,
  windowText, ageText, ageMonths, achieved, isMilestone, isWord, instantFor,
} from './milestones.js';

export const DIARY_VIEWS = [
  { value: 'timeline', label: 'Timeline' },
  { value: 'upcoming', label: 'Coming up' },
  { value: 'words', label: 'Words' },
  { value: 'health', label: 'Health' },
];

/** Offered for a moment of your own; the catalogue's items bring theirs. */
const MOMENT_EMOJI = ['🌟', '❤️', '😊', '😂', '🎉', '🎂', '👣', '🦷', '🧸', '📸', '🏖️', '✈️', '🐶', '🎵', '🌙', '🥄'];

export const diaryScope = () => `${state.babyId || 'all'}`;
export const diaryKey = () => `${diaryScope()}|${state.data?.rev ?? ''}`;

/** Every milestone and every doctor visit for this baby, however long ago. They are few. */
export async function loadDiary() {
  const key = diaryKey();
  const scope = diaryScope();
  const babyId = state.babyId || 'all';
  try {
    const [{ events: all }, { events: seen }] = await Promise.all([
      api.events({ babyId, typeId: MILESTONE_TYPE, limit: 20000 }),
      api.events({ babyId, typeId: VISIT_TYPE, limit: 20000 }),
    ]);
    if (scope !== diaryScope()) return; // another baby was picked meanwhile
    // Filtered again here, for a backend that ignores `typeId`.
    const events = (all || []).filter(isMilestone);
    const visits = (seen || []).filter(isVisit);
    state.diary = { key, scope, events, visits, loading: false, error: null };
  } catch (err) {
    state.diary = { ...state.diary, key, scope, loading: false, error: err.message };
  }
}

const mine = () => (state.diary.events || [])
  .filter((e) => !state.babyId || e.babyId === state.babyId);

const longDate = (iso) => new Date(iso).toLocaleDateString([], {
  weekday: 'short', day: 'numeric', month: 'short', year: 'numeric',
});

/* --------------------------------------------------------------- timeline */

function momentRow(e, baby) {
  const d = e.data || {};
  const word = isWord(e);
  const age = baby?.birthDate ? ageText(baby.birthDate, new Date(e.at)) : '';
  const cat = categoryOf(d.category);
  return `
    <div class="moment" data-act="edit-event" data-id="${esc(e.id)}" role="button" tabindex="0"
      style="${toneStyle(word ? 'sky' : 'lemon')}">
      <div class="ico">${esc(d.emoji || (word ? '💬' : cat.emoji))}</div>
      <div class="body">
        <div class="title">${word ? `“${esc(d.title || '')}”` : esc(d.title || 'A moment')}</div>
        <div class="meta">${esc(longDate(e.at))}${age ? ` · ${esc(age)}` : ''}${word ? ' · new word' : ''}</div>
        ${e.note ? `<div class="note">${esc(e.note)}</div>` : ''}
      </div>
    </div>`;
}

function timelineHTML(baby) {
  const list = mine().slice().sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
  const born = baby?.birthDate && parseDay(baby.birthDate)
    ? `<div class="moment born" style="${toneStyle(baby.tone)}">
        <div class="ico">🎂</div>
        <div class="body">
          <div class="title">${esc(baby.name)} was born</div>
          <div class="meta">${esc(longDate(parseDay(baby.birthDate)))}</div>
        </div>
      </div>`
    : '';

  if (!list.length) {
    return `
      <div class="empty"><span class="big">📔</span>
        Nothing written down yet.<br>
        The first smile, the first laugh, the day the cord stump fell off —
        tap <b>Coming up</b> and add the ones that have already happened.
      </div>
      ${born}`;
  }

  let month = null;
  const rows = list.map((e) => {
    const key = dayKeyOf(e.at).slice(0, 7);
    const head = key === month ? '' : `
      <div class="day-head"><span>${esc(new Date(e.at).toLocaleDateString([], { month: 'long', year: 'numeric' }))}</span></div>`;
    month = key;
    return head + momentRow(e, baby);
  }).join('');
  return `<div class="timeline">${rows}${born}</div>`;
}

/* -------------------------------------------------------------- coming up */

function upcomingHTML(baby) {
  const done = achieved(state.diary.events, state.babyId);
  const cat = state.diaryCat;
  const items = catalog().filter((x) => !done.has(x.key) && (cat === 'all' || x.cat === cat));
  const months = baby?.birthDate ? ageMonths(baby.birthDate) : null;
  const here = months === null ? null : bandOf(months);

  // The stretch the baby is in first, then what follows it, then - folded
  // under one heading - the earlier ones, for writing down what was missed.
  const bands = here
    ? [here, ...AGE_BANDS.filter((b) => b.from > here.from), ...AGE_BANDS.filter((b) => b.from < here.from)]
    : AGE_BANDS;

  const row = (x) => {
    const when = x.keepsake ? 'whenever it happens' : `often around ${windowText(x)}`;
    return `
      <div class="list-item">
        <div style="font-size:1.5rem">${esc(x.emoji)}</div>
        <div class="grow">
          <b>${esc(x.title)}</b>
          <div class="small muted">${esc(when)}${x.hint ? ` · ${esc(x.hint)}` : ''}</div>
        </div>
        <button class="btn sm" data-act="add-milestone" data-key="${esc(x.key)}"
          aria-label="Write down ${esc(x.title)}">It happened</button>
      </div>`;
  };

  const sections = bands.map((b) => {
    const rows = items.filter((x) => bandOf(x.at).id === b.id);
    if (!rows.length) return '';
    const earlier = here && b.from < here.from;
    const title = here && b.id === here.id ? `Around now · ${b.label.toLowerCase()}` : b.label;
    // Earlier stretches arrive closed: they are a place to catch up, and open
    // they would bury the months that are actually coming.
    return earlier
      ? `<details class="fold"><summary>${esc(title)} <span class="small muted">· ${rows.length} not written down</span></summary>${rows.map(row).join('')}</details>`
      : `<div class="section-title">${esc(title)}</div>${rows.map(row).join('')}`;
  }).join('');

  return `
    <div class="notice" style="border-color:color-mix(in srgb,var(--muted) 40%,transparent);background:var(--surface-2);color:var(--text)">
      <b>A diary, not a checklist</b>
      Babies do these in their own order and their own time, and plenty skip
      one altogether. The ages say when a thing <i>often</i> happens — they are
      not when it should. Nothing here is a test, and anything that worries you
      is a conversation with your pediatrician rather than a list to tick.
    </div>
    <div class="chip-strip" style="padding-left:0;padding-right:0">
      <button class="chip" data-act="diary-cat" data-cat="all" aria-pressed="${cat === 'all'}">All</button>
      ${CATEGORIES.map((c) => `
        <button class="chip" data-act="diary-cat" data-cat="${c.id}"
          aria-pressed="${cat === c.id}">${esc(c.emoji)} ${esc(c.label)}</button>`).join('')}
    </div>
    ${!baby?.birthDate ? `<p class="small muted" style="margin:4px 4px 10px">Add a birthday in Setup → Babies and this list opens on the right months, and every moment shows how old ${esc(baby?.name || 'the baby')} was.</p>` : ''}
    ${sections || '<div class="empty"><span class="big">🎉</span>Everything in this list is written down.</div>'}
    <button class="btn wide" data-act="add-milestone" style="margin-top:8px">➕ Something that is not on the list</button>`;
}

/* ------------------------------------------------------------------ words */

function wordsHTML(baby) {
  const words = mine().filter(isWord).sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
  if (!words.length) {
    return `
      <div class="empty"><span class="big">💬</span>
        No words yet.<br>When the first one arrives — and it counts if it means
        something to the two of you, however it sounds — write it down here.
        <div style="margin-top:14px"><button class="btn primary" data-act="add-word">💬 Add a word</button></div>
      </div>`;
  }
  return `
    <div class="card">
      <div class="stat-grid">
        <div class="stat"><div class="v">${words.length}</div><div class="k">Word${words.length === 1 ? '' : 's'}</div></div>
        <div class="stat"><div class="v">${esc(words[0].data?.title || '—')}</div><div class="k">The first</div></div>
        <div class="stat"><div class="v">${esc(words[words.length - 1].data?.title || '—')}</div><div class="k">The newest</div></div>
      </div>
    </div>
    ${words.map((e, i) => `
      <div class="list-item" data-act="edit-event" data-id="${esc(e.id)}" role="button" tabindex="0">
        <div class="word-n">${i + 1}</div>
        <div class="grow">
          <b>“${esc(e.data?.title || '')}”</b>
          <div class="small muted">${esc(longDate(e.at))}${baby?.birthDate ? ` · ${esc(ageText(baby.birthDate, new Date(e.at)))}` : ''}${e.note ? ` · ${esc(e.note)}` : ''}</div>
        </div>
      </div>`).join('')}
    <button class="btn primary wide" data-act="add-word" style="margin-top:8px">💬 Add a word</button>`;
}

/* ----------------------------------------------------------------- render */

export function renderDiary() {
  const baby = currentBaby();
  if (!baby) {
    return '<div class="wrap"><div class="empty"><span class="big">📔</span>Add a baby and the diary opens.</div></div>';
  }
  const list = mine();
  const words = list.filter(isWord).length;
  const moments = list.length - words;
  const age = baby.birthDate ? ageText(baby.birthDate) : '';
  const health = state.diaryView === 'health';
  const visits = (state.diary.visits || []).filter((e) => e.babyId === baby.id).length;

  let body;
  if (state.diary.error) {
    body = `<div class="empty"><span class="big">⚠️</span>${esc(state.diary.error)}</div>`;
  } else if (state.diary.loading) {
    body = '<div class="empty"><span class="big">📔</span>Opening the diary…</div>';
  } else if (state.diaryView === 'upcoming') {
    body = upcomingHTML(baby);
  } else if (state.diaryView === 'words') {
    body = wordsHTML(baby);
  } else if (health) {
    body = healthHTML(baby);
  } else {
    body = timelineHTML(baby);
  }

  return `
    ${offlineBar()}
    <div class="wrap">
      <div class="card" style="${toneStyle(baby.tone)}">
        <div class="hero">
          <div class="face">${esc(baby.emoji || '👶')}</div>
          <div class="grow" style="flex:1">
            <h2>${esc(baby.name)}'s diary</h2>
            <div class="muted small">${esc(age || 'Add a birthday in Setup for ages')}</div>
            <div class="small" style="margin-top:4px">
              ${moments} moment${moments === 1 ? '' : 's'} · ${words} word${words === 1 ? '' : 's'}${
                visits ? ` · ${visits} doctor visit${visits === 1 ? '' : 's'}` : ''}
            </div>
          </div>
        </div>
        <div class="row" style="gap:8px;margin-top:12px">
          <button class="btn primary" style="flex:1" data-act="add-milestone">➕ A moment</button>
          <button class="btn" style="flex:1" data-act="add-word">💬 A new word</button>
        </div>
      </div>

      <div class="seg four" style="margin-bottom:12px">
        ${DIARY_VIEWS.map((v) => `
          <button data-act="diary-view" data-view="${v.value}"
            aria-pressed="${state.diaryView === v.value}">${v.label}</button>`).join('')}
      </div>

      ${body}

      ${list.length && !health ? `
        <div class="btn-stack" style="margin-top:16px">
          <button class="btn wide stacked" data-act="diary-print">🖨️ Printable diary<span class="small muted">One page to print or keep, with every moment and word</span></button>
          <button class="btn wide stacked" data-act="diary-export">⬇️ Export the diary<span class="small muted">A spreadsheet of the moments</span></button>
        </div>` : ''}
    </div>`;
}

/* ------------------------------------------------------------------ sheet */

/**
 * Write a milestone down, or change one.
 *
 * `key` names a catalogue item, `word` asks for a new word, and neither is a
 * moment of your own. A date, not a date and time: nobody knows the minute of
 * a first laugh, and the diary would only pretend to.
 */
export function openMilestoneSheet({ event = null, key = null, word = false } = {}) {
  const baby = (event && config().babies.find((b) => b.id === event.babyId)) || currentBaby();
  if (!baby) return toast({ icon: '👶', text: 'Add a baby first', tone: 'peach' });

  const d = event?.data || {};
  const kind = d.key || (word ? 'word' : key) || 'custom';
  const item = catalogItem(kind);
  const isWordKind = kind === 'word';
  const title = d.title ?? item?.title ?? '';
  const emoji = d.emoji || item?.emoji || (isWordKind ? '💬' : '🌟');
  const category = d.category || item?.cat || (isWordKind ? 'talking' : 'firsts');
  const today = dayKeyOf();
  const startDay = event ? dayKeyOf(event.at) : today;
  const palette = [...new Set([emoji, ...MOMENT_EMOJI])].slice(0, 16);

  const html = `
    <h3>${esc(emoji)} ${isWordKind ? (event ? 'Edit word' : 'A new word') : (event ? 'Edit moment' : esc(item?.title || 'A moment'))}</h3>

    <label class="field">
      <span class="lab">${isWordKind ? 'The word' : 'What happened'}</span>
      <input type="text" data-m="title" value="${esc(title)}" maxlength="80"
        placeholder="${isWordKind ? 'mama, ball, more…' : 'First time at the beach'}" ${title ? '' : 'autofocus'}>
      ${isWordKind ? '<span class="small muted">Write it the way it sounded — “ba” for ball is a word.</span>' : ''}
    </label>

    ${isWordKind ? '' : `
    <label class="field">
      <span class="lab">Picture</span>
      <div class="preset-row">
        ${palette.map((e) => `
          <button type="button" class="btn sm" data-m-emoji="${esc(e)}" aria-pressed="${e === emoji}"
            style="font-size:1.25rem">${esc(e)}</button>`).join('')}
      </div>
    </label>`}

    <label class="field">
      <span class="lab">When</span>
      <input type="date" data-m="date" value="${esc(startDay)}" max="${today}"
        ${baby.birthDate && parseDay(baby.birthDate) ? `min="${esc(baby.birthDate)}"` : ''}>
      <div class="preset-row" style="margin-top:8px">
        <button type="button" class="btn sm" data-m-day="0">Today</button>
        <button type="button" class="btn sm" data-m-day="-1">Yesterday</button>
        <button type="button" class="btn sm" data-m-day="-7">A week ago</button>
      </div>
      <span class="small muted" data-m-age></span>
    </label>

    ${!item && !isWordKind ? `
    <label class="field">
      <span class="lab">Kind</span>
      <div class="preset-row">
        ${CATEGORIES.map((c) => `
          <button type="button" class="btn sm" data-m-cat="${c.id}"
            aria-pressed="${c.id === category}">${esc(c.emoji)} ${esc(c.label)}</button>`).join('')}
      </div>
    </label>` : ''}

    <label class="field">
      <span class="lab">${isWordKind ? 'What it means' : 'A few words about it'}</span>
      <textarea data-m="note" placeholder="${isWordKind ? 'What they use it for…' : 'Where you were, who saw it, what it was like…'}">${esc(event?.note || '')}</textarea>
    </label>

    <div class="sheet-actions">
      <button class="btn" data-close type="button">Cancel</button>
      <button class="btn primary" data-m-save type="button">${event ? 'Save' : 'Write it down'}</button>
    </div>
    ${event ? '<button class="btn danger wide" data-m-delete type="button" style="margin-top:10px">Remove from the diary</button>' : ''}`;

  openSheet(html, (sheet) => {
    const picked = { emoji, category };
    const dateEl = sheet.querySelector('[data-m="date"]');
    const ageEl = sheet.querySelector('[data-m-age]');
    const showAge = () => {
      ageEl.textContent = baby.birthDate && dateEl.value
        ? `${baby.name} was ${ageText(baby.birthDate, parseDay(dateEl.value))}.` : '';
    };
    showAge();
    dateEl.addEventListener('input', showAge);

    const press = (attr, value) => sheet.querySelectorAll(`[${attr}]`).forEach((b) => {
      b.setAttribute('aria-pressed', String(b.getAttribute(attr) === value));
    });
    sheet.addEventListener('click', (ev) => {
      const em = ev.target.closest('[data-m-emoji]');
      if (em) { picked.emoji = em.dataset.mEmoji; press('data-m-emoji', picked.emoji); }
      const ct = ev.target.closest('[data-m-cat]');
      if (ct) { picked.category = ct.dataset.mCat; press('data-m-cat', picked.category); }
      const day = ev.target.closest('[data-m-day]');
      if (day) {
        dateEl.value = addDaysKey(today, Number(day.dataset.mDay));
        showAge();
      }
    });

    sheet.querySelector('[data-m-save]').addEventListener('click', () => {
      const titleNow = sheet.querySelector('[data-m="title"]').value.trim();
      if (!titleNow) {
        sheet.querySelector('[data-m="title"]').focus();
        return toast({ icon: '✏️', text: isWordKind ? 'Type the word first' : 'Say what happened first', tone: 'peach', ms: 2500 });
      }
      const dateNow = dateEl.value && dateEl.value <= today ? dateEl.value : today;
      const payload = {
        babyId: baby.id,
        userId: event?.userId || state.userId,
        typeId: MILESTONE_TYPE,
        presetId: null,
        // An edit that leaves the day alone leaves the instant alone too, so
        // the entry does not hop about within its day in History.
        at: event && dateNow === startDay ? event.at : instantFor(dateNow),
        note: sheet.querySelector('[data-m="note"]').value.trim(),
        data: { key: kind, title: titleNow, emoji: picked.emoji, category: picked.category },
      };
      const save = async () => {
        try {
          if (event) {
            await api.editEvent(event.id, payload);
            sound.play('success');
          } else {
            await api.addEvent(payload);
            feedback({ mark: picked.emoji, soundName: 'success' });
          }
          closeSheet();
          toast({
            icon: picked.emoji,
            text: isWordKind ? `<b>“${esc(titleNow)}”</b> is in the diary` : `<b>${esc(titleNow)}</b> is in the diary`,
            tone: 'lemon',
            ms: 3000,
          });
          await refresh();
        } catch (err) {
          toast({ icon: '⚠️', text: esc(err.message), tone: 'peach' });
        }
      };
      // A new moment goes under the remembered profile, which may still be a
      // locked one; an edit keeps the name it was written under.
      if (event) return save();
      return whenUnlocked(currentUser().id, save);
    });

    sheet.querySelector('[data-m-delete]')?.addEventListener('click', async () => {
      if (settings().confirmDelete !== false && !confirm('Remove this from the diary?')) return;
      closeSheet();
      try {
        await api.deleteEvent(event.id);
        sound.play('undo');
        toast({ icon: '↩️', text: 'Removed', tone: 'lavender', ms: 2500 });
        await refresh();
      } catch (err) {
        toast({ icon: '⚠️', text: esc(err.message), tone: 'peach' });
      }
    });
  });
}

/* ---------------------------------------------------------- printable page */

/**
 * The diary as one self-contained page: no script, no network, no app needed
 * to open it. Something to print for a grandparent, or to keep beside the
 * photos when the app itself is long gone.
 */
function diaryPageHTML(baby, list) {
  const moments = list.filter((e) => !isWord(e)).sort((a, b) => (a.at < b.at ? -1 : 1));
  const words = list.filter(isWord).sort((a, b) => (a.at < b.at ? -1 : 1));
  const date = (iso) => new Date(iso).toLocaleDateString([], { day: 'numeric', month: 'long', year: 'numeric' });
  const age = (iso) => (baby.birthDate ? ageText(baby.birthDate, new Date(iso)) : '');

  let month = null;
  const rows = moments.map((e) => {
    const key = dayKeyOf(e.at).slice(0, 7);
    const head = key === month ? '' : `<h2>${esc(new Date(e.at).toLocaleDateString([], { month: 'long', year: 'numeric' }))}</h2>`;
    month = key;
    return `${head}
      <article>
        <div class="e">${esc(e.data?.emoji || '🌟')}</div>
        <div>
          <h3>${esc(e.data?.title || 'A moment')}</h3>
          <p class="when">${esc(date(e.at))}${age(e.at) ? ` · ${esc(age(e.at))}` : ''}</p>
          ${e.note ? `<p>${esc(e.note)}</p>` : ''}
        </div>
      </article>`;
  }).join('');

  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(baby.name)}'s diary</title>
<style>
  body { font: 16px/1.5 Georgia, 'Times New Roman', serif; color: #2b2330; background: #fffaf6; margin: 0; }
  main { max-width: 680px; margin: 0 auto; padding: 40px 24px 64px; }
  header { text-align: center; border-bottom: 2px solid #f0d9d0; padding-bottom: 20px; margin-bottom: 8px; }
  header .face { font-size: 56px; line-height: 1; }
  h1 { font-size: 34px; margin: 10px 0 4px; }
  header p { margin: 0; color: #7a6c78; }
  h2 { font-size: 15px; letter-spacing: .08em; text-transform: uppercase; color: #a0647a; margin: 32px 0 10px; }
  article { display: flex; gap: 14px; padding: 10px 0; border-bottom: 1px solid #f3e6e0; break-inside: avoid; }
  article .e { font-size: 28px; line-height: 1.2; width: 40px; text-align: center; flex: none; }
  h3 { font-size: 19px; margin: 0; }
  p { margin: 4px 0 0; }
  .when { color: #7a6c78; font-size: 14px; }
  ol { padding-left: 24px; columns: 2; column-gap: 32px; }
  ol li { margin-bottom: 6px; break-inside: avoid; }
  ol small { color: #7a6c78; }
  footer { margin-top: 40px; color: #a39aa1; font-size: 12px; text-align: center; }
  button { font: inherit; padding: 8px 16px; border-radius: 999px; border: 1px solid #d9c3bb; background: #fff; cursor: pointer; }
  @media print { body { background: #fff; } button { display: none; } main { padding: 0; } }
</style></head>
<body><main>
  <header>
    <div class="face">${esc(baby.emoji || '👶')}</div>
    <h1>${esc(baby.name)}'s diary</h1>
    <p>${baby.birthDate && parseDay(baby.birthDate) ? `Born ${esc(date(parseDay(baby.birthDate)))} · ` : ''}${moments.length} moment${moments.length === 1 ? '' : 's'} · ${words.length} word${words.length === 1 ? '' : 's'}</p>
    <p style="margin-top:14px"><button type="button" onclick="window.print()">🖨️ Print</button></p>
  </header>
  ${rows}
  ${words.length ? `
    <h2>Words, in the order they came</h2>
    <ol>${words.map((e) => `<li>“${esc(e.data?.title || '')}” <small>${esc(date(e.at))}${age(e.at) ? ` · ${esc(age(e.at))}` : ''}${e.note ? ` · ${esc(e.note)}` : ''}</small></li>`).join('')}</ol>` : ''}
  <footer>Written with ${esc(state.data?.app?.name || 'Ultimate Baby Tracker')} · saved ${esc(date(new Date()))}</footer>
</main></body></html>`;
}

export async function printDiary() {
  const baby = currentBaby();
  const list = mine();
  if (!baby || !list.length) return toast({ icon: '📔', text: 'Nothing in the diary yet', tone: 'peach' });
  const slug = String(baby.name || 'baby').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'baby';
  await saveFile(
    new Blob([diaryPageHTML(baby, list)], { type: 'text/html;charset=utf-8' }),
    `${slug}-diary-${dayKeyOf()}.html`,
  );
  toast({ icon: '🖨️', text: 'Diary saved — open the file and print it, or keep it as it is', tone: 'sky' });
}
