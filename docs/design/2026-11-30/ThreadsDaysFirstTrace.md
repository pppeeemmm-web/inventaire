# A note's thread, a link to a day, a person's first trace — design (no build)

Now (2026-11-30): design and mockup only, nothing built from this page. Mockup:
[`ThreadsDaysFirstTrace.mockup.html`](./ThreadsDaysFirstTrace.mockup.html). Comes from the three questions of the
Delacroix reading note ([`2026-11-30_delacroix-journal-hannoosh.md`](../../agent/research/2026-11-30_delacroix-journal-hannoosh.md)
§5) and Pem's answers of 2026-11-30:
1. « It's a matter of linking remarks on the same topic, and in this case on the same note at different dates. So
   there should be ways to check the whole feed, to go back to a specific date, just like SMS feed. »
2. A link to a day: « Yeah, it's a good idea. »
3. The day a person first appears: « why not » → « Now design it to see what it looks like and the scenario. »

The freeze holds: building any of it needs Pem's word (an exception) or waits for after 17 Dec.

## What already exists (read in the code and on live, 2026-11-30)
- **« Ajouter une suite »** (⋯ menu of a stream card, `addJournalSuite`, `app/atelier/(portal)/journal/step-b-actions.ts`):
  a new note written today, linked to the earlier one (`journal_entry_link.relation = 'suite'`), shown under the
  earlier card on its day and on today's page as « suite de … ». From the Journal design of 22/11 (its §2, Hannoosh
  read then). **Never used on live yet (0 suites).**
- `journal_entry_link` already links a note to another note (`target_entry_id`, `suite` | `cite`), a work, an idea or
  a person. No person has been linked from a note yet (0).
- **« aller au » a date** exists on the desk Journal (toolbar). **The phone has none.**
- A work's mentions in the Journal: `readWorkMentions` (one list, oldest first).
- The person page has a timeline (`person-timeline.ts`): moments, orders, payments, shipments, custody, events, kits,
  papers, enquiries, birth / death. **Journal notes that name the person are not in it yet** (open TODO « People »).
- A contact card has no « created on » date.

## A. The thread — « like an SMS feed »

**Kind and home:** a read. Notes stay where they are (each on its own day, principle 9); the thread is a view over
links that exist: `suite` links, and links to the same work, idea or person. No new table, no SQL.

**What changes**
1. **One thread per note.** Every suite points to the first note of its thread (today a suite of a suite points to
   the suite: it will point to the first note, so a thread is one line, not a tree).
