# Design notes — the sorting table (PLAN step 0c, 2026-12-01)

Status: **moves done 01/12 on Pem's answers (below), uncommitted in a worktree: 165 files moved by `git mv`, pointers
rewritten by script; the rows keep the fates as first proposed, the « Pem's answers » section says what changed.**
Second half of the docs cleanup; the first
half is [`DocsCleanup.table.md`](./DocsCleanup.table.md), the plan is §3 of
[`Foundation_4_PagesToCorrect.draft.md`](./Foundation_4_PagesToCorrect.draft.md). Made by reading each note's head and
status line, then checking « built » against `docs/DONE.md`, `docs/TODO.md` and the code (file or table exists), never
from the note's own words alone. Where only the note's words were left, the row says so and the fate is a question.

**What is in the folder:** 167 files under `docs/design/<day>/` in 14 day folders — **98 notes** (`.md`, one row each
below) and **69 companions** (36 HTML mockups, 32 screenshots, 1 more mockup page) that follow their note and take its fate.
`Rethink_Board.html` is the one standalone page (linked from the top of `TODO.md`).

## How to read the table

Fates (the four of the plan, plus two honest ones):

| Code | Fate | Where it goes |
|---|---|---|
| **O** | **open** — designed, not built (or only in part) and a `TODO.md` line points to what is left | stays, in `docs/design/<subject>/` (named by subject, not by day); its TODO line is named in the row |
| **R** | **reference** — built, and the note holds how it works, still true | mechanism merged into `docs/reference/<subject>.md` (the questions, answers and mockup talk are left behind); the note then goes to `docs/archive/design/<day>/` — nothing deleted |
| **B** | **built** — live; the note is history | `docs/archive/design/<day>/` |
| **D** | **dropped / overtaken** — replaced by a later page or never going to be built | `docs/archive/design/<day>/`; a line in `TODO_REFUSED.md` **only** where Pem refused it (none of the D rows needs one: none is a refusal) |
| **S** | **survey** — field research (principle 11 « look at the field »), not a design | kept together in `docs/design/surveys/` (question Q1) |
| **Q** | **question** — evidence short; Pem or the lead decides | the proposed default is in the row |

A built note whose leftovers are already one TODO line (« what is left ») is **B** or **R**: the TODO line keeps the open
part and its pointer is rewritten to the archive path in the same change (a script, as in the first half). A note stays
**O** only when real unbuilt design remains in the note itself.

`Ptrs` = how many code files / other `docs/` pages (outside `DONE.md`, `TODO.md`) name the note: they move with it, by
script, in the same commit; `docs:routes:check` (`docs:pointers:check`) must pass after each batch.

**Rule for every batch (Pem 01/12, as in the first half):** nothing moves before Pem's yes on that batch. Then: merge (R)
→ move → pointers rewritten → checks (`docs:routes:check`, `docs:status:check`, `principles:check`) → a search for the
old name finds nothing outside `archive/`, `agent/LOG.md`, `DONE.md`.

## Totals (98 notes + this page + `Rethink_Board.html`)

| Fate | Notes |
|---|---|
| O open | 15 |
| R reference (merged, then archived) | 26 |
| B built | 41 |
| D dropped / overtaken | 4 |
| S survey (kept) | 8 |
| Q question | 3 |
| Stays until the cleanup ends | 3 (`DocsCleanup.table`, `Foundation_4`, this table) |

Stay under `docs/design/`: O 15 + S 8 = **23**, plus the 3 working pages until the cleanup ends. Go to `archive/`:
R 26 + B 41 + D 4 = **71**, 26 of them after their mechanism is merged first; the 3 Q rows go with their default
(Rethink_Board and Products_Engine to archive, `ReadingList.library` stays until Pem answers).

## New or enlarged reference pages (the R rows feed these)

`people.md` · `places.md` · `journal.md` · `ideas.md` · `laboratoire.md` · `orders.md` (orders + editions) ·
`provenance.md` · `phone.md` · `library.md` · `scans.md` — ten new pages; `ai-engines.md` (exists) takes the AI-desk part.
Each merge keeps only what is true of the live system (who writes, who reads, the rule, the door); a short page beats a
long one. If Pem prefers fewer pages, the R rows fall back to **B** (archive only) with no loss: the notes stay readable
in `archive/`.

