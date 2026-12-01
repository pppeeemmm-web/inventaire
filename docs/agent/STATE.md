# Agent state — read first, update last

Owner 2026-11-27: « the repository must remember everything to ensure continuity and pace ». Every session in Claude's
roles (`ROLE.md`) **reads this file first** and **updates it before ending** (what changed, what is next), and adds
the day's decisions to `LOG.md`. Nothing here overrides `CLAUDE.md`; the rule on reaching outside (`ROLE.md`, Hard
Rules) holds for every line below.

Last updated: 2026-12-01 late (method tools: « Next actions » moved to LOG, « now » printed by the session-start hook). Before that: 2026-12-01 late night (desk — releases 3.26 → 3.29 pushed and deployed `0cdfbcc`: Kaizen bug batch, ideas by typing, book covers read by the PC, # without accents, Journal hide all or nothing; missing tests and the AI bench building on Sonnet).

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
  Tintoretto's way? » (Kremer sheet filed, Thyssen visit 26/11). Designs: [`Laboratoire.md`](../archive/design/2026-11-28/Laboratoire.md),
  [`Equipment.md`](../archive/design/2026-11-28/Equipment.md); research copies in [`research/`](./research/).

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
- Provenance box (rules answered 29/11, built after « c. »; Maroselli #2410–#2412 wait here) — `docs/archive/design/2026-11-27/ProvenanceInput.md`.
- « c. » everywhere + its count, provenance box → `archive/design/2026-11-29/CircaAndProvenance.md` · virtual moments view · `@name` → proposed card.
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
  of work [`PriceSurvey.md`](../design/surveys/PriceSurvey.md) · reverse pricing
  [`ReversePricing.md`](../design/reverse-pricing/ReversePricing.md) · six surveys of 21/11 in
  [`design/surveys/`](../design/surveys/): museum standards, journal and capture, legacy archive, contacts and
  care, links and digests, Delacroix's Journal.
- **What Pem needs:** inputs interview [`InputsInterview.md`](../design/inputs/InputsInterview.md) · flow streams
  [`FlowStreams.notes.md`](../design/inputs/FlowStreams.notes.md) · strategy [`STRATEGY.md`](../STRATEGY.md).
- **Rules:** [`CLAUDE.md`](../../CLAUDE.md) · [`PRINCIPLES.md`](../PRINCIPLES.md) ·
  [`ROLE.md`](./ROLE.md).
- **System:** [`ARCHITECTURE.md`](../ARCHITECTURE.md) · [`SITE_MAP.md`](../../SITE_MAP.md) ·
  [`PLAN.md`](../PLAN.md) · [`METHOD.md`](../METHOD.md) · [`RUNBOOK.md`](../RUNBOOK.md) · how parts work [`reference/`](../reference/).
- **Business:** cases [`cases/`](./cases/) · leads [`leads/`](./leads/) · deadlines [`CALENDAR.md`](./CALENDAR.md) ·
  series [`SERIES.md`](./SERIES.md).
- **Open and closed work:** [`TODO.md`](../TODO.md) · [`DONE.md`](../DONE.md) · decisions [`LOG.md`](./LOG.md).

## Next actions

Not kept here any more (METHOD §2, 01/12): the session-start hook prints « now » from git, TODO « Now », the lines marked `▶`, open Kaizen and the PC's last pass. The lines that stood here moved, as they were, to [`LOG.md`](./LOG.md) « 2026-12-01 — moved from STATE « Next actions » ».