2. **« Ouvrir le fil »** on any card that has a suite or is one (a small « ↳ 3 » under the card), and on the work,
   idea and person pages (« Fil de #2410 », « Fil de @Paule »).
3. **The thread opens in place**, under the note, in the stream (Pem 30/11 on the mockup: « collapse a conversation …
   clicking on any part of the bubble should collapse it ») — phone and desk, the same door:
   - « ↳ Fil · 2 suites » under the card unfolds the conversation right there; **a tap anywhere on a bubble folds it
     back** (only its date is a link);
   - the notes as bubbles, oldest at the top, newest at the bottom, like messages, **all on one side** (a diary);
     a team member's bubble carries their name and a plain tint, Pem's the warm one;
   - **where it opens depends on where you open it from** (Pem): from a note on its day → unfolded with that note
     marked; from a work, idea or person page (a topic thread, its own screen) → at the newest;
   - a date bar between bubbles when the day changes (« 12 mars 2026 », « 4 juin 2026 »);
   - each bubble: its text, its links, and two dates when they differ — « placé le 12 mars · écrit le 4 juin »;
   - **tap a date → the Journal opens on that day**, the card ringed (the stream's existing ring);
   - a date bar at the top « aller au … » to jump inside a long thread;
   - at the bottom, the writing line « Ajouter au fil… » (it writes a suite of the first note, today, through
     `addJournalSuite`; `#` / `@` work there as everywhere).
4. **Topic threads** (« remarks on the same topic »): the same view, filled with every note linked to one work, idea
   or person, oldest first. Writing at the bottom writes a note on today's page already linked to that work, idea or
   person.
5. **Phone « aller au »:** the date jump of the desk comes to the phone stream (a 📅 button in its header).

**Scenario (Pem checks)**
1. 12 March, phone: Pem writes « La lumière rasante sur le mur nord… ».
2. 4 June, desk: on that card, ⋯ → « Ajouter une suite » → « Même effet ce matin, plus froid. » The March card now
   shows « ↳ 1 », today's page shows « suite de 12 mars ».
3. 20 June, phone: on the June note, « Ajouter une suite » → « Essai sur toile, voir #2431. » It joins the same thread.
4. Pem taps « ↳ Fil · 2 suites » on the March card: the conversation unfolds under it — three bubbles, three date bars.
5. Pem taps anywhere on a bubble: it folds back to the March card.
6. Unfolded again, Pem taps the date « 4 juin » of the second bubble: the Journal goes to 4 June, the note ringed.
7. On work #2431, « Fil de #2431 » (its own screen) shows the 20 June note and every other note linked to the work, at the newest.

## B. A link to a day

**Kind and home:** a link, like `#` and `@` (principle 13: one picker, a real link row). Home: the record's link
table, as for works and ideas.

**What changes**
1. **A sign of its own: `/`** (Pem 30/11: not `#` — « in the 2000s there are work numbers … there could be
   confusion »; `#2004` stays work 2004). In the shared picker, `/` at the start of a word followed by a date offers
   the day: `/12-03`, `/12 mars`, `/12-03-1999`, `/hier`, `/mardi` → « 📅 jeudi 12 mars 2026 »; a month or a year:
   `/mars 2024`, `/1999`. `/` sits on the first symbols page of the iPhone keyboard. `~` stays the « c. » mark of a
   date box. (The sign is easy to change before the build.)
2. Picking puts a chip « 12 mars 2026 » in the text; tapping it opens the Journal on that day (a month opens the
   month).
3. **The day keeps its backlinks:** the day's header shows « ↩ cité par 2 notes » (Delacroix's dictionary pointing
   back to « agenda 53, 18 mars »); tapping lists them.
4. **SQL (its own OK):** `journal_entry_link` gains `target_day date` + `target_day_precision` (day | month), counted
   in the « one target » CHECK, relation `cite`. Same for the other homes where the shared field writes links
   (work remarks `note_line`, ideas, moments) — listed with the build; where a home cannot hold it yet, the field says
   so instead of saving plain text.

**Scenario (Pem checks)**
1. 4 June, Pem writes « Même lumière que /12-03 » — the picker shows « 📅 jeudi 12 mars 2026 ». He picks it.
2. The note shows « Même lumière que **12 mars 2026** ». Tap → 12 March in the Journal.
3. On 12 March, the day header shows « ↩ cité par 1 note »; tap → the 4 June note.

## C. A person's first trace

**Kind and home:** a read on the person page (People design, `People.md`). No new table, no SQL.

**What changes**
1. **Journal notes that name the person join the timeline** (the open TODO « People » item): every note with an `@`
   link to them, on its day.
2. **The oldest dated item is marked « Première trace »** — whatever it is: a note, a moment, an order, a paper, a
   letter. Its date is the date of the thing (« c. » if guessed), not when it was typed.
3. **The header line:** « Connu·e depuis mars 2024 — première trace : note du Journal » (or « lettre », « vente »…);
   tap → the timeline scrolls to it.
4. Counted by the database (principle 7): the oldest date per source is asked of each source, never read from a
   loaded list. Private items stay hidden from the team as today.
5. Not possible today: « the day the card was created » (a contact has no creation date). If wanted, it starts from
   the day it is added — Pem to say.

**Scenario (Pem checks)**
1. Pem opens @Paule Maroselli. Header: « Connue depuis c. 1999 — première trace : don de #2411 (provenance) ».
2. Bottom of the timeline: that step, marked « Première trace ».
3. For a person met yesterday and named in today's note: « Connu·e depuis le 29 nov. 2026 — note du Journal ».

## Readers and size (for the build, from the code)
- A: `lib/journal/day-read.ts` and `stream.ts` (the « ↳ n » count), a new thread read + `ThreadView` (phone = desk),
  `addJournalSuite` (link to the first note), `JournalPhone` (date jump), work / idea / person pages (one button each).
- B: `LinkPicker` / `LinkedTextField` (date parsing, the 📅 line), `LinkedText` (the chip), the day header in the
  stream, one SQL file, `gen:types`, the archive export (day links as text with their date).
- C: `person-timeline.ts` (Journal source + oldest-per-source), `PersonPage` / `PersonTimeline` (header, mark).
- A and C: no SQL. B: one SQL file. Proof on the copy for each; FR + EN; 375 px.

## Pem's answers (2026-11-30, chat)
1. Bubbles: « Do what looks best » → all on one side, a diary; team bubbles named, plain tint.
2. Where the thread opens: « Depends on the day you open it from » → from a note, unfolded at that note; from a topic
   page, at the newest.
3. Day link: « a specific sign » (work numbers in the 2000s) → `/`.
4. First trace: the date of the thing (« Your proposal »).
5. Build: « Okay, or maybe all at the same time » → one batch for A, B and C, when the freeze allows or on Pem's word.
6. Mockup: « fine »; a conversation folds — a tap anywhere on a bubble folds it (built into the mockup, §A 3).
