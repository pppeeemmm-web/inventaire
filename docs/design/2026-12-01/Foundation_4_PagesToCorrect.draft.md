# The docs cleanup — one set of pages, the old ones merged and retired (draft 4 of 4, second version, 2026-12-01)

Status: **the cleanup's working plan. First half (the top pages) done 01/12 — see `DocsCleanup.table.md`; second half (the dated design notes, §3) not started.** Second version: the first one listed
line-by-line corrections to the old pages. Pem, 01/12: « lots of folders need to be retired. We need to use from now on
what we need, and what is of no use just goes. And everything gets reformulated. I don't want to see any master plan,
other names, old names. All the old names need to be merged into the new files we're going to use from now on. »
So the old pages are not corrected: they are **merged into a small new set, then retired**.
Companions: [principles](../../PRINCIPLES.md) · [method](../../METHOD.md) · [plan](../../PLAN.md).

## 1. What is there today (counted 01/12)

258 files under `docs/`: 25 pages at the top, 173 design notes in 14 folders named by day, 19 on the business side
(`agent/`), 41 already in `archive/`. **208 code files point to a docs page** in a comment, and four scripts read docs
pages by name (the session-start hook, the docs status check, the principles check, the grant audit). So a page cannot
simply be renamed: its pointers move with it, by script, in the same change.

## 2. The set from now on

| Page | Holds | Takes in (old names that disappear) |
|---|---|---|
| `docs/README.md` | the map: read order, and « where is X » in one line each | the read-order table, `WHERE_WE_STOPPED.md` |
| `docs/STRATEGY.md` | why — Pem's intent, in his words | the « three halls » and the « 95 % » line of the master plan |
| `docs/PRINCIPLES.md` | draft 1 | `BuildingPrinciples.md` §1–§3, the principle part of `GraphFoundation.md` |
| `docs/METHOD.md` | draft 2 | the method half of the handoff; what leaves `CLAUDE.md` points here |
| `docs/PLAN.md` | draft 3: the firm steps, then the quarters | the master plan's order (§5), `FreezeSteps.md`, the slices of `GraphFoundation.md`, the handoff |
| `docs/TODO.md` → `DONE.md` / `TODO_REFUSED.md` | work, stamped | `TODO_NOTES.md` (each note goes to its line or its design page) |
| `docs/ARCHITECTURE.md` | the map of the code, stamped | — |
| `docs/reference/<subject>.md` | how one part of the system works, one page per subject | `WORK_RULES`, `WORK_CUSTODY_MODEL`, `CONSTELLATION`, `SYSTEM_LEDGER`, `AI_ENGINES`, `BROADCAST`, `BROADCAST_OUTSIDE_CHAIN`, `DESIGN_DRAWER`, `TRANSCRIPTION_BATCHES` |
| `docs/RUNBOOK.md` | running the system without Claude | `RUNBOOK.md`, the master plan's runbook outline (§6) |
| `docs/legal/` | policies and legal pages | `LEGAL_POLICY`, `POLICY_NOTES`, `WEBSITE_LEGAL_PAGES`, `ENVIRONMENTAL_POLICY`, `COMMERCIAL_GUIDELINES` |
| `docs/design/<subject>/` | **open** designs only, named by subject, not by day | the 173 dated notes, sorted (§3) |
| `docs/agent/` | the business side: roles, cases, deadlines, decisions (`LOG.md`), `STATE.md` shortened | unchanged in shape |
| `docs/archive/` | everything retired, kept readable, never executed from | what is built, replaced or dropped |

`SITE_MAP.md` and `CLAUDE.md` stay at the root (the checks read them). The mapping of the 25 top pages above is made
**from their names**; each page is read before it moves, and the table corrected where a name misled.

## 3. The 173 design notes — sorted, not kept by day

A folder named by day says when a note was written, not whether it still matters. Each note gets one of four fates:

| Fate | When | Where it goes |
|---|---|---|
| **Open** | designed, not built, still wanted | `docs/design/<subject>/`, with a TODO line and its stamp |
| **Reference** | describes how something built works, still true | merged into its `docs/reference/<subject>.md` |
| **Built** | the build is live; the note is history | `docs/archive/` |
| **Dropped** | refused or overtaken | `docs/archive/`, with its line in `TODO_REFUSED.md` |

The plan's test applies to the « open » ones: does it connect, give back, or remove?

## 4. How it is done — safely (principle 14)

1. **Inventory** (a scout): one line per page — title, its own status line, last change, how many code files point to
   it. No judgment.
2. **Sorting** (the lead): a fate and a destination per page, in one table. Where a page is merged, what is kept of it.
3. **Pem's OK on the table**, by batch (top pages, then each group of design notes). Nothing moves before it.
4. **The move** (Sonnet, from the table): pages merged and reformulated in the new names; the old page moved to
   `archive/`; every pointer in code, scripts and other pages rewritten by script in the same change; the four scripts
   that read pages by name updated; the checks run.
5. **Nothing is deleted.** Retired means moved to `archive/`; git keeps every earlier state as well. A true deletion,
   if ever wanted, is asked page by page.
6. **Proof:** no pointer in the code or the pages leads nowhere (a check, kept afterwards so it stays true); the
   session-start print shows the new read order.

Size: not known before the inventory. A first guess — to be replaced by the inventory's figure — is 4 to 6 sessions,
most of it scout and Sonnet work.

## 5. The day's decisions to carry into `LOG.md` (Pem's words)

- One table of connections; the split is a « master mistake ».
- Rating instead of ✓ / ✗: « the full spectrum of the light gives indication ».
- A stretched proposal has value: « it brings some interjection into my thinking ».
- Colour means what the inputs say, plus the colour pickers: « the combination of bare things that make a bigger picture ».
- Stamps are « shortcuts to avoid reading too many files ».
- Security is not today's priority (two members, backups); private note links stay hidden as part of G1.
- Free plans: « I want this thing to remain free as much as possible »; no second database.
- The restore drill comes right after the plan is settled.
- The cheaper models were not used as agreed: « this is upsetting » → the tally. « Thinking heads think and architect.
  Builders build and scouts scout. »
- « Am I going to check the cupboards? » → the map answers « where is X », stamped.
- « Everything is recorded on the log, which is the journal »; each item with its audience.
- « Have we built the world we need? Not the one we can, but the one we need. »
- The docs: « what is of no use just goes … all the old names merged into the new files ».

## 6. Found while reading, each to become a TODO line (the lead writes it)

- The hand-made model's recipe points at a file on this PC; it would not rebuild elsewhere.
- A theme's vector is built from its name only.
- A tap on ✓ / ✗ reloads the whole Journal page; 193 saves in the app reload a page.
- Any team member can change or delete any connection straight from the table (principle 2).
- `RUNBOOK.md` asks for a restore drill each quarter; TODO §2 still lists the first one as to do.
- TODO « Now » and §5 say the invoice reader S1 is « before the test week »: now January (Pem 01/12).
