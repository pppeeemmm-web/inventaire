# PEM Hub — TODO

_Open work only, one line each, read top to bottom: finish → wait for Pem → design → later → parked. Details → [`TODO_NOTES.md`](./TODO_NOTES.md). Closed → [`DONE.md`](./DONE.md). Dropped → [`TODO_REFUSED.md`](./TODO_REFUSED.md). Aims → [`STRATEGY.md`](./STRATEGY.md). Board → [`Rethink_Board.html`](./design/2026-11-17/Rethink_Board.html)._

Item numbers (1, 1c, 11e, 12–15, 17–19) stay fixed: code comments and other docs point to them. A closed item moves to [DONE](./DONE.md) the same day; push state lives in git, never here (`git log origin/main..`; `npm run docs:status:check` refuses it).

## Now — being worked on

The lead keeps this current; nothing here is landed until it moves to DONE.

- **Freeze (MasterPlan §5):** steps 1–9 are built and live. No new feature until the 10 → 17 Dec test week is done → [FreezeSteps](./design/2026-11-29/FreezeSteps.md). Exceptions on Pem's word: the inputs review → [InputsChecklist](./design/2026-11-29/InputsChecklist.md).
- Team inputs, open: the Fil's other items (team remarks on works, ⚑) stay « accepted unless removed » — Pem to say if they wait too → [TeamInputs](./design/2026-11-29/TeamInputs.md).
- Inputs review, open: scenario 9 (correct / move) with Pem; a document scan in French; whether PEM shows in the iPhone's own share sheet (the Aide and the Réception partage page say it does not).
- Journal stream (the default on desk and phone; `?stream=0` keeps the old day screens) — open pieces: the desk hotkey → [JournalDesign](./design/2026-11-22/JournalDesign.md).
- People: open — journal entries that name the person in the timeline, « feu » on papers for a deceased person → [People.md](./design/2026-11-22/People.md). (Birthday reminders and the two care rules: set aside by Pem 2026-11-28.)
- Reverse pricing: first slice live (admin block on the work card); open: the contributions rate and how a consignment receipt is declared (accountant), a database sum for the running-cost rate.
- Idées: a voice note recorded in an idea whose Journal entry fails, or that is re-sent after a crash, gets no link to the idea — its desk shows it through the note, the idea list's counts leave it out → [IdeasDesign](./design/2026-11-23/IdeasDesign.md).
- Tests on the copy, open: the live dev server's auto-login (plan §2B: B2 would also stop the LAN phone's real-account login — Pem decides); `e2e:writes:check` in `ship.ps1` / CI (the first `@writes` spec is `tests/three-doors.spec.ts`); the copy's `next dev` can exit mid-run (« exited code=0 », 7 specs then refused) — a rerun passes; the copy's `save_contact` / `merge_contacts` are older than live → [TestsOnDockerCopy](./design/2026-11-23/TestsOnDockerCopy.md).

## 1. Finish first — small, before anything new

