# The method — how the work is done so nothing drops

Status: **reference — agreed with Pem 01/12.** The tools of §5 are built (plan, step 2, 01/12) except the side-session model guard, still
unproven live; until a tool is proven, the rule it replaces stays in `CLAUDE.md` (§6). Companions: [principles](./PRINCIPLES.md) · [plan](./PLAN.md).

Pem, 01/12: « I don't want to build patches » · « methodology is not patching » · « there have to be rules, but I don't
want the set rules to become such a mammoth that we're not going to be able to move on » · « agility is the main thing.
If we skip the reading because there's a stamp, so much the better ».

---

## 1. Why things dropped (each seen on 01/12, not supposed)

| # | What dropped | Seen | Root |
|---|---|---|---|
| 1 | The graph | The principles page of 21/11 (§2) named two homes for a link; principle 13 says « that record's link table ». Every session read it before planning. | The foundation page itself taught the split. A rule that lives only in a design page of the spring is not read. |
| 2 | « Now » | `agent/STATE.md` on 01/12 evening still said #83 and #95 were « to triage » and two builds were running; it is 239 lines, most of them history. | A page kept by hand, updated « before ending », is stale whenever a session is cut. |
| 3 | TODO lines not closed | A fixed line stays in TODO until a separate step « at batch end ». | A line has no identity: nothing ties a commit to it. |
| 4 | The cheaper models | The hook refuses the expensive general agents, but nothing asks the lead to delegate, and a side session started with no model named inherits the top one. | Half of the rule is enforced. |
| 5 | The same UX faults | 60 « App » reports in 11 days; #56–#95 fall into four families (§5). | The principles cover the data, not the feel; each report was fixed where it showed. |
| 6 | Promises | « G1–G3, 1–2 days each » written without reading the code. | A size given from the calendar, not from a scope sheet. |

One pattern under all six: **what is only written is forgotten; what a tool checks holds.** So the method below is a
short routine plus the few tools that hold it, and for every tool added, written rules are removed.

---

## 2. Where the system remembers — one kind of thing per place

| Kind | Place | Kept by |
|---|---|---|
| Why (intent) | `STRATEGY.md`, `agent/ROLE.md` | Pem's words, dated |
| Principles | `PRINCIPLES.md` — summarised in `CLAUDE.md` | changed only with Pem |
| Rules of work | `CLAUDE.md` + the folder `CLAUDE.md` files | shrink as tools take over (§6) |
| Map of the code | `ARCHITECTURE.md`, `SITE_MAP.md` | checks already enforce routes |
| Work to do | `TODO.md`, every line stamped (§3) → `DONE.md` / `TODO_REFUSED.md` | the commit closes the line |
| Decisions | `agent/LOG.md` | one line per decision, Pem's words |
| One feature | `docs/design/<day>/…` (scenario, mockup, scope sheet) | written once, not kept current |
| Pem's reports | Kaizen (live) | marked with the deployed commit |
| The business side | `agent/STATE.md` — roles, cases, deadlines, what the data say | by hand, short |
| **Now** | **not a page: printed at session start** from git, TODO « Now », the stamped lines in progress, open Kaizen, the PC's last pass | generated — cannot go stale |
| Truth | the code and the live database | a page that disagrees is fixed |

Change against today: `STATE.md` loses its « Next actions » section (140 lines of dated history today). What is next is
read from TODO and git by the session-start hook; what happened is in LOG and DONE. STATE keeps only what no tool can
derive: the business cases, the trial, what the data say.

---

## 3. Stamps — the shortcut that spares reading

Pem: « my idea of stamp is just to give shortcuts to avoid reading too many files ».

- **Every TODO line carries an identity:** `[T-123]`, given once, never reused.
- **Every TODO line carries its last check:** `✓ 2026-12-01 90459b0` = « true against the code at that commit on that
  day ». A session trusts a stamped line and does not re-read the code behind it. It re-checks only the lines it is
  about to work on, and re-stamps them.
- **A line in progress says so:** `▶ <session name> <day>`. The session-start print lists them, so a cut session leaves
  a visible trace instead of a silent half-done line.
- **The commit closes the line:** a commit message carries `Closes: T-123`; `ship.ps1` moves the line to `DONE.md` with
  the commit, and refuses an unknown stamp. No separate « batch end » step to forget.