---

## Batch 1 — 2026-11-16 and 2026-11-17 (10 notes, 12 companions)

| Note | Lines | Its own status | Built? (checked against) | Fate → destination | Ptrs |
|---|---|---|---|---|---|
| `2026-11-16/WorkCard.notes.md` (+ desktop and phone HTML) | 132 | « Design only, nothing built » (v2, R3 work card) | built: R3 work drawer, `DONE.md` 17/11 + the drawer page already archived as `DESIGN_DRAWER.md` | **B** → `archive/design/2026-11-16/` | 14 / 7 |
| `2026-11-17/PhoneToday.notes.md` (+ phone HTML) | 379 | « Design only, nothing built » (v3 overrides v2) | built: phone « Aujourd'hui » in `components/hub/TodayClient.tsx`; `DONE.md` mentions it twice | **B** → archive (the phone rules that outlive it are in `app/hub/CLAUDE.md`) | 13 / 3 |
| `2026-11-17/R1_InputsFeed.notes.md` | 124 | « Design only, nothing built » (R1 brief, v1) | built: Journal = inputs, Idées, Kaizen split (`DONE.md` 4 lines; later `InputsInterview`) | **B** → archive | 12 / 5 |
| `2026-11-17/R1_OldNotes.preview.md` | 53 | « Moved » — 98 `note_line` rows inserted on Pem's GO | built: applied once 17/11 (its own line, `DONE.md` has no line — **cannot prove from DONE; the note says applied**) | **B** → archive | 1 / 1 |
| `2026-11-17/R4_TimelineMap.notes.md` (+ mockup HTML) | 243 | « Design only, nothing built » (v2, Pem's answers) | built: tab `app/atelier/(portal)/chronologie/`, name kept (`DONE.md` 222); `TODO.md` 75 waits only for Pem's look | **B** → archive | 2 / 0 |
| `2026-11-17/R6_Events.notes.md` (+ mockup HTML) | 255 | « Design only, nothing built » (v2) | built: `exhibitions/` tab; Editions and Confié came from it (`DONE.md`) | **B** → archive | 6 / 4 |
| `2026-11-17/R7_Open_Decisions.md` | 185 | « decision document, nothing built » | built: Pem answered 17/11 evening; orders exist | **B** → archive | 1 / 4 |
| `2026-11-17/R7_Orders.notes.md` (+ mockup HTML) | 313 | « Design only, nothing built » (v2) | built: orders in `sales/orders-actions.ts` (`DONE.md`) | **R** → `reference/orders.md` (order types, refs, papers, the chain) then archive | 7 / 6 |
| `2026-11-17/R7_Papers_Wording.md` | 416 | « review document, nothing sent » | not done: `TODO.md` 74 waits for the lawyer / accountant | **O** → `design/order-papers/`; TODO line 74 | 0 / 2 |
| `2026-11-17/R8_SiteAssessment.notes.md` (+ `R8_SiteLooks.html`) | 131 | « Assessment only » | not built: `TODO.md` 109 (look decisions A–D, one page per work…) | **O** → `design/public-site/`; TODO line 109 | 0 / 2 |
| `2026-11-17/Rethink_Board.html` | 257 | the board of the five pieces (linked from the TODO header) | R1–R8 of it are built or in TODO; the page is the map, not a design | **Q** — default **B** → archive, TODO header link rewritten | 3 / — |

## Batch 2 — 2026-11-18 (12 notes, 31 companions: 4 contact shots, 12 layout shots, 13 stress shots, 3 mockups)

| Note | Lines | Its own status | Built? (checked against) | Fate → destination | Ptrs |
|---|---|---|---|---|---|
| `AiDesk.notes.md` | 51 | « draft » (AI desk, Pem's PC engines) | built: Bureau IA (`DONE.md` 2 lines); `TODO.md` 56 is a proof, not a design | **R** → `reference/ai-engines.md` (the desk part), then archive | 10 / 8 |
| `Collector_ShareKit.notes.md` (+ mockup) | 138 | « Draft only » | built: `/c/[token]`, `lib/collector-kit.ts`, `collector_share_kit.sql` applied (`DONE.md` 657); its step 6 (presets) is `TODO.md` 124 | **B** → archive | 3 / 2 |
| `ContactsReview.notes.md` (+ 4 screenshots) | 130 | « Nothing built » | built in part: one name rule `lib/contacts/contact-display.ts` (`DONE.md` 477); English phone labels corrected (`DONE.md` 252); the rest (role → spheres) is `TODO.md` 166 | **B** → archive (**Q**: confirm nothing else in §« What exists today » is wanted) | 2 / 4 |
| `KaizenCreation_to_Ideas.notes.md` | 52 | « Nothing moved yet » | built: `DONE.md` 669 (`f4d59a2`, data by migration) | **B** → archive | 1 / 0 |
| `LayoutFixes.notes.md` (+ 12 layout screenshots) | 72 | « local draft » | built: `DONE.md` 1 line; the shots are before / after proofs | **B** → archive | 6 / 0 |
| `LegalPages_A2.notes.md` | 41 | « draft, nothing built » | not built: `TODO.md` 132 (four pages need Pem's facts) | **O** → `design/legal-pages/`; TODO line 132 | 0 / 0 |
| `PhoneNav.notes.md` (+ mockup) | 143 | « v1, answered », Pem chose A | built: bottom bar and menu (`DONE.md` 652 section; `components/hub/`) | **R** → `reference/phone.md` (the navigation rule), then archive | 20 / 0 |
| `Products_Engine.notes.md` | 68 | « Design only » on Pem's « go » | **cannot prove**: editions got built (`Editions.md` 28/11) but no book / print / digital-file product exists in code, no TODO line | **Q** — default **B** for the edition part → archive + one TODO §5 line for « products beyond editions », or **D** if Pem no longer wants it | 0 / 3 |
| `R7b_OrderCascade.notes.md` | 107 | « Design only, no SQL applied » | built: `sales/cascade-actions.ts`, shipment + COA + invoice chain | **R** → `reference/orders.md`, then archive | 8 / 1 |
| `StressTest.notes.md` (+ 13 stress shots in `todo4-shots/`) | 383 | « Nothing written to production » — a report | built: its items closed on 18/11 (`DONE.md` 592); report is history | **B** → archive | 2 / 2 |
| `Supplies_Orders.notes.md` (+ mockup) | 98 | « Designed, then built 2026-11-18 behind its flag » | built: `lib/supply-orders.ts`, `stock/supply-order-actions.ts`; flag state not checked | **B** → archive | 4 / 2 |
| `WhatsNew_Human.notes.md` | 44 | « draft (TODO 24) », Pem « go » | built: `DONE.md` 1 line; What's new reads human since | **B** → archive | 0 / 0 |

## Batch 3 — 2026-11-19, 2026-11-20, 2026-11-21 (10 notes)

| Note | Lines | Its own status | Built? (checked against) | Fate → destination | Ptrs |
|---|---|---|---|---|---|
| `2026-11-19/CatalogueGaps.notes.md` | 380 | « Draft only » | open in part: `TODO.md` 91, 181 and others point at its anchors (reverse pricing, risk watch…); c. dates and provenance of it are built | **O** → `design/catalogue-gaps/`; the built groups to be struck by the lead when it moves | 1 / 8 |
| `2026-11-20/MasterPlan.brief.md` | 47 | brief for the session that wrote the master plan | overtaken: the master plan itself is already in `archive/design/` and `PLAN.md` | **D** → archive | 0 / 0 |
| `2026-11-20/ScopeInterview.notes.md` | 115 | interview, Pem's words | its content went to `PRINCIPLES.md` / `STRATEGY.md` / `PLAN.md`; the « debug window » of §51 became the Review tool | **D** → archive (kept readable for Pem's quotes) | 0 / 3 |
| `2026-11-20/SystemMap.draft.md` | 189 | « draft » | overtaken by `reference/graph.md`, `ARCHITECTURE.md`, `PRINCIPLES.md` G1–G5 (the spine it describes is the graph) | **D** → archive | 0 / 2 |
| `2026-11-21/Survey_ContactsCare.md` | 35 | « local draft » | a survey: People was designed from it | **S** → `design/surveys/` | 0 / 2 |
| `2026-11-21/Survey_DelacroixJournal.md` | 47 | « local draft » | a survey; the Delacroix reading note (agent/research) answers its questions | **S** | 0 / 4 |
| `2026-11-21/Survey_JournalCapture.md` | 47 | « local draft » | a survey: Journal design came from it | **S** | 0 / 5 |
| `2026-11-21/Survey_LegacyArchive.md` | 52 | « local draft » | a survey; feeds the runbook / legacy case (not built) | **S** | 0 / 1 |
| `2026-11-21/Survey_LinksDigests.md` | 42 | « local draft » | a survey; the graph pages cite it | **S** | 0 / 2 |
| `2026-11-21/Survey_MuseumStandards.md` | 92 | « local draft » | a survey with an open follow-up: `TODO.md` 154 (eight kinds of record) | **S** (its TODO line 154 stays) | 0 / 1 |

## Batch 4 — 2026-11-22 and 2026-11-23 (11 notes, 7 mockups)

| Note | Lines | Its own status | Built? (checked against) | Fate → destination | Ptrs |
|---|---|---|---|---|---|
| `2026-11-22/JournalDesign.md` (+ Journal mockup) | 229 | « approved by Pem 2026-11-22 »; « Now: Built, on main » | built: the stream is the only Journal screen (`DONE.md`, `?stream=0` retired `691b85b`); open: desk hotkey = `TODO.md` 19 | **R** → `reference/journal.md` (the stream, moments, kinds, doors), then archive | 6 / 7 |
| `2026-11-22/People.md` (+ People mockup) | 274 | « Built 2026-11-23 », not built: birthday reminders (set aside by Pem) | built: commits listed in `DONE.md` 277–281; open pieces = `TODO.md` 20, 166 | **R** → `reference/people.md` (person page, spheres, links between people, the contact door), then archive | 42 / 22 |
| `2026-11-23/IdeasDesign.md` (+ Ideas mockup) | 208 | « approved » ; « Now: Built, on main » | built: `ideas_tree.sql` live, `IdeasHome`, `IdeaDesk`; open: `TODO.md` 22 | **R** → `reference/ideas.md`, then archive | 10 / 5 |
| `2026-11-23/JournalDesk.md` (+ mockup) | 168 | « Now: Built, on main » (`85d0abb`) | built (`DONE.md`) | **B** → archive (the desk capture rules move into `reference/journal.md` only if the lead finds one missing there) | 11 / 9 |
| `2026-11-23/OverviewGlance.md` (+ mockup) | 142 | « Now: Built, on main » (`1f867fe`) | built (`DONE.md` 1 line) | **B** → archive | 4 / 0 |
| `2026-11-23/Places.md` | 445 | « phase A and B live » | built: `place` / `contact_addresses`, `e45f620` (`DONE.md` 2 lines) | **R** → `reference/places.md` (the model, the rules, the answers 1–40 as rules), then archive | 51 / 18 |
| `2026-11-23/Places_PhaseB_Plan.md` | 114 | « local draft, not live » (written before the build) | built: phase B live (`Places.md` status, `e45f620`) | **B** → archive | 1 / 1 |
| `2026-11-23/PriceSurvey.md` | 270 | « survey only » | a survey; the reverse-pricing line `TODO.md` 107 is parked on gallerist practice | **S** | 3 / 3 |
| `2026-11-23/ReversePricing.md` (+ mockup) | 181 | « design only » | built in part: first slice (`DONE.md` 283); open: `TODO.md` 21, 91, 107 | **O** → `design/reverse-pricing/`; TODO lines 21, 91, 107 | 6 / 4 |
| `2026-11-23/TestsOnDockerCopy.md` | 90 | « §2A + §3 steps built; open §2B » | built in part (`npm run test:e2e:stress`); open: `TODO.md` 23 | **O** → `design/test-copy/` (the lead may later fold its method into `METHOD.md`) | 4 / 1 |
| `2026-11-23/WorkChangeBadges.md` (+ mockup) | 112 | « built and live 2026-11-23 » | built: `df9da99`, `oeuvre_version_author` (`DONE.md`) | **B** → archive | 5 / 0 |

## Batch 5 — 2026-11-26 and 2026-11-27 (6 notes, 1 mockup)

| Note | Lines | Its own status | Built? (checked against) | Fate → destination | Ptrs |
|---|---|---|---|---|---|
| `2026-11-26/VirtualMoments.md` | 77 | « design note, nothing built » | not built: `TODO.md` 100 | **O** → `design/moments/`; TODO line 100 | 0 / 3 |
| `2026-11-26/WorksAddedMoments.md` | 65 | « live 2026-11-28 » | built: `moment_work_added` (`DONE.md` 212) | **B** → archive | 3 / 1 |
| `2026-11-27/ContactDoor.md` | 52 | « steps 1, 3, 4 built; step 2 waits » | built: `save-contact.ts`; `contact_phones_one_form.sql` and the duplicates applied live (`DONE.md` 252) | **B** → archive (the door's rule is in `reference/people.md`) | 7 / 1 |
| `2026-11-27/FoundWorkFlow.md` | 62 | « Built, on main » | built: `287c9c6`, `found_work_history_line.sql` live (`DONE.md` 248) | **B** → archive | 10 / 2 |
| `2026-11-27/PhoneBarTapHold.md` (+ mockup) | 57 | « built (phone only) » | built: `fc7e919` (`DONE.md` 253) | **R** → `reference/phone.md` (tap = do, hold = choose), then archive | 4 / 1 |
| `2026-11-27/ProvenanceInput.md` | 48 | « draft, parked until the rules are clarified » | overtaken: the provenance box (`DONE.md` 63–64) and `CircaAndProvenance.md` took its place | **D** → archive | 2 / 3 |
| `2026-11-27/RecorderPause.md` | 63 | « decided, A and B built (PR #11) » | built: pause / resume and Voice Memos import (`DONE.md` 251); the open « memos as batch instructions » is `TODO.md` 172 (design not written) | **B** → archive; TODO line 172 kept, pointer rewritten | 4 / 0 |

## Batch 6 — 2026-11-28 (9 notes, 8 mockups)

| Note | Lines | Its own status | Built? (checked against) | Fate → destination | Ptrs |
|---|---|---|---|---|---|
| `Editions.md` | 135 | « SQL applied live 2026-11-28 » | built: `editions` migration, `sales/orders-actions.ts` (`DONE.md` 4 lines) | **R** → `reference/orders.md` (editions as originals in series, copy counts), then archive | 15 / 16 |
| `Equipment.md` (+ mockup) | 90 | « Now: Built on main (PR #14) » | built: category « Équipement », studio tree (`DONE.md`); open: `TODO.md` 104 | **R** → `reference/laboratoire.md`, then archive | 16 / 6 |
| `Laboratoire.md` (+ mockup) | 151 | « Now: Built on main (PR #14) steps 1–4 » | built: screens `456189a`, the book (`DONE.md` 232); open: `TODO.md` 103 | **R** → `reference/laboratoire.md`, then archive | 24 / 12 |
| `NameLookup.md` | 44 | « design, answers in, nothing built » | built: `@name` looked up by the PC, release 3.7 (`DONE.md` 71–72); leftovers `TODO.md` 97 | **B** → archive | 10 / 3 |
| `PhonePattern.md` (+ mockup) | 163 | « Now: Built on main, steps 1–4 » | built: seven tabs (`DONE.md` 231) | **R** → `reference/phone.md` (the one pattern for list tabs), then archive | 18 / 1 |
| `QrLabels.md` (+ mockup) | 396 | « SQL live, screens built » | built: `DONE.md` 193 section; `TODO.md` 170 is one open line | **R** → `reference/places.md` (labels, box page, scan to store), then archive | 13 / 3 |
| `ReviewTool.md` (+ mockup) | 85 | « Now: Built on main (PR #14) » | built: `DONE.md` 229 | **B** → archive | 9 / 1 |
| `TechniqueBook.md` (+ mockup) | 203 | « SQL step 1 applied live 29/11; nothing built in the app » | in part: SQL steps 1–2 live; step 3 (move conjectures, the screens) open = `TODO.md` 102 | **O** → `design/laboratoire-network/`; TODO line 102 | 2 / 4 |
| `WorksInBoxes.md` (+ mockup) | 163 | « built 2026-11-29, live » | built: `works_in_boxes.sql` (`DONE.md` 185–187) | **R** → `reference/places.md`, then archive | 13 / 1 |

## Batch 7 — 2026-11-29 (14 notes, 6 mockups)

| Note | Lines | Its own status | Built? (checked against) | Fate → destination | Ptrs |
|---|---|---|---|---|---|
| `ActiveStudios.md` | 121 | « applied on live 2026-11-29 » | built: `active_studios.sql` (`DONE.md` 83) | **R** → `reference/places.md`, then archive | 11 / 1 |
| `CircaAndProvenance.md` | 115 | « design, answered, nothing built » | built: « c. » dates (`DONE.md` 68, `lib/dated.ts`) and the provenance box (`DONE.md` 63); leftovers `TODO.md` 35–37, 79 | **R** → `reference/provenance.md` (the date rule, the box), then archive | 24 / 5 |
| `DoubleTapCapture.md` (+ mockup) | 135 | « built on Pem's answers » | built: `hooks/usePhoneDoubleTap.ts` (`DONE.md` 132) | **R** → `reference/phone.md`, then archive | 7 / 3 |
| `FlowStreams.notes.md` | 82 | « later … the reading did not match Pem's idea » | not built: `TODO.md` 129 (overlaid timelines, link tree) | **O** → `design/streams/` | 0 / 5 |
| `InputsChecklist.md` | 20 | live checklist « updated by the lead at each landing » | not closed: `TODO.md` 11 names it as the one exception before the test week | **O** → `design/inputs/` | 0 / 1 |
| `InputsInterview.md` | 54 | « Nothing here is a GO to build » | Pem's answers, still read before any capture plan | **O** (standing input) → `design/inputs/` (**Q2**) | 1 / 5 |
| `PhoneOutbox.md` | 102 | « design + build, proven on the copy » | built: `a35e92f` (`DONE.md` 81); proof line in `ToProve` | **B** → archive | 9 / 1 |
| `ResearchEntries.md` (+ mockup) | 62 | « scenario … no code until Pem has checked » | built: research notes in the stream (`DONE.md` 15, 31; code 7 files) | **B** → archive | 7 / 1 |
| `ScanReader.md` | 107 | « built in `scan.mjs` » | built: `scripts/ai-agent/scan.mjs` (`DONE.md` 118); leftovers `TODO.md` 96 | **R** → `reference/scans.md`, then archive | 1 / 2 |
| `StreamColours.md` (+ mockup) | 59 | « scenario … no code until Pem has checked » | built: step 1 live (`DONE.md` 102–104) | **R** → `reference/journal.md` (streams and colours), then archive | 8 / 3 |
| `StreamTiers.md` (+ mockup) | 30 | Pem's report of 29/11; « No SQL » | built / decided: days only — the refusal is already in `TODO_REFUSED.md` (29/11); `JournalStream.tsx` | **B** → archive | 2 / 1 |
| `TeamInputs.md` (+ mockup) | 172 | « Pem's GO; SQL live 29/11; 5/5 on the copy » | built: `team_inputs.sql`, `team_inputs_ideas.sql`, `tests/team-inputs.spec.ts` (no `DONE.md` line found — **proof is the SQL files and the spec**); open: `TODO.md` 18 | **R** → `reference/journal.md` (what a team member submits, Pem decides), then archive | 10 / 7 |
| `TestStamp.md` | 80 | no status line; Pem's words of 29/11 | built: `journal_test_stamp` (`DONE.md` 80) | **R** → `reference/journal.md`, then archive | 23 / 1 |
| `ToProve.md` | 46 | « one list for Pem » | live: `TODO.md` 41 | **O** → `design/inputs/` | 0 / 1 |

## Batch 8 — 2026-11-30 (14 notes, 6 mockups)

| Note | Lines | Its own status | Built? (checked against) | Fate → destination | Ptrs |
|---|---|---|---|---|---|
| `NamesAsLinks.scope.md` | 181 | scope sheet, Kaizen #69 | built: `DONE.md` 24 | **B** → archive | 1 / 0 |
| `ProcessPapers.scope.md` | 80 | scope sheet | built: `8c6ef23` (`DONE.md` 46); leftovers `TODO.md` 57 | **B** → archive | 4 / 0 |
| `ProvenanceBox.scope.md` | 156 | scope sheet | built: release 3.9 (`DONE.md` 63–64); leftovers `TODO.md` 35–36 | **B** → archive | 0 / 0 |
| `ReadingList.library.md` | 111 | data table: loans + wishlist for the import | **cannot prove** the 14 loans and the wishlist were imported (`DONE.md` 41 names only five books) | **Q** — default: stays until Pem says the import is done, then **B** | 0 / 3 |
| `ReadingList.md` (+ mockup) | 66 | « build GO'd by Pem 30/11 » | built: `34bdc81`, release 3.21 (`DONE.md` 41); leftovers `TODO.md` 99 | **R** → `reference/library.md`, then archive | 17 / 5 |
| `Reminders.md` | 103 | « SQL live 2026-11-30; app built » | built: « À faire » (`DONE.md` 67); `studio_task` kind `rappel` | **R** → `reference/journal.md`, then archive | 25 / 13 |
| `RetireDayScreens.scope.md` | 49 | scope sheet, Kaizen #64 | built: `?stream=0` retired `691b85b` (`TODO.md` 19) | **B** → archive | 0 / 0 |
| `ScanAvif.scope.md` | 129 | scope sheet | built: scans as AVIF (`DONE.md` 45, `d304c5a`); leftovers `TODO.md` 60, 96 | **R** → `reference/scans.md`, then archive | 18 / 1 |
| `ScanNote.scope.md` | 96 | scope sheet | built: scan card in the Journal (`DONE.md` 46) | **B** → archive | 1 / 1 |
| `StreamColours2.scope.md` | 427 | scope sheet | built: `c3c7e68`, `1f32d29` (`DONE.md` 52) | **B** → archive | 3 / 1 |
| `StreamDecide.md` | 192 | « local draft, design only » (written before the build) | built: step 2 live (`DONE.md` 48–52); leftovers `TODO.md` 98 | **R** → `reference/journal.md`, then archive | 16 / 3 |
| `StreamPrivate.md` (+ mockup) | 66 | « Pem's answers in §6 » | slices 1 and 2 live (`DONE.md` 27, 34); slice 3 open = `TODO.md` 12 | **O** → `design/streams/`; moves to archive when slice 3 lands | 7 / 1 |
| `Survey_Collaboration.md` | 145 | « survey for Pem, nothing to build » | a survey; `TODO.md` 171 waits for Pem's four answers | **S** (TODO line 171 stays) | 0 / 0 |
| `ThreadsDaysFirstTrace.md` (+ mockup) | 127 | « design and mockup only » | not built: `TODO.md` 78 | **O** → `design/threads-days/` | 0 / 3 |

## Batch 9 — 2026-12-01 (11 notes — the working pages of the day stay until the cleanup ends)

| Note | Lines | Its own status | Built? (checked against) | Fate → destination | Ptrs |
|---|---|---|---|---|---|
| `Bibliotheque.scope.md` | 230 | scope sheet | built: `34bdc81` (`DONE.md` 41) | **B** → archive | 3 / 1 |
| `Bibliotheque.scope2.md` | 345 | scope sheet (second run) | built with the same release | **B** → archive | 0 / 1 |
| `BookCover.scope.md` | 123 | scope sheet | built: `34df503` (`DONE.md` 11); leftovers `TODO.md` 17 | **B** → archive | 8 / 0 |
| `DocsCleanup.table.md` | 141 | « done for the top pages » | the first half's record | **Stays** until the second half ends, then → archive (not counted) | 0 / 4 |
| `Foundation_4_PagesToCorrect.draft.md` | 92 | « the cleanup's working plan » | the plan this table serves | **Stays** until the cleanup ends, then → archive (not counted) | 0 / 2 |
| `InvoiceReader.md` | 134 | « design only » | not built: `TODO.md` 116, 168 (S1 January) | **O** → `design/invoice-reader/` | 0 / 1 |
| `JournalHide.scope.md` | 78 | scope sheet | built: `4318198`, `set_journal_entry_hidden` (`DONE.md` 9) | **B** → archive | 1 / 0 |
| `KaizenIdeas.scope.md` | 63 | scope sheet, #76 + #81 | built: `DONE.md` 15 | **B** → archive | 0 / 0 |
| `StreamPrivate.slice1.scope.md` | 245 | scope sheet | built: `f3ce747` (`DONE.md` 34) | **B** → archive | 2 / 0 |
| `StreamPrivate.slice2.scope.md` | 695 | scope sheet | built: `ceb3bd7` (`DONE.md` 27) | **B** → archive | 1 / 0 |
| `WorkGuessHubs.scope.md` | 160 | scope sheet, #95 | built: `b68a9f8` (`DONE.md` 6) | **B** → archive | 2 / 1 |
| `DesignNotes.table.md` (this page) | — | local draft | — | **Stays** until the half ends, then → archive (not counted) | — |

---

## Pem's answers (01/12) — what was done

1. Surveys → `design/surveys/` (8 notes). 2. The four inputs notes → `design/inputs/`. 3. `Products_Engine` → archive
(TODO §5 line added by the lead). 4. `Rethink_Board.html` → archive (TODO header link fixed by the lead). 5. **No new
reference pages: every R row became B** — archived as they are, no merge; their pointers go to the archive path.
6. `ReadingList.library` → **D**, archive (`TODO_REFUSED.md` line by the lead). 7. `ContactsReview` → **B**, archive.
Open notes went to their subject folders: `order-papers`, `public-site`, `legal-pages`, `catalogue-gaps`, `reverse-pricing`,
`test-copy`, `moments`, `laboratoire-network`, `inputs`, `streams`, `threads-days`, `invoice-reader`.
Result: 28 files stay under `docs/design/` (23 notes + 5 mockups) + the 3 working pages; 137 files under
`docs/archive/design/<day>/`.

## The questions as asked (answered above)

1. **Surveys (8 notes, field research).** Keep them together as `docs/design/surveys/` (my default: principle 11 tells a
   session to look at the field, and these are the standing answers), or archive all but the two with a TODO line?
2. **Standing inputs.** `InputsInterview.md`, `InputsChecklist.md`, `ToProve.md`, `FlowStreams.notes.md` live together as
   `design/inputs/`, until the inputs review closes. OK, or archive the interview (its words are quoted in `LOG.md`)?
3. **Products engine** (`Products_Engine.notes.md`, nothing built beyond editions): archive with one TODO §5 line for
   « products beyond editions », or drop it?
4. **`Rethink_Board.html`:** archive it and rewrite the link at the top of `TODO.md`?
5. **The 26 reference merges** make ten new pages in `docs/reference/`. Fewer pages (say five) or archive-only for the
   lighter ones (`phone`, `scans`, `library`, `provenance`, `ideas`)?
6. **`ReadingList.library.md`:** was the Alcazar loan list and wishlist imported? If yes → built.
7. **`ContactsReview.notes.md`:** anything in it still wanted beyond the name rule and `TODO.md` 166?

## What this table did not check

- « Built » for **B** rows rests on the `DONE.md` line or the code path named in the row. Where only a status line
  existed (`R1_OldNotes.preview.md`, `TeamInputs.md`), the row says so. `I cannot prove this; treat it as not done` applies
  to the three **Q** rows until answered.
- The pointer counts are by file name, not by anchor; the 10 + anchors from `TODO.md` into notes (e.g. `CatalogueGaps`
  `#j-reverse-pricing…`) are rewritten by the same script and checked by `docs:pointers:check`.
- Nothing in `docs/agent/` or the first half's `archive/design/` was sorted here.
