# The plan — firm to the test week, direction for 2027

Status: **reference — agreed with Pem 01/12.** Every build keeps its own GO, every SQL file its own OK in the lead's
conversation. Companions: [principles](./PRINCIPLES.md) · [method](./METHOD.md). Builds are named by their step number; G1–G5 always mean the graph rules of `PRINCIPLES.md`. Serves `STRATEGY.md`. Sizes below come from the code and the live database read on 01/12; where a size is a guess it says so.

**Who builds after the test week** is left open by Pem (« we shall see in due time »); the runbook makes either answer
work. So this plan is firm and sized to the test week, ordered by quarter after, reviewed with Pem each quarter. A dated plan twelve months out would be a promise nobody can keep.

---

## Part 1 — firm, to the test week

Sizes are in working sessions (one session ≈ half a day of the lead, side sessions on Sonnet where marked). Dates are
the latest end, if each step starts when the one before ends.

| # | Step | What Pem gets | Size | SQL | By |
|---|---|---|---|---|---|
| 0 | The foundation reviewed with Pem, one round of corrections; the three pages put in place (principles, method, plan) | the pages every session reads say the same thing | 1 session | no | 2 Dec |
| 0b | **Docs cleanup, first half — a clean slate before anything is built** (done 01/12 — `archive/design/2026-12-01/DocsCleanup.table.md`): the new set in place, the 25 top pages merged into it and retired, every pointer rewritten | no old names in what a session reads; the tools of step 2 are written once, against the final names | first guess 2–3 sessions; the inventory gives the real figure | no | 4 Dec |
| 0c | **Docs cleanup, second half** (done 01/12 — `archive/design/2026-12-01/DesignNotes.table.md`): the 173 design notes sorted (open / reference / built / dropped) | only open designs in view | first guess 2–3 sessions, scout and Sonnet | no | runs beside steps 2–4, a batch at a time on Pem's OK |

Why the cleanup is split (Pem 01/12: « we might as well start with a clean slate. But you decide »): the top pages
come **first**, because the method tools and every scope sheet point at pages by name — building the tools and then
renaming the pages would mean doing them twice. The dated design notes are not read at session start, so sorting them
can run beside the builds without holding step 3 back. The later dates in this table move by those sessions.
| 1 | Restore drill | proof that the backup restores; the PC's three small files copied | 20 min with Pem + 1 session | no (a throwaway copy) | 2 Dec |
| 2 | Method tools | stamps, `Closes:`, « now » printed at start, `By:` tally, the graph check | 2 sessions | no | 4 Dec |
| 3 | **The Journal joins the graph** | every `#` / `@` link reaches the graph at once; the artist's card shows « Dans le Journal » under each artist named (= #83) | 5–6 sessions | yes, one file | 9 Dec |
| 4 | **Rating 0–5 and the faster tap** | five dots in place of ✓ / ✗ on every proposal; the tap changes the one line, no page reload | 3–4 sessions (to confirm by its scope sheet) | yes, one file | 11 Dec |
| 5 | Test week | mock year, stress round, runbook, PC pass on a schedule, name-pass review | one week, starting when step 4 is in | — | about 18 Dec |

