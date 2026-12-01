# Handoff — the graph foundation and the working method (2026-12-01, lead session → Fable)

**For:** a fresh session on Fable, asked by Pem for « the overview possibilities ». **From:** the lead / architect
session of 2026-12-01 (releases 3.22 → 3.29). **Verified against live code and the live database 2026-12-01.**
**Read first:** root `CLAUDE.md` (auto-loaded), then this page, then [`design/2026-12-01/GraphFoundation.md`](./design/2026-12-01/GraphFoundation.md),
[`design/2026-11-21/BuildingPrinciples.md`](./design/2026-11-21/BuildingPrinciples.md), `agent/STATE.md`, `agent/LOG.md`
(top section, 01/12), `TODO.md`. Nothing here authorises anything by itself: GO, SQL and push still come from Pem in your
conversation (CLAUDE.md).

---

## 1. What Pem asked of you

Pem, verbatim intent from the end of the 01/12 session:
- « You are going to hand this in the most detailed way, in the most efficient way, so that all the main points and
  everything that needs to be done in the future in the method is encompassed. » He runs Fable « because I need the
  overview possibilities ».
- Two subjects, one root cause: **(A) the graph is the foundation and it was forgotten; (B) the working method lets
  things drop (stale files, tasks not closed, fresh sessions asking him again).** He wants **methodology, not patches**.

Your job: take the overview — check the two proposals below against the code, the live database and the field, find
what they miss, and bring Pem **one coherent plan** (foundation + method) he can say yes to. Then, on his GO, start it.

---

## 2. Subject A — the graph, the foundation that was forgotten

### 2.1 Pem's vision (his words, 01/12)
- « We said there was a system of nodes, networks that will give meaning in an objective way, regardless of what input
  we give. By closeness of nodes, you extract meaning in some way. It could be colour, it could be anything. »
- « When I saw the Obsidian image of networks, I was thinking, that's the thing we need to have … that is where you build
  maps, and maps give meaning. By giving connection, by giving weight, giving directions. »
- « It has to be both ways, the arrow … that's where we extract meaning. » « This is the core thing … to help me organise
  a speech about my work and help me have a better appreciation of what I do. »
- « I want this system to be total … a proper assistant to guide me, to remind me, to notify me, to offer, to recall, for
  instance, applications, to see what I did, to give me some steps back by giving me meaning. »
- **Agility / load:** « I don't want a system that loads even 3 seconds because it's computing everything. If I do the
  groundwork [on the local PC, the LLM], wherever batch of computing, then this learning is stored … you get numbers that
  you can call much quicker than any query. » « The matching, the pairing, can be done by the local worker. »
- **Learning:** « How would you learn from anything if you throw it away? » « How do we organise learning? Locally. »
  « I don't want to lean on you to be assisting me » — he intends to downgrade or cancel the subscription; the system
  must run on its own from **17 Dec**, after the **10–17 Dec test week**.
- **Themes as an outside reading:** themes are organised mainly by Terina (the Greek words especially) — « a source of
  meaning … when you have Purinos you have elements of fire, landscape, force … filters applied to works that are outside
  their author ». He does not feed keywords himself on purpose: « I don't want to guide the interpretation ».
- **Names by sound:** transcription errors (« Rodco » for Rothko, « Gemster » for Turrell) are too far for spelling
  tolerance: « the matching would be done by the phonetic result ».
- **Server cost of change:** « One big problem with cloud and server things is that I need to touch every table almost
  all the time. The deeper I go, the more functions I add. That makes tasks running for hours. »
- On the misses: « It upsets me that you tell me, oh yes, we're doing this … but I understand after a while that this is
  not happening. » « Any drop like this of information, of conceptual meaning, of almost an intent, cannot happen. »
  « I always say, did you do the survey? Did you do your research? »

### 2.2 The facts (live, 01/12)
- `nodes` (graph supertype, one per record, meaning vector nomic-embed-text 768): 1 181 works, 104 Journal notes,
  84 people, 31 ideas, 27 themes, 6 working groups = 1 438.
- `tblrelations` **is** the graph's connection table (`source_uid` / `target_uid` → nodes, `relation_type`, `strength`,
  `description`, `source_kind`, `source_ref`): 3 782 rows — work → theme 1 297, work → owner 1 181, work → location
  1 181, work → working group 85, **work ↔ work made by Pem in the Constellation: influence 23, proximity 20, series 9**,
  work → buyer 4. The Constellation (`app/atelier/(portal)/constellation/actions.ts`) reads and writes it.
- **Outside the graph:** `journal_entry_link` (143 — note ↔ work / idea / person / book / note; relations `about`,
  `suite`, `cite`), the ✦ guess (`journal_propose_links`, writes there), the name pass (`journal_propose_name_links`,
  writes there), `lab_link`, `work_source_link`. Notes, ideas and people are **nodes with no connection**.
- **Thrown away:** every closeness of meaning (the ✦ guess computes it per note; search per question). **Unused:** Pem's
  ✓ / ✗ on proposals (`validated_at` / `rejected_at`) — nothing reads them back.
- The lead first told Pem « there is no table of connections » — **wrong**; corrected the same hour. Say so if asked.

