# Changelog

Notable changes, newest first. Versions follow [semantic versioning](https://semver.org),
and the version in `package.json` is what the header and the About card display.

## 1.17.1 — 2026-12-27

### Fixed

- **History shows what was pumped each day again.** The line under every date
  now carries the day's pumped total beside its feeds, diapers and sleep —
  *180 cc pumped* — so filtering to **Pump** reads as it did before 1.15.0,
  when the per-day total was dropped along with the old History screen. It is
  the sum of the amounts on that day's pump entries, in your units, and stays
  out of the feed volume.

## 1.17.0 — 2026-12-25

### Added

- **Charts for the calendar's own tasks.** A task of your own in Plan — "Cut
  nails", "Vitamin D drops" — gets a chart on the Stats screen under *From the
  calendar*: a column on each day it was ticked off, counted on the day the
  tick was for, as the calendar counts it. Setup → Charts from the calendar has
  a switch for each; repeating tasks arrive on, one-offs off. The ticks stay
  out of every total and average, as before.
- **What was planned, behind what was done.** Those charts, and the *Entries
  per day* chart of any button the calendar has a schedule for, draw a faint
  column on each day the thing was planned. A line underneath keeps the score
  — *Done on 5 of 7 planned days* — the table gains a Planned column, and the
  printable report carries all of it.

- **Tap a day on a chart to open it in History.** A second tap on a column —
  or a click, or Enter — goes to that day's entries.
- **The Diary's days on the charts.** A ⭐, 🩺 or 💉 over the day of a
  milestone, a doctor visit or a vaccination, on every chart drawn by the day
  and in the report, with the same days listed in words above the charts.
  Marked, never counted. Setup → Statistics → Diary days on the charts.
- **Since the last visit.** A range beside the day counts on Stats and in the
  report: from the last doctor visit before today to now, up to 90 days.
- **A button knows its schedule.** Its Track card says *planned today* or
  *next: Sunday* and opens the calendar there; its row under Setup → Tracked
  metrics says what it is planned for and has a 🗓️ that plans it.
- **Keep ringing until it is done.** A timed task can ring like an alarm from
  its time until it is logged or ticked off, on any device. Snooze and *Not
  today* are per device.
- **Any, in the planner.** A schedule on a button with several choices can be
  for any of them, and that is now what a new one starts as.

### Changed

- A button that ships with the app (Bath, Medicine) now has its chart switched
  on once the calendar has a schedule for it. The switch under Setup → Charts
  from your own buttons still turns it off.
- **A schedule that names a choice now means it.** *Medicine · Vitamin D* used
  to be ticked by any medicine logged that day; it now takes an entry that says
  Vitamin D. The planner used to pick a button's first choice when none was
  chosen, so a schedule made that way reads as that choice: open it and pick
  **Any** if every entry should count. Amounts and colours never narrow a
  schedule — a bottle planned with the 30 cc button is still ticked by any
  bottle.

## 1.16.0 — 2026-12-23

### Added

- **Doctor visits.** A dedicated entry for a check-up, a vaccination
  appointment, a sick visit, a specialist, urgent care or the dentist: the
  doctor and clinic, the vaccinations given and the tests done (tick them from
  a list, or type your own), weight, length and head circumference, a large
  box for the after-visit summary from the clinic's portal, your own notes,
  and the next appointment. Recorded from a new card on the Track screen or
  from **Diary → Health**.
- **A health record.** Diary → Health reads the visits back as a vaccination
  record — every dose of each vaccine with its date and the baby's age — plus
  tests, appointments and the visits themselves, with a printable
  self-contained page and a spreadsheet export. The lists are names, not a
  schedule: nothing is ever shown as due, late or missing.
- **Appointments on the calendar.** A next visit entered on the form, or
  planned on its own, is a calendar entry with a **Record** button that opens
  the visit form filled in; saving the visit ticks it off, and moves it if the
  visit happened on another day. An appointment is mentioned the day before
  and on the day, and one that passed unrecorded stays under *Still to do*.
- **Black (OLED) theme.** The dark theme on a true black background, with
  hairlines in place of shadows and no tint behind the page. Under Setup →
  Look & feel, and in the header button's cycle.

### Changed

- Measurements typed on a visit are also saved as a Growth entry, so the
  growth curves include them.
- A doctor visit is an ordinary entry of type `visit`: in every backup, in
  History and its search, in exports, and left out of Statistics. Like a
  milestone, a back-dated one does not count as the start of the care log.
- The calendar's one-tap suggestions for a doctor's appointment and a
  vaccination now create an appointment rather than a plain task.

## 1.15.0 — 2026-12-23

### Added

- **History goes all the way back.** Ranges of today, 7, 30 and 90 days, or
  **All**; jump to any single day and step either side of it; search notes and
  entries across the whole range; a one-line summary under each day (feeds,
  volume, diapers, sleep) with the baby's age that day. A long log is drawn a
  fortnight at a time with **Show older days**.
- **An export sheet.** Any range including all time, one baby or all, any set
  of buttons, in three shapes: every entry as a CSV with one column per field,
  a day-by-day summary CSV, or JSON. Files are built in the browser, carry a
  byte-order mark for Excel, and neutralise cells a spreadsheet would run as a
  formula. `/api/export.csv` is unchanged and gains optional `typeId`, `since`
  and `until`; `/api/events` gains `until`.
- **Diary.** A new tab: about ninety firsts and milestones to record with one
  tap each, a timeline with the baby's age at every moment, a numbered word
  list, moments of your own, and a printable self-contained diary page. The
  ages shown are descriptions, not deadlines — nothing is scored or marked
  late.
- **Plan: a calendar and scheduled tasks.** Schedule one of your buttons or a
  task of your own — once, every *N* days, weekly or monthly — with an optional
  time and reminder. A task tied to a button is ticked when that button is
  logged; a task of your own is ticked with one tap and shows in History. The
  month view marks done, to do and missed, plus milestones and month-birthdays,
  and **Today's plan** appears on the Track screen when there is one.
- **Units, one kind at a time.** **Setup → Measurements → Mix** picks metric or
  US separately for volumes, weight, length and temperature, and **Pounds and
  ounces** reads and types a weight as *7 lb 12 oz*.
- **Two additions to Stats.** A **Day pattern** chart lays each day out across
  the clock — sleep as bars, feeds as marks, a row per day — and a **Between
  feeds** tile gives the average and longest gap. The chart has its own switch
  under Setup → Statistics.

### Changed

- **Alarms moved into the Plan tab**, beside the calendar, so the bar holds six
  tabs: Track, History, Diary, Plan, Stats, Setup. The ringing count is on
  Plan, and the countdown strip on Track opens the alarm list directly. A
  device that was last on Alarms reopens there.
- The Track screen and History now each keep their own slice of the log;
  History no longer changes how much the Track screen loads.
- A milestone and a ticked-off task are ordinary entries (types `milestone`
  and `task`), so they are in every backup and restore with no change to the
  backup format. They are left out of Statistics, and a back-dated milestone
  does not count as the start of the care log.

## 1.14.1 — 2026-11-10

### Fixed

- Choosing a person under **Who** when logging or editing an entry no longer
  asks for their PIN, so a caregiver can reassign a feed or diaper to someone
  whose PIN they don't know. The PIN is still asked before logging as a locked
  profile you are switched to.

## 1.14.0 — 2026-11-08

### Added

- **macOS gets a background service.** `install.sh` now sets up a LaunchAgent —
  no root, starts at login, restarts the server if it stops — with `start`,
  `stop`, `restart`, `status` and `logs` working as on Linux. (#30)
- **Alarm notifications on Android, and honesty where they can't work.** Over
  HTTPS or localhost a small service worker shows alarm notifications (Android
  allows no other way); it caches nothing. On plain `http://<address>`, or with
  notifications blocked, the Alarms screen now says so. Phones still pause a
  page in the background, so an alarm cannot ring on a locked phone. (part of #60)
- At-time alarms accept `8:00 PM`, `8pm`, `20.00` and similar, saved as
  `20:00`; unreadable times are refused on save, and ones already saved in
  12-hour form now ring. (#57)

### Fixed

**Your data**

- **A power cut mid-write no longer loses the next entry.** A torn last line
  in `events.log` is set aside to `events.log.torn-<time>` at startup instead
  of swallowing the entry written after it. (#39)
- **A write that fails no longer shows as saved.** Entries, timers, alarms and
  Setup reach the disk before memory, so a full or read-only disk leaves
  nothing half-done, and a stopped timer is never lost. (#43)
- **Two phones editing Setup can no longer undo each other.** A save made from
  an out-of-date copy is refused, the screen reloads, and you are asked to make
  the change again. (#42)
- **A stale "Switch side" or Start tap no longer revives a finished feed** or
  replaces a timer another phone is running. (#46)
- **Editing an entry keeps what you didn't see**, such as the breast a feed
  started on, and fields hidden by *show if* are no longer saved. (#47, #48)
- **Renaming or deleting a milk profile no longer changes past feeds'
  nutrition.** Entries now remember the profile itself (`milkId`), old names
  are kept as aliases, and deleted profiles are retired rather than dropped.
  (#54)

**Alarms**

- **"Every" alarms** no longer ring from the moment they are armed and again
  straight after Dismiss. (#40)
- **New time-of-day alarms** keep ringing for an hour when the slot is missed
  by a few minutes, instead of skipping to tomorrow. (#41)
- **Alarms ring with Sounds switched off** — that switch is for the logging
  chime. (#50)

**Screens**

- **Sleep counts in the hours and days it covered**, so the 1-day view
  includes last night and an overnight sleep is split across both days. (#58)
- Chart subtitles and two form attributes escape what you typed, so a button
  option can no longer inject markup. (#52)
- Choice options in emoji or non-Latin script get their own chart counts
  instead of sharing one. (#55)
- Closing the button editor without Cancel no longer keeps the abandoned edit
  for next time. (#56)
- Readings (latest/average) are no longer paired into a chart that drew empty
  days as zero; the first day shows today's totals instead of a one-day
  "average"; Stats picks up a new entry straight away; the `ml ⇄ tsp` and
  `kg ⇄ st` unit starters, which could never be saved, are gone. (#59)
- The screen no longer stays on data from before your own change when a
  refresh was already under way. (#49)
- History says when a long range was trimmed instead of silently dropping the
  oldest days. (#45)
- Locking a profile moves off it, and picking a locked person under *Who*
  asks for the PIN. (#51)
- A stopped timer stays with whoever started it, and "Yesterday" is right in
  the hour after clocks spring forward. (#53)
- Backup names use local time with the UTC offset, so an evening backup no
  longer carries tomorrow's date. (#44)

**Server**

- **A malformed request no longer stops the server.** A stray `%` in a URL or
  an odd `Host` header threw outside any handler and ended the process; it is
  now answered with 400. (#38)

**Installers**

- **The installers no longer delete a directory that is not theirs.** Pointing
  `--dir` (`-Dir` on Windows) at a folder that already held anything other than
  the app — `~/Documents`, say — used to wipe it. Now they refuse, and refuse
  outright to use your home directory or anything above it. A new copy is
  fetched beside the old one and swapped in only once it is complete, so a
  failed clone or download leaves the existing install alone. (#27)
- **Entries can no longer be inside the application directory.** A data or
  snapshot directory inside `--dir` was deleted by `uninstall` (even without
  `--purge`) and by an update; the installers now refuse that layout and, for
  an existing install, say how to move the data out first. `uninstall` also
  checks that what it is about to delete is the app and, with `--purge`, the
  data, before it touches the service. (#28)
- On a Mac without the Command Line Tools, the one-line install falls back to
  downloading the app instead of failing at the placeholder `git`. (#29)
- A failed update no longer leaves the service stopped: it downloads first,
  then stops, snapshots, switches and starts, and restarts the service if
  anything fails. Local edits in the app directory no longer abort it. (#31)
- `update --branch` can switch branches. (#35)
- Installing or updating without git no longer ends with *"tmp: unbound
  variable"* and exit code 1. (#34)
- Windows: `status`, `stop`, `restart` and `update` find the running server;
  later commands remember `-Port`, `-Listen`, `-Dir` and `-Data`; the task
  restarts the server after a crash. (#32, #33, #36)
- Smaller fixes: paths with spaces, `--system` remembered, `--port` without a
  value, hints that named the wrong script or dropped the host, snapshots
  beside a custom data directory, and `-Purge` reporting a removal that
  failed. (#37)

### Docs

- **The install instructions now work on a fresh Mac.** They no longer assume
  Homebrew: Node comes from the nodejs.org installer, and git from
  `xcode-select --install`, since the `git` a Mac ships is only a placeholder.
- The README, manual and install guide were checked against the code:
  `BT_BACKUP_DIR` is documented, the HTTP API table lists every route, the
  printable report and metric/US units are mentioned where features are listed,
  and claims about alarms in a background tab and installing as an app now say
  what they need.
- The README links to Buy Me a Coffee.

## 1.13.0 — 2026-09-06

### A printable report

- **📋 Report**, beside the range picker on Stats, builds one file with as many
  charts in it as you want. One chart at a time is the wrong shape for a
  check-up, and a screen you have to scroll is the wrong shape for a
  conversation.
- **It asks three things first**, each independent of what the screen is set to:
  a **range** (1 to 90 days), **metric or US** — so a household that types in
  millilitres can hand over a report in fluid ounces without touching the app —
  and **which charts**. Everything the chosen range actually has data for is
  listed and tickable; the ones your Setup switches already show arrive ticked,
  the rest are there to add. Changing the range relists, because a button used
  twice in March has a chart over 90 days and none over 7.
- Optionally the **summary figures** from the top of Stats, and the **data
  table** under each chart.
- **Every chart in the report expands and collapses, and so does its table.** A
  report with nine charts is a wall; one where the chart you are discussing is
  open and the rest are a line each is a document you can hold. **Expand all**
  and **Collapse all** sit at the top.
- **Printing opens every section first and puts them back afterwards** — a
  collapsed section is a section that did not print. There is deliberately no
  CSS trying to do this: a shut `<details>` hides its contents through the
  browser's own shadow DOM, and neither `display` nor `content-visibility` on the
  children reaches it. It was tried, and it printed a page of empty headings.
- **One self-contained HTML file, not a PDF and not a folder of images.** A PDF
  needs a library larger than this whole application. A folder of PNGs throws
  away every number, and a chart's table is the part a clinician reads off. HTML
  keeps the charts as vectors, so they print at the printer's resolution rather
  than the phone's; keeps every figure as text, so it can be searched, copied and
  read aloud; and opens in anything. No network request, no tracking, and the
  only script in it opens and closes sections.
- Page breaks never fall inside a chart, and the on-screen tools are not printed.

### Changed

- **`chartSections()` is now the single list of what Statistics can draw**, read
  by both the screen and the report. Each chart builder returns its parts — the
  title, the plot, the note, the table twin — and two assemblers render them: the
  screen's card and the report's expandable section. Before this the screen was a
  template of conditionals that a report would have had to reproduce, and
  reproduce again every time a chart was added. Verified as a pure refactor: the
  rendered Statistics screen is byte-identical across three ranges and both unit
  systems apart from the new Report button.
- Handing the user a file is now `saveFile()` in `api.js`, beside the rest of the
  platform seam, rather than a helper inside `charts.js`.

### Fixed

- **Chart images could never be downloaded in the Android app.** `<a download>`
  is silently swallowed by a WebView — there is no download manager behind it and
  no `DownloadListener` was registered — so the ⬇️ button on every chart did
  nothing at all, with no error anywhere. The bytes now go through the bridge and
  land in **Downloads**, the same road the CSV and the backup already take. The
  report would have inherited exactly the same silence.
- `tools/sync-web-assets.sh` now fails the build if the assembled `api.js` has no
  `saveFile` export, because a missing one is invisible until somebody taps a
  download button.

## 1.12.0 — 2026-09-05

### Metric or US

- **A Measurements switch**, in a Setup section of its own. Millilitres become
  fluid ounces, kilograms pounds, centimetres inches, °C becomes °F — across the
  logging forms, History, the headline figures, and every chart, axis and table
  twin. The per-body-weight figures follow: *cc/kg/day* becomes *fl oz/lb/day*,
  and *kcal/kg* becomes *kcal/lb*.
- **The same switch sits beside the range picker on Stats.** One setting and one
  config key, put where the numbers it governs are: reading a chart is exactly
  when you want the other notation, and walking to Setup and back to get it
  loses your place. It began as a row inside *Look & feel*, which put the one
  setting governing every number on every screen below four sub-lists of chart
  switches.
- **Nothing already logged changes.** A bottle recorded as 90 cc stays 90 cc;
  only the notation changes, the way the clock setting turns 14:04 into 2:04 PM.
  A toggle that rewrote stored numbers would be converting already-converted
  values on its second flip, and one mistimed flip would multiply a month of
  feeds by 29.6.
- **A value you did not touch is stored exactly as it was.** 90 cc shows as
  3 fl oz; opening that entry and saving it leaves 90 cc rather than the 88.7
  that rounding through the displayed unit would give. Editing a number does
  convert it back — typing 4 fl oz stores 118.294 cc.
- **Grams, milligrams, micrograms and calories are not converted**, in either
  system. They are what a nutrition panel is printed in on both sides of the
  Atlantic; a US formula tin states protein in grams, and ounces would make the
  figure unrecognisable against the tin it was copied from. Minutes are minutes,
  and a unit you invent for your own field passes through untouched.
- A field that declares its own smaller unit — pounds with ounces — keeps the
  notation it was given. It has already said how it wants to be read.

### Units of your own

- **Setup → Measurements → Add a unit pair.** Five pairs are built in because a
  baby tracker cannot ship without them; the rest are unguessable, since whether
  a *Solids* button counts grams or millilitres is a fact about the household.
  Declare the metric unit, the US unit and how many of the first make one of the
  second, and every number field using that unit follows the Metric/US switch
  everywhere the built-in ones do — the entry form and its stepper, the History
  line, and the chart axis, subtitle and table on Stats.
- **A chart of it comes free.** The generic chart builder already draws any
  number field a button records; giving that field a declared unit is what makes
  its axis, its caption and its table read in the notation the rest of the screen
  is in, rather than standing still in one while everything around it flips.
- Grams ⇄ ounces, kilograms ⇄ stone, metres ⇄ feet, millimetres ⇄ inches,
  kilometres ⇄ miles, millilitres ⇄ teaspoons and litres ⇄ gallons are offered
  as one-tap starting points rather than shipped as defaults — a config that
  arrived with seven pairs nobody asked for would be noise, and one of them would
  eventually be wrong for somebody. All stay editable afterwards.
- **A worked example reads back as you type** — *1 g = 0.04 oz · 100 g =
  3.53 oz* — which is what catches a conversion factor entered upside down before
  it reaches a chart.
- **The stored side is still the metric one, always.** Adding, editing or
  deleting a pair changes notation and never a recorded number; a deleted pair
  simply stops converting and the entries keep the figures they always had.
  `cc`, `ml`, `kg`, `cm` and `°C` cannot be redefined, because the shipped
  buttons store in them and shadowing one would silently rescale a whole history
  on the way to the screen. A pair in the config that tries — only reachable by
  hand-editing `config.json` — is ignored, and the row in Setup says so.
- **The field editor says which it will be as you type.** The unit box stays free
  text, because a unit nobody anticipated has to remain typeable, but it now
  offers the ones that convert and says in a line underneath whether this one
  will follow the switch.
- `roundCanonical` derives its storage precision from the unit rather than
  rounding everything to three decimals, which is what its own comment had
  always claimed and what a declared pair with a finer metric side needs.

### Fixed

- **Chart switches for number fields and choice options had a blank
  description.** Setup → *Charts from your own buttons* looked up its hint by the
  metric's kind against a table whose only quantity branch was keyed `sum` — a
  value no metric has ever had — so every number field and every choice option
  on that screen described itself with an empty line. The hints now key off the
  kind *and* the aggregation, and quote the unit as the chart will draw it.
- **A chart subtitle quoted the stored unit while the axis beside it used the
  shown one.** With Measurements on US, a custom button's chart read "Added up
  over the day · cc" under an axis labelled *fl oz*, which looks like a broken
  conversion rather than a caption.
- **Readings of zero or below no longer vanish from their chart.** Presence was
  tested as "the value came out above nought", so a temperature of 0 °C, or
  anything genuinely negative, was treated as a day nobody measured — and a field
  whose readings are never positive lost its chart entirely. Presence is now
  whether an entry was recorded, which is the question that was meant.
- **A line chart's axis may start below zero.** It was clamped at nought, so
  negative readings were drawn outside the plot.
- **Stats no longer says the "Nursing by side" chart is switched off** in
  households with no nursing button. Every other row in that note is guarded by
  whether the metric is tracked; this one was not.
- **The − and + steppers no longer write 0.30000000000000004 into the box.** The
  result is rounded to the step's own precision.
- Setup → Statistics described the intake and pump charts in `cc` whatever the
  Measurements switch said.
- **The CSV export no longer files every amount under `amount_cc`.** That header
  was true of the bottle and the pump and of nothing else: a button of your own
  recording grams, or anything in a unit you declared, went into a column naming
  a unit it was not in, and a spreadsheet has nowhere else to find out. The
  column is now `amount`, with `amount_unit` beside it carrying whatever the
  field declares. Both exporters changed together, so a CSV from the app and one
  from the self-hosted edition still open the same way.

### Removed

- `settings.volumeUnit`, which had been in the default config since the
  beginning and was never read by anything. `settings.units` is the one that
  does the job.

## 1.11.1 — 2026-09-05

### Fixed

- **A deleted entry no longer comes back when a backup is restored.** Deletions
  were recorded in the journal and then thrown away twice over: compaction
  rewrote the log as one `add` per surviving entry, and a backup bundle had
  nowhere to say that an entry had been removed. Restoring therefore resurrected
  everything ever deleted.
- The journal now keeps a **tombstone** — an id and the instant it was deleted —
  through compaction, and a bundle carries them in a `deleted` list. A bundle
  written by an older release has no such list and restores exactly as before,
  so the backup format stays readable in both directions and its version does
  not move. The restore sheet reports the count when there is one.
- Tombstones are not pruned. A cutoff would be a promise that no copy of the log
  has been out of touch for longer than the window, and nothing here can make
  that promise. An id and a timestamp is about sixty bytes.

This is a correctness fix on its own, and it is also the precondition for the
two sides of the app ever reconciling their logs: without a record of what was
deleted, a delete on one side is invisible to the other and the entry returns.

## 1.11.0 — 2026-09-05

### Growth

- **A Growth button**: weight, length and head circumference, the three a
  check-up records. It opens the form rather than logging on one tap — a
  measurement is numbers you have to type, and a button that saved an empty one
  would be worse than none. New `form` mode, available to any button you make.
- **Measurements now draw as curves, not columns.** Anything summarised as
  *Latest* or *Average* gets a line with a dot per reading and an axis that
  frames the range instead of starting at zero. Bars have to start at zero
  because their length is the comparison; a newborn going 3.4 to 5.3 kg drawn
  that way is a flat line near the top of the plot. Days with no reading are
  gaps, not zeros.
- Weight and length are charted from the start. Head circumference is not — it
  is a figure a doctor watches, not one to put on a home screen unasked.
- Kilograms and centimetres, matching the references everyone compares against.
  For pounds and ounces, set the unit to `lb` and give the field a smaller unit
  of 16 — the pairing added in 1.10.0.

### Medicines and vitamins

- **The Medicine button now offers the usual ones** — vitamin D, iron, a
  multivitamin, a probiotic, paracetamol, ibuprofen, simethicone, saline drops,
  teething gel, an antibiotic — so the common one is a tap rather than eleven
  letters typed one-handed. **Vitamin D** also gets its own preset.
- **Names only.** There is not a dose, an age or a frequency anywhere in that
  list and there will not be: what to give, how much and from what age comes
  from the label and the pediatrician, and an app that pre-filled a number would
  be making that decision for them. Listing something is not a recommendation to
  give it.
- **Choice fields are charted after all — one chart per option.** The old
  objection was to putting every option on one chart, which needs a colour per
  option where the palette has two. Counted separately there is no such problem.
  Vitamin D is charted from the start: one column per day it was given, so a run
  of missed days is a gap you can see.
- **`Other…` on any choice field**, so a curated list never becomes a cage, and
  a value that is not on the list any more stays readable on the entry that has
  it.

### Fixed

- A column chart no longer draws its peak label when the peak *is* the axis
  ceiling — it was clipped into the top padding and sat on top of the average
  line's label. The top gridline already states the number. A yes/no counted per
  day hit this every time.

### Config

- **Version 6.** The growth button, and the medicine field turned from free text
  into a picker. Both additive, in `ensureGrowthAndMedicines()` beside
  `ensureSideFields()`, so all three editions run the same one. A medicine field
  somebody had already customised is left alone.

## 1.10.0 — 2026-09-05

### Charts from your own buttons

- **Pounds and ounces are one measurement, not two.** A number field can now
  name another as its smaller unit, with how many make one whole. The pair then
  charts as a single measure — 7.31 lb, a growth curve — instead of two charts
  plotting "7" and "4.9" and asking the reader to combine them. Entries read
  *7 lb 4.9 oz*, and the smaller field stops being offered as a chart of its
  own, because on its own it is not one. Works for feet and inches, stone and
  pounds, anything everyday use splits in two.
- **A combined pair can be stacked into a total.** Where the two really are
  parts of one thing — minutes in the pram, minutes carried — the column becomes
  the sum and the segments the split, with the total labelled and carried in the
  table twin. A separate switch from combining, because it is a stronger claim:
  side by side says the two are comparable, stacking says they add up.
- The stacked columns keep the house rules: a 2px gap in the surface colour
  between segments rather than a stroke, and the rounded cap only on the top
  one, so a stack still reads as a column anchored to the baseline.

## 1.9.0 — 2026-09-05

### Charts from your own buttons

- **Two metrics can now share one chart.** *Put them on one chart*, under each
  button in **Setup → Charts from your own buttons**, pairs them side by side
  instead of giving each a card of its own — "In the pram" beside "Carried"
  answers a question that two separate charts only hint at.
- **Only where it is honest.** A pair has to agree about both things a y-axis
  asserts: the unit, and how a day of the numbers was reduced to one. Minutes
  beside millilitres is the "one y-axis, never two" rule broken; a daily total
  beside a daily latest is subtler and worse, because the axis looks right while
  the columns mean different things.
- **Two at a time.** The chart palette has two slots, stepped separately for
  light and dark and checked for colour-vision deficiency. A third compatible
  metric keeps a chart of its own rather than being drawn in a colour nobody has
  validated.
- Grouped rather than stacked, which is what the diaper and nursing charts
  already do. Stacking would assert that the two add up to something — true for
  left and right minutes, false for a high and a low temperature, and nothing
  here can tell which pair it has been handed.
- The switch says which of your metrics will pair *before* you turn it on, and
  is not offered at all on a button where nothing can.

## 1.8.0 — 2026-09-04

> Numbered 1.8.0 rather than 1.7.0 so that this and the Android package, which
> takes its version from this file's `package.json`, describe the same release.
> 1.7.0 was an Android-and-website release with no changes to the self-hosted
> app, so it has no entry here.

### Nursing, side by side

- **A breastfeed timer now times each breast separately.** The running card
  shows a clock per side with the one currently feeding ticking, and **Switch to
  left/right** banks the side that was running and starts the other. The saved
  entry carries `leftMin` and `rightMin` alongside the total, both editable
  afterwards like any other field.
- **The card says which side to start on next** — `next: right` beside the
  button — by alternating from whichever side opened the last feed. Entries
  record `firstSide`, so the suggestion follows what actually happened rather
  than what was suggested.
- Mid-feed segments are kept in the browser doing the feeding rather than sent
  to the server on every switch, so a switch is instant and works with no
  network. A feed started in one browser and stopped in another falls back to
  what it recorded before per-side timing existed: a total and the side it began
  on.
- New chart, **Nursing by side**: left against right in minutes, with a headline
  tile for nursing time a day and the share on the left.

### Charts from buttons you made yourself

- **Any button without a chart of its own now gets one built from its fields** —
  a number added up, a duration totalled, a yes/no counted, and a plain count of
  entries per day for every button. **Setup → Charts from your own buttons** has
  a switch per metric. Buttons you invented arrive on; the ones that ship arrive
  off, so nobody who never opened Setup finds three new charts of bath times.
- **Fields can say how a day of them combines**: *Total*, *Average* or *Latest*,
  in the field editor. Latest is what a measurement wants — left on Total, a
  week of weigh-ins would add up and claim a 7 lb baby weighs 21 lb.
- Choice and colour fields are deliberately not charted: one colour per option
  would need a palette this app does not have, and inventing one would undo the
  colour-vision checking the two existing series were chosen for. Setup says so
  rather than leaving the omission to be noticed.

### Automatic backup

- **The server can now back itself up on a schedule**, off until you turn it on
  in **Setup → Automatic backup**. It checks every quarter of an hour and writes
  when due, whether or not anybody has the page open — no cron entry and no
  systemd timer to add.
- **`data/backups/` by default**, beside the journal it came from. Set
  `BT_BACKUP_DIR` to a NAS mount, a synced folder or a removable disk and the
  copies leave the machine on their own, which is the part that makes them a
  backup rather than a second copy of a disk that can fail once.
- Daily or weekly, keeping the newest 7, 14 or 30. Pruning goes by modification
  time rather than filename — the name carries a UTC date and a local clock,
  which is not monotonic in every timezone — and only ever touches files this
  app wrote, so a folder with other things in it is safe.
- The file is the same bundle **Download backup** produces, so either restores
  anywhere. New: `GET /api/backup/auto` and `POST /api/backup/auto/run`.

### Fixed

- **A long baby name no longer breaks out of its chip.** One
  "Wolfeschlegelsteinhausenbergerdorff" made a pill 335px wide on a 374px
  screen, pushing the person chips off the end of the strip and spilling its own
  text past the border it sits in. Names now ellipsize at a ceiling that widens
  on a bigger screen, with the whole name still in the tooltip and the
  accessible label.
- **The chip strip keeps its scroll position.** The header is rewritten on every
  render, including the background refresh every twenty seconds, which snapped
  the strip back to the start mid-scroll. On a first paint it now opens on the
  selected baby instead, which with several babies could otherwise be off the
  right-hand edge with nothing saying so.
- Long names wrap rather than widening the card on the Track hero and in Setup's
  lists.

### Config

- **Version 5.** A timer button that records a Left/Right side gains `leftMin`
  and `rightMin` fields. The step lives in `lib/defaults.js` as
  `ensureSideFields()` rather than inside the migration, so it can be shared
  with builds that cannot run `lib/store.js`.

## 1.6.0 — 2026-08-28

### Nutrition

- **The Nutrition card now covers a rolling 24 hours**, not the calendar day.
  At 2 a.m. "today" is four feeds old and answers nothing. Mini buttons on the
  card switch it to **3 days, 7 days or 30 days**, which report a *daily
  average* rather than a total — the only form that can be held against a
  reference intake, which is a per-day figure. The card fetches its own slice of
  the log, the way the Statistics screen does, since `/api/state` only carries a
  week.
- **A window the log cannot fill says "not enough data"** rather than dividing
  four days of entries by thirty and calling the answer a monthly average. The
  24-hour view is exempt: a log that started this morning is not a problem, it
  is a new baby. `/api/state` gained `firstEventAt` so the card knows where the
  log begins.
- The nutrient sheet behind each tile follows whichever window the card is set
  to — the headline figure, the milks that contributed it, and the wording.

- **Both Bobbie profiles now come straight off Bobbie's own panels** for the
  14.1 oz cans: protein 2.05 g, fat 5.5 g, carbohydrate 10.4 g, calcium 78 mg,
  iron 1.2 mg, vitamin D 75 IU and sodium 25 mg per 100 Calories, over a label
  that reads *"diluted: each 5 fl oz (150 mL) contains 100 calories"*. Dividing
  that column by the label's own 1.5 rather than by an assumed 20 Cal/fl oz
  moves carbohydrate from 7.3 to 6.93 g and sodium from 18 to 16.7 mg per
  100 mL. DHA stays 20 mg/100 kcal, which is Bobbie's spec sheet rather than the
  panel. Bobbie's 24 oz and 12.7 oz Original cans are a different recipe.
- **New profile: Bobbie Organic Whole Milk.** An existing config picks it up
  next to the Original, and a config whose Bobbie numbers are still the shipped
  ones is corrected; anyone who typed in the tin from their own kitchen keeps
  what they typed. Config version 4.

### Setup

- **A third way to type a nutrition panel in: "per 5 fl oz".** For the label
  sentence *"diluted: each 5 fl oz (150 mL) contains 100 calories"* — one bottle
  is one 100-Calorie column, so the editor divides by 1.5 and no
  Calories-per-fl-oz guess is needed. Type the numbers exactly as printed.
- **Vitamin D is converted from IU** on either label basis, which is how a
  per-100-Calorie panel prints it. The field's unit now says `IU` while one of
  those is selected, and the preview line under the panel reports what was
  stored.

## 1.5.0 — 2026-08-28

### Tracked metrics

- **The Track screen's cards can be put in your own order.** Drag a row by its
  ⠿ grip in **Setup → Tracked metrics** and the Track screen follows — the card
  you reach for at 3 a.m. belongs at the top. It saves the moment you let go.
  Arrow keys on a focused grip do the same thing, so the order is reachable
  without a pointer; the drag itself is built on pointer events rather than
  HTML5 drag-and-drop, which does not fire on touch at all.
- **The overview tile now follows the tick boxes.** With sleep switched off it
  was still showing a **Sleep** figure — the one place a metric nobody tracks
  survived. Feeds, cc, wet, poop and sleep each appear only when their button
  is tracked, and the "last feed · last change" line does the same.

### Statistics

- **A chart for pumped milk**, in cc per day (or per hour on the one-day range),
  with the daily average drawn across it and a table twin like every other
  chart. Pumping is deliberately kept away from intake: the bottle it becomes is
  logged separately, and counting both would count the same milk twice. A
  headline tile reports the daily figure beside the others.
- **New: Setup → Statistics**, a switch per chart — milk in, feeds, diapers,
  sleep, pumped and when-feeds-happen. This one only hides the drawing: the
  headline tiles stay and nothing stops being recorded. A metric that is not
  tracked at all has no chart to switch, so its row says what it is waiting for
  instead of doing nothing. The line under the charts now names which switch
  hid what.

### Nutrition

- **Each milk profile has its own on/off switch.** Untick the formulas you are
  not using and they stop being offered on the Bottle card and in the default
  picker — a shortlist of two beats scrolling past eight in the dark. Entries
  that already name a switched-off profile keep their numbers and still show it
  when opened, so putting away a finished tin rewrites no history. Switching off
  the default moves the default to something a bottle can still be logged as,
  and the last profile on offer cannot be switched off.

## 1.4.4 — 2026-08-27

### Documentation

- **A product slide at the top of the README** — the Track screen on a laptop
  and a phone, a month of intake in Stats, and the formula profiles in Setup,
  with the pitch beside them. Every screenshot is the app itself, filled with
  generated demo data; no real entries are in this repository.
- The slide is a page rather than a picture: **[`docs/slide/index.html`](docs/slide/index.html)**
  is a 1600x900 stage sized entirely in one CSS unit, so it scales to whatever
  it is opened in. Edit the copy in the markup, the palette in the `:root`
  block, or swap a screenshot in `docs/slide/assets/`.
- **New `scripts/render-slide.mjs`** redraws `docs/slide/slide.png` — the image
  the README shows — from that page. It drives a headless Chrome over the
  DevTools protocol, so it needs a browser already on the machine and nothing
  from npm. Point `CHROME` at one if it is somewhere unusual, and `--width`
  sets the size of the PNG.

  GitHub strips `<style>`, `<script>` and iframes from Markdown, so a README
  cannot render live HTML; the rendered PNG is what it shows, and the page is
  what you edit.
- **GitHub Pages is on**, serving this repository from `main`, so the slide has
  a live address: **<https://fqazzazee.github.io/ultimate-baby-tracker/docs/slide/>**. The README image links to it.
  The site root renders the README itself.

## 1.4.3 — 2026-08-27

### Fixed

- **The Windows installer aborted on a clone that had actually worked.** `git`
  writes ordinary progress to stderr — "Cloning into …" is not an error — and
  with `$ErrorActionPreference = 'Stop'` in force, `2>&1` turned that into a
  terminating `NativeCommandError`. Reported as
  `install.ps1:128 … NotSpecified: (Cloning into 'C...Tracker\app'…) NativeCommandError`.
  Every external command now runs through one helper that captures stderr as
  plain text and judges success by the **exit code**, keeping the captured text
  for the message when something really did fail. A bad `--branch` now says
  *"Remote branch not found in upstream origin"* instead of nothing useful.
- The bug was specific to **Windows PowerShell 5.1**; PowerShell 7 does not
  raise it, which is why `install.cmd` preferring `pwsh` masked it. The fix
  works on both.
- Native arguments are passed as explicit arrays. Loose tokens like `-C` and
  `--depth` are candidates for PowerShell's own parameter binder before they
  ever reach `git`.
- A missing `LOCALAPPDATA` now says so, rather than failing inside `Join-Path`
  with *"Cannot bind argument to parameter 'Path' because it is null"*.
- `Get-ScheduledTask`, `Get-CimInstance` and `Get-NetIPAddress` are guarded.
  A cmdlet that does not exist raises a command-not-found error, which
  `-ErrorAction SilentlyContinue` cannot suppress, so their absence took the
  whole script down instead of degrading to "no service registered".
- The hints printed on screen name `install.cmd`, which is what the docs tell
  people to run.

### Testing

`install.ps1` is no longer unverified. It now runs start to finish under a real
PowerShell — parse check, `install`, `status`, the installed app answering on
its port, `update`, and a deliberately broken `--branch` to confirm failures are
still caught and explained.

## 1.4.2 — 2026-08-27

### Fixed

- **The Windows installer could not actually be run.** PowerShell's execution
  policy is `Restricted` for a standard user, so `.\install.ps1` failed with
  *"running scripts is disabled on this system"* before it did anything — and a
  `.ps1` that arrived over the internet carries a mark-of-the-web that even
  `RemoteSigned` rejects. The README's advice was to change the machine's policy
  first, which is both an extra step and more than the job needs.
- **New `scripts/install.cmd`**, a two-line launcher that calls the script with
  `-ExecutionPolicy Bypass`. That applies to the single invocation, changes
  nothing on the machine, and still needs no administrator rights. It prefers
  PowerShell 7 and falls back to Windows PowerShell 5.1; the script only uses
  cmdlets both have.
- The Windows install instructions now lead with `install.cmd`, and offer a
  no-clone one-liner that runs the script as a scriptblock — never writing a
  file, so the policy never applies to it.
- Added `.gitattributes`, so `.cmd`, `.ps1` and `.vbs` check out with CRLF and
  `.sh` with LF. A shell script with CRLF endings does not run at all, and a
  batch file with bare LF endings can confuse `cmd.exe`.

## 1.4.1 — 2026-08-27

### Documentation

- **The README is short again** — 446 lines down to 113. It now covers what the
  tool is, how to install it on each platform in three commands, what the five
  screens do, and where your data lives. Everything else moved rather than went:
  - **[SECURITY.md](SECURITY.md)** — the security notice, what a 4-digit PIN
    actually is, why a backup file is as sensitive as the data folder, and the
    worked reverse-proxy setup.
  - **[docs/manual.md](docs/manual.md)** — every screen in detail, tracked
    metrics, nutrition, statistics, alarms, custom buttons, backup and restore,
    the data files, the HTTP API.
  - **[docs/install.md](docs/install.md)** — the full installer reference: every
    flag, where things land on each platform, and what an update does.
- Install instructions are per-platform and copy-pasteable, including a
  `curl … | bash` one-liner and the Node prerequisite for Fedora, Debian,
  macOS and Windows.

### Fixed

- `install.sh` printed unrunnable hints when piped from `curl`, because `$0` is
  `bash` there — every "run this next" line said `bash update`. It names the
  script properly now, and the piped path is tested end to end.

## 1.4.0 — 2026-08-27

### Install it as a service

- `scripts/install.sh` for Linux and macOS, `scripts/install.ps1` for Windows.
  Both handle `install`, `update`, `service add`, `service remove`, `status`,
  `start`/`stop`/`restart`, `logs` and `uninstall`. **Neither needs
  administrator rights.**
- On Linux the service is a **systemd user unit** in `~/.config/systemd/user/`,
  which no root can be asked for. Lingering is enabled so it survives a logout
  and starts at boot; where the policy refuses, the script says so and prints
  the one command that fixes it. `--system` installs a machine-wide unit under
  its own unprivileged account, hardened with `ProtectSystem=strict` and
  `ReadWritePaths` limited to the data directory. Both units pass
  `systemd-analyze verify`.
- On Windows a real Service needs administrator rights, so the installer
  registers a **per-user Scheduled Task** that starts at logon and restarts on
  failure. A small `.cmd` sets the environment and redirects the log, and a
  one-line `.vbs` starts it with no console window — quoting stays in the batch
  file, where it behaves.
- `update` snapshots the data directory, stops the service, fast-forwards to the
  latest revision on the branch, rewrites the unit or launcher in case the Node
  path moved, restarts, and prints the commits it pulled in. The last ten
  snapshots are kept.
- Your entries never live inside the application directory, so an update cannot
  reach them in the first place. The snapshot is belt and braces.
- Where git is present the app is a shallow clone and updating is a fetch;
  without it the installer falls back to the branch archive and says that
  updates will re-download the lot.
- The installer refuses to install under `/tmp` unless told twice: it is cleared
  on reboot, and the app — and possibly the entries — would go with it.
- Once a unit exists it is the record of the port, host and paths, so `status`,
  `restart` and `update` need no flags repeated at them and cannot report a port
  the service is not actually on.
- The user unit deliberately omits `PrivateTmp`. It gives the unit its own
  `/tmp` namespace, which hides the application directory from itself and fails
  as a baffling `200/CHDIR`; the system unit, which installs to `/opt`, keeps
  it.

## 1.3.4 — 2026-08-27

### Charts

- **A chart per nutrient.** Whatever you tick in *Setup → Nutrition → Show these
  nutrients* now gets its own daily chart, each with the reference intake for a
  baby that age drawn across it. Energy keeps its kcal/kg line.
- **Ranges down to one day.** The picker is now 1 / 3 / 7 / 14 / 30 / 90 days.
  At one day the charts switch to hour-by-hour buckets and the headline row
  shows today's running totals rather than a daily average. Hours that have not
  happened yet are left off instead of drawn as zeros — a flat run of empty
  columns to midnight reads as "the baby stopped eating".
- **Charts follow Setup.** Untick a metric in *Tracked metrics* and its chart
  and its headline tile go with it, with a line underneath saying which ones are
  hidden and why. Ticking it back brings them and their history straight back.
- **Every chart has a download button** that saves a PNG carrying the title,
  subtitle and a footer naming the baby, the range and the export date. The plot
  is styled entirely by the stylesheet, so the export inlines the computed paint
  of every mark — a serialised `<svg>` on its own would come out blank.
- Reference and average lines can now share a plot, with labels nudged apart
  when the two land close together.
- A nutrient's own caveat now rides on its chart, not just in the tile's sheet.
  Iron sitting far above its line is the formula being fortified on purpose, and
  the chart says so where the alarming picture is.

### Fixes

- **Daylight saving could drop a whole day.** The daily buckets were walked with
  `Date.now() - i * 86_400_000`, which is not a day when the clocks change: in a
  week spanning the US spring-forward it skipped 8 March entirely and drew 5
  March twice. Buckets are walked as calendar dates now.
- **The energy chart's average disagreed with the headline tile.** The tile
  divided by days-with-data, the chart's average line by every day in the range
  bar today. All per-day figures now come from one function with one
  denominator, so they cannot drift apart.
- **Nutrition counted things that were not milk.** Any entry with an `amount`
  was multiplied by the default milk profile, so a custom button recording
  30 ml of anything added phantom calories. Only the built-in feeds and buttons
  carrying a milk picker count now — and pumping, which is milk going the other
  way, never did.
- The Track screen's hero and the Statistics screen now share that definition of
  "a feed", so their counts agree.
- **Axis ticks land on readable numbers.** A count axis topping out at 10 was
  labelled 0 / 2.5 / 5 / 7.5 / 10; it is 0 / 2 / 4 / 6 / 8 / 10 now, and an axis
  with a ceiling of 1 gets 0 / 1 rather than fifths. A ceiling of 12 is 12
  rather than 12.5.
- The average label on a count chart shows one decimal (`avg 7.5`) while its
  bars stay whole.
- Tooltip listeners are attached once at boot rather than on every render of the
  Statistics screen, which had been accumulating a set per refresh.

## 1.3.0 — 2026-08-27

Built and released together with 1.3.4, which follows it here — the two are kept
apart because they describe different work, not because 1.3.0 ever shipped on
its own. There were no 1.3.1–1.3.3.

### Tracked metrics

- **Setup → Tracked metrics** replaces the plain "Buttons" list with a tick box
  per metric. Untick **Sleep** and its card leaves the Track screen and the
  History filters; nothing logged is deleted, and ticking it back restores the
  card as it was. Custom buttons work the same way.
- The old **Hide**/**Show** pair on a built-in button is gone — the tick box is
  the one control, and the tick and the **Edit** button now sit on every row.

### Nutrition

- New **Setup → Nutrition** section. Milk profiles carry label values per 100 mL
  of prepared feed, so the cc already recorded on a bottle scale straight into
  nutrients. Nine are tracked: energy, protein, fat, carbs, iron, calcium,
  vitamin D, DHA and sodium.
- Eight profiles ship with the app — breast milk, Bobbie Organic Original,
  Similac 360 Total Care, Enfamil NeuroPro, Kirkland Signature ProCare, Earth's
  Best Organic Dairy, HiPP Dutch Stage 1 and whole cow's milk. All are rounded
  label values and all are editable; add your own with **Add a milk or formula**.
- The **Bottle** button grows a *What is in it* picker fed from those profiles,
  so adding a formula in Setup adds it to the picker with no migration.
  Breastfeeds count as breast milk without being asked.
- A **Nutrition today** card on the Track screen shows running totals, and
  **Show these nutrients** decides which of the nine get a tile.
- Babies gained an optional **weight**, which turns on the per-kilo figures
  (cc/kg/day, kcal/kg/day) that a pediatrician usually asks for.
- Feeds logged without a volume cannot be scaled, so the card and the charts
  report how many they had to leave out rather than implying a smaller day.
- The whole feature is behind one toggle and is off the screen entirely when
  switched off.

### Statistics

- New **Stats** tab: milk in per day, feeds per day, wet and dirty diapers,
  sleep per day, energy per day, and feeds by hour of the day — the questions a
  check-up actually turns on. One range picker (7/14/30/90 days) scopes them all.
- A row of daily averages sits above the charts. Today is left out of them: a
  day still filling up drags the mean down and makes the number lie.
- Every chart has a **Table** button that unfolds the same values as text, and
  the bars are keyboard focusable, so nothing is reachable by colour or hover
  alone. The two series colours are stepped per theme and checked for
  colour-vision separation against the card surface.
- Charts are hand-built SVG. No charting library, no build step — same as
  everything else here.

### Layout

- On a screen wide enough for it (1080px and up) the Track screen lays its three
  bands out side by side — the buttons on the left, how the day is going in the
  middle, what just happened on the right — instead of one long scroll. Below
  that width nothing changes.
- Fixed a rule from the 700px breakpoint that let the **⋯** button stretch like
  a preset instead of staying a fixed-width affordance. It only showed once the
  cards had to share a row with something else.

### Spacing and chrome

- Spacing is now a small named scale (`--sp-1` … `--sp-6`, plus `--gap-card`,
  `--gap-row`, `--pad-card` and friends) held in **rem**, so every gap, gutter
  and card padding grows with the reader's text size instead of staying put
  while the words get bigger. Tile grids take their minimum widths in rem too.
  Radii and minimum tap targets stay in px on purpose — one is decoration, the
  other is a physical finger, and neither is typography.
- The rhythm is consistent as a result: cards, timer cards, type cards and
  alarm cards all sit the same distance apart, as do the rows of every list.
- The header is thinner: 161px → 141px on a phone, 115px → 98px on a desktop.
- The header chrome scales with the text too. Tab min-heights, icons, badges and
  chips were in px, so the slack inside a tab shrank away as the label grew;
  they are in `em` now, over a px floor that keeps the touch target honest. The
  header is 141/205px at 16/24px text where it used to be 139/211px with the
  tabs cramped at the larger size.
- The Track screen has room under the header, so the first card no longer starts
  hard against it, and the header background is opaque enough (82% → 93%) that a
  card scrolling underneath does not read through it.
- **It shrinks further once you scroll.** Past the first screenful the brand
  drops its version, the logo and theme button shrink, the tabs turn from
  stacked to side by side and the chips tighten — 141px → 112px on a phone,
  98px → 74px on a desktop, and proportionally the same at any text size. Scroll back to the top and it returns. The two
  thresholds differ (72px down, 24px up) so a header that changes its own
  height cannot flip-flop across a single boundary.
- A `ResizeObserver` keeps `--header-h` in step while that transition runs, so
  the sticky day headings in History stay glued to the header's bottom edge
  rather than jumping once it settles.

### Nutrition tips

- The tiles on **Nutrition today** are now buttons. Hover one and it says how
  much has gone in and how that compares with the reference intake for a baby
  this age; tap one and a sheet gives the full picture — the figure, where it
  comes from, which milks contributed it, and why it is not a target.
- Reference intakes come from the US Dietary Reference Intakes, split at six
  months. Energy is per-kilo and needs a weight on the baby's profile; DHA has
  no infant reference and says so rather than inventing one.
- Three notes worth having in the app rather than in a search box: iron reads
  far above the 0–6 month figure for any formula-fed baby *by design* (that
  figure is the amount in breast milk, and formula is fortified), the iron jump
  at six months is real, and milk alone rarely reaches the vitamin D figure.
- Every sheet carries the same framing: for the first six months these are
  Adequate Intakes — the observed average of healthy, exclusively breastfed
  babies — so being under one is not a deficiency, and only feeds with a
  recorded volume can be counted at all.
- The comparison bar in the sheet is a single hue with no severity colouring.
  A short bar in red would turn a description of well-fed babies into a verdict
  on one.

### Interaction

- Cards, entries, list rows and stat tiles highlight under the pointer. Guarded
  by `hover: hover` so a touchscreen never leaves a highlight stuck on the last
  thing tapped, and drawn with a shadow rather than a transform, which would
  nudge the text and shimmer.
- Tooltips moved into one delegated module wired once at boot. They now work
  anywhere in the app, not just on the charts — and this fixes a leak the Stats
  screen had, where every re-render added another set of listeners.

### Nutrition data fixes

- **Corrected the Bobbie Organic Original profile.** Its iron, DHA and vitamin D
  had been entered as the per-100-kcal figures Bobbie publishes (20 mg DHA,
  1.2 mg iron, 75 IU vitamin D per 100 Calories) without converting to per
  100 mL — overstating each by about half. At 20 Cal/fl oz they are 13.5 mg,
  0.81 mg and 1.27 µg per 100 mL. Energy is 67.6 rather than 68 for the same
  reason.
- A stored config is migrated to match, but **only where the Bobbie numbers are
  still untouched** — anyone who already corrected or tuned their own copy keeps
  it. (`config.json` is version 3.)
- **The milk editor can take label numbers as printed.** A new *per 100 mL /
  per 100 Cal* switch: pick per 100 Cal, give it the Calories per fl oz off the
  panel, and every nutrient you type is converted on the way in, with a live
  preview of what will be stored. US labels are always per 100 Calories
  (21 CFR 107.10); European tins are usually per 100 mL.
- Switching the basis clears the nutrient fields rather than silently rescaling
  numbers that meant something else a moment ago.

### Under the hood

- `config.json` is now version 2. A stored v1 config is migrated on load: the
  nutrition block is seeded and the milk picker is appended to the bottle
  button. The old free-text *Contents* field is left in place, so entries logged
  against it stay readable.
- Backups carry the nutrition block, and the restore prompt now counts milk
  profiles alongside entries, babies and people.
- Setup toggles can address a nested config path (`nutrition.enabled`), not
  just a key under `settings`.

## 1.2.0 — 2026-08-25

- **Download backup** in **Setup → Data** writes a gzipped bundle of everything
  — config, every entry, running timers and alarm state. Plain JSON inside, so
  `gunzip -c` gives you something readable.
- **Restore from backup** reads one back. The server unpacks the file and
  reports what is in it — entries, babies, people, buttons, alarms — and waits
  for confirmation before replacing what is stored. An unzipped or hand-edited
  `.json` bundle is accepted too.
- Before a restore overwrites anything, the current state is written to
  `data/pre-restore-<timestamp>.json` in the same format.
- New endpoints: `GET /api/backup` and `POST /api/restore` (with `?dryRun=1` to
  inspect a file without applying it). Both are unauthenticated like the rest of
  the API, which the README's security notice now spells out.
- The bundle carries salted PIN hashes so that a restore does not silently
  unlock every profile. Keep the file as private as the data folder.

## 1.1.2 — 2026-08-25

- Merge the baby and person selectors into a single strip that sits with the
  tab bar instead of standing as its own band below it. On a phone the chips
  wrap under the tabs; from 700px up they sit beside them. The header is one
  row shorter, which is one row more of the Track screen.
- Drop the "Baby" and "Who" labels and the age line on the baby chips — the
  avatars carry the meaning, the hero card underneath already shows the age,
  and the chips keep it in their tooltip. Screen readers still hear both
  groups, and every chip says what it does ("Track Freddie", "Log as Mom").
- Add this changelog.

## 1.1.1 — 2026-08-24

- Show the author's name in `package.json`, and so in the About card.
- Reunite the deploy guidance with the security notice in the README.

## 1.1.0 — 2026-08-24

- Bring the baby and person selectors back into the sticky header, so the
  brand, theme toggle, tabs and both selector rows read as one block.
- Show the app name and version in the header. Name, version, author, licence
  and repository come from `package.json` and ship with the app state, so
  there is one source of truth.
- Add an About card at the end of Setup, linking to the repository, the README
  and the author, and restating the security posture.
- Add a security notice to the README: no authentication, no encryption, and
  none intended. Deploy behind a reverse proxy, with a worked nginx example
  that keeps the SSE stream unbuffered.

## 1.0.0 — 2026-08-24

- One-tap logging for feeds, diapers, sleep and anything else you define,
  with programmable alarms, plain-text storage and no dependencies.
- Top navigation across Track, History, Alarms and Setup.
- Optional 4-digit profile PINs, stored as salted scrypt hashes.
- Default to port 8477, and fail with a useful message when it is taken.