- **The same stamp on pages:** `docs/README.md` already has a `Verified` date per page; it gains the commit, same
  meaning.

- **The map answers « where is X » so nobody searches twice.** Pem, 01/12: « I need tomatoes, and it happens that I
  have a field. Am I going to check the cupboards? » When a search costs a scout (on 01/12: 23 files to learn how the
  PC worker starts and what a vector is built from), its answer is written into `ARCHITECTURE.md` as a few stamped
  lines. The next session reads those lines and goes straight to the field.

A stamp is a claim, so one check keeps it honest: `npm run todo:check` lists stamped lines whose stamp is older than
30 days. They are re-checked or re-worded at the monthly check, a few at a time.

---

## 4. The routine — same steps, same order, every task

1. **Start.** Read what the hook prints. Find the task's stamp (or give one). Mark it `▶`.
2. **Before code.** One scenario Pem can check. The scope sheet (`npm run scope`), which now opens with four questions:
   - *Which home?* (principles, map of homes)
   - *What does this add to the graph?* — which nodes, which connections, facts or guesses. « Nothing » is an allowed
     answer, said in words.
   - *Who builds what?* — lead, Sonnet, Haiku, per piece.
   - *What does this retire?* — the screens, switches, tests and pages it replaces, removed in the same build, each
     deletion with Pem's OK (principle 14; Pem 01/12: « so that there's no clutter left after that »).
   The size and the ETA are written **after** the sheet, never before.
3. **Build.** Each line of the sheet tested as it is built.
4. **Walk it as Pem** (anything with a screen): desk and 375 px, four questions — does every tap answer? does the list
   fold? does each thing say what it is? can I link from here? A « no » is fixed before the review, not reported after.
5. **Close.** Review ticks the sheet → commit with `Closes:` and `By:` (§5) → What's new → LOG the decisions → push only
   on Pem's word → Kaizen flag marked after the deploy.
6. **Review** (Pem 02/12: « how did we fare? what did we learn? … procedures that take too long, that failed often —
   self-monitoring for Kaizen »). One « Retour » entry per batch in `docs/agent/LOG.md`, five answers: what took the
   longest (**measured**, from the tools, not remembered) · what failed more than once · what we waited for that we did
   not need · what Pem had to say twice · **one thing we change** because of it (or « nothing to change », said). The
   monthly check reads the reviews together.

