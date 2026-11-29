# Phone outbox — « Garder les envois jusqu'au Wi-Fi » (design + build, 2026-11-29)

Status: local draft (side session, uncommitted). Built and proven on the throwaway copy 29/11 (§5). Pem 29/11 on the phone outbox: « This needs to be built as well. »
Spec: `docs/TODO.md` §3 « Phone outbox on mobile data ». Read against live code and the live schema 2026-11-29.

## 1. Kind, home, what changes

- **Kind:** not a new kind of record. The outbox is the phone holding a capture it has not sent yet — the same voice
  note, photo or written line, with its one-time id. Principle 9: a capture lands on the day's page; the outbox is
  only « not arrived yet ». No inbox, no new table on the server.
- **Home:** the phone's own storage (IndexedDB `pem-capture-queue-v1`, `lib/mobile/capture-queue.ts`), which already
  exists for voice notes and inspiration photos kept while offline (Journal design 2026-11-22 §3). Once sent, each item is
  in its usual home: `voice_note` (+ its `journal_entry`), `inspiration_photo` (+ its entry), `journal_entry`.
- **What changes:**
  1. A switch « Garder les envois jusqu'au Wi-Fi » (manual: an iPhone web page cannot tell Wi-Fi from mobile data).
     On: every capture goes straight to the outbox, nothing is sent on its own. Off (default): as today — sent at once,
     kept only when there is no network. The switch lives on this phone (`localStorage`), in ☰ and on the outbox bar.
  2. **Written Journal entries** join the outbox (the « Écrire » sheet, `DayWriteSheet`): held when the switch is on,
     kept when the network fails. Today a typed line with no network is lost with an error.
  3. **« Envoyer »** sends everything waiting, switch or not, from the outbox bar at the top of `/hub` (Aujourd'hui and
     the stream) and from each waiting card.
  4. **One-time id for written entries:** `createJournalEntry` takes `clientId`; a new column
     `journal_entry.client_id` (unique) makes a resend find the entry already there. Voice notes and photos already make the
     one-time id their own id (no SQL).
  5. **Capture time:** a written entry carries the day it was written for (the sheet's day) — it lands there however late it
     is sent. Voice notes (`recorded_at`) and photos (`taken_at`) that waited keep their own day up to 14 days back (already
     in the doors); past 14 days the door falls back to today. Not changed here (see §6).

**Why no new home:** the queue, its cards (« en attente d'envoi ») and the two doors with one-time ids exist; the
build adds a switch, one more kind of item and one column.

## 2. Steps Pem can check (iPhone SE, `/hub`)

1. ☰ → « Garder les envois jusqu'au Wi-Fi » → on. A bar appears at the top of today: « Envois gardés jusqu'au Wi-Fi ».
2. Record a voice note, take an inspiration photo, write a line with « Écrire ». Each says « Gardé sur le téléphone ».
   The bar reads « 3 en attente · Envoyer »; each shows as a dashed card « en attente d'envoi » on today's page.
3. Nothing leaves: wait a minute, reopen the app — still 3 waiting.
4. Back on Wi-Fi: « Envoyer » on the bar. « Envoyé (3) »; the cards become the usual entries on their day.
5. Write a line for yesterday (« Écrire » on yesterday's page) while held; send it today — it is on yesterday's page.
6. Switch off: a new capture is sent at once again (bar gone when nothing waits).

## 3. Flow trace

**Input:** a capture on the phone (voice / photo / written line) → IndexedDB item `{ id = one-time id, kind, fields,
blob? }` → on « Envoyer » or (switch off) on open / network back / every minute → `flushCaptures()` → one door per item:

| Item | Door (unchanged unless said) | Writes | Duplicate guard |
|---|---|---|---|
| voice | `createVoiceNote` (`app/atelier/(portal)/notes/actions.ts`) | R2 `voice-note/<id>/…`, `voice_note` (id = client id), its `journal_entry` | id = client id: lookup, then 23505 = already |
| photo | `addInspirationPhoto` (`app/atelier/capture/inspiration-actions.ts`) | R2 `inspiration/…` + thumb, `inspiration_photo` (id = client id), its entry / text | same |
| entry | `createJournalEntry` (`app/atelier/(portal)/journal/entry-actions.ts`) — **changed:** takes `clientId` | `journal_entry` (+ `client_id`), `journal_entry_link` (works mentioned, ideas, `#`/`@` picks) | **new:** lookup by `client_id`, then 23505 on `journal_entry_client_id_uq` = already (links not written twice) |

**Triggers on what is written:** `journal_entry_guard` (append-only; `client_id` added to its frozen list via a separate
trigger, the guard itself untouched), team-input review triggers (`team_inputs.sql`: a team member's entry still waits for
Pem — unchanged), search index (`journal_entry_search.sql`, reads `body`), version/audit triggers on `voice_note` /
`inspiration_photo` (unchanged — the doors are the same).

**Readers of what is written** (all read `journal_entry` / `voice_note` / `inspiration_photo` by day; none reads
`client_id`, so none changes): the stream and day page (`lib/journal/day-read.ts` → `JournalStream`, `JournalDayExtras`,
`/hub` Aujourd'hui `TodayClient`), the list of days (`listJournalSourceDays`), Journal search (`searchJournalText`,
`journal_entry_search`), work / idea / person pages (via `journal_entry_link`), « À décider » (team inputs), the PC
transcription and link suggestion scripts (read entries by `ai_links_at`), exports / backups (whole table — one more column).

**Readers of the outbox itself (phone):** `useCaptureQueue` → `QueuedCaptureCards` (stream, today), the new `OutboxBar`
(`/hub` today + stream), `CaptureQueueFlusher` (sender). All updated for the switch and the `entry` kind.

**Also in the trace (flow review 29/11):** the desk's paste / drop (`DeskImageCapture`) writes the same queue on a
network failure, so the desk stream shows the bar when a desk paste waits (the switch is only ever set on the phone). An
entry sent later from the outbox fires no `JOURNAL_ENTRY_SAVED_EVENT`: the stream re-reads the days sent (`reloadTop`),
the day page refreshes. On the day page (`/hub?stream=0`) the bar counts and sends; the waiting cards themselves (read,
delete) are shown in the stream only — as before for voice and photos.

**Not in the outbox (unchanged):** work text saves (`lib/mobile/offline-work-queue.ts`, « File hors ligne synchronisée ») —
small, already kept and resent; they still send at once even when the switch is on. Business cards
(`/atelier/capture?mode=card`) and document scans: two-step — the server reads the paper and Pem confirms before anything is
saved — so a held card has nothing to save until it is read. Not built here (§6).

## 4. SQL

`supabase/sql/phone_outbox.sql` — `journal_entry.client_id uuid`, unique partial index, frozen after insert by its own
small trigger (the live `journal_entry_guard` is left untouched). Proven on the throwaway copy (a second row with the same
id is refused, the id cannot be changed); **not applied to live**. No flag to flip (the SQL header says the same): until the column is live,
`createJournalEntry` sees it missing (PostgREST `PGRST204` / Postgres `42703`) and writes the entry without it — held and
sent as designed, only without the duplicate guard. After applying: `npm run gen:types`.

**Found while proving:** `flushCaptures` kept a finished run in memory whenever it stopped early (no network at open, or
held): every later send — automatic or « Envoyer maintenant » — answered 0 until the page was reloaded. Fixed in the same
change (the run is cleared after it settles). This was already there for the offline case before the outbox.

## 5. Proof

`tests/phone-outbox.spec.ts` (`@writes`, throwaway copy only, `npm run test:e2e:stress`): items held while the switch is
on, sent once on « Envoyer », a forced resend of the same one-time id makes no second row, a written entry for yesterday
lands on yesterday. Phone 375 px.

## 6. Open (for Pem / the lead)

- Business cards and scans in the outbox: hold the photo and read it when sent, then ask Pem on the phone? Needs a design
  (a held card is not yet a contact; principle 9 says no inbox).
- 14-day limit for a held voice note / photo's own day (doors): enough for a trip abroad with the switch on? Raising it is a
  one-number change in two doors.
- Work text saves ignore the switch (small). Say if they should wait too.