**The order holds; the dates give way** (Pem 01/12: « don't mind the test, as a general rule. We are moving with
agility. If something is in the way, we're not letting this choke us »). The test week starts when steps 0–4 are in,
not on a fixed day. **This is about the calendar only.** Pem, same day: « this is not a permission to do unauthorized
things ». Every GO, every SQL OK, every push and every rule of `CLAUDE.md` stands exactly as before; no step is
skipped, shortened or started early because a date is near. The invoice reader S1 moved to January (Pem 01/12).

### Step 4 — rating 0–5 and the faster tap (scope, to be confirmed by its scope sheet)

- **The rating** is stored on the link (one small number). A rating of 1–5 also sets the existing « accepted » mark
  and 0 the existing « refused » mark, so the twenty-odd places that read those marks today keep working unchanged.
- **The door** answers with the one line that changed; the Journal page is no longer fetched again after a tap
  (today: two database round trips, then the whole page).
- **The five dots** replace ✓ / ✗ on the phone and on the desk, same space, one tap; an old ✓ shows as rated, an old ✗
  as 0. What number an old ✓ becomes (3? 4?) is Pem's call in the scope sheet.
- **The graph** receives the rating as the connection's weight through step 3's mirror — which is why this step comes
  after step 3.
- Not in this step: the same dots on hand-made links in the Constellation (Q1), weights multiplying along a chain
  (needs the computed layer, Q1).

### Step 1 — restore drill (scope)

From `RUNBOOK.md` (« Recovery — full restore »), never into the live project:
1. Download the latest daily dump from the backup bucket (Pem, his Cloudflare login).
2. Restore it into the local throwaway Postgres (Docker, already used for tests).
3. Count rows against live: works, contacts, journal entries, nodes, connections, versions. Open the app on the copy
   and look at one work, one day, one contact.
4. Write the steps as done, with the time each took → the runbook's backup chapter.
5. The PC's side: copy `.env.local` and the hand-made model's recipe to Pem's private backup; rewrite the recipe's
   first line to name its base model (today it points at a file on this PC — it would not rebuild elsewhere; which base
   model it is, is not identified yet).
6. Check that the weekly archive (`npm run archive`, Sunday task) ran, and where its second copy is.

Not in this drill: wiping and rebuilding the PC's vectors (`embed:worker --reembed-all` exists) — in the test week,
timed, because it tells how many hours a rebuild takes.

### Step 2 — method tools (scope)

| Piece | Files | Done when |
|---|---|---|
| Stamps `[T-nnn]` on every open TODO line, given by a script | `scripts/todo-stamp.mjs`, `docs/TODO.md` | every line has one; a second run changes nothing |
| `Closes: T-nnn` moves the line to DONE with the commit; unknown stamp refused | `scripts/ship.ps1` | tried on a real line |
| « Now » at session start: git, TODO « Now », lines `▶`, open Kaizen, the PC's last pass | `.claude/hooks/session-start.mjs` | STATE's « Next actions » removed, its history lines moved to LOG / DONE |
| `By:` on feat / fix commits + tally at push | `scripts/ship.ps1`, `scripts/land.ps1` | the tally prints |
| Graph check + its allow-list | `scripts/checks/graph-links.mjs`, `graph-links.json`, `ship.ps1` | fails on a new link table that is neither wired nor listed |
| Three questions at the top of a scope sheet | `scripts/scope.mjs` | a new sheet opens with them |
| A side session needs a named model | `.claude/hooks/guard.mjs` | **to verify first** that the hook can see a session start; if not, it stays a line in the brief and the `By:` tally shows it |

The graph check starts with today's debt listed (the Journal's links until step 3 lands, `lab_link`, `work_source_link`,
`contact_tag`, `event_work`, `event_contact`, `calendar_event_link`, `moment_work`, `shipment_work`, `work_order_work`,
`private_link_work`); the list may only shrink or carry a reason.

### Step 3 — the Journal joins the graph (scope, to be confirmed by its scope sheet)

Read on 01/12: `journal_entry_link` and `tblrelations` are named in **124 places** (`npm run scope`). The design below
is chosen so that almost none of them change.

**The idea.** The Journal's screens, doors and proposals stay exactly as they are. A trigger on the Journal's link table
copies each link into the graph's connection table in the same transaction — the way `oeuvre_theme`, working groups and
owners already do (`graph_sync_*` functions). The graph gains the Journal; no Journal reader is rewritten.

| Piece | What | Note |
|---|---|---|
| a. Mirror | trigger: insert / accept / refuse / delete of a Journal link → the matching connection, with its source (Pem, team, PC) and its state (proposed, accepted, refused) | proposals are mirrored as guesses, never as facts (G2) |
| b. Backfill | the 162 existing links (counted on live 01/12; an earlier estimate said 143) | 39 by Pem, 123 by the PC (27 accepted, 85 refused, 11 open) |
| c. Privacy | a connection is readable only by someone who can read both ends | today any team member reads every connection; private notes' links would show. Smallest safe form: one read rule on the connection table that asks the Journal's own rule for a note end. Cost: part of the same SQL file. |
| d. Documents | 5 Journal links point at a paper; papers are not nodes | register `document` as a node kind (the function exists), no vector yet |
| e. « Autres noms » | name variants on a person's card, used by the name pass that already proposes people from names in notes | this is the artist matching Pem asked for in #83; card 993 keeps its name |
| f. The reader | the artist's card: section « Dans le Journal », read from the graph when unfolded, both directions | on demand only (G5); phone and desk (principle 10) |
| g. The check | the Journal's link table leaves the debt list of step 2 | |

**Left out of step 3 on purpose, and where each one goes** (written down so that none is forgotten):
- names that sound alike in voice notes (« Rodco » → Rothko) → Q1;
- the rating 0–5 → step 4;
- closeness of meaning kept as connections → Q1;
- the other ten link tables → Q1;
- vectors for documents → Q1.

**Proof:** the SQL on the throwaway copy with three accounts (Pem, the team member, a visitor) — what each reads of a
private note's links; then Pem's OK; then live with the md5 guard on every function it replaces.

**Why 5–6 sessions and not « 1–2 days »:** one SQL file with a trigger on a table that has four guards already, a read
rule that must be right, a backfill, one new screen section on two devices, and its proof with three accounts.

### Step 5 — the test week

- **Full-scale test on the Docker copy, one mock year:** every order kind end to end (sale with deposit, deposit → sale
  by a gallery, loan out / back, gift, return within 14 days, refund), a kit, papers, payments → Revenus & dépenses →
  the receipts book export checked line by line against the copy's payments, contact merge, the stress round
  (`scripts/stress/README.md`). Failures listed, fixed or hidden.
- **Restore drill** (step 1, if not done) and **R2 key rotation** — the runbook is worth little without them.
- **The runbook « without Claude »** (`RUNBOOK.md`), written to the end.
- **Subtraction list:** tabs and buttons to hide, from the usage count (« Onglets — 30 jours ») and Pem's « infuriates
  me » list.
