# Private items on the stream + « Moi / by person » filter (Kaizen #43)

_Design for Pem, 30/11. Status: **Pem's answers in §6; a scope sheet comes before any code.** Mockup: [`StreamPrivate.mockup.html`](./StreamPrivate.mockup.html).
Freeze exception on Pem's word (« design it first and then build it »)._

## 1. What Pem said (30/11)

- « Each person to their own devices »: everyone can hide the private parts of **their own** stream.
- What someone sends to Pem on the Hub stream is **shared with everybody**, never hidden.
- « My stream is made of my private comments and the general stream. »
- Shared is the default; private is chosen item by item (« no, quite the opposite » to private-by-default).
- A filter « only mine », and by team member.

## 2. What exists today (code read 30/11)

- A Journal line already has `visibility` = `team` | `private` (`supabase/sql/journal_entry.sql:25`); the read rule shows a
  private line to its author and admins (`:134`). The stream shows « · privé » on such a line (`JournalStream.tsx:372`).
- **No button sets it.** Nothing in the app writes `private`; the database lets only an admin change it
  (`journal_entry.sql:84`, `journal_step_b2.sql:130`).
- Voice notes, photos and scans have no private marker of their own; in the stream each comes with its Journal line.
- The stream's only filter is the three colours (Création / Affaires / Opérations), kept in the browser.

## 3. The design

**Kind of thing:** a label on an existing record (Journal line) + a view (filter). No new table, no new screen.

1. **Lock on your own item.** In an item's « ⋯ » menu: « 🔒 Rendre privé » / « Rendre visible à l'équipe ». Shown only on
   items you wrote. Works on a Journal line and on what it carries (voice note, photo, scan): the line is the stream item.
2. **Private = only you see it.** On the stream it carries a 🔒 and a faint background; nobody else gets it in the stream,
   the day page, counts, search or the PC's readings.
3. **Shared stays shared:** a line someone writes to Pem, a remark on a work (⚑), a reminder for someone else — no lock offered.
4. **Filter row** beside the colour switches: « Tous · Moi · <each team member> ». « Moi » = my items (shared + private).
   A person = their shared items. Kept per device like the colours.
5. **One door:** `set_journal_visibility(entry, private bool)` on the server — author only, refuses anything else in
   words; corrections of the line follow it.

## 4. What it touches (to list in the scope sheet before code)

SQL: the admin-only trigger on `visibility` becomes « author (or admin) »; the new door; read rules of `journal_entry`,
`stream_mark._stream_entry_readable`, `team_inputs`; whether the voice note / photo / document row itself must follow
the line (Vault, Idées, Bureau IA read them directly). Readers: stream page, day page, counts (`journal_scale`), search,
PC readings (`ai_job_web_privacy`), exports. Phone and desk: same door, same menu.

## 5. Questions for Pem

1. A team member's private item: hidden from **you too**, or do you (admin) still see it? Today you see it.
2. When an item is private, should the voice note / photo / scan behind it also vanish from the Vault, Idées and the
   other screens for others — or only from the stream?
3. The filter by person: also on the phone (one row of names, scrolls sideways), or desk only?

## 6. Pem's answers (30/11, late)

1. A team member's private item is hidden from Pem too: « if they make it private, why should I see it? … as a principle, no. »
2. Elsewhere it does not disappear, it is **locked**: « it shouldn't disappear, but it should be locked. » Ideas may need
   to be private too: « This needs to be thought through. »
3. The filter by person: on the phone too, « if possible, yes ».

Lead's proposal from those answers (to confirm with Pem):
- **Private = only its author**, Pem included.
- **Locked, not gone:** where the item is attached to something shared (a work's documents, the Vault, an idea's links),
  others see « 🔒 Privé · <name> »: no content, cannot be opened, changed or deleted.
- **Stream:** a private item is absent from others' streams; its author sees it with 🔒.
- **Idées:** an idea has no author today (`concept.sql`, team-wide read). A private idea first needs an author column,
  then the same lock; it lives only in its author's Idées.
- **Three slices**, each live on its own: (1) Journal lines + « Tous · Moi · <person> » filter, phone and desk;
  (2) voice notes, photos, scans; (3) ideas.
