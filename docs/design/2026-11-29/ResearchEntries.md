# Research notes as entries in the Hub — scenario (2026-11-29)

Pem: « Streams of research survey done with you, if they end up in MDs, should be included into the hub … shown in
the stream, a very simple notification and the link to it … a hover for preview, or open in a new tab … MDs are
difficult to read, so a formatted version. » · « There needs to be a brain beside mine to keep the overview. » · GO
for the scenario and mockup: [`ResearchEntries.mockup.html`](./ResearchEntries.mockup.html). **No code until Pem has
checked both.**

## 1. Kind and home
A research note is a **document**: its home is the Vault (`document` row + file), like a scan. Kind « recherche ».
No new table: `document.kind` is free text, `doc_date` is the day of the note, `concept_id` already links a document
to an idea, `storage_path` holds the file (the `.md` itself, in the Vault bucket under `research/`). No SQL.
The md file in the repository stays the working copy; the Vault copy is what the Hub shows.

## 2. Scenario (steps Pem can check)
1. Claude finishes a note in `docs/agent/research/` (or a `Survey_*.md` in `docs/design/`) and Pem says « push ».
2. With the push, the note is filed in the Vault: one document, kind « recherche », named by its title, dated by the
   note. Filing the same note again replaces its file and keeps the same document (no duplicate).
3. On that day's page of the Journal stream, phone and desk, one line: « 🔎 Recherche — Prix et discrétion des galeries ».
4. Tap (phone) or click (desk): the note opens in place, formatted — titles, paragraphs, lists, tables, links.
   « Replier » folds it back. « Ouvrir dans un onglet » opens the reading page alone, wide, printable.
5. Desk only: resting the pointer on the line shows the note's first lines.
6. In the Vault the note is in the folder « Recherche »; there Pem links it to an idea (the field that exists).
   The idea's page then lists it with the idea's other documents.
7. A note that changes later: the line stays on its first day; the open note shows « mis à jour le … ».

## 3. Flow trace
- **Input:** a `.md` file in the repository, on push.
- **Writer (new):** one script, service role, `scripts/research-file.mjs`: upload to R2 Vault `research/<file>.md`,
  upsert `document` by `storage_path`. Called by `ship.ps1` after a successful push when such a file changed; also
  by hand. A failed filing never blocks the push; it says so.
- **Triggers on `document`:** to read on live before code.
- **Readers that change:**
  - Journal stream, desk and phone `/hub`: `lib/journal/scans.ts` reads kind « scan »; it gains kind « recherche »
    (day = `doc_date`), card shared with the scan card.
  - New read door: the note's text, formatted on the server (team check, then the Vault file).
  - New page: `/atelier/doc/<id>` (reading page) → `SITE_MAP.md`.
- **Readers checked, unchanged:** Vault list (shows any kind; « Recherche » appears as a kind and folder), Bureau IA
  (counts kind « carte » only), person page and timeline (by `contact_id`), orders, portfolio, supply orders
  (their own kinds and ids), order-paper export.
- **Not in this build:** search inside the text (needs the text in the database: its own step, with scans and voice);
  stream colours (the note will take « operations » when colours exist); sending a note's closing questions to the ⚑.

## 4. Choices for Pem
1. **Which existing notes are filed at the start** — proposed, 10: the six `Survey_*` of 21/11 (contacts care,
   Delacroix journal, journal capture, legacy archive, links digests, museum standards), `PriceSurvey`,
   `ReversePricing`, oil refractive index, pricing and discretion. Not filed: `cases/` and `leads/` (working files
   with people's names), design and plan pages (they are the system's own papers, not research).
   Their day in the stream = the day each was written.
2. **Standing OK:** filing writes to the live Vault at each push that carries a research note. One rule, said once.
3. **Formatting:** one small, standard Markdown library on the server (output cleaned before display), rather than
   a hand-made reader that would miss tables and nested lists.
4. **Who sees it:** the whole team, like the rest of the stream — or Pem only.

## 5. Proof before live
On the throwaway copy: file a note twice (one document), the line on its day at 375 px, open, a table that scrolls
inside its frame without widening the page, fold, the reading page, a non-admin team member reading it.

## 6. The overview (« brain »), not a build
`docs/agent/STATE.md` gains a section « What can be called upon »: every research note, survey, design and rule page,
by subject, one line each, updated in the same change that adds one. The Hub shows the research part of that list
through this build.
