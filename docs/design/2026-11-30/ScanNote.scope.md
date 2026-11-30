# Scope sheet — a scan in the Journal: one folded card, « Corriger », a link to its application

_Built from `npm run scope -- putScanInJournal document_id canCorrectEntry correctJournalEntry JournalDayScans process_id provenance` on 2026-11-30 (250 places). Most of those are the generic `document_id` / `process_id` / `provenance` of other tables; the lines below are the ones that read or write **a Journal entry's `document_id` / `provenance`, the scan card, the correction door, `document.process_id`**, checked by hand. **Scope only — nothing built.** Each line: today → must → test._

Pem 2026-11-30, his words:
- « that's not collapsed at all … not usable … a note to say that the scan has been done today with that letter that's in the vault, and you can show a preview or even open by clicking on it. But don't show the whole text »
- « I don't think I can correct a scan text in that written note in the journal »
- Wants the scan document attached to its application (pipeline process), to review it for the next one.

## What the code does today (live-checked)

- **« Mettre dans le Journal »** (`putScanInJournal`, `app/atelier/(portal)/journal/scan-actions.ts:83`)
  - claims the reading (`ai_job.decision = 'accepted'`);
  - writes `markdown + « 📄 Scan : « nom » »` through `createJournalEntry`, so `provenance 'typed'`, `verification 'verified'`, no `document_id`, and `#12` mentions linked;
  - entry 104 = typed, verified, 2 475 characters, `document_id` null.
- **« Corriger »** is offered only when `provenance !== 'typed'` (`EntryCorrection.tsx:22`). The door refuses typed text (`entry-actions.ts:634` `error 'typed'`). So a machine reading filed as typed can never be corrected.
- **A Journal entry with `document_id`** stands in for its scan. Every reader skips it as a note:
  - the stream's day read (`lib/journal/day-read.ts:562`);
  - search (`search/actions.ts:189, 318`; the scan is found through `searchScanText`);
  - see-again (`see-again/actions.ts:61`);
  - the day sources (`entry-actions.ts:297`);
  - time-place (`time-place-actions.ts:99`).

  Only the team scan's held entry uses it today (`submitDocScanCapture`, `lib/journal/scans.ts:62`, `review` not null).
- **A correction** (`corrects_id`) is drawn in place of its original, never as its own card (`day-read.ts:520, 549`).
- **The guard** (`journal_entry_guard`) locks body, provenance, `document_id` and `corrects_id` after insert. The check `journal_entry_provenance_ck` allows `typed | voice | photo | import | ai`. No SQL is needed for an `ai` scan entry.
- **`document.process_id`** (FK → `suivi_process`) exists. Live: 0 rows use it; no code writes or reads it. The process screen (`PipelineProcessDrawer.tsx:115`, `PipelinePhone.tsx:286`) shows `vault_path` as an external link and `vault_tags` as text. The Vault folders « Applications », « …/Pending », « …/Past » (3 documents) are free text, not tied to a process. Live: process « Traquandi » `56a65ba8…`, `gagne`, contact 21.
- **The person page** « paper » rows read `document.contact_id` (`contacts/person-timeline.ts:216`).

## Decision for Pem / the lead — the shape

