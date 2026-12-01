# PEM Hub — TODO

_Open work only, one line each, read top to bottom: finish → wait for Pem → design → later → parked. Closed → [`DONE.md`](./DONE.md). Dropped → [`TODO_REFUSED.md`](./TODO_REFUSED.md). Aims → [`STRATEGY.md`](./STRATEGY.md)._

Every open line carries a stamp `[T-nnn]`, never reused (`npm run todo:stamp` gives new lines theirs); a line being worked on carries `▶ <session> <day>` after its stamp; the commit that finishes it says `Closes: T-nnn` and `ship.ps1` / `land.ps1` move it to [DONE](./DONE.md) with the commit. Item numbers (1, 1c, 11e, 12–15, 17–19) stay fixed: code comments and other docs point to them; push state lives in git, never here (`git log origin/main..`; `npm run docs:status:check` refuses it).

## Now — being worked on

The lead keeps this current; nothing here is landed until it moves to DONE.

- [T-001] **The order of work** → [PLAN](./PLAN.md): docs cleanup (A–E) → restore drill → method tools → step 3 the Journal joins the graph (#83) → step 4 rating 0–5 and the faster tap → the test week, which starts when those are in. No other new feature before the test week; exceptions on Pem's word: the inputs review → [InputsChecklist](./design/inputs/InputsChecklist.md).
- [T-002] Private items on the stream (Kaizen #43): slices 1 and 2 live (`f3ce747`, `ceb3bd7`: lines, voice notes, photos, scans); slice 3 (ideas need an author) → [StreamPrivate](./design/streams/StreamPrivate.md). Open: a `@writes` spec on the copy for lock + file move; `recipe_trial` / `lab_*`, `_concept_shown`, old node embeddings (named in slice 1); an old public address may still answer from caches for a while after a lock.
- [T-003] Bibliothèque (`34bdc81`): first records on Pem's word (Stewart *Infinity*, Yourcenar *Mishima*, Philosophie Magazine, *Le Grand Livre des Pierres*, *Spirituelles Odyssées* — card 965 bought at card 35, 38 €, March / April 2026, receipt to scan later).
- [T-004] Contact notes (Kaizen #56c follow-up): an accepted description is added under notes that already have text; Notes easier to see on the card.
- [T-005] **The graph** → [PRINCIPLES](./PRINCIPLES.md) G1–G5, [how it works](./reference/graph.md): the Journal's links are in the graph (step 3, `journal_graph.sql` live; private links hidden, « Autres noms », « Dans le Journal » on a card shows links and proposals); step 4 (rating) is next in [PLAN](./PLAN.md); meaning kept, sound-alike names, learning and the map in Q1–Q3.
- [T-006] Kaizen open: #83 (note-to-note links — Pem's case: a line that makes him think of his notes on James Turrell and Rothko, and of voice notes, with no way to link them); #95 (« you roughly always suggest the same works »: the ✦ work guess has hubs — 69 proposals over 38 works, #1821 ×7, #2359 ×6, #2348 ×4, 47 refused; all 1 181 works are indexed — fix to measure first on those 69: lower a work's score by how near it is to everything, rest a work Pem refused often).
- [T-007] Book cover reader (`34df503`, SQL live) leftovers → [BookCover](./archive/design/2026-12-01/BookCover.scope.md): a failed reading that is not « trop tard » says « Le PC n'a pas répondu »; a cover key moved to the bin can be re-attached by a hand-made request; orphan covers stay `transient` (photo replaced before saving, book removed by the Journal purge or a merge); a team member can queue a reading of another person's cover if they know its uuid; `ARCHITECTURE.md` names `ai_job_team_web_select`, which live does not have; `bibliotheque.test.sql` fails on a copy with no private card (`bib.private_contact` not null-safe); the sheet's line 112 is cut off.
- [T-008] Team inputs: the Fil's other items (team remarks on works, ⚑) stay « accepted unless removed » — a remark adds to a work, a colour re-files it (Pem 30/11 leans « different »; reopen on his word) → [TeamInputs](./archive/design/2026-11-29/TeamInputs.md).
- [T-009] Journal stream (the only Journal screen; the `?stream=0` switch retired 30/11, `691b85b`; a day's work session opens by `?seance=`) — open pieces: the desk hotkey → [JournalDesign](./archive/design/2026-11-22/JournalDesign.md).
- [T-010] People: open — journal entries that name the person in the timeline, « feu » on papers for a deceased person → [People.md](./archive/design/2026-11-22/People.md). (Birthday reminders and the two care rules: set aside by Pem 2026-11-28.)
- [T-011] Reverse pricing: first slice live (admin block on the work card); open: the contributions rate and how a consignment receipt is declared (accountant), a database sum for the running-cost rate.
- [T-012] Idées: a voice note recorded in an idea whose Journal entry fails, or that is re-sent after a crash, gets no link to the idea — its desk shows it through the note, the idea list's counts leave it out → [IdeasDesign](./archive/design/2026-11-23/IdeasDesign.md).
- [T-013] Tests on the copy, open: the live dev server's auto-login (plan §2B: B2 would also stop the LAN phone's real-account login — Pem decides); `e2e:writes:check` in `ship.ps1` / CI (the first `@writes` spec is `tests/three-doors.spec.ts`); the copy's `next dev` can exit mid-run (« exited code=0 », 7 specs then refused) — a rerun passes; the copy's `save_contact` / `merge_contacts` are older than live → [TestsOnDockerCopy](./design/test-copy/TestsOnDockerCopy.md).

## 1. Finish first — small, before anything new

Small fixes
- [ ] [T-014] Bug batch leftovers (`4e3a2cc`): no spec for #85 (revert door), #86 / #88 (tray); `readAllResearch` reads at most 1 000 research rows per stream page.
- [ ] [T-015] Names as links, after the landing: the PC name pass runs on lines from 1 Nov (`JOURNAL_NAMES=on`, `JOURNAL_NAMES_SINCE=2026-11-01` in the PC's `.env.local`) — look at its proposals with Pem at the test week start (10 Dec) and decide whether to go further back; the open-✦ counts in `stream.ts` still include rows the team no longer gets; books by name are a follow-up.
- [ ] [T-016] A done-reminder line folding to « ✓ Rappel fait » (Kaizen #75) has no `@writes` spec on the copy, and no live line has a done reminder yet; the PC tray's result line and folded « Écartées » (#74, #78) have no spec; `tests/journal-voice-notes.spec.ts` still targets the old JournalDayExtras view (`journal-voice-*`) and fails 3/3.
- [ ] [T-160] Step 3 has no automated browser test for: a hidden idea as the other end of a link, person links still saving, a private paper's name hidden from the team, the test-line purge, the picker and duplicate check with « Autres noms », « Dans le Journal » on a card, the archive export, the Constellation → [scope sheet](./design/graph/JournalJoinsGraph.scope.md).
- [ ] [T-165] Dictation still on at save: the moment sheet and the Journal day panel save before the last spoken words arrive, and the equipment walk's « Proposer » refuses when the only words are still being heard (`MomentSheet.save`, `JournalDayExtras` save, `EquipmentView.propose`).
- [ ] [T-017] `npm run gen:types` now writes a new format (the Supabase CLI updated itself: `NonNullable<Json>`, `ComputedFields`) and breaks the typecheck in `app/atelier/(portal)/exhibitions/actions.ts:164` and `lib/exhibitions/exhibition-client.ts:85-86`; the committed types predate `journal_link_hubs` (`journal_propose_links` still shows its 4 arguments — only the PC worker calls it) — pin the CLI version or fix those three places, then regenerate.
- [ ] [T-018] AI bench (`06dcd99`) leftovers: samples from Pem — 1–2 scan pages with their true text, 2–3 business cards with their fields, 2 short voice notes with their transcripts, and the unsure fields of the four covers (`%USERPROFILE%\PEM-AI-bench\manifest.json`); then a first run on scan / card / voice / embed; `ai:score` has no « corrected » signal (needs SQL); the monthly model check (a scheduled task) is not set.
- [ ] [T-019] Ideas by typing (`482248a`, #76 / #81) leftovers: no spec for the entry-form idea field, the cardless idea chip or the `#` idea search or the accent-blind `#` work search (`search_work_titles`, `a8c106c`); `conceptOptions` (now with glimpses) is sent with every day — read it once per page; other work-title searches (`ilike('Titre'`) still mind accents; `IdeaCombobox` lacks full screen-reader roles; `je_idea_none` ends with a full stop.
- [ ] [T-020] « À faire » leftovers: the Test purge sheet does not show the reminders (or `@name` lookups) count; « Annuler » after ✓ does not say when the door refuses; « + Rappel » « Pour X » from a team member does not say X sees it only once Pem accepts the line; the inbox reminder card opens the Overview, not its Journal day.
- [ ] [T-021] Provenance leftovers: the work card shows « payé », price, return date and the stage stale after a step until it is reopened; a step dated to a decade lands in its first year in Revenus (« ? » expected); Revenus says nothing when the step sales cannot be read (falls back to catalogue prices); « vente de Pem » steps that did not move the work still count; the holder check accepts any live step « à » X, not only the latest; the Journal day lists a step's people without « de » / « à » / « cité »; the yearly « sans terme » reminder names a private person to the team; no test covers the TS readers (Revenus, dates to firm up, timeline, rule 10).
- [ ] [T-022] Provenance, first real use: the Maroselli works #2410–#2412 through the box, with Pem.
- [ ] [T-023] « c. » leftovers: the Overview count counts a decade-only work twice (its decade + its period to choose); Inventory « Périodes à trancher » also lists a decade work whose day is in no period; a decade start with no « Année » and a year-dated line: the database takes the line's year, the app asks by hand; `broadcast/actions.ts` (anneeYear), the complete queue order, `describe_batch.py` and the kits' numeric year still read the stored first year; server-built date labels stay French.

Checks
- [ ] [T-024] « À faire »: adding, ticking and changing a reminder through the screens (card « + Rappel », Journal « → Rappel » / ⏰ chip, ✓ and ↩) is untried on the live site — proven only at the database level on the copy; try it once after landing, on a line marked Test, then purge.
- [ ] [T-025] **Big builds batch (29/11), what is not proven yet** — one list, Pem decides each line (copy / Pem / live) → [ToProve](./design/inputs/ToProve.md): « Test » stamp, phone outbox, active studios, « Commentaires » → note lines, editions, « c. » dates.
- [ ] [T-026] Inventory inline titles: time a fast run of Enter saves on the desk list (each runs saveWork's `revalidatePath('/atelier')`).
- [ ] [T-027] Drag vs work preview, on the copy (`73b6566`, checked by reading only): queue a broadcast — on the Triage card a hold on the picture opens the preview, a swipe still swipes with no preview; make an exhibition — on its floor plan a chip dragged on the phone opens no preview, hover on the desk does.
- [ ] [T-028] One automated stress round: run-chains, races-plus, money-guards, integrity, security only — no browser, no screenshots, failures only, reported without fixing in the same session (a side session on a cheaper model) → [`scripts/stress/README.md`](../scripts/stress/README.md)
- [ ] [T-029] Stale or shaky specs: `tests/research-entry.spec.ts` (two « Replier » since af96298), `tests/team-inputs.spec.ts` « 210 refused » (old copy user ids), `tests/stream-marks.spec.ts` can click the edge while the list still moves; `deleteDocument` removes the R2 file before the row.
- [ ] [T-030] Carte leftovers: a thumbnail's file name is not escaped in the popup's `src` / `onerror` (`WorldMapInner.tsx`); `isWork = id.startsWith('work-')` never matches, so work pins take contact sizing; a right-click on a work that is not loaded does nothing.
- [ ] [T-031] Coffre copy still French only (`vault/_components/Vault.tsx`): the « Rechercher… » placeholder, the detail labels Type / Œuvre / Date / Taille, the upload and edit dialogs, the certificate dialog (Titre / Année / Technique / Dimensions / Sans titre / Générer), « Mettre à jour », the ✎ « Renommer » title.
- [ ] [T-032] Kaizen numbers elsewhere: an entry shows no « #id » in the Fil (FilClient, FilLog, OverviewFil), the Journal day (JournalDayExtras) and Reports; a number search only looks in the current section, with no hint when the entry is in another.
- [ ] [T-033] Bureau IA card over the desk (Kaizen #63): run once end to end on the first real reading — « Accepter » a name lookup and « Ouvrir et vérifier » a site re-read, Save, the reading leaves the list; the pop-up's close button is 36×44 at 375 px.
- [ ] [T-034] Desk scan (« Scanner un document », `cd37327`): run once end to end on the live site (back to the Journal, the card on today's page, a team member's held entry); a scan is filed on today (`document.created_at`), not on the day it was dropped on (needs SQL); the scan screen keeps 24 pages and drops the rest without a word; several images dropped on a text field inside the stream leave unsaved typing behind.
- [ ] [T-035] Scan a PDF (Pem's iPhone « Scanner des documents » gives PDFs): the door stores a PDF as is, and the PC reader renders its pages (poppler `pdftoppm` or pdf.js) or takes a text PDF's text — Pem: his scans are usually photos, PDFs should simply be read; after the test week.
- [ ] [T-036] Text drop on the desk Journal (`8dbd505`): run once end to end on live; Markdown shown as typed, not drawn; # / @ in a dropped text make no link rows; « Déjà dans le Journal » does not name the day; a text dropped outside a day is skipped silently; any text/plain file (.log) becomes a note.
- [ ] [T-037] Old day screens retired (`691b85b`): on a `?seance=` page the top « Journal » tab does nothing (only « ← Journal » or Back return); phone `?seance=<today>` goes to `/hub`, not the day page; desk team members who are not admins have no visible way to the session tools (Pem's call); the updated specs (`session-journal`, `phone-outbox`, `hub-field-launcher`) not run yet.
- [ ] [T-038] Scan card (`61a055c`): seen in a browser once in scan form (first real « Mettre dans le Journal »); a team member cannot see a scan's colour once an earlier round is hidden (`_stream_item_readable(document)` wants every entry readable — SQL); a scan line is left out of the day-sources count, see-again and time-place.
- [ ] [T-039] No-address note (`e7bea4d`): Pem to approve its wording; a Pipeline sale (`PipelineProcessModal.tsx`) creates its order with no address and shows no note until the payment step; a reconstituted sale with no address shows the note but has no picker on the order.
- [ ] [T-040] AI desk « Lancer »: confirm on Pem's PC that a job starts; what still fails is fixed or removed.
- [ ] [T-041] Papers attached to applications (`8c6ef23`): the dossier form still saves from the browser (a door, like `setProcessStatus`); the share sheet's « to a process » does not file shared files as that dossier's papers; « → Candidature » on a scan's Journal card not yet seen live at 375 px on /hub (no scan in the Journal yet); a paper already attached shows « → Dossier » until the picker is opened once; « Papiers » on an exhibition's own screen (desk and 375 px) not yet seen live — no exhibition, collaboration or edition exists yet (`577c843`).
- [ ] [T-042] Colour guesses « Vu » (`44e30c4`, #70): `tests/stream-decide-bar.spec.ts` cannot run under `test:e2e:stress` — the runner signs every page in as the team account (`STRESS_E2E_LOGIN`), so its own `/login` sign-in never shows (both tests, the older one too): the spec takes the runner's session or the runner gets a way to start signed out; « Tout est vu » has no undo.
- [ ] [T-043] `tests/team-inputs.spec.ts:219` (« 210 refused ») fails in its own setup on the throwaway copy: inserting 40-day-old notes as a team member is refused by RLS.
- [ ] [T-044] Scans as images (`d304c5a`): seen on Pem's iPhone (AVIF needs iOS 16+); the PC reading a real AVIF job and the q60 reading test with its own reader; the three CSP wildcards narrowed to the account's R2 host; `maxDuration` on the routes that make a first PDF; a busy state on the Vault's « Télécharger » while the PDF is made, and a real download (`ResponseContentDisposition`); `storage_path` / `page_count` of a page-scan immutable (trigger, SQL); `stress/integrity.mjs` checks pages 2..N; the `as unknown as` casts on `page_count` go now the types know it.
- [ ] [T-045] Spheres under Rôle (`e66904d`, #71): the work drawer's contact pop-up (`ContactQuickModal`) does not refresh list counts after a sphere save; a save in one spheres copy drops an open draft in the other without a word; the editor reads the spheres twice on open.
- [ ] [T-046] Colour guesses that end « ? » (no stream, or the model's answer not usable twice — kept in `result.unusable`) show nowhere in the app; the PC agent needs a restart to use `32032dd`.
- [ ] [T-047] A suite folded under its line on its own day (`2fd6f2c`) has no « ⋯ » menu, colour edge or rail selection of its own there (a small « ⋯ » on the quote if Pem wants it back); moving a suite onto its line's day gives no scroll / ring; the rail selects the line, not the suite.
- [ ] [T-048] `document` rules (`stream_private_media.sql`, live 01/12, replaced `document_team_all`): any team member can still change any column of any shared paper from the browser, past the doors (« → Idée » is admin-only at the door, not at the table) — column grants or doors only; SQL, Pem's call.
- [ ] [T-049] `supabase/sql/journal_test_stamp.test.sql` fails on a clean copy (`lab_fact.subject_id` not null). Scratch-only `.test.sql` files that stub `auth.uid()` or drop tables (`ai_job_web*.test.sql`, `moment_work_added.test.sql`) wiped the shared copy on 30/11: they get a header « empty scratch DB only », or a guard that refuses `supabase_db_stress`.
- [ ] [T-050] Opening the Vault writes: `Vault.tsx` runs `reconcileVaultFolders()` on every mount — it creates the routed folders and moves routed papers (certificates, invoices, order / gift / consignment / loan files, « bordereau » notes) back to their folder, even one filed elsewhere by hand (principle 6) → an explicit admin action or a one-time job; today it moves nothing on live.

## 2. Waiting on you, Pem

- [ ] [T-052] **iCloud + Lightroom cloud:** tidy them once your downloads are proven complete (counts, originals, two copies), then lower the plans — a reminder is set for 01/12 morning; nothing is deleted for you.
- [ ] [T-053] **Onglets — 30 jours:** its first 11 opens are test opens from localhost, counted before the dev skip: delete them, or keep them.
- [ ] [T-054] **A second Instagram post of the same work:** a work holds one post per platform (live key work × platform, Make's three routes rely on it); allowing more means dropping that key and changing Make's routes — SQL, your own OK.
- [ ] [T-055] **Lawyer / accountant:** [`legal-policy.md`](./legal/legal-policy.md), [`website-pages.md`](./legal/website-pages.md), [`policy-notes.md`](./legal/policy-notes.md), the order papers ([`R7_Papers_Wording.md`](./design/order-papers/R7_Papers_Wording.md)); the VAT rate for the order form; micro-BNC / VAT thresholds on money received vs definitive (Revenus & Dépenses). The site has no legal pages yet.
- [ ] [T-056] **Your look (desk):** R4 (Chronologie — the name stays —, map « Création », thumbnails), R6 (Studio → Expositions: enter one past show).
- [ ] [T-057] **Site module:** fill email, phone and Instagram.
- [ ] [T-059] **A note's thread, a link to a day, a person's first trace:** look at the mockup, answer its five questions, say when to build (freeze) → [ThreadsDaysFirstTrace](./design/threads-days/ThreadsDaysFirstTrace.md).
- [ ] [T-060] **« c. » dates:** the « à préciser » list hides from the team the papers (Vault documents) of private people (Pem « I leave it to you » → hide; needs SQL); a certificate after a « c. » date is firmed up (nothing built; « c. » stays « c. » until then).
- [ ] [T-061] **Handwriting test:** the folder of ~10 notebook pages.
- [ ] [T-062] **API credits — one-off use before they lapse (your GO, named per use):** a Claude vision pass on the ~10 handwriting pages; business-card photos read by Claude vs `gemma3:4b` as a benchmark; a strongest-model review of the freeze SQL (`tab_use`, `record_post`) and the test-week results; stronger image descriptions or theme proposals on a small sample first. Photos and works leave the PC, so each use is a stated exception to « local only » ([`ai-engines.md`](./reference/ai-engines.md)); nothing permanent, no guessing of year or dimensions.
- [ ] [T-063] **R2 access key rotation (O2):** rotate, and note the date in `CLAUDE.md`.
- [ ] [T-064] **Aide wording:** read chapter 1 « Le projet et son périmètre » (`lib/aide/team.fr.ts`) — the French of your quote is a translation.
- [ ] [T-065] **Desk check (at the desk):** a theme or group created, renamed, deleted or copied in Thèmes, an exhibition selection or the Constellation shows at once in the Inventory filters, the card pickers and the works' chips, with no reload (one shared refresh, PR #11).
- [ ] [T-066] **Supabase Auth → Redirect URLs, tidy (your dashboard):** delete `https://inventaire-dusky.vercel.app/auth/callback` and `http://localhost:3000` (each covered by its `/**` line); `http://192.168.1.9:3000/` → `/**` if Google login on the phone over home Wi-Fi is used. Keep `https://www.thepemworkshop.com/auth/…` and `https://inventaire-git-*-pppeeemmm-webs-projects.vercel.app/**`.
- [ ] [T-067] **Triple tap → the review sheet:** on your iPhone it opens Apple's « Loupe » (Réglages › Accessibilité › Toucher › Toucher le dos › Toucher trois fois). A Shortcut on `https://www.thepemworkshop.com/hub?review=1` opens the sheet on the hub's home, never on the screen you were on; the floating ⚑ opens it over the current screen. You are checking whether ⚑ is enough; if not, three taps on the glass open it over the current screen (to build).
- [ ] [T-068] **Scan to text, the end of the real try:** « Mettre dans le Journal » on the Ganesh scan, and the entry linked to an idea.
- [ ] [T-069] **Research notes in the Hub:** a research note's home is the Vault, hung from its idea (Pem 30/11: « I agree »; « linking it to an idea is enough ») — « → Idée » on each « Recherche » card is live (`76a9d20`): Pem links his notes to their ideas; look once at the pointer preview on the desk.
- [ ] [T-070] **Stale tests:** three tests of `tests/hub-today-days.spec.ts` look for the old day header on `/hub` (`hub-today-date`) and fail on the copy with and without the stream colours.
- [ ] [T-071] **Research notes, what is left:** search inside their text (scans and voice notes are found by words); a note's closing questions sent to the ⚑; the line stays on the day the note was written when the note changes.
- [ ] [T-072] **Reverse pricing inputs:** the cost items to count, the running-cost share rule (per work, per m², per hour?), the charges rate → [notes J](./design/catalogue-gaps/CatalogueGaps.notes.md#j-reverse-pricing-new-from-question-6)

## 3. Big designs — one at a time, design first (whole screen before code)

- [ ] [T-166] **Kaizen is about the app only** → [KaizenAppOnly](./design/inputs/KaizenAppOnly.md): ⚑ « Bug » | « Amélioration » both to Kaizen, no improvement on the stream, a voice note re-routed to Kaizen leaves the Journal, Kaizen's other sections sorted with Pem, the Kaizen screen redrawn (fewer tabs, monitoring quiet until something needs Pem).
- [ ] [T-073] **PC agent, what is left:** a regular pass while the PC is on (today: at Windows sign-in or on « Lancer sur ce PC », so a scan waits until then) — a Task Scheduler change on this PC, your OK; the model per job picked from what is installed (`card`, `equipment`, `describe` still name `gemma3:4b`; a scan is read by Tesseract); Bureau IA says when a newer version of a used model exists, and asks before any download (Pem: « inform before downloading »).
- [ ] [T-074] **Document scan, what is left:** the end of a page that curves away comes out garbled; a misread letter is scored but not marked on the card; the heading is lost when printed over a picture; scans stored as AVIF pages, the PDF made only on request (Pem 30/11: « I'd rather keep an image … the AVIF takes way less space » — decided; door, PC reader `scan.mjs`, R2 keys and « Ouvrir le PDF » change, scope sheet first); « Garder / Supprimer l'image » once the text is in the Journal (not decided); « Mettre dans le Journal » writes a short folded line tied to the scan (`document_id`, no work links read) with « Corriger » on the reading's text (Pem 30/11: « where can I correct the text? »); the stream a scan belongs to (operations / business / creative) → [FlowStreams notes](./design/inputs/FlowStreams.notes.md) §0; the Journal entry shows its text plain (the `#` heading line as typed).
- [ ] [T-075] **`@name` lookup, what is left:** sites built in JavaScript (perrotin.com) read empty; Wikidata may refuse an agent with no contact address — watch for it on the first runs; the first real lookup end to end with Pem → [NameLookup](./archive/design/2026-11-28/NameLookup.md).
- [ ] [T-076] **Stream colours, what is left:** colours by hand on moments, ⚑ remarks and work changes; « find again by stream »; a corrected text is not re-guessed; the archive export colours Journal lines only (not scans, research notes, voice notes with no line) → [StreamDecide](./archive/design/2026-11-30/StreamDecide.md).
- [ ] [T-077] **Bibliothèque, what is left** (`34bdc81`): the receipt scan on a book's expense; a deep link from Fiscal; bookmarks; books in the global search; `Vault.tsx` loads its whole table; the Todo-add spec; not run: the Test purge with a book link, an admin accepting a team book link in the screen, the supply-order « Créer la dépense » regression, 360 px on the book page → [ReadingList](./archive/design/2026-11-30/ReadingList.md).
- [ ] [T-078] **Moments as a way of reading:** one read-only view over every home (« what happened on day X / to work N / with person P ») so Mois / Années and day paging count everything; SQL, throwaway copy first → [VirtualMoments](./design/moments/VirtualMoments.md).

- [ ] [T-079] **Laboratoire network:** the SQL of steps 1–2 is live (`lab_link`, `lab_fact`, recipe versions); next step 3 — move the two conjectures and the recipe cards into the new kinds (Pem checks the list first), then the screens → [TechniqueBook](./design/laboratoire-network/TechniqueBook.md) §6
- [ ] [T-080] **Laboratoire:** open — the book as PDF, the material (Pem's content: Temperone, the white-budget recipe, « Transparence »), « Ce qui n'a pas marché » (a data state for a failed idea), Lexique and material pages → [Laboratoire](./archive/design/2026-11-28/Laboratoire.md)
- [ ] [T-081] **Studio equipment:** open — papers and tasks linked to an item, photo → proposed lines → [Equipment](./archive/design/2026-11-28/Equipment.md)
- [ ] [T-082] First real « Ranger » / « Sortir » of a work Pem names, with Pem watching (works in boxes is live).
- [ ] [T-083] **Offline ramp-up for the hub** — its own design.
- [ ] [T-084] **Reverse pricing** (parked by Pem: gallerists' practice and feedback first; avoid raising prices too fast — they cannot come down without looking dated): from the net wanted after discount, commission, taxes and costs back to the list price per channel; the wholesale price falls out of it (needs your inputs, §2) → [notes J](./design/catalogue-gaps/CatalogueGaps.notes.md#j-reverse-pricing-new-from-question-6)
- [ ] [T-085] **Phone outbox, what is left (Pem's call):** business cards and scans in the outbox (design first); a typed note inside the voice sheet with no network; work text saves ignoring the switch.
- [ ] [T-086] **R8 public site:** look decisions A big painting vs true-scale wall, B a work's page, C landing, D one name → [`R8_SiteAssessment.notes.md`](./design/public-site/R8_SiteAssessment.notes.md); then one page per work (`/works/[id]-[slug]`), landing, one name, real FR / EN, About / Practice content, daily feed (`/journal` + RSS → weekly letter + Instagram) → [SITE_REVIEW](./archive/SITE_REVIEW_2026-11-16.md) Moving images Pem made for it (30/11): four GIFs in `Desktop\Sync once for claude` (IMG_0230 and IMG_0269, each 1–6 MB) — on the site as short muted looping videos (MP4 / WebM, a fraction of the GIF's weight) with a still poster.
- [ ] [T-087] **Portfolio on the phone (with R8):** the collection slot picker locks the page (no scroll in the body) and reordering uses desk drag, which iOS does not support — only ↑↓ work.
- [ ] [T-088] **Accounts fit for an artist-author** (Pem 30/11: « the framework details change », « it needs to be taken into account », « that needs to be done as well »), one design, accountant's rules first: (1) the Fiscal screen's regime and figures (social rate, micro-BNC limit, VAT exemption 50 000 / 55 000 €, 5.5 %) come from one place per status and year instead of constants in `Fiscal.tsx`; (2) money that is not a sale — prizes, grants, residency fees, image rights, workshops, teaching — gets its home (payer, date, kind, the Pipeline application it came from, its papers) and reaches the Livre des recettes; (3) a year-end page prints the figures the yearly return asks for, with the accountant checking which boxes.
- [ ] [T-089] Bank statement import, after the accounts above (Pem: « one step beyond, linked up later »): a bank CSV matched against payments and expenses, nothing written without Pem's tick.

## 4. Later — once §1 is clear, each its own GO

- [ ] [T-162] The Constellation draws Journal notes — its own design step (Pem: « an obsidian kind of blooming … when you zoom in »; first say what a Journal link is).
- [ ] [T-163] Name searches without « Autres noms »: `app/atelier/(portal)/ai/actions.ts` 636 and 670, `lib/library/read.ts` 94; the orphan-node checks (`scripts/live-checks.mjs` 92, `scripts/stress/integrity.mjs` 70) do not count papers as nodes.
- [ ] [T-164] Graph read cost: about 0.2 ms a Journal link and the `@` picker reads up to 500 cards with « Autres noms » when it finds fewer than 8 by name — look again past ~2 000 links.
- [ ] [T-090] Invoice / docket reader S1 (read and enter, with the batch « Lot de factures », payment method kept) → [InvoiceReader](./design/invoice-reader/InvoiceReader.md): January, opens Q1 of the [PLAN](./PLAN.md) (Pem 01/12).

Catalogue gaps, in build order ([draft with Pem's answers](./design/catalogue-gaps/CatalogueGaps.notes.md); each touches data: Flow trace + GO)
- [ ] [T-091] Step 1: condition at a glance + « En transit / Accrochée » chips — read only, no SQL.
- [ ] [T-092] Step 2: free-text date (« vers / c. » + text), sizes (framed, paper, weight, formats), signature (position + note), public text FR + EN — one SQL file on `Oeuvres`.
- [ ] [T-093] Step 3: papers — tear sheet, inventory list with thumbnails (~15 per A4), cartouche labels, contact address labels, sales report; a PDF with a non-public work made by the team, approved by an admin.
- [ ] [T-094] Step 4: events and calls — call types, entry fee, awards, curators / jurors, reception and deadlines.
- [ ] [T-095] Step 5: contact fields — after the contacts-as-relationships design (§3).
- [ ] [T-096] Step 6: kit display switches (three presets: collector, gallery / curator, insurer) · studio documents + a CV generated from events, calls, press and collections · video links on a work · press section (bibliography).
- [ ] [T-097] Step 7: insights — production / sales / money received over time, a map of where the works are.
- [ ] [T-098] Step 8: « Volée » as its own status 12 (admin constat → insurance claim with police report).

Flow streams (Pem 2026-11-29: « later », the idea is not clear yet — rethink with Pem before any question or build)
- [ ] [T-099] Creative / business / operations timelines overlaid, the link tree, the triage slider, « web » links → [FlowStreams notes](./design/inputs/FlowStreams.notes.md).

Public site
- [ ] [T-100] Website legal pages, A.2 part 2 ([`LegalPages_A2.notes.md`](./design/legal-pages/LegalPages_A2.notes.md)): the four pages + footer, needs the C.1 facts (§2). `ANALYTICS_EXCLUDE_VISITOR_IDS` lists browser IDs that all renew on 2027-06-14 — the team should use « Ne pas être compté·e » instead. `CRON_SECRET` must be set on Vercel for the monthly retention cron.
- [ ] [T-101] Phones: show the closing text (« outro ») of a works sequence on `/works` — own last slide, or below?
- [ ] [T-102] Status chips in English (translate the DB labels) → [notes](./archive/TODO_NOTES.md#status-labels)
- [ ] [T-103] 12. Circadian sky leftovers → [notes](./archive/TODO_NOTES.md#circadian)
- [ ] [T-104] 13. Upload the panorama + video for the map / motion layouts (`site/forest-panorama.avif`, `site/interior-loop.webm`)
- [ ] [T-105] 14. `/works` gallery: cm-scaled wall scroll (on hold)
- [ ] [T-106] 15. S6 leftovers → [notes](./archive/TODO_NOTES.md#s6)

Trace
- [ ] [T-107] 1. Handwriting batch (after the test) → [notes](./archive/TODO_NOTES.md#journal-phase-2)
- [ ] [T-108] 1c. Voice notes over one upload (~4 MB) or recorded offline — only if you hit it twice → [notes](./archive/TODO_NOTES.md#voice-limits)
- [ ] [T-109] R1: store the ✦ match score (SQL) — only if the ✦ suggestions feel noisy.

Storage and Vault
- [ ] [T-110] Retouched photos: the old file pair stays in storage for ever (logged as « backup » in `storage_object_ledger`); a work purge does not remove it, and `scripts/storage-ledger-backfill.mjs --write` relabels those rows « unidentified » → a clean-up that reads the ledger, and the backfill keeping `backup` rows.
- [ ] [T-111] Vault: a naming policy for every non-picture file.

Speed and code health
- [ ] [T-112] 17. Session flow: a « photo 3 of 12 » counter while applying session photos → [measurements, 17–19](./archive/TODO_NOTES.md#speed)
- [ ] [T-113] 18. Reports on keyset totals · one status-label layer · the voice-note sheet's work picker lists only the loaded works.
- [ ] [T-114] Table writes from a browser file, what is left (`principles:check`: 24 in 3 files): `SystemTab` 4, `PipelineProcessModal` 8, `Themes` 12 — one file per batch, a server door each, a `@writes` spec on the copy; then the 69 whole-Atelier refreshes, starting with the screens Pem finds slow.
- [ ] [T-115] `saveContact`: the server writers still outside the door — team access, signature → [People.md §3](./archive/design/2026-11-22/People.md).
- [ ] [T-116] Eight kinds of record the museum standards expect (inscriptions, moves with « seen on », valuations, treatments, licences / reproductions, literature, objects coming in, details of each showing): place each on the map of homes, with the catalogue-gaps steps → [survey](./design/surveys/Survey_MuseumStandards.md).
- [ ] [T-117] 19. Fewer silent catches (lint warns) · one combined badge action on tab switch.

## 5. Parked — no GO

- [ ] [T-167] « Not for sale » (NFS) stamp on a work — like archive, almost a veto (Pem, from Kaizen #31 on #2166) → [KaizenAppOnly](./design/inputs/KaizenAppOnly.md).

- [T-118] Products beyond editions (prints of other kinds, licences, merchandise): the 18/11 design note is in `archive/design/2026-11-18/Products_Engine.notes.md`; editions are built.
- [T-119] A list for the insurer: the policy as a Vault paper, a value per work (price or last order line), one saved report « Liste pour l'assureur » per place (value, photo, last condition, total). To ask the insurer first: are works at the studio covered, at what value, what list they want.
- [T-120] Materials for conservation by voice: a voice note on a work tagged « Matériaux », its transcript in a « Matériaux » block on the work card; later the local AI proposes a short list (support, preparation, paints, medium, varnish).
- [ ] [T-121] Accounts a contact's site only cites (Bureau IA « Comptes cités sur ces pages, pas à cette fiche », e.g. Therapeia's 8 resident artists) as potential leads: one tap makes a lead card (who, the site it came from), Pem decides each — kept apart from the contact they were found on.
- [ ] [T-122] A contact's own new account found by a site re-read never reaches the card: `cardChanges` (lib/ai-card-suggestion.ts) leaves socials out, so Bureau IA shows « Rien de nouveau » and no « Ouvrir et vérifier » for it.
- [ ] [T-123] A card that mixes a person and an institution (Astrid / Therapeia) splits into two cards joined by the existing Relations link: one tap from the card, Pem picks which fields go where.
- [ ] [T-124] A card whose role is Institution leads with its institution name everywhere (lists, pickers, PDFs: `contactListLabel` / `contactProseLabel`), the person in charge shown as « Responsable » (`PersonneResponsable`); needs a scope sheet.
- [ ] [T-125] A card's role becomes its spheres (Kaizen #71, Pem: « this gallery is also the workshop of an artist, so it's a mixed status »; People.md step 4): `Contact.Role` is one value, read by the contacts list / filter / sort / phone list, the person page, the reports pivot, the supplier tests (`isStockSupplierRole`, supply orders, supplier export), the public `/galerie` gate (`Role === 'gallery'`), save-contact and the team types; a scope sheet, SQL on the copy, a mapping of the 15 role values; the line above then asks « organisation? » of the spheres, not of the role.
- [ ] [T-126] An institution card shows Naissance / Décès with a cut-off placeholder (« années 1990, 1999, 03/1 »): hide them when the card has no first or last name.
- [ ] [T-127] Invoice reader (Pem 30/11, after the Bibliothèque): batch-scanned invoices read on the PC — « if I feed an invoice and the supplier is not known, … extract the supplier, extract the addresses, all the details, create a contact card, submit it to me, link up wherever the expense needs to show up, and even connect it to the supplies that have been bought »; reuses the scan reader, Bureau IA card proposals, supply orders and « Créer la dépense »; designed → [InvoiceReader](./design/invoice-reader/InvoiceReader.md) (Pem 01/12: micro-BNC at first, keep the payment method, always offer « Créer la fiche », PDFs by email; build S1 with the batch « Lot de factures » before the test week, not tonight).
- [ ] [T-128] A list of masters to draw from (Pem: « if there's a lib somewhere »): artists as person cards with the sphere « Artiste », looked up from Wikidata or the Getty Union List of Artist Names through the `@name` lookup, so a note like « Liquid » (Goya's bullfight on board) links its master.
- [ ] [T-129] A scan while writing a Journal note links the place / work → [QrLabels §12](./archive/design/2026-11-28/QrLabels.md).
- [ ] [T-130] Working together (Trello, Teams, Zoom, kanban as the anchor): the survey is written — Pem answers its four questions, then pick what to design → [Survey_Collaboration](./design/surveys/Survey_Collaboration.md).
- [ ] [T-131] Voice memos as batch instructions for the AI advisors (cloud or local): a memo marked « Instruction » is queued for them → design first (which advisors, what they may do alone, what waits for Pem's OK) → [RecorderPause](./archive/design/2026-11-27/RecorderPause.md).
Separate systems (another time, maybe another tool)
- [T-132] Budgets, forecasts, accountancy — VAT per sale from the transaction → [notes](./archive/TODO_NOTES.md#vat)
- [T-133] Photothèque (~4 000 photos): a library → [notes](./archive/TODO_NOTES.md#phototheque)
- [T-134] The system as a product for other artists.
- [T-135] 11e. Docket scan by OCR (iPhone scans → PC batch proposes each expense / supply purchase, scan in Vault « Factures ») → [notes](./archive/TODO_NOTES.md#docket-scan)

Ideas
- [T-136] Progress dashboard: aims → done / open / estimate / target (the « where we stopped » note is its first version).
- [T-137] Storage risk watch: temperature, damp, leak per place; a reminder to check the works stored there; a warning on a move into it → [notes H2](./design/catalogue-gaps/CatalogueGaps.notes.md#h2-risk-watch-on-works-places-and-moves-idea--not-now)
- [T-138] Carrier tracking updates pushed by API.
- [T-139] Mailing / newsletter from the app (a deferred feature: needs a GO).
- [T-140] Writings as an output.
- [T-141] Journal entries as Constellation nodes — big → [notes](./archive/TODO_NOTES.md#journal-phase-2)
- [T-142] A « no year » filter in Inventory to date works in batch (641 works have no year) — only if wanted.
- [T-143] AI reading of inspiration pictures (style, technique, guessed author kept apart from the typed one) through a closed word list and a format check before anything is saved — waits on the local AI working reliably.
- [T-144] Palette likeness: works ordered by closeness to one picked colour, and works whose whole palette resembles a given work's (reads `tblImage.palette`, no new data).

On hold
- [T-145] Procession layout « not working »: reopen only with repro steps.
- [T-146] Place « from / to » dates (`supabase/sql/place_validity_dates.sql`, not applied).
- [T-147] F7 daily digest email · F6 feature switches · F8 background job outbox — [archive/STATUS.md](./archive/STATUS.md)
- [T-148] Other background jobs / queues (the AI agent has its GO) · broader field OCR · transactional email (explicit no-GO in `CLAUDE.md`).

## 6. To check once, when it happens (no build)

- [ ] [T-149] The archived TODO notes (`archive/TODO_NOTES.md`) with no line of their own here — security (switch the content policy from report-only), semantic search (`QDRANT_*` still on Vercel), custody follow-ups, money pipeline, production span, staged session photos, session write paths, supplies, inputs, previews: each checked against the code once, then a line here or a line in DONE.
- [ ] [T-150] Kaizen #41 on your iPhone: paste or drop a screenshot into an idea's « Écrire dans cette idée » — it should land on today's page, linked to the idea (built and checked by reading the code only: a real paste would have saved a real photo).

- [ ] [T-151] Search after the old « Commentaires » field: run `npm run embed:worker` on the PC once (search now reads note lines).
- [ ] [T-152] Speed on the live site as admin: Inventory full catalogue (baseline 22–27 s), 3 work cards + Overview (5.5–10 s), Audit / Logistics first open, a day on the phone.
- [ ] [T-153] « Partager » an order paper on the iPhone (share sheet).
- [ ] [T-154] Constellation: the arrow on the first real « painted on / derived from / answers » link, and undoing a real link delete.
- [ ] [T-155] Slideshow: full screen + swipe on an iPhone.
- [ ] [T-156] Physical printing: one real labels sheet (L7163 image + QR, L7651 QR) with a QR scanned, and a 300 dpi print.
- [ ] [T-157] Live site: an old service worker (`sw.js`) never blocks pages.
- [ ] [T-158] A business card captured on the phone end to end: Bureau IA badge → « Lancer sur ce PC » → « Cartes lues » → Save.
- [ ] [T-159] Team inputs with a team member's account, during the mock-up session: their note waits (« En attente de Pem »), « N à décider » shows on the Journal header, the Fil and the Overview; Accepter / Plus tard / Refuser each do what they say.

## Rules (not tasks)

New `public` table → RLS + `GRANT` (revoke first: Supabase defaults add TRUNCATE) + `npm run gen:types` · schema change → `grant_audit_queries.sql` · EU R2 endpoint · FR + EN copy · 375 px / 44 px phone contract · new audit table → extend `audit_log_prune()` · pivots and side sections collapsed by default · a team-facing change ships with its What's new line · a closed item moves to `DONE.md` the same day.