Small fixes
- [ ] Readers of the retired « Commentaires » field (reports « notes » column, Export « notes », selection PDF notes, the team portal's long text, the weekly archive `comments` field in `scripts/archive-export.mjs`) read the work's note lines instead.
- [ ] Public enquiry form: a message that is refused or fails shows nothing to the visitor (the form stays open, no line says why) — one line under the button, FR + EN.
- [ ] Order list at 1280 with the panel open: check the « Papiers » header now fits (the header no longer wraps).

Checks
- [ ] Inventory inline titles: time a fast run of Enter saves on the desk list (each runs saveWork's `revalidatePath('/atelier')`).
- [ ] Drag vs work preview, on the copy (`73b6566`, checked by reading only): queue a broadcast — on the Triage card a hold on the picture opens the preview, a swipe still swipes with no preview; make an exhibition — on its floor plan a chip dragged on the phone opens no preview, hover on the desk does.
- [ ] One automated stress round: run-chains, races-plus, money-guards, integrity, security only — no browser, no screenshots, failures only, reported without fixing in the same session (a side session on a cheaper model) → [`scripts/stress/README.md`](../scripts/stress/README.md)
- [ ] AI desk « Lancer »: confirm on Pem's PC that a job starts; what still fails is fixed or removed.

## 2. Waiting on you, Pem

- [ ] **Onglets — 30 jours:** its first 11 opens are test opens from localhost, counted before the dev skip: delete them, or keep them.
- [ ] **A second Instagram post of the same work:** a work holds one post per platform (live key work × platform, Make's three routes rely on it); allowing more means dropping that key and changing Make's routes — SQL, your own OK.
- [ ] **Lawyer / accountant:** [`LEGAL_POLICY.md`](./LEGAL_POLICY.md), [`WEBSITE_LEGAL_PAGES.md`](./WEBSITE_LEGAL_PAGES.md), [`POLICY_NOTES.md`](./POLICY_NOTES.md), the order papers ([`R7_Papers_Wording.md`](./design/2026-11-17/R7_Papers_Wording.md)); the VAT rate for the order form; micro-BNC / VAT thresholds on money received vs definitive (Revenus & Dépenses). The site has no legal pages yet.
- [ ] **Your look (desk):** R4 (Chronologie — the name stays —, map « Création », thumbnails), R6 (Studio → Expositions: enter one past show).
- [ ] **Site module:** fill email, phone and Instagram.
- [ ] **Restore drill (O4):** run it once ([`BACKUP_RECOVERY.md`](./BACKUP_RECOVERY.md)) — 20 minutes together.
- [ ] **Delacroix's notebooks:** read Hannoosh's article, or allow one page fetch → [survey §3](./design/2026-11-21/Survey_DelacroixJournal.md).
- [ ] **Handwriting test:** the folder of ~10 notebook pages.
- [ ] **API credits — one-off use before they lapse (your GO, named per use):** a Claude vision pass on the ~10 handwriting pages; business-card photos read by Claude vs `gemma3:4b` as a benchmark; a strongest-model review of the freeze SQL (`tab_use`, `record_post`) and the test-week results; stronger image descriptions or theme proposals on a small sample first. Photos and works leave the PC, so each use is a stated exception to « local only » ([`AI_ENGINES.md`](./AI_ENGINES.md)); nothing permanent, no guessing of year or dimensions.
- [ ] **R2 access key rotation (O2):** rotate, and note the date in `CLAUDE.md`.
- [ ] **Your call:** should a new sale tick « Emportée aujourd'hui » by default?
- [ ] **Vault:** delete the two old guides « Admin guide html » and « Team member Guide html » (type Studio Bible) with the Vault's own delete — the Aide replaces them.
- [ ] **Aide wording:** read chapter 1 « Le projet et son périmètre » (`lib/aide/team.fr.ts`) — the French of your quote is a translation.
- [ ] **Desk check (at the desk):** a theme or group created, renamed, deleted or copied in Thèmes, an exhibition selection or the Constellation shows at once in the Inventory filters, the card pickers and the works' chips, with no reload (one shared refresh, PR #11).
- [ ] **Supabase Auth → Redirect URLs, tidy (your dashboard):** delete `https://inventaire-dusky.vercel.app/auth/callback` and `http://localhost:3000` (each covered by its `/**` line); `http://192.168.1.9:3000/` → `/**` if Google login on the phone over home Wi-Fi is used. Keep `https://www.thepemworkshop.com/auth/…` and `https://inventaire-git-*-pppeeemmm-webs-projects.vercel.app/**`.
- [ ] **Four database rules, each its own SQL file and your OK** → [WHERE_WE_STOPPED](./WHERE_WE_STOPPED.md): TRUNCATE is granted to `authenticated` on 71 tables and to `anon` on 5 — revoke; `inquiry` still accepts a direct insert from a browser — close it, the door `sendEnquiry` then writes with the service role; a Production column with tasks is refused by the door only, the foreign key still cascades — make it refuse; an expense and its work links are saved in two steps — one function, one transaction.
- [ ] **Triple tap → the review sheet:** on your iPhone it opens Apple's « Loupe » (Réglages › Accessibilité › Toucher › Toucher le dos › Toucher trois fois). A Shortcut on `https://www.thepemworkshop.com/hub?review=1` opens the sheet on the hub's home, never on the screen you were on; the floating ⚑ opens it over the current screen. You are checking whether ⚑ is enough; if not, three taps on the glass open it over the current screen (to build).
- [ ] **Scan to text, the end of the real try:** « Mettre dans le Journal » on the Ganesh scan, and the entry linked to an idea.
- [ ] **Research notes in the Hub, your steps:** link each note to its idea in the Vault (folder « Recherche »); look once at the pointer preview on the desk.
- [ ] **Stream colours, step 2 (SQL, your OK):** colours that are set by hand, suggested by the PC and confirmed by you, kept in one small table of marks; the count « à confirmer »; a team member's choice waits for you → `docs/design/2026-11-29/StreamColours.md` §4. Until then written notes, voice notes and scans have no colour.
- [ ] **Stale tests:** three tests of `tests/hub-today-days.spec.ts` look for the old day header on `/hub` (`hub-today-date`) and fail on the copy with and without the stream colours.
- [ ] **Research notes, what is left:** search inside their text (scans and voice notes are found by words); a note's closing questions sent to the ⚑; the line stays on the day the note was written when the note changes.
- [ ] **Reverse pricing inputs:** the cost items to count, the running-cost share rule (per work, per m², per hour?), the charges rate → [notes J](./design/2026-11-19/CatalogueGaps.notes.md#j-reverse-pricing-new-from-question-6)

## 3. Big designs — one at a time, design first (whole screen before code)

- [ ] **« c. » for every date** (works, people, moments, journal, constats, stock, papers): one « c. » mark beside each precision, a `decade` precision (« années 1990 »), one formatter, one input piece, the Overview count « n dates c. à préciser » and its list — answered, ready to build (its own batch, SQL OK first) → [CircaAndProvenance](./design/2026-11-29/CircaAndProvenance.md) §3, §6.
- [ ] **Provenance box** (after « c. »; rules answered: a step alone sets owner / holder, no order; « noté le » beside the true date; a past gift → public): a work’s past steps as moments (`@` people, « c. » dates); first case #2410–#2412 (Maroselli) → [CircaAndProvenance](./design/2026-11-29/CircaAndProvenance.md) §4, [ProvenanceInput](./design/2026-11-27/ProvenanceInput.md).
- [ ] **PC agent, what is left:** a regular pass while the PC is on (today: at Windows sign-in or on « Lancer sur ce PC », so a scan waits until then) — a Task Scheduler change on this PC, your OK; the model per job picked from what is installed (`card`, `equipment`, `describe` still name `gemma3:4b`; a scan is read by Tesseract); Bureau IA says when a newer version of a used model exists, and asks before any download (Pem: « inform before downloading »).
- [ ] **Document scan, what is left:** the end of a page that curves away comes out garbled; a misread letter is scored but not marked on the card; the heading is lost when printed over a picture; scans stored as AVIF pages with the PDF made on request, and « Garder / Supprimer l'image » once the text is in the Journal (Pem asked, not decided); the stream a scan belongs to (operations / business / creative) → [FlowStreams notes](./design/2026-11-29/FlowStreams.notes.md) §0; the Journal entry shows its text plain (the `#` heading line as typed).
- [ ] **`@name` with no match:** kept as text and queued; the PC agent looks it up (handle, website) and proposes a card in « Cartes lues »; Pem accepts → the real `@` link → [NameLookup](./design/2026-11-28/NameLookup.md) (answers in, build = its own batch).
- [ ] **Moments as a way of reading:** one read-only view over every home (« what happened on day X / to work N / with person P ») so Mois / Années and day paging count everything; SQL, throwaway copy first → [VirtualMoments](./design/2026-11-26/VirtualMoments.md).

- [ ] **Laboratoire network:** the SQL of steps 1–2 is live (`lab_link`, `lab_fact`, recipe versions); next step 3 — move the two conjectures and the recipe cards into the new kinds (Pem checks the list first), then the screens → [TechniqueBook](./design/2026-11-28/TechniqueBook.md) §6
- [ ] **Laboratoire:** open — the book as PDF, the material (Pem's content: Temperone, the white-budget recipe, « Transparence »), « Ce qui n'a pas marché » (a data state for a failed idea), Lexique and material pages → [Laboratoire](./design/2026-11-28/Laboratoire.md)
- [ ] **Studio equipment:** open — papers and tasks linked to an item, photo → proposed lines → [Equipment](./design/2026-11-28/Equipment.md)
- [ ] First real « Ranger » / « Sortir » of a work Pem names, with Pem watching (works in boxes is live).
- [ ] **Active studios:** active from / until, an address becomes a studio for a residency (admin only); Tooreeney / Waterford are former rental studios with past links → [QrLabels §11](./design/2026-11-28/QrLabels.md)
- [ ] **Offline ramp-up for the hub** — its own design.
- [ ] **Reverse pricing:** from the net wanted after discount, commission, taxes and costs back to the list price per channel; the wholesale price falls out of it (needs your inputs, §2) → [notes J](./design/2026-11-19/CatalogueGaps.notes.md#j-reverse-pricing-new-from-question-6)
- [ ] **Phone outbox on mobile data (designed with the Journal capture):** a « hold uploads until Wi-Fi / Tout envoyer » switch (manual — an iPhone can't tell Wi-Fi from mobile data); an outbox for voice notes, photos, journal entries and captures, a one-time id per item so a resend never duplicates, « send » from /hub too, the phone's capture time trusted past 24 h. Today only work text saves are kept and resent.
- [ ] **R8 public site:** look decisions A big painting vs true-scale wall, B a work's page, C landing, D one name → [`R8_SiteAssessment.notes.md`](./design/2026-11-17/R8_SiteAssessment.notes.md); then one page per work (`/works/[id]-[slug]`), landing, one name, real FR / EN, About / Practice content, daily feed (`/journal` + RSS → weekly letter + Instagram) → [SITE_REVIEW](./SITE_REVIEW_2026-11-16.md)
- [ ] **Portfolio on the phone (with R8):** the collection slot picker locks the page (no scroll in the body) and reordering uses desk drag, which iOS does not support — only ↑↓ work.
- [ ] **Editions, what is left:** an order made from Exhibitions or Pipeline cannot carry an edition's copies (refused with a message); copy numbers run across the edition, not per run; certificates and papers of a copy and the card block at 390 px to check on live → [`Editions.md` §7](./design/2026-11-28/Editions.md)
- [ ] **AI desk, web addresses:** contacts with a web address read by the PC agent and suggested on Bureau IA like the cards — which contacts, how often reread → [`AiDesk.notes.md`](./design/2026-11-18/AiDesk.notes.md)

## 4. Later — once §1 is clear, each its own GO

Catalogue gaps, in build order ([draft with Pem's answers](./design/2026-11-19/CatalogueGaps.notes.md); each touches data: Flow trace + GO)
- [ ] Step 1: condition at a glance + « En transit / Accrochée » chips — read only, no SQL.
- [ ] Step 2: free-text date (« vers / c. » + text), sizes (framed, paper, weight, formats), signature (position + note), public text FR + EN — one SQL file on `Oeuvres`.
- [ ] Step 3: papers — tear sheet, inventory list with thumbnails (~15 per A4), cartouche labels, contact address labels, sales report; a PDF with a non-public work made by the team, approved by an admin.
- [ ] Step 4: events and calls — call types, entry fee, awards, curators / jurors, reception and deadlines.
- [ ] Step 5: contact fields — after the contacts-as-relationships design (§3).
- [ ] Step 6: kit display switches (three presets: collector, gallery / curator, insurer) · studio documents + a CV generated from events, calls, press and collections · video links on a work · press section (bibliography).
- [ ] Step 7: insights — production / sales / money received over time, a map of where the works are.
- [ ] Step 8: « Volée » as its own status 12 (admin constat → insurance claim with police report).

Flow streams (Pem 2026-11-29: « later », the idea is not clear yet — rethink with Pem before any question or build)
- [ ] Creative / business / operations timelines overlaid, the link tree, the triage slider, « web » links → [FlowStreams notes](./design/2026-11-29/FlowStreams.notes.md).

Public site
- [ ] Website legal pages, A.2 part 2 ([`LegalPages_A2.notes.md`](./design/2026-11-18/LegalPages_A2.notes.md)): the four pages + footer, needs the C.1 facts (§2). `ANALYTICS_EXCLUDE_VISITOR_IDS` lists browser IDs that all renew on 2027-06-14 — the team should use « Ne pas être compté·e » instead. `CRON_SECRET` must be set on Vercel for the monthly retention cron.
- [ ] Phones: show the closing text (« outro ») of a works sequence on `/works` — own last slide, or below?
- [ ] Status chips in English (translate the DB labels) → [notes](./TODO_NOTES.md#status-labels)
- [ ] 12. Circadian sky leftovers → [notes](./TODO_NOTES.md#circadian)
- [ ] 13. Upload the panorama + video for the map / motion layouts (`site/forest-panorama.avif`, `site/interior-loop.webm`)
- [ ] 14. `/works` gallery: cm-scaled wall scroll (on hold)
- [ ] 15. S6 leftovers → [notes](./TODO_NOTES.md#s6)

Trace
- [ ] 1. Handwriting batch (after the test) → [notes](./TODO_NOTES.md#journal-phase-2)
- [ ] 1c. Voice notes over one upload (~4 MB) or recorded offline — only if you hit it twice → [notes](./TODO_NOTES.md#voice-limits)
- [ ] R1: store the ✦ match score (SQL) — only if the ✦ suggestions feel noisy.

Storage and Vault
- [ ] Retouched photos: the old file pair stays in storage for ever (logged as « backup » in `storage_object_ledger`); a work purge does not remove it, and `scripts/storage-ledger-backfill.mjs --write` relabels those rows « unidentified » → a clean-up that reads the ledger, and the backfill keeping `backup` rows.
- [ ] Vault: a naming policy for every non-picture file.

Speed and code health
- [ ] 17. Session flow: a « photo 3 of 12 » counter while applying session photos → [measurements, 17–19](./TODO_NOTES.md#speed)
- [ ] 18. Reports on keyset totals · one status-label layer · the voice-note sheet's work picker lists only the loaded works.
- [ ] Table writes from a browser file, what is left (`principles:check`: 24 in 3 files): `SystemTab` 4, `PipelineProcessModal` 8, `Themes` 12 — one file per batch, a server door each, a `@writes` spec on the copy; then the 69 whole-Atelier refreshes, starting with the screens Pem finds slow.
- [ ] `saveContact`: the server writers still outside the door — team access, signature → [People.md §3](./design/2026-11-22/People.md).
- [ ] Eight kinds of record the museum standards expect (inscriptions, moves with « seen on », valuations, treatments, licences / reproductions, literature, objects coming in, details of each showing): place each on the map of homes, with the catalogue-gaps steps → [survey](./design/2026-11-21/Survey_MuseumStandards.md).
- [ ] 19. Fewer silent catches (lint warns) · one combined badge action on tab switch.

## 5. Parked — no GO

- [ ] Phone Inventory, grid view: selecting is hidden (a long press on a picture opens the preview, « Sélectionner » sits in « … »), so the selection dock (Modifier · Diaporama · Export) looks absent — a long press selects in grid view, or « Sélectionner » beside the list / grid switch.
- [ ] A scan while writing a Journal note links the place / work → [QrLabels §12](./design/2026-11-28/QrLabels.md).
- [ ] Voice memos as batch instructions for the AI advisors (cloud or local): a memo marked « Instruction » is queued for them → design first (which advisors, what they may do alone, what waits for Pem's OK) → [RecorderPause](./design/2026-11-27/RecorderPause.md).
Separate systems (another time, maybe another tool)
- Budgets, forecasts, accountancy — VAT per sale from the transaction → [notes](./TODO_NOTES.md#vat)
- Photothèque (~4 000 photos): a library → [notes](./TODO_NOTES.md#phototheque)
- The system as a product for other artists.
- 11e. Docket scan by OCR (iPhone scans → PC batch proposes each expense / supply purchase, scan in Vault « Factures ») → [notes](./TODO_NOTES.md#docket-scan)

Ideas
- Progress dashboard: aims → done / open / estimate / target (the « where we stopped » note is its first version).
- Storage risk watch: temperature, damp, leak per place; a reminder to check the works stored there; a warning on a move into it → [notes H2](./design/2026-11-19/CatalogueGaps.notes.md#h2-risk-watch-on-works-places-and-moves-idea--not-now)
- Carrier tracking updates pushed by API.
- Mailing / newsletter from the app (a deferred feature: needs a GO).
- Writings as an output.
- Journal entries as Constellation nodes — big → [notes](./TODO_NOTES.md#journal-phase-2)
- A « no year » filter in Inventory to date works in batch (641 works have no year) — only if wanted.
- AI reading of inspiration pictures (style, technique, guessed author kept apart from the typed one) through a closed word list and a format check before anything is saved — waits on the local AI working reliably.
- Palette likeness: works ordered by closeness to one picked colour, and works whose whole palette resembles a given work's (reads `tblImage.palette`, no new data).

On hold
- Procession layout « not working »: reopen only with repro steps.
- Place « from / to » dates (`supabase/sql/place_validity_dates.sql`, not applied).
- F7 daily digest email · F6 feature switches · F8 background job outbox — [archive/STATUS.md](./archive/STATUS.md)
- Other background jobs / queues (the AI agent has its GO) · broader field OCR · transactional email (explicit no-GO in `CLAUDE.md`).

## 6. To check once, when it happens (no build)

- [ ] Search after the old « Commentaires » field: run `npm run embed:worker` on the PC once (search now reads note lines).
- [ ] Speed on the live site as admin: Inventory full catalogue (baseline 22–27 s), 3 work cards + Overview (5.5–10 s), Audit / Logistics first open, a day on the phone.
- [ ] « Partager » an order paper on the iPhone (share sheet).
- [ ] Constellation: the arrow on the first real « painted on / derived from / answers » link, and undoing a real link delete.
- [ ] Slideshow: full screen + swipe on an iPhone.
- [ ] Physical printing: one real labels sheet (L7163 image + QR, L7651 QR) with a QR scanned, and a 300 dpi print.
- [ ] Live site: an old service worker (`sw.js`) never blocks pages.
- [ ] A business card captured on the phone end to end: Bureau IA badge → « Lancer sur ce PC » → « Cartes lues » → Save.
- [ ] Placing a note on another day (phone and desk, after a full reopen of the app): ⋯ → « Placer sur un autre jour », pick a day → the Journal opens on it, the note is ringed, the message stays until « OK »; scrolling up from there brings the newer days back.
- [ ] « Remettre » after removing a photo (admin): the photo comes back within 8 s.
- [ ] Team inputs with a team member's account: their note waits (« En attente de Pem »), « N à décider » shows on the Journal header, the Fil and the Overview; Accepter / Plus tard / Refuser each do what they say.
- [ ] Bureau IA: the line « Lire les documents scannés » and Tesseract in the PC's engines.

## Rules (not tasks)

New `public` table → RLS + `GRANT` (revoke first: Supabase defaults add TRUNCATE) + `npm run gen:types` · schema change → `grant_audit_queries.sql` · EU R2 endpoint · FR + EN copy · 375 px / 44 px phone contract · new audit table → extend `audit_log_prune()` · pivots and side sections collapsed by default · a team-facing change ships with its What's new line · a closed item moves to `DONE.md` the same day.
