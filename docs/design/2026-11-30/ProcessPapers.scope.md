# Scope sheet — a document attached to its application (pipeline process), its person, its folder

_Built from `npm run scope -- process_id suivi_process statut folder setStatut quickMarkProcessDone` on 2026-11-30 (287 places). `statut`, `folder` and `process_id` are generic names: most places are other tables' columns (etapes, orders, voice notes, events). The lines below are the ones that write a **process status**, read or write **`document.process_id` / `document.contact_id` / `document.folder`**, or show a process's papers, checked by hand and against live. Each line: today → must → test._

Pem 2026-11-30:
- « this scan is specifically a letter for a pipeline task I did, and for which I got a positive reply. So that needs to be filed as such » — the document joins its process, to review it for the next application.
- (d) « maybe not the letter itself, but the link » — the person page shows the paper as a link.
- (e) « Of course, as much as possible » — the folder follows the process; reopened by mistake → back (« closed → Past, reopened → Pending »).
- « never move a document filed elsewhere by hand ».

## Facts (live, 2026-11-30)

- **`document.process_id`**: FK → `suivi_process`, `ON DELETE SET NULL`. 0 rows use it; no code reads or writes it.
- **`document.folder`**: free text, `/` for nesting. Live: `<null>` 9, `Applications` 1, `Applications/Past` 1, `Applications/Pending` 1, others (`COA`, `Recherche`, `Commandes/…`, `Art`, `Business`…). A scan from the scan door is filed with no folder (`<null>` = the Vault root).
- **Process statuses** (code `ProcessStatut`): `en_cours` (open), `gagne` / `perdu` / `annule` / `termine` (closed). Exhibitions use their own (`prevue`…).
- **Live process types**: salon, residence, prix, correspondance (« Traquandi », `gagne`, contact 21), autre.
- **RLS**: `document_team_all` and `pipeline team all` (team: all). A server door with the caller's own rights is enough. **No SQL.**
- **Who writes a process status today**:
  - `Pipeline.tsx:152` `setStatut`, a **browser write** — the Gantt's cycle, the phone sheet's choice (`PipelinePhone.tsx:250` → `onSetStatut`) and its undo (:161);
  - `PipelineProcessModal.tsx:324`, a **browser write** of the whole form, `statut` included;
  - `pipeline/actions.ts:125` `quickMarkProcessDone` (server) → `termine`;
  - `pipeline/actions.ts:86` `convertConceptToProcess` → `en_cours`, a new process with no papers yet;
  - exhibitions / events (`exhibitions/actions.ts:324`, `event-actions.ts:344`): their own statuses and types.
- **Person page**: « paper » rows read `document.contact_id` and link to the Vault (`contacts/person-timeline.ts:216`).

## Decisions taken (after the before-build review, 2026-11-30)

