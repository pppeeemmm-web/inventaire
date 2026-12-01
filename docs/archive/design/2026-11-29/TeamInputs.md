# Team inputs — submit, Pem decides (design for Pem, 2026-11-29)

Status: Pem's GO on the design and on S1–S6 (29/11, « Yes, go »). **SQL live** 29/11 (proved first on the throwaway copy).
Code built, proven on the copy (`tests/team-inputs.spec.ts`, 5/5: note park → accept, refuse, photo, scan, 375 px) — see
§9 for what is not proven. Source of the need: [`InputsInterview.md`](../../../design/inputs/InputsInterview.md) §7, §9.
Questions §8 were not answered by Pem: built with the proposals (parked: Pem + author; author sees own waiting and
refused items, marked; a list opened from the count; a scan's paper stays in the Vault). One change from §4 step 5 / Q6,
found by the flow review: a suggested link is confirmed only **after** « Accepter » (on the waiting card it is shown, not
decided) — a link confirmed on an input Pem then refuses would have shown on the work's, idea's and person's pages.

## 1. Kind, home, what changes
- **Kind:** an input (a moment of the day), written by a team member instead of Pem. Not a new kind of thing.
- **Home:** the day's page of the Journal — the same rows as Pem's inputs (`journal_entry`, with its photo in
  `inspiration_photo`, its voice in `voice_note`, its paper in the Vault `document`).
- **What changes:** one mark on the input's row in the stream, `journal_entry.review`:
  empty = in the stream · `pending` = waits for Pem · `parked` = « I don't know yet », shown greyed · `refused` = kept,
  out of the stream (the Journal never deletes). One mark for every kind of input (principle 8): a photo or a scanned
  paper is held with its entry.
- **Why no existing table fits:** `pending_changes` replays edits to an existing work (`saveWork` payload) — an input is a
  new record, not an edit. `share_inbox` is private to its author and expires (30 days). The ⚑ review is system-only
  (Pem, §4). `visibility = private` already hides an entry from others, but it is Pem's own private mark and has no
  park / refuse; mixing them would lose which is which.

## 2. What exists today (read 29/11 in code and the live database)
- 3 team logins (1 admin = Pem). Every one of the 85 entries today is « visible to the team ».
- A team member **reads the whole stream** already: entries (RLS `visibility = 'team'`), photos (team read), scans
  (Vault, team), links, labels. Not seen by others: voice audio (own + admin only); its text entry is seen.
- A team member **can already write** a note and a voice note — and they land in the stream **at once, not held**.
  Photo: refused (admin only). Scan: filed in the Vault and shown in the stream at once. Share: stays in their own
  triage list (« land on today's page » is admin only).
- Links: a team member can today insert a link already marked « confirmed » (RLS allows it). `decideJournalLink` only
  decides the PC's (✦) suggestions.

## 3. Field (web, 29/11)
- WordPress « Submit for review »: one status on the post; not public until an editor publishes; the contributor still
  sees it in their list marked « Pending » ([publishpress](https://publishpress.com/links/pending),
  [UNC guide](https://www.med.unc.edu/webguide/userguide/news-events/publish-states)).
- Wikipedia pending changes: held edits are hidden from readers until a reviewer accepts; a known leak is that search
  read the latest version anyway ([Protection policy](https://www.wikipedia.com/wiki/Wikipedia:PP),
  [caveats](https://www.wikipedia.org/wiki/Wikipedia:PCC)) → here the rule sits in the database (RLS), so every reader
  — search, work page, idea page — obeys it, not only the stream.
- Moderation queues: the count is often the only signal, and a count kept on the screen goes stale
  ([Gainsight](https://communities.gainsight.com/customer-communities-cc-17/how-do-you-manage-your-moderation-queue-24309),
  [Discourse](https://meta.discourse.org/tag/review-queue)) → the count is asked of the database at each opening; no
  e-mail, no push. « Park » / « snooze » has no standard: here it is a plain state.

## 4. Scenario (steps Pem can check)
Team member Léa (example name), on her phone:
1. Writes « Livraison du cadre reçue #2407 @MOULIN » → saved. In her stream it shows on today, outlined, « En attente de
   Pem » (Q2). Other team members do not see it. `#2407` and `@MOULIN` are **suggested** links, not confirmed.
2. Takes an inspiration photo with a caption; records a voice note; scans a delivery slip; shares a web page from Safari
   and lands it on today. Each one shows « En attente de Pem » in her stream only.

Pem, on the phone (`/hub`):
3. The header of Aujourd'hui shows **« 5 à décider »** beside the ✦ badge. On the desk, the overview shows the same
   card. Nothing else: no notification.
4. Tap → the list « À décider », oldest first. Each card: who, which day, the input as it will look (text, photo,
   voice with its play button and transcript when the PC has made it, scan with « Ouvrir »), its suggested links with
   ✓ / ✗, and three buttons: **Accepter · Plus tard · Refuser**.
5. Accepter → the card leaves the list, the input appears on its day for the whole team; its links stay suggestions
   Pem confirms on the card (Q6). Plus tard → it stays on its day greyed « En attente », for Pem and Léa (Q1).
   Refuser → out of the stream; kept in the list's fold « Refusés » where Pem can still accept it.
6. The count drops by one each time. 0 → the badge and the card disappear.

Same on the desk: overview card → `/atelier/journal?decide=1`, the same list and the same door.

## 5. Mockup
[`TeamInputs.mockup.html`](./TeamInputs.mockup.html) — phone 375 px: Léa's stream with a waiting note; Pem's header
badge; the « À décider » list (note, photo, voice, scan); a parked card greyed; the desk overview card.

## 6. Flow trace
Input → writers → rules in the database → readers.

**Writers (doors), each unchanged in shape, the database decides the hold:**
| Input | Door | Change |
|---|---|---|
| Note (Écrire) | `createJournalEntry` | none (trigger holds it) |
| Voice | `createVoiceNote` → `addVoiceNoteEntry` | none (its entry is held; the PC's corrections follow the root) |
| Photo | `addInspirationPhoto` | open to team; a team photo always writes its entry (text or « Photo ») |
| Scan | `submitDocScanCapture` | a team scan also writes a held entry « 📄 name » with `document_id` |
| Share | `landShareInboxOnJournal` | open to team (uses the doors above) |
| Links | `createJournalEntry`, `inspiration_photo_set_text` (admin) | team links become `team` suggestions (trigger) |
| **Decide** (new) | `decideTeamInput(entryId, accept/park/refuse)` (admin) | one update, returns the changed row or a refusal |
| Link decide | `decideJournalLink` | accepts `team` suggestions as well as `ai` |

**Rules in the database (§7):** new insert triggers on `journal_entry` and `journal_entry_link`; `journal_entry_guard`
(only admin changes the mark); RLS select on `journal_entry` and `inspiration_photo`; `journal_scale` counts.

**Readers — team member (RLS hides held rows; nothing to change unless listed):**
phone stream `/hub` + desk Journal (`lib/journal/stream.ts`, `day-read.ts`) · day counts `journal_scale` (S6) · search
`searchJournalText` (side session, uncommitted — RLS covers it) · idea page `lib/ideas/read.ts` · work page
`readWorkMentions`, `listJournalEntriesForWork` · contact `journal-mentions.ts` · `see-again`, `field-inbox`, notes page ·
scan cards `lib/journal/scans.ts` (**changed:** skips a scan that has an entry, read with the service client after the team
check — the entry stands for it) · team author: sees own held entries with « En attente » (**changed:** card mark).

**Readers — Pem (admin sees every row by RLS, so these filter in code):**
stream + day page (`day-read.ts`: pending / refused left out, parked greyed) · `journal_scale` (S6) · ✦ count
`readOpenSuggestions` (held left out) · work / idea / contact mention lists (held left out) · **new:** count
`readWaitingInputs` (`count: 'exact', head`) on `/hub` header and overview · **new:** list `À décider`.

Not touched: public site, PDFs, exports, cron (none reads the Journal), the PC scripts (they write with the service
key: never held).

## 7. SQL — all of it, one OK (full text: [`supabase/sql/team_inputs.sql`](../../../../supabase/sql/team_inputs.sql))
Proven first on the throwaway Docker copy; live only on Pem's OK; the three rebuilt functions start from their live
body, with an md5 stop if they changed.
- **S1** `journal_entry` + `review`, `reviewed_at`, `reviewed_by`, `document_id`; two checks; two small indexes; helper
  `_journal_entry_held`.
- **S2** insert trigger: a signed-in non-admin's new entry is `pending`, whatever it sends. `journal_entry_guard`
  rebuilt: only admin changes the mark; `document_id` never changes.
- **S3** read rule on `journal_entry`: a held entry and its corrections are seen by Pem and the author only.
- **S4** links: `proposed_by` may be `team`; insert trigger turns a non-admin's link into an unconfirmed suggestion.
- **S5** photos: a team member may add one; others see it once its entry is accepted.
- **S6** `journal_scale` rebuilt: held entries and photos not counted.
Existing rows: all get an empty mark — nothing already in the stream moves.

## 8. Questions for Pem
1. Who sees a **parked** item (greyed)? (a) Pem + its author — proposed, (b) the whole team.
2. Does the author see their **own waiting** item, marked « En attente de Pem »? Proposed: yes (no silent vanishing).
3. A **refused** item: does its author see it marked « Refusé », or does it just leave their stream?
4. Where Pem decides: a list opened from the count (phone header + desk overview) — proposed — rather than inside the
   stream.
5. A team **scan's paper** stays in the Vault, seen by the team, as today (proposed; only the stream waits) — or held too?
6. Accepting an input: its suggested links stay to confirm one by one on the card, with « tout accepter » — proposed.

## 9. Built — what is proven, what is not (29/11)
Proven on the throwaway copy (`npm run test:e2e:stress -- tests/team-inputs.spec.ts`, plus SQL role tests):
- A team note: held, seen marked by its author only; Pem's « N à décider »; Plus tard (greyed for the author); Accepter
  (in the stream, no mark); Refuser (« Refusés », author sees « Refusé »).
- A team photo with text and a team scan: held with their entry; no card for Pem until accepted; accepted → in the stream.
- Database: another team member sees neither the entry, its links nor its photo; a team member cannot decide; Pem's own
  entries are never held; a PC correction of a held voice entry stays held.

Not proven in a browser: a team **voice note** and a team **share** (they write through the note and photo doors above;
the hold is the database's), the desk overview card (built, not looked at), a phone in the hand.

Readers added after the flow review: the list of days (held photos / voices not counted), « À revoir » (never a held
input), time / place figures, photo-text search, the PC transcription script (`voice_batch.py`: a root it writes for a
team member's note is held), the archive export (held inputs and unconfirmed team links left out), « write into an
idea » and share to an idea (a team link counts as there), the older day pages (marks).

Open (for Pem): the PC still proposes ✦ links on held entries (harmless; they wait with the entry).

## 10. Pem's answers of 29/11 — built
- **One place: « À décider » is the first section of the Fil** (phone `/hub/fil`, open; desk Overview's Fil column,
  folded). The Journal header's « N à décider » opens the Fil. The rest of the Fil keeps « accepted unless removed »
  (question to Pem: should those wait too?). `/hub/decide` is gone (never released).
- **Cascading: « Accepter » brings the author's own links** — a suite / cite (« this note continues that one ») and the link
  to an idea the author planted from that moment (`decideTeamInput`). Links to works, other ideas and people stay ✓ / ✗,
  after « Accepter ».
- **An idea a team member plants waits with its first moment** — SQL [`team_inputs_ideas.sql`](../../../../supabase/sql/team_inputs_ideas.sql),
  proven on the copy, **live 29/11** on Pem's « Yes, apply both » (with part B, the day counts). Pem and the planter see it at once; the rest of the team once
  its moment is accepted (one « Accepter »). Live today: 31 ideas, 1 planted by a team member, already with a confirmed
  moment — nothing hidden. Readers: every idea read goes through the reader's rights (RLS) except the semantic search,
  which now asks them too.

## 11. Lead's flow review (29/11) — handled
- The Fil count (phone menu tile, Aujourd'hui pulse, Overview tally) includes what waits in « À décider », asked of the
  database (`countFil` + `readWaitingCount`); the section's own count too (never the capped list's length).
- « À décider » reads what waits apart from « Plus tard » / « Refusés », so a long history never pushes a new input out.
- « Accepter » brings only the idea planted from **this** moment (same author, same instant as its link — `idea_plant`
  writes both in one transaction; `lib/ideas/planted.ts`) and a suite / cite only to a note already in the stream.
- The same decision twice answers « unchanged » (« Déjà fait »); a link that did not follow is said after the success.
- Time / place figures: a held voice note is not counted again on its own. A team scan's stand-in entry is skipped by
  every reader that skips it on the day (list of days, word and AI searches, « À revoir », archive export).
- A retried share never writes its text twice (`captioned` on an already-saved photo).
- Not all-or-nothing: the decision and the author's links are two writes (one transaction needs a new SQL door); a link
  that did not follow stays to confirm and is said.
- **Said plainly (What's new):** a team member's shared *files* go to the Vault as any team paper does — the Vault is not
  held; only the Journal waits for Pem.
- SQL part B (in `team_inputs_ideas.sql`, with the idea hold; **live 29/11**, Pem's « Yes, apply both »): `journal_scale` counts
  the author's own waiting input on its day for them, and never counts a scan's stand-in entry.