- **A (recommended) — one card.**
  - « Mettre dans le Journal » writes the scan's entry with `document_id`, `provenance 'ai'`, `verification 'unverified'` and no `#` mentions, holding the full reading.
  - The readers above already hide it as a note, so the stream shows **one** scan card: folded, a preview of 2 lines, a tap opens the text, « Ouvrir le PDF ».
  - « Corriger », the links (# / @ / → idée / → Rappel) and « → Candidature » live on that card and act on its entry (corrections append, as everywhere).
  - Matches « a note that the scan has been done … preview … don't show the whole text ».
- **B — two faces.** The note without `document_id` (`ai`, folded by a general « Lire la suite »), plus the scan card. Smaller, but the same text twice on one day: the « separate, no? » Pem hesitated over.

The lines below are for **A**.

## Lines — the scan in the Journal (A) — as built (GO 2026-11-30)

Built on the stream's own entry card instead of growing the scan card: the scan's entry is drawn in **scan form** (📄 name, « Ouvrir le PDF », its text folded to 2 lines with « Lire la suite »), and that card already carries « Corriger » (with the shared # / @ picker), « → Rappel », « → Idée », labels, hide and corrections shown in place. The scan's own card steps aside while that entry is shown: one card per scan.

- [ ] `app/atelier/(portal)/journal/scan-actions.ts` `putScanInJournal`
  - today: typed note, no `document_id`, mentions on.
  - must: one insert with `document_id`, `provenance 'ai'`, `verification 'unverified'`, the full reading as body, no `worksMentioned`, and `client_id` = UUID(scan, round). The first round claims the reading (undo if refused). A scan whose earlier entries are all hidden may be put again (new round). `23505` → `already`.
  - test: copy SQL (rolled back): insert ok (team, review null); same round → 23505; the guard blocks a provenance edit; hidden → new round ok; correction appends.
- [ ] `scan-actions.ts` `readScanText`
  - today: `inJournal` = the reading's decision.
  - must: a visible `ai` entry exists.
  - test: code.
- [ ] `app/atelier/(portal)/journal/entry-actions.ts` `JournalDayEntry.scanDoc` — today: none → must: `{ id, name, storagePath }` for a scan's entry → test: typecheck.
- [ ] `createJournalEntry` / `correctJournalEntry`
  - today: as they are.
  - must: unchanged. The composer still writes typed lines; « Corriger » works on `ai` as is.
  - test: typecheck; copy correction row.
- [ ] `lib/journal/day-read.ts` (562)
  - today: skips every `document_id` entry.
  - must: skips only the team scan's stand-in (`provenance !== 'ai'`); a scan's `ai` entry is kept with `scanDoc` (name and file read with the reader's rights).
  - test: code; scan form not seen live (no `ai` entry exists yet).
- [ ] `lib/journal/scans.ts`
  - today: one card per scan; `inJournal` from the decision.
  - must: a scan whose `ai` entry is shown steps aside (one card); back when hidden; `inJournal` false.
  - test: code.
- [ ] `components/journal/EntryFold.tsx` (new, shared) `FoldText`, `ScanHead`
  - must: a scan's text folded to 2 lines, any line > 700 characters or > 10 lines to 6; « Lire la suite » / « Replier » 44 px; « Ouvrir le PDF » 44 px.
  - test: Chrome desk, entry 104 folded 135 px → 688 px unfolded; 375 px `/hub?day=` folded, 44 px, no sideways scroll.
- [ ] `components/journal/JournalStream.tsx` `EntryCard` — today: full text → must: `ScanHead` + `FoldText` → test: desk.
- [ ] `components/hub/TodayClient.tsx` (phone day page) — today: full text → must: the same → test: 375 px.
- [ ] `components/atelier/journal/JournalDayExtras.tsx` (session day screen) — today: full text → must: the same → test: code.
- [ ] `app/atelier/search/actions.ts` (189, 318, scan search)
  - today: scan entries hidden from note search; scan text search skips accepted readings.
  - must: an `ai` scan entry is found as its note with its latest correction; the scan text search skips scans whose entry is shown, and finds them again once it is hidden.
  - test: code.
- [ ] `components/journal/JournalDayScans.tsx` — today: the scan card → must: unchanged (shown only while no entry is shown) → test: none.
- [ ] Entry 104 — the lead hides it after landing, then « Mettre dans le Journal » again; the long-line fold already tames it.

## Lines — the scan attached to its application (pipeline)

- [ ] New door, e.g. `attachDocumentToProcess(docId, processId | null)` in `app/atelier/(portal)/vault/actions.ts`
  - must: team; RLS on `document` decides; sets `document.process_id`. Pem's call (d): also `document.contact_id` from the process if empty, which puts the letter on the person page.
  - test: copy SQL — a team member, a visitor, another process.
- [ ] `components/atelier/pipeline/PipelineProcessDrawer.tsx`, `PipelinePhone.tsx`
  - today: no documents.
  - must: « Papiers » — documents where `process_id = id` (name, date, kind), opening the Vault preview. A page / limit of 50.
  - test: desk and 375 px.
- [ ] `components/journal/JournalDayScans.tsx` and the Vault detail panel (`vault/_components/Vault.tsx`) — must: « → Candidature »: a picker of processes, open ones first, then alphabetical (shared piece) → test: desk and 375 px.
- [ ] `app/atelier/(portal)/contacts/person-timeline.ts` (216) — today: papers by `contact_id` → must: unchanged; it shows the letter only if (d) is chosen → test: Traquandi's page.
- [ ] Process delete: `document_process_id_fkey` is `ON DELETE SET NULL` (live-checked), so a deleted process keeps its papers → must: unchanged → test: none.
- [ ] Vault folders (e): optional move to « Applications/Pending | Past » by process status — Pem's call; not in the first build.

## Not in this sheet

- AVIF pages with the PDF on request: its own sheet next.
- Showing Journal lines linked with @ on the person page, and moments created from a link: Pem's design call, asked by the lead.
