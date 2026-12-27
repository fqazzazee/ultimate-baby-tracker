# Manual

Everything the app does, screen by screen. For getting it running see
[install.md](install.md); for the deployment posture see
[SECURITY.md](../SECURITY.md).

## Using it

The six screens — Track, History, Diary, Plan, Stats and Setup — are pinned to
the top of the page, so nothing important sits under your thumb while you tap.
Alarms used to have a tab of their own; they are now the second half of
**Plan**, beside the calendar, and the red count of ringing alarms sits on that
tab.

**Track** — the main screen. Every card is one kind of event, and every button
on it logs immediately: tap **Poop** and the time is saved, with a chime, a
stamp on screen and a buzz. A toast offers **Undo** and **Details** for a few
seconds afterwards, so a mis-tap costs nothing.

- Pick the baby and who you are once, from the chips beside the tabs; both
  stick. Babies come first, then people, with a divider between them. Adding a
  baby lives in **Setup**, out of the way of accidental taps.
- **Breastfeed** and **Sleep** are timers: first tap starts, second tap stops
  and saves the duration. A running timer survives a server restart.
- **A breastfeed times each side separately.** The running card shows a clock
  per breast with the one currently feeding ticking, and **Switch to
  left/right** banks the side that was running and starts the other — as often
  as you like. The entry ends up with the total *and* the split. The card also
  says which side to start on next (**next: right**), alternating from whichever
  side opened the last feed; start wherever you like and the next suggestion
  follows what you actually did.

  The mid-feed bookkeeping is kept in the browser doing the feeding rather than
  on the server, so a switch is instant and works with no network. Start a feed
  on the phone and stop it on a laptop and the entry falls back to a plain total
  and the side it began on — which is exactly what it recorded before per-side
  timing existed.
- The **⋯** button on any card opens the full form — amount, side, a different
  time, a note.
- On a wide screen the page splits into three columns — buttons on the left, the
  day's figures in the middle, the last few entries on the right — so a laptop
  or a kitchen tablet shows the whole picture without scrolling. A phone keeps
  the single column.