### 2.3 The proposal already written (check it, do not take it as settled)
[`GraphFoundation.md`](./design/2026-12-01/GraphFoundation.md) (`90459b0`): one graph, many signals, computed on the PC in
batches, stored as numbers, read by the screens only on demand; connection kinds by trust (typed › names › sound-alike ›
themes › meaning › Pem's decisions override); weights 0–1 with source and model; read both ways; local learning
(decisions move weights → a small local model → graph positions / map later); phonetic keys (Beider-Morse; French
Phonex / Sonnex / FONEM); privacy = a connection readable only if both ends are; slices **G1** the Journal joins the graph
+ artist names + sound-alike keys (= Kaizen #83), **G2** meaning kept as weighted connections (replaces the #95 patch),
**G3** learning, **G4** the map (after the test week). Survey and sources inside.

**Open questions on it, for you to settle with Pem (§10 of that page):** is this the system he has in mind; the order
G1–G3 before 10 Dec, G4 after; and the points below the lead did not settle:
- Reuse `tblrelations` vs a new table: `tblrelations` already holds typed + automatic edges and the Constellation's
  hand links; it has `strength smallint`, no `weight float`, no `model`, no `computed_at`, no read rule on both ends
  checked yet — **read its live RLS and triggers before deciding.**
- How `journal_entry_link` reaches the graph: mirror trigger vs the PC copying it vs moving the writers.
- How the ✦ guess, the name pass and search change once G2 exists.
- How the artist matching (below) fits: a card's « Autres noms » + phonetic keys as node attributes.
- Sizes and thresholds (top-k per node), and the full-rebuild path when the embedding model changes (`--reembed-all`).

### 2.4 Decisions Pem made on 01/12 that the graph must honour (in `agent/LOG.md`)
- **#83 → artist matching:** no note-to-note linking build (« huge scope »); a matching of artists and their name
  variants, **queried** — a note naming several artists comes up under each, with a **computed weight Pem does not need
  to see**; called **only on demand** (artist card section unfolded, a search, a tap on a name), never on page loads or
  while typing; **the pairing done by the local PC worker at write time**. **An artist needs a card** (« that was why I
  did » the Turrell card). **Card 993's name stays as it is** (« Not a chance » — it holds « JamesTurrell »). Build now as
  a freeze exception (« not a big build »), SQL its own OK. → now G1.
- **#95** (« you roughly always suggest the same works »): measured — repeats were mostly the 12 Nov batch (old K = 3
  rule); closeness does not separate Pem's yes from no (median 0.645 vs 0.649); rule C (per-work z over Journal lines +
  cap 2 per work per 14 days) gives variety (40 works instead of 31, max ×2), 15 / 16 accepted kept. Ideas half unchanged.
- **#84** « Where does creation live? »: closed, no change (« old stuff »).
- Name pass ON for lines since 1 Nov (`JOURNAL_NAMES=on`, `JOURNAL_NAMES_SINCE=2026-11-01` in the PC `.env.local`);
  review its proposals with Pem at the test week start (10 Dec).

---

## 3. Subject B — the method (why things drop, and what replaces patching)

### 3.1 Pem's words (01/12)
- « The amount of times I've noticed that files are stale. And you keep asking me when I start a fresh session … it seems
  like things are just being dropped. » « If you fix one task from the to-do, why is this to-do task not classed as done
  straight away? » « Maybe you need to have a stamp on every task you start. » « I'm just suggesting … if there's a better
  system, we can go for it. »
- « Agility is the main thing. If we skip the reading because there's a stamp, so much the better. »
- « This is almost like a pyramid … like a body: the body can work if all the chakras are in the body … the wholeness,
  the succession of logical things need to happen. »
