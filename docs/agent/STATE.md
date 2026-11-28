# Agent state — read first, update last

Owner 2026-11-27: « the repository must remember everything to ensure continuity and pace ». Every session in Claude's
roles (`ROLE.md`) **reads this file first** and **updates it before ending** (what changed, what is next), and adds
the day's decisions to `LOG.md`. Nothing here overrides `CLAUDE.md`; the rule on reaching outside (`ROLE.md`, Hard
Rules) holds for every line below.

Last updated: 2026-11-28 evening (cloud session, Pem in Madrid).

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
- « Œuvres ajoutées » SQL (not applied; throwaway copy first) — `docs/design/2026-11-26/WorksAddedMoments.md`.
- Provenance box (parked on 5 rules; Maroselli #2410–#2412 wait here) — `docs/design/2026-11-27/ProvenanceInput.md`.
- « c. » everywhere + its tracking count · virtual moments view · `@name` → proposed card · (recorder pause / Voice Memos: built).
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

## Next actions (in order)
- **QR labels (29/11):** landed `a1e9e24`; SQL live (`place_code_shape`, `place_works`) on Pem's « Yes, apply both ». Next: Works in boxes (session build-works-in-boxes waits for the push), then « Ranger » / « Sortir » switched on.
- **Editions (Pem « Build now » 28/11), landed `20668ee`, committed locally, not pushed:** SQL live (`editions.sql`,
  `editions_guard_definer.sql`). Proven on the Docker copy in Chrome. **Pem to try after the push:** mark a real edition
  on a work card, add its first run, sell one copy. Left open in TODO: Exhibitions / Pipeline orders can't carry copies;
  certificate / paper of a copy and the block at 390 px not yet seen on live.
- **Œuvres + Suivi on the phone (Pem « Build with additions » 28/11), committed locally, not pushed** — side session:
  `InventoryPhone.tsx`, `PipelinePhone.tsx` (replaces `PipelineMobilePulse`). Checked in Pem's Chrome at 390 / 360 px;
  phone guard + pipeline specs pass. **Pem to try on the phone after the push:** long press → selection, Corbeille
  undo, a step tick and a statut change on a real dossier (not tapped in the check: they write). Open question for
  Pem: the mockup's « Technique » / « À compléter » chips (not built).
- **Desk batch 28/11 evening (Pem « GO 1–8 »), committed locally, not pushed:** pem-ai: launch by a real click + top bar no longer
  hangs (Pem must re-run `scripts/register-ai-agent.ps1` once: full wscript path — not proven that this alone fixes
  Chrome) · ⚑ paste / drop + Chrome tab picker · phone Journal: ☰ → Journal = stream, pinned header + « ✦ n » badge,
  links on the day page · session start lists open Kaizen « App ». **Waiting on Pem:** « apply works added »
  (`moment_work_added.sql`, proven on a throwaway Postgres 28/11, `moment_work_added.test.sql`) · design for unknown `@` names
  looked up by the PC · Laboratoire « book » to redraw with Pem (« it's just patches ») · push.
- **Shipped 28/11:** PR #14 merged (`1f1f055`, review tool desk + phone + floating ⚑, phone pattern on 7 tabs, « Dire » →
  PC, Laboratoire screens + book, Équipement photo, session start + guards in Node). Pem tried the phone side
  (« All good »); **desk not tried yet:** ⚑ window, Kaizen Approuver / Confirmer, recipe edit. Deploy not proven from the
  cloud (no access to the live host).
- **PR #15 merged at Pem's « merge pr »** (`75bccd8`): year pass (used: 25 dated, selection done), phone labels (cleaned live),
  week-1 report, tidy. Phone checks passed (offline Aujourd'hui, double back-tap → recorder); triple back-tap → ⚑ review sheet (`?review=1`, Pem sets the Shortcut).
- **Waiting on Pem:** delete the branches `claude/eloquent-johnson-zlbeqx` and `claude/github-repo-fixes-liz9zp` on GitHub (fully in main; the cloud cannot delete other branches) · « Emportée aujourd'hui » by default on a new sale? · R4 / R6 look at the desk (« Chronologie » kept) · `GO measuring pass`.
- **At the desk (Pem):** `npm run ai:agent` (Ollama « Dire »), `npm run test:e2e:field` (375 px guard: take Coffre,
  Contacts, Rapports, Fiscal out of PENDING), `npm run gen:types`.
- **Open, not built:** « c. » for every date (design + SQL) · QR labels (needs shelves / boxes in the tree + SQL) ·
  Laboratoire PDF, material, « Ce qui n'a pas marché » · year pass desk link.
- Doerner's own rye-flour recipe: not found online yet (his tempera chapter, 1934 English edition).
0. **SIRET: not in Pem's plan (28/11) — never remind him.** The 1 Dec routine now only checks new calls; the Pipeline reminder 15 Dec is still live data (deleting it waits for Pem's OK). DRAC AIC 2027 is out without it.
0b. **Pem (Therapeia, open since 27/11):** title ὄναρ / ὕπαρ or « Paxos, l'île rêvée » · Reel length (22 s planned) ·
   shoot the six shots of `video/2026-11-27_onar-upar.md` · (Pipeline dated + reminder 15/12 + contact #975: done 27/11) · verify Journal #57 · merge PR #9.
1. Claude: one selection for Therapeia + Paréidolie proposed 27/11 → [`selections/2027_therapeia-pareidolie.md`](./selections/2027_therapeia-pareidolie.md) (Pem chooses; years missing on 11 of 15). Gallery shortlist by 20 Dec.
2. Claude: Documents d'Artistes PACA requirements + dossier draft (the week-1 report is done: `reports/2026-11-28_system-overview.md`).
3. Claude: shortlist of galleries for Paréidolie 2027 + drawing selection (case file).
