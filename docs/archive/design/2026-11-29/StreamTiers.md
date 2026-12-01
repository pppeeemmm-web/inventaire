# Placing a note on another day — days only (29/11)

Pem 29/11, scenario 9 (live): entry 82 moved with precision « mois »; the « Jour » field was pre-filled with today, so it
landed in « novembre 2026 » (event_on 2026-11-01, precision month); the toast said « Déplacée au 29 nov. » and vanished;
nothing on 29/10; from 29/10 the stream would not scroll forward. Mockup: [`StreamTiers.mockup.html`](./StreamTiers.mockup.html).
No SQL.

**Decision (Pem 29/11, « Yes, days only »):** the stream is by day. A note is placed on a day, never on a month or a
year. What runs across days (a thing to keep in mind) is an **idea** (« En faire une idée », IdeasDesign.md 23/11): the
idea gathers its notes from every day. Month / year bands were drawn first and refused (TODO_REFUSED.md). Checked on
live 29/11: one note in the whole Journal had a month precision (entry 82, Pem's test).

## Scenario (steps Pem can check, phone and desk)
1. ⋯ on a note → « Placer sur un autre jour » → « Quel jour ? », an empty date field (max today). « Placer » is grey.
2. Pick 29 octobre → « Placer ». The stream opens on 29 October and rings the note. The message « Placée le 29 octobre
   2026 » stays until OK.
3. Scroll up from there: 30 and 31 October, November… load again, up to today. No pinch (« ↑ Jours plus récents » on
   the top line also does it, for the desk).
4. Writing a note on the desk day page: no « Quand : ce mois / cette année » choice any more; a note is on its day.

## Flow trace
- Input: the move panel (`components/journal/JournalStream.tsx` EntryCard) → `moveJournalEntry('day')`
  (step-b-actions.ts) → SQL `journal_move_entry` (live, unchanged; still accepts month / year, the screens no longer
  send them). Desk composer `JournalDayExtras` → `createJournalEntry`: no precision sent → 'day'.
- Readers: the stream (phone `/hub/today` via JournalPhone, desk `JournalDesk`, idea desk `IdeaDesk` uses EntryCard and
  keeps its old « read the newest days again » after a move), the old day and the new day are read again.
  `event_precision` readers unchanged (journal_scale, listJournalSourceDays, search, idea pages): nothing new writes
  month / year. Entry 82 (Pem's test, the only month-level note) was deleted on live on Pem's order (29/11, with its 2
  links, its move record and its graph node; the no-delete guard stepped past for that one transaction): no note on
  live has a month or year precision any more.