7. **Hand over to a fresh lead — the lead decides, Pem never has to check** (Pem 03/12: « why do I need to every time
   check everything's okay? »). A long session drifts: rules known at the start slip after a compaction. The lead
   watches for it itself and hands over when **any one** of these happens:
   - the session was compacted once;
   - its context is at 70 % or more (`get_usage`);
   - a batch is pushed and the next one would start.

   Hand-over, same order every time:
   1. Archive every idle session whose work is landed or empty, without asking.
   2. Write the Retour (step 6).
   3. Write a hand-over entry at the top of `docs/agent/LOG.md`, holding:
      - Pem's open asks, in order;
      - the side sessions still running, with id, model, brief and state;
      - the commits made locally and not pushed;
      - the OKs Pem still owes;
      - the next task on the list.
   4. Commit it locally.
   5. Put the fresh lead session to Pem as a one-click card, with the brief « read the hand-over entry first ».

   The new lead adopts the running side sessions and, first thing, tells each of them to send its reports to the new
   lead (their automatic reports still go to the session that started them). Then it archives the old lead itself,
   without asking (Pem 03/12). Archiving the old lead also archives its idle side sessions, so a side session that is
   idle but not finished (waiting on a test run) is landed first, and the old lead is archived right after.

**Push or pull request?** Both stay (`CLAUDE.md`). A direct push to `main` (live in about a minute) for small desk work
Pem watches. A pull request when Pem wants to **try before it is live** — anything he must feel in the hand, such as
the five rating dots or a new section on a card — and for any work he does not watch: it gives a preview link for the
phone and runs the checks on GitHub's side, independent of the session. The preview reads and writes the live
database, so its SQL must already be live and what is saved there is real. Claude never merges.

Nothing in this routine is new in spirit; steps 2 (graph question, who builds), 4 (the walk) and 6 (the review) are the additions.

---

## 5. The tools that hold it (to build — each small, sized in the plan)

| Tool | Holds | Where |
|---|---|---|
| Stamps + `Closes:` | cause 3 | `ship.ps1`, a small `scripts/todo-stamp.mjs` |
| « Now » printed at session start | cause 2 | `.claude/hooks/session-start.mjs` (it already prints git state and Kaizen) |
| Graph check: every table that links two records is either wired to the graph or listed with its reason and Pem's OK | cause 1 | `scripts/checks/`, beside `access-allow.json`; run by `ship.ps1` |
| `By:` on feat / fix commits (`lead`, `sonnet`, `haiku`, or a mix) and a tally printed at each push | cause 4 | `ship.ps1`, `land.ps1` |
| A side session cannot start without a named model; the top model needs the word design, SQL or security in its brief | cause 4 | `.claude/hooks/guard.mjs` `session` (matcher `mcp__ccd_session__start_session`) — built; the hook docs say MCP tools reach PreToolUse by name, and it refuses sample input (no model, top model, fork). **Not proven live:** a hook is read when a session starts, and the one test start was refused by auto mode. Proof = the first fresh session on this branch calls `start_session` with no model and is refused. Until then every brief to a side session carries the line « model: <named>; top model only for design, SQL or security », and the `By:` tally shows what ran |
| The four feel rules as shared pieces with a check each (one tap-answer helper, one folding list, one glimpse card, one link field) | cause 5 | `scripts/check-shared-pieces.mjs` (exists; today it holds the link field and the work thumbnail) |
| The three questions at the top of every scope sheet | causes 1, 4, 6 | `scripts/scope.mjs` |
| The time each check and each test run took, printed and kept, for the review's « what took the longest » | step 6 | `ship.ps1`, `scripts/stress/e2e.mjs` — to build, its own GO |

The `By:` tally is a count, not a block: no tool can judge whether an edit was « mechanical ». It makes the figure
visible to Pem at every push, which is what was missing.

---

## 6. Rules that leave `CLAUDE.md` when their tool exists

Each line below is removed in the same change that lands its tool — not before.

- « Continuity: … before ending, update STATE (what changed, what is next) » → the hook prints « now »; STATE keeps the
  business side only.
- « Batch end: for each TODO item the batch touched, check live code, then close it to DONE with the commit sha … » →
  `Closes:`.
- « TODO "Now" stays current … rewrite at each launch / landing / push » (memory rule) → the `▶` mark.
- « Flow trace before code » **and** « scope sheet » → one paragraph: the scope sheet (it already replaces the trace).
- « Kaizen flags: at session start … sort every open flag » → kept, shortened: the hook lists them.
- The delegation paragraph's « side sessions … start on a cheaper model » → the guard holds it.

Target: `CLAUDE.md` shorter after the tools than before, with no rule that only catches a skipped step.

**What never leaves, whatever the tools:** the rules of authorisation — no edit without GO, SQL only on Pem's OK,
push only when he asks, nothing reaches outside without his written word — and the principles. A tool can remind and
refuse; it cannot decide for Pem.

Pem, 01/12: « I want all the main files, all the executive board, to be extremely effective, efficient, and delegated
if needs be. Thinking heads think and architect. Builders build and scouts scout. »

---

## 7. From 17 Dec — the system on its own

The method above serves building sessions. If building pauses, three things keep the system alive without one:

1. **The PC's pass on a schedule.** Today the agent runs one pass at Windows sign-in (scheduled task) or on « Lancer
   sur ce PC »; its « Dernier passage » already shows on the desk (table `ai_agent`). Missing: a regular pass while the
   PC stays on, and a plain warning when the last pass is older than a few days.
2. **The monthly check, one screen** (and the monthly tidy of principle 14: what a build listed as retired but could
   not safely remove at once)**:** backups ran · database size against the 500 MB free limit · PC last pass ·
   newer versions of the models in use · stamps older than 30 days.
3. **The runbook** (`RUNBOOK.md`, written from the backup page and the old runbook outline in the docs cleanup), with the restore drill and the PC rebuild written step by step.

These are in the plan's firm part, before the test week ends.