- Once something is in the calendar, **Today's plan** appears here with the
  one button each line needs — see [Plan](#plan-the-calendar-and-alarms).
- The last card, **🩺 Doctor visit**, records an appointment or plans the next
  one — see [Doctor visits](#doctor-visits).

**History** — see [History and export](#history-and-export).

**Diary** — see [The diary](#the-diary); its **Health** page holds the
[doctor visits](#doctor-visits) and the vaccination record.

**Plan** — the calendar and the alarms; see
[Plan](#plan-the-calendar-and-alarms).

**Stats** — see [Statistics](#statistics).

**Setup** — babies, people, measurements (metric, US or a mix), tracked metrics and
their order, nutrition, statistics and charts from your own buttons, look and
feel, data, automatic backups, theme and sound, plus an **About** card at the bottom with the version, links back to this repository and
the docs, and a reminder of the security posture above.

**Theme** is Auto (follows the device), Light, Dark or **Black**. Black is the
dark theme on a true black background, with hairlines where the dark theme has
shadows and no tint behind the page. It is the one for a 3 a.m. feed in a dark
room, and on an OLED screen black pixels are switched off, so the page costs
the battery next to nothing. The round button at the top right steps through
all four. The choice is saved with the rest of the settings, so every device
follows it.

## History and export

Everything logged, grouped by day, as far back as the log goes. Tap any entry
to edit or delete it — editing changes only the fields you can see, so anything
else an entry carries (which breast a feed started on, the data of a button you
have since deleted) is kept.

- **How far back.** Today, 7, 30 or 90 days, or **All**. All really is all of
  it: the list is fetched in one go and drawn a fortnight of days at a time,
  with **Show older days** for the rest.
- **Jump to a day.** Pick a date and the screen shows that one day, with a step
  either side of it — for "what was she doing at this age?".
- **Search.** Type into the box and the list narrows to entries whose button,
  details, note or person match every word. It searches the whole range you
  loaded, not just the days on screen, so on **All** a note from five months
  ago is one word away.
- **Filter.** The chips show one button at a time. Milestones and ticked-off
  tasks get chips of their own once the range has any.
- **Each day in a line.** Under every date: feeds, volume, milk pumped, wet
  and dirty diapers and sleep for that day, and how old the baby was. The line
  is the whole day's whichever chip is selected, so the **Pump** chip shows
  each day's sessions under that day's pumped total.

### Export

**⬇️ Export…** at the foot of History (and under **Setup → Data**) opens a
sheet with four questions, each already answered, so the common case is one
more tap:

| | Choices |
| --- | --- |
| **What** | *Every entry* — a CSV with one row per entry and **one column per field**, so "Poop colour" can be filtered and "Weight (kg)" charted. *Day by day* — a CSV with one row per baby per day: entries, feeds, volume, feeds without a volume, nursing minutes, wet and dirty diapers, sleeps, sleep hours, longest sleep, pumping, and a count for every other button. *JSON* — everything exactly as stored, with the field definitions beside it, for a program |
| **How far back** | All time (the default), 7, 30 or 90 days, your own two dates, or — from History — exactly the range on screen |
| **Whose** | This baby, or every baby (only asked when there is more than one) |
| **Which entries** | Everything, or any set of buttons — plus Milestones, doctor visits and ticked-off tasks |

The spreadsheet files are UTF-8 with a byte-order mark, so Excel reads the
emoji and accented names. Dates and times are the device's local time in two
sortable columns (`date`, `time`), with the exact instant in `when_iso` and the
entry's own `id` at the end. Amounts are written in whichever units the app is
set to show, and each column heading names its unit; the JSON keeps every value
in the unit it was stored in. A cell of text that begins with `=`, `+`, `-` or
`@` is prefixed with an apostrophe so a spreadsheet cannot run it as a formula.

A day on which a sleep began counts that whole sleep in the *Day by day* file,
which is the one place it differs from the Statistics screen: a table somebody
will add a column to wants one row per night, not a night split across two.

The file is built in the browser from the same entries the screens show, so
every option works the same in every edition of the app. An export is **not a
backup** — it has no settings, people or alarms in it and cannot be restored;
for that see [Backup and restore](#backup-and-restore). For a script,
`/api/export.csv` is still there and unchanged.

## The diary

A baby book that fills in as you go: firsts, milestones and words, each with
the date and how old the baby was that day.

- **Timeline** — what has been written down, newest first, month by month, down
  to the day they were born. Tap a moment to change its date or its note.
- **Coming up** — about ninety things that tend to happen in the first two
  years, from the first hiccups and the cord stump falling off to first steps,
  first words and jumping with both feet, with everything already written down
  taken out. It opens on the stretch of months the baby is in now; later
  stretches follow, and earlier ones are folded away under their own headings
  for catching up. **It happened** opens the moment ready to save for today —
  change the date, add a few words, or just save. The chips narrow the list to
  one kind: firsts, smiles and people, sounds and words, moving, hands and
  play, eating, sleep, body and health, out and about.
- **Words** — every new word in the order it arrived, numbered, with the first
  and the newest picked out. "How many words does she have?" is asked at every
  check-up from one year on.
- **➕ A moment** records anything that is not on the list, with a picture and
  a kind of your choosing. **💬 A new word** records a word.

A milestone has a date and no time: nobody knows the minute of a first laugh.

> **A diary, not a checklist.** The ages beside each line say when a thing
> *often* happens, not when it should. They are deliberately wide. The six for
> sitting, standing, crawling and walking are the windows of achievement from
> the WHO Multicentre Growth Reference Study, rounded to whole months; the
> rest are loosely based on the ages in the CDC's developmental milestone
> checklists and widened on both sides. Babies do
> these in their own order, and plenty of healthy children skip one
> altogether. The app never marks anything as late, never counts what is
> "missing" and shows no progress bar. Anything that worries you is a
> conversation with your pediatrician, not a list to tick.

**🖨️ Printable diary** saves the whole thing as one self-contained page — no
script, no network — to print for a grandparent or keep beside the photos.
**⬇️ Export the diary** opens the export sheet with Milestones already picked.

A milestone is an ordinary entry in the log, so it is in every backup, appears
on its day in History and on the calendar, and can be exported with everything
else. There are no photos: the app stores plain text and nothing else, and a
diary entry is words.

## Doctor visits

A visit to the pediatrician, a vaccination appointment, a trip to urgent care:
one entry that holds who you saw, what was given, what was checked and what
you were told — and puts the next appointment on the calendar.

**Record one** from the **🩺 Doctor visit** card at the foot of the Track
screen, from **Diary → Health**, or from the appointment itself on the day
(below). The form is short until you open it — kind, day and doctor are a
complete entry — and everything else is folded under a heading:

- **What kind** — check-up, vaccination, sick visit, specialist, urgent care,
  dentist or other. That is the entry's title.
- **When**, with a time if you want one. A visit is a record, so the day cannot
  be in the future; for that, plan it.
- **Doctor** and **clinic**. Names you have used before are offered as one-tap
  buttons.
- **💉 Vaccinations given** — tick the ones given at this visit: hepatitis B,
  rotavirus, DTaP, Hib, polio, pneumococcal, the combined 6-in-1 and 5-in-1,
  meningococcal B and ACWY, flu, MMR, chickenpox, MMRV, hepatitis A, BCG, the
  RSV antibody and COVID-19. Anything else is typed in as the booklet names
  it. A line under the list says in plain words what the ticked ones are for.
- **🔬 Tests and checks** — heel prick, hearing, jaundice, heart screening,
  hips, eyes, a developmental check, blood, iron, lead, urine, a swab, ears,
  allergy, ultrasound, X-ray, or one of your own.
- **📏 Measurements** — weight, length and head circumference, in whichever
  units the app is set to show. They are also saved as a **Growth** entry, so
  the growth curves get the point without typing it twice; edit them on the
  visit later and that entry follows.
- **📝 What the doctor said** — a large box for the after-visit summary:
  paste it from the clinic's patient portal, or type what you were told —
  results, advice, prescriptions. A second box is for your own notes.
- **🗓️ Next visit** — a day (in two weeks, a month, two, three or six months,
  or a date), an optional time and what it is for. Saving puts it on the
  calendar.

> **The lists are names, not a schedule.** There is not an age, an interval or
> a number of doses anywhere in them, and there will not be. Which vaccines a
> baby is given, and when, is set by the programme of the country you live in
> and by your doctor, and it differs from place to place and year to year. The
> app records what *was* given. It never says what is due, never marks anything
> as late or missing, and offers no opinion on a result.

**Diary → Health** reads it all back:

- **Appointments** — the ones still ahead, soonest first, and any whose day
  passed with no visit written down, each with a **Record** button. A passed
  one is not called missed: from here nobody can tell whether it was moved,
  cancelled or simply not written down.
- **Vaccinations given** — one line per vaccine, with the date of every dose
  and how old the baby was. Doses are numbered from the record itself — the
  second entry naming DTaP is the second dose — so correcting a date or adding
  one that was forgotten renumbers nothing by hand.
- **Tests and checks**, the same way, folded.
- **Visits**, newest first. Tap one to change it.

**🖨️ Printable health record** saves vaccinations, tests and every visit as
one self-contained page, for a new doctor, a daycare form or a trip abroad. It
is a parent's own record and says so; it is not an official immunisation
certificate. **⬇️ Export the visits** opens the export sheet with doctor
visits already picked: one row per visit, with the vaccines in one cell.

**An appointment** is planned with **🗓️ Plan a visit** (or **Plan** on the
Track card, or **➕ Plan something → 🩺 Doctor visit** on the calendar). It
appears on the calendar and in **Today's plan** like any other task, and its
button says **🩺 Record**: that opens the visit form with the day, the time
and the reason filled in, and saving the visit ticks the appointment off. If
the visit turns out to have happened on another day, the appointment moves
there with it. The app mentions an appointment once the day before and once on
the day, on any device that has it open — see the note on reminders under
[Plan](#plan-the-calendar-and-alarms).

A visit is an ordinary entry in the log: it is in every backup, on its day in
History (and found there by a doctor's name or a vaccine's), and left out of
Statistics. The **Doctor visit card** switch under **Setup → Look & feel**
takes the card off the Track screen; the Health page stays.

## Plan: the calendar and alarms

Two kinds of reminder behind one tab, with a switch between them. An **alarm**
watches a gap — "three hours since the last feed" — and rings until it is
answered; see [Alarms](#alarms). A **scheduled task** is about a day — "bath on
Sundays", "cut nails every ten days", "vaccination on the 14th" — and waits to
be ticked.

### The calendar

A month at a time. Each day carries a mark for every task that falls on it —
filled when done, hollow when still to do, a grey square when the day passed
without it — a ⭐ where the diary has a milestone, a 🩺 where a doctor visit was
recorded, and a 🎂 on the day the baby turns another month. Tap a day and its agenda opens underneath; **📖 n logged**
there opens that day in History. The week starts on Sunday or Monday according
to your browser's region.

**➕ Plan something** asks:

- **What** — one of your buttons (Bath, Medicine, Growth, a button you made),
  a **doctor visit** (see [Doctor visits](#doctor-visits)), or *something of
  my own* with a name and a picture. A dozen common ones — cut nails, vitamin D
  drops, tummy time — fill in with one tap.
- **Which** — for a button with more than one choice on it. **Any** counts
  every entry on that button; naming one — *Vitamin D* on Medicine, *Poop* on
  Diaper — counts only an entry that says so. The line under **What** spells
  out which you have picked.
- **When** — a day, and optionally a time.
- **Repeats** — once, every *N* days, weekly on the weekdays you pick, or
  monthly (on the 31st means the last day of a shorter month). A repeating
  task can have an end date.
- **Remind me** — offered once a time is set. At that time, any device with
  the app open chimes and shows a note with a **Done** button, and a
  notification too where those are allowed. It is a nudge, not an alarm: it
  does not ring until answered, and each device nudges once.
- **Keep ringing until it is done** — offered under *Remind me*. From its time
  the task rings in the same full-screen box an alarm does, and stops by
  itself the moment the thing is logged or ticked off, on any device. *Snooze*
  and *Not today* quiet it on the device you tap them on only — "done" is in
  the log and reaches every phone, "not now" is not. It rings for the baby on
  screen, and only on its own day: an occurrence that went by is a line under
  *Still to do*, not a ring the morning after. This is the one to use for
  "vitamin D at nine" rather than a time-of-day alarm, which rings just as
  loudly but cannot know the drops were given.
- **For** — one baby or every baby, when there is more than one.

**How a task gets ticked.** A task tied to a button is done on a day *that
button was logged* — from the calendar, from the Track screen, or by somebody
who never opened the calendar. The bath is the fact; the tick is read off the
log. Where the schedule names one choice on the button, the entry has to say
it: *Medicine · Vitamin D* is ticked by a dose of vitamin D however it was
logged, and not by a dose of anything else. What decides it is what the entry
says — a medicine's name, a ticked yes/no — never an amount or a colour, so a
120 cc bottle still ticks a schedule planned with the 90 cc button. A task of your own is ticked with **✓ Done**, which writes one entry —
"✅ Cut nails" — into History; deleting that entry un-ticks the day. Either way
there is no second record of what was done to drift out of step with the log.

Under the calendar: **Still to do** holds a one-off that was never ticked
(until it is done or deleted), a doctor's appointment nobody has recorded yet,
and the latest miss of a repeating task of your own — one line, not a queue. **Coming up** shows each schedule once, at its
next turn within a month. **Everything scheduled** is the full list, for
editing. Tapping a task's picture edits its schedule.

**Today's plan** on the Track screen shows today's share with the same
buttons, so the plan is seen where the day is actually lived. With nothing
planned for today the card is not there.

**A button knows its schedule.** A card on the Track screen whose button is in
the calendar carries a 🗓️ pill beside its name: *planned today* until it is
logged, then *next: Sunday*. Tapping it opens the calendar on that day. In
**Setup → Tracked metrics** each row says what its button is planned for, and
the 🗓️ beside **Edit** opens **Plan something** with that button already picked.

**How well a plan was kept** is on the Stats screen: each task of your own has a
chart there, and a button with a schedule has the planned days drawn behind its
own — see [Statistics](#statistics).

Like alarms, reminders run in the page: a phone that has put the tab to sleep
cannot be reached until you come back to it.

## Growth, medicines and vitamins

**Growth** records weight, length and head circumference — the three a check-up
takes. The card opens the form rather than logging on one tap, because a
measurement is numbers you have to type.

Each charts as a **curve**: a line with a dot per reading, on an axis that frames
the range instead of starting at zero, and gaps rather than zeros on the days
nobody measured anything. Bars have to start at zero, since their length is the
comparison being made; a newborn going 3.4 to 5.3 kg drawn that way is a flat
line near the top of the plot. Weight and length are on from the start, head
circumference is off — a figure a doctor watches rather than one for a home
screen — and **Setup → Charts from your own buttons** switches it on.

Fields are in kilograms and centimetres, matching the growth references everyone
compares against. To read them in pounds and inches, switch
**Setup → Measurements** to US — see [Metric or US](#metric-or-us). What is
stored stays in kg and cm.

**Medicine** offers the ones a baby is commonly given at home — vitamin D, iron,
a multivitamin, a probiotic, paracetamol, ibuprofen, simethicone, saline drops,
teething gel, an antibiotic. **Other…** takes anything not on the list. Vitamin D
gets a chart from the start, one column per day it was given, so a run of missed
days is a gap you can see; any other item can have the same from Setup.

> **The list is names, not advice.** There is not a dose, an age or a frequency
> anywhere in it, and there will not be. What to give, how much and from what age
> comes from the label and your pediatrician; an app that pre-filled a number
> would be making that decision for them. Listing something is not a
> recommendation to give it.

## Metric or US

**Setup → Measurements** switches the whole app between the two, and the same
buttons sit beside the range picker on **Stats** for flipping a chart while you
are reading it.

**Mix** is the third choice, for a household that is not one system — bottles
in millilitres and the baby in pounds is the ordinary arrangement in Britain,
in Canada, and in plenty of American homes after a hospital stay. It gives one
row per kind of measurement — volumes, weight, length, temperature, and units
of your own if you declared any — each with its own metric/US pair. The first
time you pick it, it starts from whatever was in force, so nothing changes
until you change a row.

Whenever weights are shown in pounds, a **Pounds and ounces** switch appears
under it. On, a weight reads as *7 lb 12 oz* rather than *7.75 lb* in History
and on the Growth form — and is typed the same way, in two boxes. Chart axes
stay in decimal pounds, because an axis has to be one number.

Millilitres become fluid ounces, kilograms become pounds, centimetres become
inches, and °C becomes °F — on the logging forms, in History, on the headline
figures and through every chart and table, including the per-body-weight ones,
which become *fl oz/lb* and *kcal/lb*.

**Nothing already logged is changed by it.** A bottle recorded as 90 cc is 90 cc
for ever; the toggle changes the notation it is written in, the way the clock
setting changes 14:04 into 2:04 PM. That is the only safe version of this
feature: a toggle that rewrote stored numbers would, on its second flip, be
converting values it had already converted, and one mistimed flip would multiply
a month of feeds by 29.6.

So every value stays in the unit its field declares — millilitres, kilograms,
centimetres, minutes — and is converted on the way to the screen and back again
when you type. A number you did not touch is stored exactly as it was, rather
than being rounded through the displayed unit: 90 cc shows as 3 fl oz, and
opening that entry and saving it leaves 90 cc, not 88.7.

Grams, milligrams, micrograms and calories in the **nutrition panel** are left
alone in both systems. They are what a panel is printed in on either side of the
Atlantic, and a US formula tin states protein in grams — turning that into ounces
would make the number unrecognisable against the tin it was copied from. Minutes
are minutes.

### Units of your own

Five units are built in: `cc` and `ml` ⇄ *fl oz*, `kg` ⇄ *lb*, `cm` ⇄ *in*,
`°C` ⇄ *°F*. Any other unit is shown exactly as it was typed, in both systems —
until you declare a pair for it.

**Setup → Measurements → Add a unit pair** takes four things:

| | |
|---|---|
| **Metric unit** | what entries are stored in — `g` |
| **US unit** | how the same amount is written — `oz` |
| **How many make one** | `28.349523125` grams to the ounce |
| **Decimals** | how precisely each side is shown, which also sets how big a step the − and + buttons take |

Grams and ounces, metres and feet, millimetres and inches, kilometres and miles,
and litres and gallons are offered as one-tap starting points, and everything stays editable afterwards. A worked
example under the form reads back as you type — *100 g = 3.53 oz* — which is
what catches a factor entered upside down.

From then on, every number field whose unit is `g` follows the Metric/US switch
everywhere the built-in ones do: the entry form and its stepper, the History
line, the headline figures, and the chart axis, subtitle and table on **Stats**.
The field editor says which it will be as you type the unit in.

**The same rule holds as for the built-ins: the metric side is what gets
stored.** Declaring a pair, editing one, or deleting one changes notation and
never a recorded number — a deleted pair simply stops converting, and the entries
keep the figures they always had. `cc`, `ml`, `kg`, `cm` and `°C` cannot be
redefined, because the buttons that ship with the app store in them and
redefining one would silently rescale a whole history on the way to the screen.

**Then add** is there for the one shape a factor alone cannot express — a scale
whose zero sits somewhere else, as Fahrenheit's does. Celsius is already built
in, so you will almost certainly never need it.

## Tracked metrics

Nobody needs every card. **Setup → Tracked metrics** is a list of tick boxes,
one per button: untick **Sleep** and the sleep card leaves the Track screen, its
tile leaves the overview at the top of it, its chart and headline figure leave
Stats, and it drops out of the History filters. That is the end of it. Nothing
already logged is deleted, nothing is hidden from the export or a backup, and
ticking the box again brings all of it back exactly as it was.

It works on the buttons you invent as well as the eight that ship with the app.

**The order is yours too.** Drag a row by its ⠿ grip and the Track screen
follows: the card you reach for at 3 a.m. belongs at the top, and whatever you
log once a week can sit at the bottom. It saves the moment you let go. With the
grip focused, ↑ and ↓ move the row one place, so the order is reachable without
a pointer at all.

## Nutrition

Every bottle already records how many cc went in. Give the app the nutrition
panel off the tin and it can say what those cc actually amounted to.

**Setup → Nutrition** holds the milk profiles. Nine ship with the app — breast
milk, Bobbie Organic Original, Bobbie Organic Whole Milk, Similac, Enfamil,
Kirkland, Earth's Best, HiPP and whole cow's milk — each carrying its label
values per 100 mL of *prepared* feed. Add your own with **➕ Add a milk or
formula**, or open any of them and correct the numbers.

Renaming a profile does not change the feeds already logged with it: they keep
its nutrition under the new name. Deleting one stops it being offered for new
feeds, but past feeds that used it still count with its numbers.

The two Bobbie profiles are taken straight off Bobbie's own panels for the
14.1 oz cans, which state *"diluted: each 5 fl oz (150 mL) contains 100
calories"* over a per-100-Calorie table. Bobbie's 24 oz and 12.7 oz cans of the
Original are a different recipe — check the tin.

> Treat the built-in profiles as a starting point, not gospel. They are rounded
> label values, brands reformulate without warning, and a European stage 1 is
> not the same product as its American cousin. The tin in your kitchen wins.

**Mind the basis when you type numbers in.** A US infant formula label declares
nutrients **per 100 Calories**, not per 100 mL — so a panel reading "1.2 mg
iron" means 1.2 mg per 100 kcal, which at 20 Cal/fl oz works out to 0.81 mg per
100 mL. Getting that wrong overstates a formula's iron and DHA by about half.
The milk editor has a three-way switch for exactly this, and whichever you pick
you type the numbers **exactly as printed**:

| Switch | For a label that says | What it does |
| --- | --- | --- |
| **per 100 mL** | European tins, per 100 mL of made-up feed | takes them as they are |
| **per 100 Cal** | a US per-100-Calorie table | scales by the Calories per fl oz you give it |
| **per 5 fl oz** | *"diluted: each 5 fl oz (150 mL) contains 100 calories"* | reads that column as one 150 mL bottle and divides by 1.5 |

The per-bottle switch is the one for Bobbie and most US formulas: the label's own
sentence ties one 100-Calorie column to one 5 fl oz bottle, so no Calories-per-oz
guess is needed. Either label basis also converts **vitamin D from IU**, which
is how a per-100-Calorie panel prints it — the field says `IU` while you are on
one. Everything is stored per 100 mL, and each feed is worked out from the cc
you log.

Once it is on:

- The **Bottle** card grows a *What is in it* picker listing your profiles.
  Breastfeeds count as breast milk without being asked.
- **Each profile has its own switch.** Untick the ones you are not using and
  they stop being offered on the Bottle card and in the default picker — a
  shortlist of two beats scrolling past eight at 3 a.m. Entries that already
  name a switched-off profile keep their numbers and still show it when you
  open them, so putting a finished tin away rewrites nothing. One profile
  always has to stay on.
- A **Nutrition** card appears on the Track screen covering the **last 24
  hours** — a rolling window, because at 2 a.m. "today" is four feeds old and
  answers nothing. Mini buttons on it switch to **3 days, 7 days or 30 days**,
  which report a *daily average* rather than a total: that is the only form a
  reference intake can be held against. A window the log cannot fill says
  **"not enough data"** instead of dividing four days of entries by thirty.
- **Setup → Nutrition → Show these nutrients** decides which of the nine —
  energy, protein, fat, carbs, iron, calcium, vitamin D, DHA and sodium — get a
  tile. The rest stay recorded and simply are not shown.
- Put a weight on the baby in **Setup → Babies** and you also get the per-kilo
  figures, which is usually the form the question gets asked in.
- **Tap any tile** for the whole story on that nutrient: how much has gone in,
  the reference intake for a baby that age, which milks contributed it, and why
  that reference is not a target. It follows whichever window the card is set
  to, so the two can never disagree. Hovering gives the one-line version.

Only feeds with a recorded volume can be counted — a nursing session you timed
but did not measure has no cc to scale — so both the card and the charts say
how many feeds they had to leave out rather than quietly implying a smaller day.
Switch the whole thing off with one toggle and nothing else changes.

## Statistics

The **Stats** screen answers the questions that come up at a check-up. One range
picker at the top — **1, 3, 7, 14, 30 or 90 days** — scopes everything below it.
At one day the charts switch from daily columns to **hour by hour**, and the
headline row shows today's running totals instead of a daily average; hours that
have not happened yet are left off rather than drawn as zeros.

| Chart | The question it answers |
| --- | --- |
| **Milk in** | Is intake holding up? With cc/kg/day when a weight is set |
| **Feeds** | How often, regardless of volume |
| **Diapers** | Wet and dirty side by side — the everyday hydration check |
| **Sleep** | Total from timed sleeps, plus the longest stretch. A sleep counts in the hours and days it actually covered, so a night from 21:00 to 06:00 is 3 hours on one day and 6 on the next, and the 1-day view includes last night |
| **Pumped** | cc expressed per day — what came out, kept well away from intake so the bottle it becomes is never counted twice |
| **Nursing by side** | Left against right in minutes — whether one breast is being favoured, and whether that is drifting |
| **Nutrients** | One chart per nutrient you chose to show, each with the reference intake for a baby that age drawn across it |
| **When feeds happen** | The shape of the day, and whether nights are settling |

Above them sits a row of daily averages. Today is deliberately left out of those
averages — a day that is still filling up drags the mean down and makes the
number lie. On the very first day there is nothing else to average, so the row
shows today's totals and says so.

**Charts follow Setup, two ways.** Untick *Sleep* in **Tracked metrics** and its
chart and headline tile disappear along with its card on the Track screen; the
same goes for diapers, feeds and pumping. And **Setup → Statistics** has a
switch per chart for the screens that are simply longer than you want — that one
hides the drawing and nothing else, so the headline tiles stay and every entry
is still recorded. A line under the charts says which are hidden and which
switch did it. Which nutrient charts appear follows **Setup → Nutrition → Show
these nutrients**.

**Buttons you made yourself are charted too**, from the fields they record, with
nothing to set up: a number is added up, a duration is totalled, a yes/no is
counted, and every button gets a plain count of entries per day. They appear
under *Your own buttons* at the foot of the screen, and **Setup → Charts from
your own buttons** has a switch for each. A button you invented arrives switched
on; one that ships with the app arrives off, so the screen does not quietly grow
three charts of bath times.

**Two metrics can share a chart.** Switch on *Put them on one chart* under a
button and its metrics pair up side by side rather than taking a card each —
"In the pram" beside "Carried" answers a question two separate charts only hint
at. Pairing is allowed only where both the unit and the summary agree:
millilitres beside minutes is the one-y-axis rule broken, and a daily total
beside a daily latest is subtler and worse, because the axis looks fine while
the columns mean different things. Readings — a *latest* or an *average*, like
a temperature — never pair: a day nobody measured has no value, and a column
would have to draw it as zero. Pairs are two at a time, because the chart
palette has two slots; a third compatible metric keeps its own chart rather than
being drawn in a colour nobody has checked. The switch names the pairs it will
make before you turn it on.

**Where a pair really adds up, stack it.** *Stack them into a total* makes the
column the sum and the segments the split — right for minutes in the pram beside
minutes carried, wrong for a morning and an evening temperature. It is a
separate switch from combining because it is a stronger claim, and only you know
which of your fields it is true of.

**Tap a day to read it.** On any chart drawn by the day, tapping a column shows
its value, and tapping it again — or clicking it with a mouse, or pressing
Enter on it — opens that day in History, where a column that looks wrong gets
explained.

**The Diary's days are marked.** A ⭐ over a day is a milestone, a 🩺 a doctor
visit and a 💉 a visit where vaccinations were given — so the night after the
two-month jabs explains itself on the sleep chart. *Also in this range*, above
the charts, lists the same days in words, each a tap from History. They are
marked, never counted: no figure on the screen includes one. The switch is
**Setup → Statistics → Diary days on the charts**.

**Since the last visit.** Once a doctor visit is on record, **🩺 Since visit**
sits beside the range picker: every chart from the day of the last visit to
today, which is the stretch a check-up asks about. It counts from the last
visit *before* today, so it still means the previous one on the morning of the
next. If that was more than 90 days ago the charts reach back 90 and the line
under the picker says so. The report's range picker offers the same span.

**The calendar is on the charts too.** A schedule in **Plan** shows up here one
of two ways, according to which kind it is:

- **Tied to a button** — "Bath on Sundays". The button's *Entries per day* chart
  gains a faint column behind each day the calendar had it down for. A filled
  column over it is a day that was kept, a faint one standing alone is a day
  that went by, and a filled one with nothing behind it was not planned at all.
  A schedule that names one choice goes on that choice's chart instead —
  *Medicine · Vitamin D* on the chart that counts vitamin D, where a dose of
  something else cannot fill its column. For a button that ships with the app,
  putting it in the calendar is what switches that chart on; untick it under
  **Charts from your own buttons** if you would rather not have it.
- **A task of your own** — "Cut nails". It gets a chart to itself under *From the
  calendar*: a column on each day it was ticked off, over the same faint columns
  for the days it was planned. A tick counts on the day it was *for*, so nails
  owed since Sunday and cut on Tuesday are Sunday's here exactly as they are on
  the calendar. **Setup → Charts from the calendar** has a switch for each; a
  repeating task arrives switched on and a one-off arrives off, since a single
  appointment is one column.

Under either, one line keeps the score — *Done on 5 of 7 planned days* — counted
the way the calendar ticks: a planned day is kept if the thing was done that day
at all. Today is left out of the score until it is done, for the reason it is
left out of the averages. The table under each chart has a **Planned** column,
so none of this is readable by colour alone. Three things it does not do: the
one-day view has neither the charts nor the overlay, because a schedule is about
days and that view is hours; nothing is drawn past today, which is what the
calendar is for; and a count that shares a chart with another metric (*Put them
on one chart*) is drawn without its plan.

**Pounds and ounces are one measurement.** In the field editor a number field can
name another field as its smaller unit, with how many of it make one whole — 16
ounces to the pound, 12 inches to the foot. The two then count as a single
measure: one chart plotting 7.31 lb rather than two plotting "7" and "4.9",
entries that read *7 lb 4.9 oz*, and the smaller field dropped from the chart
list because on its own it is not a measure of anything. The decimal is what is
stored and charted, because it is the only form an axis can order; the compound
is what you read.

A number that is *measured* rather than accumulated needs to say so. In the field
editor, **On a chart, a day of these is** offers **Total**, **Average** and
**Latest** — pick Latest for a weight or a temperature. Left on Total, a week of
weigh-ins would be added together and the chart would claim a 7 lb baby weighs
21 lb. Choice and colour fields are not charted at all: one colour per option
would need a palette this app deliberately does not have, so those values stay in
the entries, the table twins and the CSV.

Every chart carries three things: a **Table** button that unfolds the same values
as text, a **⬇️ download** button that saves it as a PNG with its title, subtitle
and a footer naming the baby and range, and keyboard-focusable bars. Nothing is reachable by colour or
hover alone. The two series colours are chosen for colour-vision separation
against both themes rather than to match the nursery pastels, which are far too
pale to read as data.

The reference lines on the nutrient charts are references, not targets: for the
first six months most are Adequate Intakes, the observed average of exclusively
breastfed infants. A formula-fed baby will sit well above the iron line by
design. Tap any tile on the **Nutrition** card on Track for the whole story.

None of it is a diagnosis, and a reference note under a chart is not a target to
hit. It is your own log, added up.

**Day pattern** lays each day out across the clock, midnight to midnight, one
row per day: a bar wherever a timed sleep ran and a mark at every feed. Every
other chart adds a day up; this one keeps its shape, so you can watch the night
bars join up and the naps settle into the same place. It shows the latest 14
days of the range, a sleep that crosses midnight is drawn on both rows, and its
table writes the same days out as times. **Between feeds**, among the headline
tiles, is the average time from one feed starting to the next over the range,
with the longest gap under it.

### The report

One chart at a time is the wrong shape for a check-up. **📋 Report**, beside the
range picker, builds a single file with as many charts in it as you want.

It asks three things before it builds anything:

| | |
|---|---|
| **Range** | Its own, independent of what the screen is set to — 1, 3, 7, 14, 30 or 90 days |
| **Measurements** | Its own too, so a household that types in millilitres can hand over a report in fluid ounces without changing the app |
| **Which charts** | Everything the range actually has data for, listed and ticked. The ones your Setup switches already show arrive ticked; the rest are there to add |

Plus two extras: the **summary figures** from the top of Stats at the head of the
report, and the **data tables** under each chart.

What comes out is one self-contained HTML file. Open it in any browser and print
it from there.

- **Every chart expands and collapses**, and so does the table under it. A report
  with nine charts is a wall; one where the chart you are discussing is open and
  the rest are a line each is a document you can hold. **Expand all** and
  **Collapse all** are at the top.
- **Printing opens everything first**, then puts it back the way you had it — a
  collapsed section would otherwise be a section that did not print. Charts are
  vectors, so they print at the printer's resolution rather than the phone's,
  and no chart is split across two sheets.
- **Nothing leaves the file.** No network request, no tracking, no fonts to
  fetch; the only script in it opens and closes sections. Mail it, print it, put
  it in a folder — it will still work in five years.

The charts are the same ones the Stats screen draws, from the same code, so the
report cannot quietly disagree with the screen it came from.

## Alarms

Under **Plan → ⏰ Alarms**; the strip on the Track screen that counts down to
the next one opens it directly. Three kinds, each configurable per baby:

| Mode | Behaviour | Good for |
| --- | --- | --- |
| **After last** | Rings `N` minutes after the last matching entry. Logging one resets the countdown. | "Feed if it's been 3 hours" |
| **Every** | Fixed cadence regardless of activity. | Pumping every 2 hours |
| **At time** | Wall-clock times, e.g. `08:00` and `20:00`. `8:00 PM`, `8pm` and `20.00` work too, and are saved as `20:00`; a line that can't be read is refused when you save. | Vitamin D, medication |

When one fires you get a full-screen card with **snooze** and **dismiss**, plus
**log it now** when the alarm watches a button (which records the event and
resets the alarm). An alarm nobody answers keeps ringing for up to an hour.
Dismissing an *Every* alarm keeps its schedule — the next one is still on the
hour it was due. Quiet hours keep it silent overnight.

Alarms ring even with **Sounds** switched off in Setup: that switch is only for
the chime when something is logged. To silence an alarm, switch the alarm off
or give it quiet hours. The volume slider applies to both.

**It rings in the browser, so a page has to be open.** Allow notifications and
a desktop browser will also show one while the tab is in the background. Phones
pause a page whose screen is locked or whose browser is in the background, and
nothing rings or notifies until you come back to it — so on a phone, keep the
app on screen if you are relying on it.

Notifications need `https://` or `http://localhost`; on a plain
`http://<address>` the Alarms list says they can't work there — see
[SECURITY.md](../SECURITY.md#putting-it-behind-a-proxy). Over HTTPS the app
registers a small service worker whose only job is showing them (Android will
not show one any other way); it caches nothing. If notifications were blocked,
allow them again in the browser's site settings and reload.

The countdown is computed by the server but evaluated in the browser every
second, so an alarm rings on time rather than at the next poll.

## Custom buttons

**Setup → Tracked metrics → ➕ New button** builds a tracked event from scratch:

- **Fields** to record — number (with a unit like `cc` or `°C`), text, choice,
  yes/no, colour swatches, or duration. A field can be conditional on another,
  so it only appears once a related yes/no field is ticked. The unit box says as
  you type whether that unit follows the Metric/US switch, and
  [a pair of your own](#units-of-your-own) can be declared for one that does not.
- **Buttons on the card** — each one is a preset that fills in some fields, so a
  single tap can mean "60 cc of formula" or "wet only". Leave a field blank to
  be asked later.
- **One tap** or **timer** mode, plus its own colour and sound.

The built-in buttons are ordinary entries in the same config, so you can edit
or hide any of them.

Give a custom button a **choice** field fed from your milk profiles and it counts
as a feed everywhere else — the nutrition totals, the intake charts, the feed
counts. A button that merely happens to record an amount (medicine in ml, a bath
temperature) does not, so nothing gets quietly counted as milk.

## Profile locks

Any person can set a 4-digit PIN in **Setup → People → Edit**. Once set, the PIN
is asked for before you can switch to that person, edit their profile, or start
the app as them — so entries don't get logged under the wrong name. An unlock
lasts until the browser tab is closed, and the 🔒 chip at the end of the
people chips re-locks immediately — and moves you to someone without a lock,
or asks for a PIN if everyone has one. Choosing someone under **Who** when
logging or editing an entry never asks for a PIN, so anyone can hand a feed or
diaper over to the person who actually did it.

A timer is filed under whoever started it, whoever stops it; change the person
in the entry afterwards if needed.

PINs are stored as salted scrypt hashes and are never sent to the browser; the
server only answers "yes" or "no", and five wrong guesses trigger a 30-second
lockout. Even so, a four-digit code is a courtesy lock between people who
already trust each other, not a security boundary — see the
[SECURITY.md](../SECURITY.md).

See [SECURITY.md](../SECURITY.md) for what a four-digit PIN is and is not.

## Backup and restore

**Setup → Data** has both halves:

- **Download backup** writes a gzipped bundle —
  `baby-tracker-backup-2026-08-25-1430-0400.json.gz` (local date and time,
  then the offset from UTC) — holding the config and every
  entry, timer and alarm state. It is ordinary JSON inside, so `gunzip -c` on
  it gives you something readable and greppable.
- **Restore from backup** takes that file back. The server unpacks it, reports
  what is inside (entries, babies, people, buttons, alarms) and waits for you
  to confirm before **replacing everything currently stored**. A plain `.json`
  file works too, if you unzipped or hand-edited one.

A bundle also carries a list of **deletions** — the id and time of every entry
that was removed. It is what stops a restore quietly resurrecting entries you
deleted on purpose, and it is the record any future reconciliation between two
copies of a log would need. A backup written by an older release simply has no
such list, and restores exactly as it always did.

Two things worth knowing. The bundle contains the salted PIN hashes, so keep
the file as private as the data folder itself. And before a restore overwrites
anything, the current state is written to `data/pre-restore-<timestamp>.json`
in the same format.

### Automatic backups

**Setup → Automatic backup** turns on a scheduled copy, off until you ask for it.
The server checks every quarter of an hour and writes one when it is due, whether
or not anybody has the page open — no cron entry, no systemd timer, nothing to
install. The file is byte-for-byte the same kind of bundle the download button
produces, so either one restores anywhere.

| | |
| --- | --- |
| **Where** | `data/backups/` by default — beside the journal, so whatever already copies the data folder picks it up |
| **Somewhere else** | Set `BT_BACKUP_DIR` to a NAS mount, a Syncthing folder or a removable disk, and the copies leave this machine on their own |
| **How often** | Daily or weekly |
| **Retention** | The newest 7, 14 or 30; older ones are deleted |

Pruning only ever touches files this app wrote (`baby-tracker-backup-*.json.gz`),
by modification time, so pointing `BT_BACKUP_DIR` at a folder you keep other
things in is safe. The card reports when the last copy was written and says so
plainly when one failed — a mount can go away and a disk can fill up, and a
backup that stopped working without saying so is the worst kind there is.

> A copy of the data folder on the same disk is not a backup; it is a second
> copy of a disk that can fail once. `BT_BACKUP_DIR` is the part that matters.

Either half works from the command line as well:

```sh
curl -OJ http://localhost:8477/api/backup
curl -X POST --data-binary @baby-tracker-backup-2026-08-25-1430-0400.json.gz \
     'http://localhost:8477/api/restore?dryRun=1'     # look inside, change nothing
curl -X POST --data-binary @baby-tracker-backup-2026-08-25-1430-0400.json.gz \
     http://localhost:8477/api/restore                # actually restore
```

## Where the data lives

Everything is in one folder, `data/` beside where the server was started unless
`BT_DATA_DIR` says otherwise:

```
data/
├── config.json    babies, people, buttons, alarms, schedules, milk profiles, settings
├── events.log     one JSON object per line, append-only (milestones and ticked tasks included)
├── timers.json    timers currently running
├── alarms.json    snooze / last-fired state
├── backup-state.json   when the last automatic backup ran, and whether it worked
├── pre-restore-<time>.json   what was there before the last restore
└── backups/       automatic backups, when they are switched on
```

`events.log` is a journal: new entries are appended, edits and deletions are
appended as further lines, and the file is replayed at startup. A crash can
never corrupt earlier entries. Compaction rewrites it as one `add` per surviving
entry plus one `del` per deletion — the deletions are kept, because "this entry
is gone" is a fact and throwing it away is what makes a restore bring deleted
entries back. A tombstone is an id and a timestamp, so a thousand of them is
about sixty kilobytes and they are never pruned. Copying the folder is still the
simplest backup there is.

## HTTP API

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/state?babyId=&days=` | Everything the UI needs in one call; `days` is 1–90, default 7. Sends at most 200 entries per day of the range (never fewer than 1000), with `eventsTruncated: true` when it had to leave some out |
| `GET` | `/api/stream` | Server-sent events; pushes on every change |
| `GET` | `/api/events?babyId=&typeId=&since=&until=&limit=` | List entries, newest first (`limit` defaults to 500). `since` and `until` are ISO instants, both inclusive. Diary milestones are entries of type `milestone`, doctor visits of type `visit`, ticked-off tasks of type `task` |
| `POST` | `/api/events` | Create an entry — `typeId` and `babyId` required; answers `201 {event, rev}` |
| `PATCH`/`DELETE` | `/api/events/:id` | Edit / remove an entry |
| `PUT` | `/api/config` | Replace the whole config. It carries a `configRev`; send back the one you edited and a stale copy gets `409 {code: "config-stale", config, configRev}` with nothing written. A body without `configRev` is not checked |
| `GET` | `/api/timers` | Timers currently running |
| `POST` | `/api/timers`, `/api/timers/:id/stop` | Start / stop a timer (stopping logs the entry). Starting one that baby and button already has running is `409 {code: "timer-running"}`; to re-issue a running timer (switching sides), send `replaces: <timer id>`, which is `409 {code: "timer-gone"}` if that timer was stopped meanwhile |
| `DELETE` | `/api/timers/:id` | Cancel a timer without logging anything |
| `GET` | `/api/alarms` | Every alarm, with when it is next due |
| `POST` | `/api/alarms/:key/{snooze,dismiss,arm}` | Alarm control — snooze takes `{minutes}` (default 10), dismiss takes `{dueAt}` |
| `POST` | `/api/users/:id/{verify,pin}` | Check a profile PIN (`{pin}` → `{ok}`, or `{ok:false, retryAfter}` when locked out) / set or clear one (`{pin, currentPin}`) |
| `GET` | `/api/export.csv?babyId=&typeId=&since=&until=` | Spreadsheet export for scripts: every entry unless narrowed, columns `when, baby, who, what, preset, amount, amount_unit, duration_min, details, note`. The app's own export sheet builds richer files in the browser |
| `GET` | `/api/backup` | Gzipped bundle of everything |
| `GET` | `/api/backup/auto` | Where automatic backups go, and when the last one ran |
| `POST` | `/api/backup/auto/run` | Write one now, ignoring the schedule |
| `POST` | `/api/restore?dryRun=` | Restore a bundle, or just report what is in it |