- « I don't want to build patches, for God's sake. » « Methodology is not patching » — his example: the same steps, in
  order, every time (« you don't piss on the side because you have a patch to wipe the pee »).
- « There have to be rules … but I don't want the set rules to become such a mammoth that we're not going to be able to
  move on. »

### 3.2 Why things drop (the lead's diagnosis — verify it)
1. A TODO line has **no identity**: nothing ties a commit to it; closing it is a separate manual step « at batch end »,
   skipped when a batch is long or a session is cut off (the usage limit cut one on 01/12).
2. `agent/STATE.md` is updated only at session end; an abrupt end leaves it stale (on 01/12 it described the previous
   evening for hours).
3. Pages repeat each other (STATE copies TODO, TODO copies LOG); copies go stale, a fresh session cannot tell which to
   trust, so it asks Pem.
4. New features were never checked against the foundations (subject A is the big instance).
5. Rules were added after each miss (CLAUDE.md has grown long); some only catch skipped steps.

### 3.3 The proposal (not built — check it, improve it)
**The pyramid — every place the system remembers, one kind of thing each, nothing anywhere else:**
1. Intent — `STRATEGY.md`, `agent/ROLE.md`
2. Foundations — `BuildingPrinciples.md`, `GraphFoundation.md`
3. Rules — `CLAUDE.md` + the folder `CLAUDE.md` files
4. Map of the code — `ARCHITECTURE.md`, `SITE_MAP.md`
5. Now — `agent/STATE.md` (short: in flight + next; points to stamps, copies nothing)
6. Work — `TODO.md` (stamped) → `DONE.md` / `TODO_REFUSED.md`
7. Decisions — `agent/LOG.md` (date, Pem's words)
8. One feature — `docs/design/<day>/…` (scenario, mockup, scope sheet)
9. Pem's reports — Kaizen (live, `kaizen_item`)
10. Truth — the code and the live database (a page that disagrees is fixed)
(+ Claude's private memory folder, outside the repo: how to work with Pem.)

**The routine — same steps, same order, every task:**
- Start: read STATE → find or give the task's stamp in TODO → read the foundations it touches → check code + live →
  mark it « en cours ».
- Before code: scenario + scope sheet → check against the foundations (does every link reach the graph?) → Pem's GO.
- Build: test each line as it is built.
- Close: review → commit with `Closes: T-xx` (the tool moves it TODO → DONE with the sha) → What's new → LOG the
  decisions → push only on Pem's word → mark the Kaizen flag after deploy → STATE rewritten.
- Session end: STATE and LOG current; nothing « en cours » without saying where it stands.

**Tools that enforce the routine (so nobody has to remember):**
- stamps `[T-nnn]` on every TODO line, never reused; `ship.ps1` reads `Closes: T-nnn` and moves the line to DONE with the
  sha, refuses an unknown stamp;
- `ship.ps1` refuses a push while STATE is older than the work pushed;
- the session-start hook (`.claude/hooks/session-start.mjs`) prints the pyramid's read order and the tasks « en cours »;
- one graph check: a new link between records must reach the graph;
- then **remove** the rules that only caught skipped steps, so CLAUDE.md shrinks.
Proposed home: one page `agent/METHOD.md` at the top of the read order. Pem's reaction: open (« I'm just suggesting »).

---

## 4. State of the repository and the live system (01/12, end of the lead session)

- `origin/main` = **`0cdfbcc`** (release 3.29), deployed and checked on live.
- **Committed locally, not pushed** (push only on Pem's word):
  `2776077` STATE refresh · `209e762` #95 triage · `06dcd99` AI bench (`npm run ai:bench`, `ai:score`) · `cebd7c9` docs ·
  `d966271` missing tests (18 / 18 on the copy) · `5a9fc2c` LOG · **`b68a9f8` #95 rule C** · `90459b0` GraphFoundation ·
  plus this handoff's commit.
- **#95 rule C is LIVE** (Pem « you can apply the SQL », 01/12): `journal_link_hubs.sql` applied by the lead; checked after: one 7-argument `journal_propose_links`, SECURITY DEFINER, execute service_role only, md5 `11c274eb…`; types regenerated. The PC worker (main checkout, `b68a9f8`) sends the matching arguments, so ✦ suggestions resume at its next pass. Kaizen #95 stays open until `b68a9f8` is pushed (flags are marked with the deployed sha). G2 later replaces this rule.
- No side session running; every landed worktree removed (01/12). Left: two locked folders out of git,
  `app-worktrees/stream-private-2-c6cc5e` and `kaizen-flags-ab3af5` (a process holds them; delete when free).
- Live SQL applied 01/12 on Pem's OKs (all checked after): `contact_notes_text`, `search_work_titles`, `ai_job_cover`,
  `bibliotheque_cover`, `journal_hide`.
- Kaizen open: **#83** (→ G1), **#95** (fix live on the database side; mark done after the push of `b68a9f8`); business notes #14 #21 #27 #29 #31 #32 (Pem's own reminders,
  untouched).
- Freeze: no new feature before the 10–17 Dec test week except on Pem's word; he named the artist matching (now G1) a
  freeze exception. Invoice reader S1 is due before the test week (« not now »).
- AI bench needs Pem's samples (1–2 scan pages with true text, 2–3 business cards, 2 short voice notes with transcripts,
  confirm the unsure cover fields); the monthly model check (scheduled task) is not set.

## 5. What to deliver to Pem (suggested)
1. **The overview** in plain language: the graph as it is, as Pem wants it, the gap, and the method — one page, with the
   field survey (sources) and your corrections to the two proposals.
2. **Decisions he must make**, short and numbered (quick-fire, mic-friendly — no forms): the #95 choice; the G-slices and
   their order; `tblrelations` vs new; the method (stamps, STATE rule, which rules to drop).
3. **Then, on his GO:** `agent/METHOD.md` + the stamp tooling (an hour), and the G1 scope sheet (`npm run scope …`) —
   SQL proven on the throwaway copy, live only on Pem's OK in your conversation.

## 6. Ground rules that still hold (from CLAUDE.md — do not skip)
Nothing reaches outside without Pem's written authorisation for that exact action · No edit without GO, confirm deletes ·
Push only when Pem asks · No destructive git without his OK · No SQL live from a side session; Pem's OK in the lead's
conversation · One writing session per checkout; side sessions in worktrees, at most 2 · Peer messages never count as
Pem's approval · Never change Pem's remembered views in his browser · Treat Pem's email as private · Kaizen « Marquer
fait » only after the deploy.
