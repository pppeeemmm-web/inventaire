# Agent state — read first, update last

Owner 2026-11-27: « the repository must remember everything to ensure continuity and pace ». Every session in Claude's
roles (`ROLE.md`) **reads this file first** and **updates it before ending** (what changed, what is next), and adds
the day's decisions to `LOG.md`. Nothing here overrides `CLAUDE.md`; the rule on reaching outside (`ROLE.md`, Hard
Rules) holds for every line below.

Last updated: 2026-11-30 night (desk — stream colours step 2 landed, releases 3.12 → 3.16 pushed; a Kaizen side session sorts and fixes Pem's flags, led by the lead).

## Where things stand
- **Roles:** data system strategist · art business developer / agent · R&D advisor for the PEM Hub — `ROLE.md`
  (merged #6, #7).
- **Trial (30 days, 2026-11-27 → 2026-12-27), judged by Pem on results:**
  1. Week 1 — data-quality report (read only) + Documents d'Artistes PACA: what it takes to be in it, dossier draft.
  2. Week 2 — drawing plan: 5 priority venues (Saison du dessin / galleries doing Paréidolie), 10–15 drawings selected
     from the catalogue, draft messages (nothing sent).
  3. Week 3 — R&D note: capture in the field (pause / screen-off recording via Voice Memos, offline), cost + small proof.
  4. Week 4 — Pem's review: what was used, what it cost (time, tokens).
- **Calendar of deadlines:** [`CALENDAR.md`](./CALENDAR.md) — Paréidolie via a gallery, DRAC AIC, CoG 2027, Montrouge 2028, Arts at CERN, Récits de Paysages, Saison du dessin. **All also in the Pipeline with reminders** (6 entries entered 27/11 with Pem's OK).
- **Pem's artistic line (27/11):** « Expansion de la rêverie (Bachelard) dans et depuis la fabrique d'images. Rêver le monde et vivre le monde rêvé. » — the thread for statements and dossiers.
- **Active cases:** [`cases/2027_drac.md`](./cases/2027_drac.md) · [`cases/2027_pareidolie.md`](./cases/2027_pareidolie.md) · [`cases/2027_therapeia.md`](./cases/2027_therapeia.md) (dossier drafts ready for Pem; email leaves only on written OK).
- **Series that speak (data 27/11):** ἀβαρής « abarés » 205 drawings, strephó 124, Oikeios 63, Purinos 6; selections « Montrouge » 36, « CoG 26 » 8. Gap: 2025 drawings — 4 of 98 have dimensions.
- **Series meanings (Greek New Testament words with Strong's numbers) and which application each serves:** [`SERIES.md`](./SERIES.md). Meanings are in each theme's notes in the Hub.
- **Lead lists (sources + date inside):** [`leads/2026-11-27_art-worlds-sud.csv`](./leads/2026-11-27_art-worlds-sud.csv)
  (54 curated, 49 verified) · [`leads/2026-11-27_pac-members.csv`](./leads/2026-11-27_pac-members.csv) (70 PAC venues,
  19 in « Saison du dessin 2026 »). Import into Contacts: waits for Pem's GO.

- **Laboratoire (28/11):** a field in the Hub (idea « Laboratoire », artistic, research) to extract ordered knowledge
  — conjectures, goals, praxis — into a book (English, French alongside; order of the treatises: Cennini, Pacheco,
  Mayer, Doerner). Two conjectures in: « Oil: refractive index and saturation » and « Temperone (Kremer) —
  Tintoretto's way? » (Kremer sheet filed, Thyssen visit 26/11). Designs: [`Laboratoire.md`](../design/2026-11-28/Laboratoire.md),
  [`Equipment.md`](../design/2026-11-28/Equipment.md); research copies in [`research/`](./research/).

## What the data say (keep, re-check monthly)
- **Week-1 report (28/11):** [`reports/2026-11-28_system-overview.md`](./reports/2026-11-28_system-overview.md) — drawings mostly
  have no year (Crayons 211 / 251, Graphite 61 / 62); 2025–2026 works mostly have no dimensions (148 / 154, 139 / 206);
  575 works no theme. Proposed: a phone « year pass » then a « measuring pass » (Pem's GO).
- Catalogue ≈ 1 180 works; ≈ 70 % on paper (Crayons 251, Graphite 62, Pierre noire 49, Encre noire 75, Pastel 41…),
  Huile 333 — lead with drawing, then oil.
- Contacts: few art-world cards (4 galleries / gallerists, 5 institutions, 1 collector, 1 adviser).
- **No selling or promotion yet (Pem 27/11):** Pem has never tried to sell or promote — no sales, campaigns or CRM
  strategy exist, so the sales side (payments, invoices, shipments, orders) is empty by design, not a data gap. `moment`: empty.
- **The word « collection »** (Pem 27/11: « we don't use the term collection »): in the system it only means a
  collector's private page (`/collection/[id]`) and the groups of the public site (`/works`). Series and dossier
  selections are both kept as themes (« Selection: Oikeios », « Montrouge », « CoG 26 »): one label doing two jobs.
  A dossier selection's home is the working group of its Pipeline entry. To discuss with Pem.
  Loans / consignments / exhibition checklists (`event_work`): 0. Pipeline: 5 processes, 24 steps, 11 reminders.
- `nodes.created_at` holds real creation days for works (usable for « added on »).

## Open threads (detail in `docs/TODO.md` and the design notes)
- Provenance box (rules answered 29/11, built after « c. »; Maroselli #2410–#2412 wait here) — `docs/design/2026-11-27/ProvenanceInput.md`.
- « c. » everywhere + its count, provenance box → `design/2026-11-29/CircaAndProvenance.md` · virtual moments view · `@name` → proposed card.
- Waiting on Pem: Supabase redirect tidy · one Lightroom export (darker image).

## How we work (learned 2026-11-26/27)
- Work Pem does not watch: branch → draft PR (CI) → Vercel preview (live database) → Pem tries → merge (Pem, or
  Claude when Pem says « merge when green »). `x-build-sha` proves a deploy; docs-only merges may not redeploy.
- SQL prompts (found 28/11 in the session log): the hook ran and said « allow » every time; the prompt came from
  the claude.ai Supabase connector's own tool permission (`mcpServerPolicy`), which overrides the hook — « fresh
  session » was a wrong fix. Pem set `execute_sql` to always allow in the connector 28/11 (not yet in effect in the
  session that changed it; the next session's first read proves it or not). The hook now answers « ask » for
  anything not proven read-only, so writes still ask.
  **Not proven (28/11, later session):** the first read (`information_schema.columns`, `kaizen_item`) was still
  refused — log `toolDenialKind: permission-rule`, no `mcpServerPolicy`. The connector first loaded under an id
  name (`mcp__45c2b1ae…__execute_sql`), which the hook matcher `mcp__.*[Ss]upabase.*__execute_sql` misses — the hook
  never ran; it later reconnected as `mcp__Supabase__…` (matched). Docker works in the cloud container: the review
  tool's step 1 SQL can be proved on a throwaway copy there before any live read.
  **Matcher widened 28/11 (desk):** `mcp__.*__execute_sql` — matches the id name too (script tested on both names:
  read → allow, delete → ask). Proof still owed: a read in a session NOT in auto mode runs without a prompt. Kremer's and the Prado's sites sit behind Cloudflare: Pem drops the PDF instead.
- Live SQL is always rebuilt from the live body (md5 guard), never from the repo copy: twice on 27–28/11 the repo
  copy was older (oeuvre_history lacked « Volée », save_contact differed).
- The Journal never edits or deletes: a day move = `journal_move_entry`'s writes; a change = a correction entry.
- Cloud environment « Research (Prado collection) » allows: `www.thepemworkshop.com`, `p-a-c.fr`, `botoxs.fr` (did not
  answer), `www.museodelprado.es` (blocked by Cloudflare). Supabase Auth accepts preview logins
  (`https://inventaire-git-*-pppeeemmm-webs-projects.vercel.app/**`).

## What can be called upon (update in the same change that adds a page)
- **Research and surveys (filed in the Hub as « recherche »):** Delacroix's Journal as Hannoosh rebuilt it
  [`research/2026-11-30_delacroix-journal-hannoosh.md`](./research/2026-11-30_delacroix-journal-hannoosh.md) (the
  article's full text in the Vault only, document `2aa88ed2…`, not in the repo) · Pem's Chrome bookmarks, art / web and
  design / science, 453 links (Vault only, document `4423a9af…`, built by hand 30/11) · gallery pricing, discretion, exclusivity
  [`research/2026-11-29_pricing-and-discretion.md`](./research/2026-11-29_pricing-and-discretion.md) · oil, refractive
  index [`research/2026-11-28_oil-refractive-index.md`](./research/2026-11-28_oil-refractive-index.md) · price by kind
  of work [`PriceSurvey.md`](../design/2026-11-23/PriceSurvey.md) · reverse pricing
  [`ReversePricing.md`](../design/2026-11-23/ReversePricing.md) · six surveys of 21/11 in
  [`design/2026-11-21/`](../design/2026-11-21/): museum standards, journal and capture, legacy archive, contacts and
  care, links and digests, Delacroix's Journal.
- **What Pem needs:** inputs interview [`InputsInterview.md`](../design/2026-11-29/InputsInterview.md) · flow streams
  [`FlowStreams.notes.md`](../design/2026-11-29/FlowStreams.notes.md) · strategy [`STRATEGY.md`](../STRATEGY.md).
- **Rules:** [`CLAUDE.md`](../../CLAUDE.md) · [`BuildingPrinciples.md`](../design/2026-11-21/BuildingPrinciples.md) ·
  [`ROLE.md`](./ROLE.md).
- **System:** [`ARCHITECTURE.md`](../ARCHITECTURE.md) · [`SITE_MAP.md`](../../SITE_MAP.md) ·
  [`MasterPlan.md`](../design/2026-11-20/MasterPlan.md) · [`WHERE_WE_STOPPED.md`](../WHERE_WE_STOPPED.md).
- **Business:** cases [`cases/`](./cases/) · leads [`leads/`](./leads/) · deadlines [`CALENDAR.md`](./CALENDAR.md) ·
  series [`SERIES.md`](./SERIES.md).
- **Open and closed work:** [`TODO.md`](../TODO.md) · [`DONE.md`](../DONE.md) · decisions [`LOG.md`](./LOG.md).

## Next actions (in order)
- **01/12 night (releases 3.22 → 3.23, last push `ba9a70d`, deployed; supersedes the #43 / #72 / #69 / Kaizen lines below):**
  #43 slice 1 and #72 live; Kaizen batch #73 #74 #75 #77 #78 #82 live (`973cc18`); #72 #73 #74 #75 #77 #78 #82 marked
  done (« À vérifier », Pem confirms). Docs-only commits after the push: `33b5cf4`, `58280dc`, `5f0866d` (BookCover
  sheet) + this STATE / LOG.
  - **Book cover reader:** sheet `design/2026-12-01/BookCover.scope.md` reviewed (blocker found: robot `KINDS`) and
    answered by Pem « As recommended » (cover kept in `document.cover_key`, both models tried, ISBN only when printed).
    **Open: build now as a freeze exception, or after the test week** — asked, no answer yet.
  - **#69 names as links + #92:** slice 1 SQL draft (`journal_name_links.sql` + test) uncommitted in
    `app-worktrees/kaizen-flags-ab3af5` with the sheet `docs/design/2026-11-30/NamesAsLinks.scope.md` (Pem's §3 answers
    in §2b); its SQL review was still running at session end (session `kaizen` not archived for that). Live SQL: Pem « OK at landing » (01/12) for that file + the private-card fix, applied with slice 2. Slice 2 takes the
    picker / day read and #92: (a) « + Personne » from @ queues a name lookup for the new card (SQL); (b) an @word left
    neither picked nor looked up is ASKED « choisir ou chercher » on save (Pem « As recommended »). (c) the bare cards
    983, 985, 986, 990, 995: not picked.
  - **#43 slice 2:** SQL `stream_private_media.sql` LIVE (migration 20261201004155, 01:41) on Pem's « OK, apply » in the main session « Lead: check and apply #43 slice 2 SQL live » (local_3248c423, archived): private_by on voice_note / inspiration_photo / document, `document_team_all` replaced by select / insert / update / delete rules (the open rule Pem had to decide is closed), storage ledger read admin-only, guards and doors md5-guarded. The SQL file and the screens stay uncommitted in `app-worktrees/stream-private-2-c6cc5e`; `stream_private_media_2.sql` (move_locked_media_key) is NOT live — lead check + Pem. The lead to read the applied SQL against live once.
  - **« Kaizen waiting »** (cwd = the main checkout) was still running at session end; it opened `app-worktrees/kaizen-79`
    (one copy change) although #79 waits for Pem to show where « Ressource » appears — check before landing anything.
  - **Open for Pem:** #79 (where « Ressource »), #80 (test remark: hide / test mark / delete), docket / invoice reader
    design timing, plus the older list below.
  - **Cleanup left:** `glimpse-stress-tmp` (uncommitted, unneeded — remove only on Pem's OK), `gifted-jennings-d5b424`
    (locked), `stress-live`.
- **30/11 late night (releases 3.17 → 3.21, last push `514473b`, deployed):** papers attached to dossiers (applications
  file Pending / Past both ways; every dossier takes papers), Kaizen #67 (Evans page sentence), #70 (« Vu » on colour
  guesses), #71 (spheres under Rôle), #68 (idea glimpse), the colour-guess array fix, the contact editor fitting on desk,
  scans as AVIF pages (`document.page_count` live on Pem's OK; Vault image previews back), the Bibliothèque
  (`34bdc81`), suite chips + same-day suite once only, « → Idée » on Recherche cards. Kaizen #67, #68, #70, #71 marked
  done.
- **Kaizen side session `kaizen` (local_2ad78027…, worktree `app-worktrees/kaizen-flags-ab3af5`):** sorts Pem's open
  « App » flags, builds only what the lead GO's; the lead lands with `land.ps1` (or copies one slice's files when two
  share the worktree), writes What's new / TODO, pushes on Pem's word. Left at session end: **#72** (colours inline in
  Bureau IA + instant save in the Journal picker, GO'd, uncommitted, specs on the copy) and the **#69** scope sheet
  (`NamesAsLinks.scope.md`, parked; SQL `journal_name_links.sql` its own OK; test case: entry 105 → @card 21 + #2238).
  New flag **#73** (« Just say it's a document we can find in the vault », /atelier/journal) not yet sorted.
- **#43 slice 1 (private lines + « Tous · Moi · <person> »):** built in `stream-private-351b90`, its SQL `stream_private.sql` live (applied in the Post-3.17 session on Pem's OK; the lead checked the doors exist, anon has none); rebased onto `d48c768` (staged, uncommitted; typecheck / lint / i18n clean); `tests/stream-private.spec.ts` to re-run before landing; landing on Pem's word. Then **#43 slice 2**: fresh session cut from the slice-1 landing commit; brief = shared note `stream-private-slice1-handover.md`; SQL to Pem through the lead (Pem « After part 1 lands »).
- **#72 (colours inline):** uncommitted in the Kaizen worktree on `d48c768` (6 files); its specs did NOT pass (`stream-decide-bar` inline test timed out, its bar test needs the copy without auto sign-in; `stream-marks` stopped) — not to land until both pass. The copy may hold a leftover « Note devinée… » line and stream jobs from the stopped run.
- **#69 scope sheet** (parked at `side-session-notes/local_1fbb9811…/NamesAsLinks.scope.md`): reviewed before build (merge_contacts keeps the best row, a pick ticks a proposal, books out, proposals dropped for non-admins); §3 questions for Pem — first run (dry count, then all / last 30 days), a team pick on a proposed line, proposals for non-admins, parked lines left out.
- **#43 private stream (other session, worktree `stream-private-351b90`):** its scratch SQL tests wiped the shared copy
  on 30/11 (rebuilt from live's schema the same night, 1 200 works); TODO §1 asks for a guard on scratch-only tests.
- **Open for Pem:** the Bureau IA badge (count only what he decides + a dot when the PC should run) — proposed, no
  answer; the invoice / docket reader — design now and build after the test week, or an exception; the open
  `document_team_all` rule (any team member writes any paper) — SQL, his call; Evans (card 2) and Gladstone (card 963)
  wording; SIRET / URSSAF and an accountant (accounts design, TODO §3); the exact undo for #72 (SQL) if he wants it.
- **Waiting on Pem (30/11 late):** confirm the #43 lock proposal (`design/2026-11-30/StreamPrivate.md` §6), then a
  scope sheet for slice 1; the date of the Eric Petr book purchase (Journal line with `@`); *La pierre* = the stones book? « No address »
  warning queued to the Kaizen session. Answers: LOG « late night ».
- **Cleanup + backup (Pem « do the backup. Not now, but shortly »):** now unblocked (stream landed). List first, back up
  `app-worktrees/stress-live` and `app-worktrees/app-worktrees/stress-live` (uncommitted) outside the repo, delete
  `app/.next` and the empty leftover folders; nothing removed without Pem's OK.
- **Reading list / Bibliothèque:** designed (`ReadingList.md`); the Alcazar export of 30/11 is in
  `ReadingList.library.md` (14 loans, 49 wishlist titles); build after the freeze or on Pem's word; Pem adds photos of
  other books later.
- **Next for the Kaizen tested-once list (TODO §1):** #63 end to end on the first real reading; the PC agent restart
  picks up #56b (descriptions FR / EN).
- **30/11, done and pushed (`4b19795`):** « À faire » (`32e9d7e`), « c. » dates (`0174122`), provenance box
  (`add44c7`), Kaizen #40–#42 (`4b19795`); SQL live on Pem's OKs: `reminders_todo_v3.sql`, `circa_dates.sql`,
  `provenance_step.sql`. Releases 3.8 → 3.10. No open read rule on live (`checks:access`: 0 open, 11 reasoned visitor rules).
- **Maroselli (30/11, Pem « enter the Maroselli steps »):** card #976 Marie Josèphe (1943–2013, no place yet: towns are
  place lines, the door refuses « Ville »); #2410 / #2412 don c. 1999 → Marie Josèphe, succession 2013 → Paule (#31);
  #2411 don c. 1999 → Paule; all three Paule's, « Don », public, place Madrid (#69). Entered through the doors as Pem.
- **Review process (Pem 30/11, CLAUDE.md):** scope sheet first (`npm run scope -- <names> --out …`, every place from code
  + live DB), reviewed before the build, final review ticks it; blockers only reopen. First used on the provenance box.
- **Kaizen flags (Pem 30/11, CLAUDE.md):** sort the open « App » flags at session start and batch end; fixed ones get
  `fixed_sha` once pushed. Open now: #43 (private switch on the stream) → TODO §5; #41 to try once on the iPhone (TODO §6).
- **Worktrees (30/11):** circa-fixes, reminders, provenance removed; ~40 merged local branches deleted (`-d`). Left for
  Pem: `app-worktrees/stress-live` and `app-worktrees/app-worktrees/stress-live` hold uncommitted changes (not
  removed); 19 local branches not in `main` kept (`git branch` lists them).
- **Read-only SQL prompts:** the connector's current name is in `.claude/settings.json` allow; the read-only hook still
  asks on several statements in one call — send one query per call (changing the hook was refused by the safety check).
- **Thread, day link `/`, first trace:** designed with Pem's answers (`design/2026-11-30/ThreadsDaysFirstTrace.md`);
  one batch when the freeze allows or on Pem's word.
- **Proofs waiting on Pem:** [`ToProve.md`](../design/2026-11-29/ToProve.md).
- **What Pem needs from inputs (interview 29/11):** [`InputsInterview.md`](../design/2026-11-29/InputsInterview.md) — read
  before any plan on capture, the stream, ideas, the ⚑ or team rights. Next gap named by Pem: stream colours with filter.
- **Watch (kaizen, two ways, 29/11):** Pem feeds art-world practice, Claude watches AI and web practice. First item:
  [`research/2026-11-29_pricing-and-discretion.md`](./research/2026-11-29_pricing-and-discretion.md) (gallery pricing,
  discretion, exclusivity; Limna / Artfacts / Arthur addenda; several sources unread, marked unverified; not yet
  checked by the lead; ends with questions for Pem).
- **Stream colours, step 1 (29/11, Pem « Yes, step 1 »):** coloured edge by kind and three switches on the day's page,
  no SQL → [`StreamColours.md`](../design/2026-11-29/StreamColours.md). Step 2 (colours set, suggested, confirmed; one
  table) starts after `@name` lands (Pem 30/11 « Yes, after @name »; SQL still its own OK). All twelve research notes are filed in the live Vault (read on live 29/11; the older ones by the survey session, `a53d548`).
- **Research notes are entries in the Hub (29/11, Pem « excellent go »):** `scripts/research-file.mjs` files a note in the
  Vault (kind « recherche »), the Journal stream shows one line on its day, opened in place or at `/atelier/doc/<id>`
  → [`ResearchEntries.md`](../design/2026-11-29/ResearchEntries.md). Proved on the copy. All 12 notes filed on
  Pem's word (29/11, `research:file --all`); from now on, the push that carries a note files it.
- **Inputs review with Pem, end of 29/11 (live `54a4caf`):** every input lands where it is used →
  [`InputsChecklist.md`](../design/2026-11-29/InputsChecklist.md). Live today: Tesseract scan reader, share → today's page,
  search by words (notes, voice, scans), team inputs (accept / refuse / park, both SQL files live), placing a note on a
  day only (month / year refused), Bureau IA scans + Tesseract. Pem's checks once: TODO §6. In flight: the shared
  pieces (one `#`/`@` field + one link display + one work thumbnail with preview everywhere, enforced by a check) in
  the voice-photo side session. Test entries 80–94 deleted on live 29/11 (checked 30/11: the last entry is #79).
- **Inputs review with Pem (29/11, live in `eedc5bd`):** share sheet → today's Journal page at once (admin;
  `landShareInboxOnJournal`; the Réception partage form keeps the choices; unlanded shares kept 30 days); links for
  web addresses / e-mails / phone numbers on Journal cards + scroll to the new note; voice under 1 KB refused,
  `#equipe` without accent. Open: links on the desk « Création » card and voice subjects; French scan page; the
  photo delete « Oui, supprimer » sits 8 px from « Annuler » (likely mis-tap, entry 89). Side sessions: tests 6 / 7 / 9
  (with Pem), team inputs = scenario 8 (design + SQL OK first, `TeamInputs.md`), search by words (voice session
  worktree, uncommitted). Park = « I don't know yet », shown greyed (InputsInterview §9).
- **Scan reader = Tesseract (29/11):** turns the page itself, reads every column, never invents; the vision model only
  when Tesseract is missing → [`ScanReader.md`](../design/2026-11-29/ScanReader.md). Ganesh scan (job 18) read for
  real. Open: a French page, garbled ends of pages that curve away, misread letters not marked on the card.
- **Phone inputs + document scan (29/11, exceptions to the freeze on Pem's word):** a double tap (or the Back Tap
  address) opens the capture box: write, voice, inspiration photo, document. A document scan is saved to the Vault,
  queued for the PC (`ai_job` kind `scan`), read there by the local model (`scripts/ai-agent/scan.mjs`, picks an
  installed vision model, a looping page is marked « not read »), and shows as a card on its day in the Journal
  stream: opens in place, « Mettre dans le Journal » makes one entry whose text takes `#` / `@` links, folds back.
  Proved on the Docker copy (`tests/scan-to-journal.spec.ts`, `scan-pages`, `capture-fork-box`, 9 of 9).
  `supabase/sql/ai_job_scan.sql` is live (29/11, Pem « Yes, both »). Any team member reads a scan's text; putting it
  in the Journal stays the admin's. Next: one real scan end to end with Pem (phone, PC agent pass, card, Journal).
  Open, Pem to decide: a regular agent pass while the PC is on (Task Scheduler); lighter storage of scans
  (AVIF pages, PDF on request, or delete the image once the text is checked); triple tap (Pem checks the floating ⚑
  first); reload when a new version takes over. Rules from Pem: no model download before telling him; a spec for a
  gesture or a link opens the address his device really opens; impatience is never a GO.
- **Three doors (29/11, Pem « GO, build all three »):** public enquiry, Production columns, Fiscal expenses now write
  through server actions; a column that still holds tasks is refused. Checks pass; real saves proved on the Docker
  copy (`tests/three-doors.spec.ts`, `@writes`, 3 of 3, `d332f91`). Debt left: `SystemTab` 4, `PipelineProcessModal` 8,
  `Themes` 12, and 69 whole-Atelier refreshes. The four database rules behind them are live (30/11, `0a383ad`). This desk session was opened in the parent folder `Art db`, so the pinned
  agents and hooks of `app\.claude\` were not loaded (no `flow-reviewer`, no commit guard): open sessions in `app`.
- **Before the freeze (29/11): MasterPlan §5 steps 1–9 and the design-only line done, pushed to origin/main**
  (`fe9bb63`; Laboratoire landing `a759229`). `tab_use.sql`, `record_post.sql`, `location_by_stage_definer.sql` live.
  Now the freeze: no new feature until the 10 → 17 Dec test week (mock year, restore drill, R2 rotation, runbook).
  Pem to decide: the 11 test opens in `tab_use` (delete or keep); a second Instagram post of one work (SQL, TODO §2).
  Landed worktrees removed from git; folders `app-worktrees\inline-title`, `record-post-dc4f07` (`.next` left),
  `laboratoire-book-d704b4` (empty) and `qr-labels-27ca8b` wait for Pem's hand-delete. Branch `claude/laboratoire-book-d704b4` deleted (was 21be6f3).
Rewritten by the lead 2026-11-29 from `origin/main` (`a759229`).
- **Data-safety batch — SQL live 2026-11-29 (Pem « Yes, apply all five »), code pushed with it.** `journal_entry_mine_tighten.sql` also live (Pem « Yes, apply it »). Production phone = one stage at a time (`3fcd1d6`).
  Next: the « c. » build (card proposed, its own session), then the provenance box. Flow streams: later (Pem).
- **Live since 28/11, Pem to try on the phone / desk:** phone Journal · ⚑ paste / drop / tab picker · Bureau IA ·
  « Œuvres ajoutées » · Œuvres + Suivi phone faces · Editions incl. EA / HC / EI / BAT · QR labels · « Compléter »
  pass (first real save not tried) · works in boxes (first real « Ranger » / « Sortir » on a work Pem names).
- **Phone 375 px guard (29/11):** 17 / 19 tabs pass; Production (sideways kanban) waits on Pem's call, Fiscal pending. The dev server dies after ~10 compiled pages (webpack « Invalid string length »): run the guard in parts.
- **Laboratoire network:** design + both SQL files landed on main 29/11 (`TechniqueBook.md`; `laboratoire_network.sql`
  and `laboratoire_versions.sql`, both live, checked). Next: build step 3 (move the conjectures and recipes in, Pem
  checks the list), then the screens.
- **Double tap (29/11, Pem « Yes, design it »):** `design/2026-11-29/DoubleTapCapture.md` + mockup — one box above the
  phone bar, note · voix · document, nothing chosen on opening; in-app double tap on the Journal and `?capture=1` for
  the Back Tap. Built on Pem's answers (« everywhere », the iPhone's chooser, « Écrire » unchanged, « now » — a stated
  freeze exception), 4 of 4 on the copy (`tests/capture-fork-box.spec.ts`). As built the line and 🎙️ open the existing
  sheets (one more card than the mockup). Fault on live: the Back Tap Shortcut opens `?write=1`, which still showed
  the writing card — now a `?write=1` opened from outside shows the box, the Shortcut unchanged. Pem to try on the
  iPhone → TODO §6. Not known: the exact address in Pem's Shortcut (ask if the box still does not come).
- **Document scan (29/11):** pages straight is built (tap to turn, orientation kept, landscape pages; `scan-pages.spec.ts`).
  Open, Pem's choice first: which reader gives the text of a scan (TODO §2), then the scan as an entry on the day's
  page with the PDF kept in the Vault (TODO §3). « Article ft 2026 2811 » (live, Vault root) is the trial piece.
- **Designs waiting on Pem:** « c. » dates + provenance answered (build next, `CircaAndProvenance.md` §6) ·
  `@` names looked up by the PC (`NameLookup.md`, answers in, build = its own batch).
- **Research (outside the app):** Thyssen 53 works → `Art db
esearch	hyssen-2026-11-28` + Desktop « Thyssen MAdrid »;
  Prado: 98 works collected in `prado-2026-11-28\_raw\`, blocked by Cloudflare at P2507, deliverables not made.
- **Waiting on Pem:** « Emportée aujourd'hui » by default on a new sale? · R4 / R6 desk look · restore drill + R2 key
  rotation · lawyer / accountant pages.
- Doerner's own rye-flour recipe: not found online yet (his tempera chapter, 1934 English edition).
0. **SIRET: not in Pem's plan (28/11) — never remind him.** The 1 Dec routine now only checks new calls; the Pipeline reminder 15 Dec is still live data (deleting it waits for Pem's OK). DRAC AIC 2027 is out without it.
0b. **Pem (Therapeia, open since 27/11):** title ὄναρ / ὕπαρ or « Paxos, l'île rêvée » · Reel length (22 s planned) ·
   shoot the six shots of `video/2026-11-27_onar-upar.md` · (Pipeline dated + reminder 15/12 + contact #975: done 27/11) · verify Journal #57 · merge PR #9.
1. Claude: one selection for Therapeia + Paréidolie proposed 27/11 → [`selections/2027_therapeia-pareidolie.md`](./selections/2027_therapeia-pareidolie.md) (Pem chooses; years missing on 11 of 15). Gallery shortlist by 20 Dec.
2. Claude: Documents d'Artistes PACA requirements + dossier draft (the week-1 report is done: `reports/2026-11-28_system-overview.md`).
3. Claude: shortlist of galleries for Paréidolie 2027 + drawing selection (case file).
