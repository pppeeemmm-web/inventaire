# Docs cleanup — the sorting table for the top pages (lead, 2026-12-01)

Status: **done for the top pages — Pem said yes to batches A–E (01/12); questions 6–8 of §4 still open.** Old names in this table are the pages as they were; each now lives where its row says. Working plan: the docs cleanup page of 01/12
(`Foundation_4_PagesToCorrect.draft.md`, beside this file). Made by reading each page, not from its name; the pointer
counts come from a scout's inventory (Haiku, read only) the same day.

Rules for every move (Pem 01/12): merged into the new set, then the old page goes to `docs/archive/` — never deleted.
A page that moves takes its pointers with it (code comments, the four scripts, other pages), by script, in the same
commit. Then `docs:routes:check`, `docs:status:check`, `principles:check` pass, and a search for the old name finds
nothing outside `archive/`, `agent/LOG.md` and `DONE.md` (history keeps its words).

## 1. The table

Fate: **merge** (into which page, what is kept) · **reference** (moves to `docs/reference/` or `docs/legal/`, content
unchanged but its status line) · **archive** (built, replaced or history) · **stays**.

### Batch A — the old foundation pages (lead's work: they contradict the new ones)

| Page | Lines | Fate | What is kept, where | Pointers |
|---|---|---|---|---|
| `design/2026-11-21/BuildingPrinciples.md` | 121 | merge → archive | §1 is in `PRINCIPLES.md`. **§2 the map of homes** → `PRINCIPLES.md` as « The map of homes », corrected (see §2 below: one link home, places built). §2b how an input is stored → `ARCHITECTURE.md` (Journal stores). §3 phone and desk → `PRINCIPLES.md` 10 (the device facts: Back Tap, second icon, share sheet, no offline recording). §4 survey list → its six `Survey_*.md` stay with the design notes (second half). §5 → nothing (done or in `PLAN.md`). | 16 code, 19 docs; `check-no-browser-writes.mjs:2` |
| `design/2026-12-01/GraphFoundation.md` | 118 | merge → archive | §1 counts → `PLAN.md` step 3 already has fresher ones. §3 the kinds of connection (typed, names, sounds like, themes, meaning, Pem's decisions) and **§5 the sound-alike algorithms** (Beider-Morse, Phonex, Sonnex, FONEM) and the **Sources** → new `docs/reference/graph.md`, corrected to G1–G5. §2, §4, §6, §7 are in `PRINCIPLES.md` G1–G5 and `PLAN.md`. §8 slices and §10 questions → nothing (replaced by `PLAN.md`, answered). | 0 code, 5 docs |
| `design/2026-11-20/MasterPlan.md` | 502 | merge → archive | §0 the three halls and the four facts → `STRATEGY.md`. §5 the test week (mock year, restore drill, R2 key rotation, subtraction list, API credits) → `PLAN.md` step 5. §6 the runbook outline and §7 the risks that are about running it → `RUNBOOK.md`. §10 the « 95 % » line → `STRATEGY.md`. §11–§15 (social media, fields, assessment, proposals for untackled fields, receipts, storage map): each open item checked against `TODO.md`; an open one without its line gets one, the rest is history. §1–§4, §8, §9: history. | 10 code, 14 docs; `docs-status-check.mjs:8` |
| `design/2026-11-29/FreezeSteps.md` | 80 | archive | Steps 4, 5, 7, 8, 9 are built and live (`DONE.md`). Kept: « step 8's proof waits for the mock year » → `PLAN.md` step 5. | 12 code, 5 docs |
| `HANDOFF_GraphAndMethod.md` | 194 | archive | Closed: answered by `PRINCIPLES.md`, `METHOD.md`, `PLAN.md`. Pem's words in §2.1 / §3.1 are already quoted there or in `agent/LOG.md`. | 0 code, 2 docs |
| `WHERE_WE_STOPPED.md` | 44 | archive | Its job (where things stand) goes to the « now » printed at session start (`METHOD.md` §2, step 2 of the plan). The code debt figures are held by `principles:check`; « waiting on Pem » is in `TODO.md` §2. Nothing else kept. | 0 code, 7 docs |

### Batch B — reference pages (Sonnet: move + pointers; the lead checks each status line)

| Page | Lines | Fate | Note | Pointers |
|---|---|---|---|---|
| `reference/work-rules.md` | 88 | → `reference/work-rules.md` | still true (enforced by the database, `work_rules_checks.sql`) | 18 code, 5 docs |
| `reference/custody.md` | 75 | → `reference/custody.md` | owner-approved, kept current 30/11 | 17 code, 11 docs |
| `reference/constellation.md` | 110 | → `reference/constellation.md` | its « Data model » says edges are work ↔ work in `tblrelations`: true today, add one line pointing to `reference/graph.md` | 0 code, 5 docs |
| `reference/system-log.md` | 127 | → `reference/system-log.md`, shortened | the screen is gone; what is true is `system_log` (who writes, who reads). The ledger form, template and « operations runbooks » sections → archive; the runbook part checked against `RUNBOOK.md` first | 0 code, 1 doc |
| `reference/ai-engines.md` | 48 | → `reference/ai-engines.md` | true 30/11 | 1 code, 7 docs |
| `reference/broadcast.md` + `reference/broadcast.md` | 52 + 134 | → one `reference/broadcast.md` | the app contract first, the Make guide as its second half | 0 code, 3 + 4 docs |
| `reference/transcription.md` | 69 | → `reference/transcription.md` | its first line points to an archived proposal; reword | 1 code (`voice_batch.py`), 3 docs |
| `RUNBOOK.md` | 120 | merge → `RUNBOOK.md` (new) | becomes the runbook's backup chapter; with the master plan's outline (batch A) it opens `RUNBOOK.md`. The restore drill (plan step 1) then writes its steps there | 3 code (two are the admin Aide text, `lib/aide/admin.*.ts:529` — see §4), 6 docs |

### Batch C — legal (Sonnet: plain moves, no rewording)

| Page | Lines | Fate | Pointers |
|---|---|---|---|
| `legal/legal-policy.md` | 370 | → `legal/legal-policy.md` | 3 code, 11 docs |
| `legal/website-pages.md` | 248 | → `legal/website-pages.md` | 1 code, 6 docs |
| `legal/policy-notes.md` | 51 | → `legal/policy-notes.md` | 0 code, 6 docs |
| `legal/environmental.md` | 66 | → `legal/environmental.md` | 0 code, 2 docs |
| `legal/commercial.md` | 78 | → `legal/commercial.md` | 0 code, 5 docs |

### Batch D — built or history (Sonnet: move to archive + pointers)

| Page | Lines | Why | Pointers |
|---|---|---|---|
| `DESIGN_DRAWER.md` | 171 | R3, the work drawer, is built (`DONE.md` 17/11, What's new 3.1.33–3.1.34) | 0 code, 3 docs |
| `SITE_REVIEW_2026-11-16.md` | 68 | its open part lives in `design/public-site/R8_SiteAssessment.notes.md` (TODO R8); the review itself is a dated reading. The « daily feed » idea checked against TODO §5 before it goes | 0 code, 4 docs |

### Batch E — `TODO_NOTES.md` (lead decides, Sonnet moves)

| Page | Lines | Fate | Pointers |
|---|---|---|---|
| `TODO_NOTES.md` | 150 | each note goes to its TODO line (if one sentence) or to the design note of its subject; a note whose TODO line is closed → `DONE.md`; then the page → archive. 10 links from `TODO.md` point into it by anchor | 2 code (one is a past What's new text, left as history), 11 docs |

### Stays (no move)

`README.md` (read order, new set), `STRATEGY.md` (gains the halls and the « 95 % » line, batch A), `PRINCIPLES.md`,
`METHOD.md`, `PLAN.md`, `TODO.md`, `DONE.md`, `TODO_REFUSED.md`, `ARCHITECTURE.md`; `SITE_MAP.md` and `CLAUDE.md` at
the root.

## 2. What contradicts the new pages (read 01/12)

1. **The calendar.** `STRATEGY.md` (« wind-down 2026-12-17, freeze around 2026-12-10 »), the master plan §5 / §7 / §10
   and `WHERE_WE_STOPPED.md` fix the freeze and the test week to dates. `PLAN.md`: the order holds, the dates give way;
   the test week starts when steps 0–4 are in; who builds after is open. → `STRATEGY.md`'s intention line is reworded
   in batch A, Pem's words kept, the date marked as moved.
2. **`TODO.md` « Now »** says « Freeze (MasterPlan §5): no new feature until the test week » and points to
   `GraphFoundation.md` with « G1 … G4 » slices of 1–2 days. `PLAN.md` puts G1 and the rating before the test week
   (5–6 and 3–4 sessions). → the two lines are rewritten by the lead when batch A lands.
3. **Two meanings of « G1 ».** In `PRINCIPLES.md` G1–G5 are the graph rules; in `PLAN.md` step 3 and in the old graph
   page, « G1 » is the build « the Journal joins the graph ». Proposal: the builds keep their step numbers (« step 3 »,
   « step 4 »), the letters G1–G5 mean the rules only. `PLAN.md` changes two headings.
4. **The map of homes** (old principles §2) says a link lives in `tblrelations` **or** `journal_entry_link`; places
   are « one store later » (the `place` tree is built). `PRINCIPLES.md` refers to the map but no longer contains it →
   batch A brings it in, corrected.
5. **The old graph page:** weight 0–1 (now 0–5, G3); « the PC copies the Journal's links » (now the database, at once);
   learning from every signal (now never a guess from a guess, G2); « every record is a node — already true » (false:
   7 kinds). None of it is carried into `reference/graph.md`.
6. **`WHERE_WE_STOPPED.md` « first after the pause »** puts « c. » dates and the provenance box first; `PLAN.md` puts
   G1 and the rating first. The page goes to archive; the « c. » / provenance lines stay in `TODO.md` where they are.
7. **`STRATEGY.md` « one inbox sorted later »** (quick fire, 20/11) was replaced on 21/11 by the day's page (no inbox).
   Kept as Pem's quote, with one line saying where a capture lands now.

## 3. Size and who does what

From the inventory: about **84 code files** and **~170 links in other pages** name one of these pages; of the four
scripts only `docs-status-check.mjs` (master plan) and `check-no-browser-writes.mjs` (old principles) change —
`session-start.mjs` and `run-grant-audit.ps1` name only `TODO.md` and `README.md`, which stay.

Pointer rule: a pointer to a **merged** page goes to the page that took its content (« BuildingPrinciples 2 and 6 » →
« PRINCIPLES 2 and 6 »); a pointer to a page kept only as **history** goes to its `archive/` path.

| Batch | Lead | Sonnet | Haiku | Sessions |
|---|---|---|---|---|
| A — foundation pages | writes the merges (map of homes, `reference/graph.md`, halls and « 95 % » into STRATEGY, test week into PLAN, runbook opening), rewrites TODO « Now » | the mapping script for ~38 code files and the doc links, `git mv` to archive | dead-pointer sweep after | 1 |
| B + C + D — reference, legal, history | checks each status line, reads the diff | `git mv`, the merged broadcast page, pointers (~41 code files) | sweep | 1 (one Sonnet side session) |
| E — TODO notes | decides each note's home (~20 notes) | moves them, fixes the 10 anchors | sweep | 0.5 |
| Proof | the three checks, the session-start print | | final search for every old name | in each batch |

**Total: about 2½ sessions**, of which the lead about 1, inside the plan's 2–3.

## 4. For Pem — batches to say yes to

Each batch is one local commit; nothing is pushed without your word.

1. **Batch A** (the old foundation pages → merged, then archive): yes / no?
2. **Batch B** (reference pages → `docs/reference/`, backup page → `RUNBOOK.md`): yes / no?
3. **Batch C** (legal and policy pages → `docs/legal/`, unchanged): yes / no?
4. **Batch D** (work drawer design and the 16/11 site review → archive): yes / no?
5. **Batch E** (`TODO_NOTES.md` spread into TODO lines and design notes, then archive): yes / no?
6. **« G1 » means the graph rules only**; the builds keep their step numbers (§2.3): yes / no?
7. **The admin Aide** (in-app guide, admin chapter) names the backup page; its two lines change with batch B — a text
   change in the app, admin only, no What's new. OK?
8. A small check that fails when a page name in code or docs leads nowhere (draft 4 §4.6) is a new script, outside
   today's GO: build it with batch A, or later?

## 5. How it went (01/12)

- **A:** the map of homes and the phone facts into `PRINCIPLES.md`; the input stores into `ARCHITECTURE.md`; the kinds of
  connection, sound-alike names and sources into `reference/graph.md`; the halls and the « 95 % » line into
  `STRATEGY.md` (its calendar line marked as moved); the test week into `PLAN.md` step 5; the runbook outline and known
  risks open `RUNBOOK.md`; TODO « Now » rewritten (order of work, the graph), the invoice reader moved to §4, two open
  master-plan items (the insurer's list, materials by voice) added to §5.
- **B, C, D:** moved as the table says; the Make guide merged into `reference/broadcast.md` part 2.
- **E, changed on the way:** the notes are dated details (« text as it was on 13/11 »), so they were not copied into
  live TODO lines; `TODO_NOTES.md` is archived with its anchors working, and one TODO line (§6) lists the notes with no
  line of their own, to check once each.
- **Kept as history on purpose:** code comments that cite « MasterPlan §5 item 7 » or « FreezeSteps step 8 » about
  built features; `DONE.md` and `agent/LOG.md` keep their words (links fixed). The four archived pages had a few
  pointer lines rewritten by the move tool; harmless, kept.
- **Not changed, waiting for Pem (§4 questions 6–8):** « G1 » naming in `PLAN.md`; the admin Aide text and one admin
  Audit sentence that name the old pages; the dead-pointer check script.