- **API credits, one-off uses, Pem's GO per use:** the handwriting pages read by Claude vision; business cards, Claude
  vision against the local model; a strongest-model review of the freeze SQL.

What this plan adds:

- The PC agent on a schedule while the PC is on (a Windows task, Pem's OK), and a warning when « Dernier passage » is
  older than three days.
- The monthly check on one screen (method §7), database size included.
- The PC rebuild drill: wipe the vectors, rebuild, time it.
- The name-pass review with Pem (planned for 10 Dec).
- The runbook chapter « the graph »: what the PC computes, what breaks if it stops (nothing but new proposals), how to
  restart it.

---

## Part 2 — 2027 by quarter (direction, reviewed each quarter; sizes not given before each scope sheet)

**Q1 (Jan → Mar) — the graph becomes whole, the hand gets answers.**
0. Invoice reader S1 (moved from before the test week, Pem 01/12) → `InvoiceReader.md`.
1. The rating's second half: the same five dots on hand-made links in the Constellation; weights multiplying along a
   chain (G3). The first half is step 4 of Part 1.
2. The remaining kinds become nodes, one at a time, each with its text: papers and research notes, books,
   applications (Pipeline), events, Lab entries, places (G1). After it, « recall my applications » has ground to stand on.
3. The ten other link tables wired or listed with a reason (G1).
4. A theme's vector built from its notes and the papers about it — today it is the theme's **name only**, so
   « Purinos » carries no meaning for the PC. Small SQL; the PC re-computes 27 vectors.
5. Meaning is kept: the PC stores each node's best few closenesses as guesses; « see again » and the ✦ proposals read
   them instead of computing on the click (G4, G5; replaces the #95 rule).
5b. Meaning read by walking (G4): one, two, three steps from a node, owner and place links left out, bridges looked
   for. A reading of the same table, no new store; it needs step 3 and the rating first.
5c. The log as one reading over every home (principle 9) — the design exists: `VirtualMoments.md`, TODO §3. Then the
   audience rule (who sees an item; the admin's access to a private item recorded and told).
6. A survey of the state of the art for how a screen feels (principle 11), with sources. Then the six feel rules as
   shared pieces, starting with « every tap answers »: the 193 places that reload a page after a
   save, taken by the screens Pem uses most (the tab count of the Overview says which).
7. Sound-alike keys for names in transcribed voice notes.

**Q2 (Apr → Jun) — the PC learns.**
1. The name pass widened from people to the things spoken of: a colour, a material, an idea (Pem: « the blue of such
   painter »). The colour pickers' values join as one more plain signal.
2. Learning from the ratings, on the PC, rebuilt from the cloud at any time (G2: never from its own guesses). Starts
   when there are enough ratings to learn from — a few hundred; 112 answers exist today.
3. The research worker for themes (idea, Pem 01/12): to design, with what it may read and what it costs.

**Q3 (Jul → Sep) — the map.**
1. Positions computed from the whole network on the PC; the Constellation drawn from them, notes, ideas and people on
   it beside the works.
2. A click on a region opens a digest written by the local model, each sentence showing its chain (G2) — STRATEGY:
   « the map will take shape … a click opens a digest ».

**Q4 (Oct → Dec) — the assistant.**
1. Recall and remind from the graph: « you applied to this a year ago with these works », « this note is close to what
   you wrote in March » — offered small, rated like any proposal.
2. « Help me organise a speech about my work »: a path through the map, exported as a text with its sources.
3. The year's review with Pem: what was used, what to remove.

**Beside the quarters, unchanged:** the business side in `agent/STATE.md` (DRAC, Paréidolie, Therapeia, Documents
d'Artistes), the freeze list in TODO, and whatever a real case asks for first.

---

## Notes for the builder — not for Pem to read or answer

Technical questions the builder settles in each slice's scope sheet. Listed so they have a home; none blocks the plan
and none needs Pem now. If one of them turns out to need his word, it is asked then, in plain terms.

1. Reuse the connection table for computed guesses, or a second table only the PC writes, read together through one
   view? (Leaning: a second table, so a rebuild never touches a fact. Decided in Q1 item 5's scope sheet.)
2. The scale behind the old « strength = 3 »: is 0–5 the scale the Constellation meant?
3. How many closenesses per node, and the threshold.
4. Which kinds get a vector, which only a node.
5. The full rebuild path when the embedding model changes.
6. Does a refused proposal ever come back (after a year, in another context)?

## Decisions — all made (01/12)

1. **Invoice reader S1** — Pem: « Yes, January », then « I don't need it right now … you choose in or out » → out of
   the firm part; it opens Q1, built whole.
2. **Rating 0–5 and the faster tap** — decided: Pem 01/12 « it has to be before the test » → step 4.
3. **Who builds after the test week** — Pem 01/12: « we shall see in due time, but we will have a runbook ready ». The
   runbook is written in the test week so that either answer works.

Nothing is left open for Pem in this plan.