1. **Which documents move (e)**: only a document attached to that process (`process_id`), whose folder is the Vault root (null / '') or exactly `Applications`, `Applications/Pending` or `Applications/Past`, **and** that the Vault does not file by itself (`resolveVaultFolder(doc) == null`, `lib/vault/folder-routing.ts:42`: a COA, an invoice, an order paper would be put back by `reconcileVaultFolders` on the next Vault open). Anything else, including a sub-folder such as `Applications/Past/2024`, was filed by hand and stays put. A hand move back into the root or an Applications folder is filed again at the next status change. The three `.keep` markers (kind `system`, one per Applications folder, live) are never attached, so never moved, and the folders survive being emptied.
2. **Every kind of dossier takes papers (Pem 2026-11-30 GO, after the first landing: « you would need that kind of function as well »).** « → Dossier » (was « → Candidature ») lists every process — applications, exhibitions, collaborations, editions, events, business kinds — open ones first (open = any status not closed: `en_cours`, and the events' `a_confirmer` / `prevue`), then by name. « Papiers » shows in the Pipeline drawer and phone sheet (they list every type) and in an exhibition / edition / event's own screen (`EventView`, a collapsed section). Filing below stays application-only: another kind's paper is attached, never moved, and the toast says « il reste où il est (seules les candidatures rangent leurs papiers) ». Nothing on the exhibitions / events side reads `document.process_id` (checked 2026-11-30).
2b. **Which processes file into Applications/*** — an allow-list, the application types: `prix`, `residence`, `salon`, `correspondance`, `autre` (all live types today). Any other type (`exposition`, `collaboration`, `edition`, `evenement`, `vente`, `consignment`, `expedition`, `pr`, `visite_atelier`, `livre`): a document can be attached, never moved. Event kinds also have their own status writers (`event-actions.ts:344`, `exhibitions/actions.ts:324`), so they never call the helper.
3. **Target folder**: `en_cours` → `Applications/Pending`; `gagne` / `perdu` / `annule` / `termine` → `Applications/Past` (Pem, via the lead: « closed by mistake (moved to gagné / refusé, or similar) » — won is closed for papers, although the Pipeline list keeps a won dossier among the open ones); any other status → no move.
4. **Where the move happens**: one server helper `fileProcessPapers` (`lib/pipeline/process-papers.ts`, not exposed — principle 4). It is called by:
   - the attach door;
   - the new status door `setProcessStatus` (it replaces the browser writes in `Pipeline.tsx` — cycle, phone choice, undo: one door, principle 2);
   - `quickMarkProcessDone` (no caller today — wired for consistency);
   - after the process form's own save of an existing or new dossier (`PipelineProcessModal.tsx` :289 insert / :324 update, not the :190 exposition insert), through a door `fileProcessPapersNow`. The form's browser write itself stays (TODO).
5. **(d)**: on attach, `document.contact_id` = the process's `contact_id` **only when empty**. Detach leaves contact and folder. Live: `document_contact_id_fkey` and `document_process_id_fkey` are both `ON DELETE SET NULL`, so deleting the person or the process never deletes the paper. No SQL.
6. **Close → reopen**: the same helper on every status change, in both directions.
7. **Doors tell the truth** (principle 3): every update `.select('id')`, and 0 rows = refused. The status write and the paper move are two writes: if the move fails after the status is saved, the door returns the status as saved **and** the move's error, said on screen. `attachDocumentToProcess` returns the new `folder` / `contact_id` / `process_id`, so the Vault and the cards patch their row without a reload (principle 6). Reads use the caller's client, never the service client.

## Lines

- [ ] `lib/pipeline/process-papers.ts` (new) `fileProcessPapers(supabase, processId)`
  - must: read the process (type, statut); target per decisions 2–3; move only the documents of that process whose folder passes decision 1; return the count moved.
  - test: copy SQL — attach at root → Pending; close → Past; reopen → Pending; a document in `Art` stays; a document of an `exposition` stays.
- [ ] `app/atelier/(portal)/pipeline/actions.ts` `setProcessStatus(processId, next)` (new)
  - must: team; the status in the known list; update `statut`; `fileProcessPapers`; return `{ ok, moved }`.
  - test: copy; Chrome (live) cycle → reads back.
- [ ] `app/atelier/(portal)/pipeline/actions.ts` `quickMarkProcessDone` — today: `termine` only → must: plus `fileProcessPapers` → test: code.
- [ ] `app/atelier/(portal)/pipeline/actions.ts` `fileProcessPapersNow(processId)` (new) — must: team; `fileProcessPapers` → test: code.
- [ ] `app/atelier/(portal)/pipeline/_components/Pipeline.tsx` `setStatut` + its undo
  - today: browser update.
  - must: through `setProcessStatus`; same reload and undo toast.
  - test: Chrome desk — no visible change.
- [ ] `components/atelier/pipeline/PipelineProcessModal.tsx` (save) — today: browser update with `statut` → must: after a successful save of an existing or new process, `fileProcessPapersNow(pid)` → test: code.
- [ ] `app/atelier/(portal)/vault/actions.ts` `attachDocumentToProcess(docId, processId | null)` (new)
  - must: team; the document and the process exist; set `process_id`; (d) `contact_id` from the process when empty; `fileProcessPapers`. `null` = detach (process only).
  - test: copy SQL.
- [ ] `app/atelier/(portal)/vault/actions.ts` `processChoicesFor(docId)` (new) — must: team; the document's current process + the processes to choose from (every type since decision 2), open ones first (`processOpen`), then by name; each with its type and whether it files (`filesPapers`) → test: code + rule checks.
- [ ] `app/atelier/(portal)/pipeline/actions.ts` `listProcessPapers(processId)` (new) — must: team; documents with that `process_id` (name, kind, date, storage path), newest first, at most 50 → test: code.
- [ ] `components/atelier/pipeline/ProcessPapers.tsx` (new, shared) — must: « Papiers » list (name · date), a tap opens the file (`getSignedUrl`), 44 px rows → test: desk drawer and phone sheet.
- [ ] `components/atelier/pipeline/PipelineProcessDrawer.tsx` (desk) and `PipelinePhone.tsx` (phone sheet) — today: no documents → must: `ProcessPapers` → test: Chrome desk and 375 px.
- [ ] `components/atelier/AttachToProcess.tsx` (new, shared) — must: « → Dossier »: opens a list of processes (the current one marked, its type under its name, « Ouvert » / « Clos »), pick → attach door → toast « Rattaché à {nom} » (« · rangé dans X » when moved, « · il reste où il est » for a kind that never files); « Détacher » when attached; 44 px → test: Chrome.
- [ ] Where « → Dossier » shows: the scan card (`components/journal/JournalDayScans.tsx`), the scan's Journal card (`components/journal/EntryFold.tsx` `ScanHead`) and the Vault detail panel (`app/atelier/(portal)/vault/_components/Vault.tsx`) → test: Chrome.
- [ ] `lib/pipeline/process-papers.ts` `filesPapers(type)`, `processOpen(statut)` (decision 2) — must: applications file, every other kind does not; `a_confirmer` / `prevue` / `en_cours` open, `gagne` / `perdu` / `annule` / `termine` closed → test: rule checks (11/11).
- [ ] `components/atelier/events/EventView.tsx` (desk) and `EventPhone.tsx` (phone) — today: no papers → must: « Papiers », closed at first, read when opened (`ProcessPapers bare`) → test: code (no exhibition exists live); Chrome once one exists.
- [ ] `attachDocumentToProcess` (d) for an event — must: an open studio's place is Pem's own card (`STUDIO_CONTACT_ID` 13): not put on the paper → test: code.
- [ ] Person page readers of `document.contact_id`: `contacts/person-timeline.ts` (216 « paper » rows, 378 count) and `contacts/person-page.ts` (139 `readPersonPapers`) — today: papers by `contact_id`, links → must: unchanged; the attached letter appears there through (d) → test: code (copy SQL shows `contact_id` set).
- [ ] Process delete (`PipelineProcessModal.tsx` 317 / 694, `exhibitions/actions.ts` 309) — today: `process_id` SET NULL → must: unchanged; papers keep their folder → test: none (live FK read).
- [ ] `suivi_process.vault_path` / `vault_tags` (drawer 115–135, phone 242 / 286–294, form 80–81 / 279–280) — today: an external link and tags → must: unchanged; « Papiers » sits under them → test: desk view.
- [ ] Copy (FR + EN, a `defineMessages` module): « → Dossier », « Rattaché à {nom} », « Détacher », « Papiers », « Aucun papier » → test: i18n:check.

## Not in this sheet

- The share sheet's « to a process » target (`share-triage/actions.ts:314`) appends text only; filing shared files as documents of that process is a follow-up.
- The PC colour guess reads `document.folder` (`scripts/ai-agent/stream.mjs:59`): « Applications/… » gives no business signal; optional follow-up.
- `ScanNote.scope.md` lines on the attach door, « Papiers », the picker and the person page are replaced by this sheet.

- Moving the process form's whole save behind a server door (its browser write predates this; TODO).
- The share sheet and the Exhibitions screen's own upload of documents (none today).
