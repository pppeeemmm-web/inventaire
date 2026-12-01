# Scope sheet — Step 3: the Journal joins the graph

Status: **draft, waiting for Pem's OK on the sheet.** Plan: `../../PLAN.md` step 3. Rules: `../../PRINCIPLES.md` G1–G5, 13.
Pem's case (Kaizen #83): a line makes him think of his notes on James Turrell and Rothko; today he cannot reach them.
Read on live 2026-12-01: 162 Journal links (Pem 39, PC 123: 27 ticked, 85 refused, 11 open), 0 private lines today,
3 800 connections all with no source, 7 node kinds, 182 papers not nodes.

## The four questions (METHOD §4)

1. **Which home?** A link between two things → the connection table `tblrelations` (map of homes). The Journal keeps
   its screen and its door (`journal_entry_link`); a database trigger copies each of its links into the graph in the
   same instant. A name variant of a person → the person's card (`Contact`, new field « Autres noms »).
2. **What does it add to the graph?** Nodes: papers (`document`, 182) become a node kind, no meaning vector yet.
   Connections: every Journal link, note → work / idea / person / paper / note, 162 today. Each says who made it
   (Pem, team, PC) and its state: **fact** (typed by Pem, or a proposal Pem ticked), **proposed** (a guess, waiting),
   **refused** (kept, never shown — G4). Guesses never count as facts (G2). The connections already there are facts.
3. **Who builds what?** Lead (Opus): the SQL file — mirror, backfill, read rule, write rule, document nodes, « Autres
   noms » column + save door + name pass + merge, the views — its test on the copy with three accounts, the security
   review. Sonnet (`builder`): the card section « Dans le Journal » read from the graph, the « Autres noms » field on
   the card editor, the Constellation and archive filters, `document` in the node list, the browser specs. Haiku
   (`scout`): the reader inventory (done). `flow-reviewer`: ticks this sheet.
4. **What does it retire?** The card section's direct read of the Journal link table (`journal-mentions.ts`), replaced
   by the graph read, same file. Nothing else: the Journal's 124 places stay on purpose (one door, one screen).
   The Journal link table leaves the graph check's debt list (`scripts/checks/graph-links.json`, method-tools branch)
   once that branch lands — a line for the lead, not this branch.

## The pieces

| | What | Who |
|---|---|---|
| a | Trigger on `journal_entry_link` (insert / update / delete) → one connection per link: `source_kind = 'journal'`, `source_ref` = link id, `relation_type` = `journal_about` / `journal_suite` / `journal_cite`, two new columns `made_by` (pem / team / pc) and `state` (fact / proposed / refused). Covers tick, refuse, merge (re-point), purge (delete). | lead |
| b | Backfill the 162 links, in the same file, idempotent. | lead |
| c | Read rule: a Journal connection is readable only by someone who can read the note **and** the other end (asked of their own read rules, as the reader). Other connections: unchanged (team). Write rules: nobody writes a `journal` row by hand — only the trigger. | lead |
| d | `document` node kind: check widened, register / unregister triggers, the 182 papers registered; the PC worker skips them (no text). `entity` view names them. | lead |
| e | `Contact.other_names` (text list) through `save_contact`; the name pass matches them; merge keeps them. Field « Autres noms » on the card editor, desk and phone. Card 993 untouched. | lead (SQL), Sonnet (field) |
| f | Card section « Dans le Journal »: read from the graph when unfolded, both directions, linked lines first, open proposals small and marked « proposé ». Same component on desk and phone. | Sonnet |
| g | Debt list line removed after the method tools land. | lead (at landing) |

## The tests (each run while building; SQL on the throwaway copy inside a transaction, then rolled back)

- **M1** Pem links a line to a person → one `journal` fact, `made_by = pem`. **M2** a team member links → `proposed`,
  `made_by = team`. **M3** the name pass proposes → `proposed`, `pc`. **M4** tick → `fact`. **M5** refuse → `refused`.
  **M6** merge two cards → the connection follows to the kept card, no duplicate. **M7** backfill twice → 162 rows, no
  duplicate. **M8** purge of a test line → its connections go.
- **P1** Pem, a team member, a visitor: a private line of the team member, linked to a work → the team member reads the
  connection; Pem does not (« Pem included »); the visitor reads nothing. **P2** a line linked to a private paper /
  hidden idea → readable only by who reads that paper / idea. **P3** visitor: no row at all.
- **R1** connections already there: same count, same rows seen by the team before and after. **R2** a team member cannot
  insert, change or delete a `journal` row; person links still save. **R3** `edge_fact` shows facts only.
- **D1** a new paper becomes a node; deleting it removes the node. **D2** entity rows keep `document`.
- **E1** « Autres noms » saves and reloads (desk, 375 px). **E2** a line naming « Turell » proposes the Turrell card
  when the card has that variant. **E3** a variant shared by two cards proposes neither. **E4** merge keeps variants.
- **F1** Turrell's card, section unfolded: linked lines and proposals, marked apart; nothing read before unfolding.
  **F2** a line → person link and a person → line link both show. **F3** desk and 375 px.
- **C1** Constellation: the map as before, plus the Journal facts (Q4); no proposal, no refusal. **X1** archive: no `journal` connection in `private/`.
- **Pem's case:** on the copy, a line naming Turrell and Rothko → both cards show it under « Dans le Journal ».

## Pem's answers (01/12)

- **Q1** Refused stays in the graph as « refused », never shown — Pem: « That's fine »; a mistaken refusal is redone by hand.
- **Q2** The card shows everything: linked lines, then open proposals marked « proposé » — Pem: « show everything ».
  Refused stays hidden (Q1).
- **Q3** Merge keeps both cards' « Autres noms » and the lost card's name — Pem: « You keep everything if it's relevant ».
- **Q4** Pem: « if the journal is the place where we build links, therefore the constellation needs to have them as
  well ». → The Constellation draws Journal **facts** (a note is a dot named by its first words, only for who may read
  it); proposals and refusals stay off the map (G2). Changes line C1 and the Constellation line below.
  Found after: the map draws **works only** today (`ConstellationCanvas.tsx:463` keeps work ↔ work links; themes,
  owners and groups are not drawn as dots). Notes on the map need a layout with more than one kind of dot — a design
  of its own. Asked of Pem: in this build, or as its own step right after.

## Live SQL

One file `supabase/sql/journal_graph.sql` (+ `.test.sql`), proven on the copy, then Pem's OK in the lead's
conversation; md5 guard on every function it replaces (`save_contact`, `journal_propose_name_links`, `merge_contacts`)
and on the three write rules and the read rule it replaces.

---

## Every place (generated by `npm run scope`, then filled)

## `journal_entry_link`

- [ ] live function `_concept_shown(p_concept uuid)` — reads / writes the Journal link table → **unchanged**: every write reaches the graph through the mirror trigger → test M1–M8
- [ ] live function `decide_web_job(p_id bigint, p_decision text, p_contact integer)` — reads / writes the Journal link table → **unchanged**: every write reaches the graph through the mirror trigger → test M1–M8
- [ ] live function `idea_list(p_stage text, p_limit integer, p_offset integer)` — reads / writes the Journal link table → **unchanged**: every write reaches the graph through the mirror trigger → test M1–M8
- [ ] live function `idea_plant(p_title text, p_body text, p_from_entry bigint, p_parent uuid)` — reads / writes the Journal link table → **unchanged**: every write reaches the graph through the mirror trigger → test M1–M8
- [ ] live function `inspiration_photo_set_text(p_photo uuid, p_text text, p_links jsonb)` — reads / writes the Journal link table → **unchanged**: every write reaches the graph through the mirror trigger → test M1–M8
- [ ] live function `journal_accept_proposed_link(p_entry bigint, p_contact integer, p_oeuvre integer, p_concept uuid)` — reads / writes the Journal link table → **unchanged**: every write reaches the graph through the mirror trigger → test M1–M8
- [ ] live function `journal_entry_link_guard()` — reads / writes the Journal link table → **unchanged**: every write reaches the graph through the mirror trigger → test M1–M8
- [ ] live function `journal_entry_link_private_guard()` — reads / writes the Journal link table → **unchanged**: every write reaches the graph through the mirror trigger → test M1–M8
- [ ] live function `journal_entry_link_submit()` — reads / writes the Journal link table → **unchanged**: every write reaches the graph through the mirror trigger → test M1–M8
- [ ] live function `journal_propose_links(p_limit integer, p_k integer, p_min double precision, p_margin double precision, p_z double precision, p_cap integer, p_cap_days integer)` — reads / writes the Journal link table → **unchanged**: every write reaches the graph through the mirror trigger → test M1–M8
- [ ] live function `journal_propose_name_links(p_limit integer, p_dry boolean, p_since date, p_also bigint[])` — matches a card by full name, institution, « Monsieur X » → **must**: also by each of the card's « Autres noms » (whole word, ≥ 4 letters, used by one card only; a private card never) → test E2, E3
- [ ] live function `journal_purge_tests(p_dry_run boolean)` — reads / writes the Journal link table → **unchanged**: every write reaches the graph through the mirror trigger → test M1–M8
- [ ] live function `journal_scale(p_before date, p_limit integer, p_grain text)` — reads / writes the Journal link table → **unchanged**: every write reaches the graph through the mirror trigger → test M1–M8
- [ ] live function `merge_contacts(p_keep integer, p_lose integer)` — moves the lost card's links → **unchanged** for links (the trigger re-points the connection) and **must**: keep both cards' « Autres noms », plus the lost card's name if it differs (Q3) → test M6, E4
- [ ] live function `note_trial_version(p_entry bigint, p_recipe uuid)` — reads / writes the Journal link table → **unchanged**: every write reaches the graph through the mirror trigger → test M1–M8
- [ ] live function `save_reading(p_id uuid, p jsonb, p_entry bigint)` — reads / writes the Journal link table → **unchanged**: every write reaches the graph through the mirror trigger → test M1–M8
- [ ] live read / write rule `journal_entry_link.journal_entry_link_team_insert` — reads / writes the Journal link table → **unchanged**: every write reaches the graph through the mirror trigger → test M1–M8
- [ ] live read / write rule `journal_entry_link.journal_entry_link_team_select` — reads / writes the Journal link table → **unchanged**: every write reaches the graph through the mirror trigger → test M1–M8
- [ ] live trigger `journal_entry_link.trg_journal_entry_link_guard` — reads / writes the Journal link table → **unchanged**: every write reaches the graph through the mirror trigger → test M1–M8
- [ ] live trigger `journal_entry_link.trg_journal_entry_link_private_guard` — reads / writes the Journal link table → **unchanged**: every write reaches the graph through the mirror trigger → test M1–M8
- [ ] live trigger `journal_entry_link.trg_journal_entry_link_submit` — reads / writes the Journal link table → **unchanged**: every write reaches the graph through the mirror trigger → test M1–M8
- [ ] live trigger `journal_entry_link.trg_journal_link_lab_guard` — reads / writes the Journal link table → **unchanged**: every write reaches the graph through the mirror trigger → test M1–M8

**SQL files (doors, triggers, rules)**
- [ ] `supabase/sql/ai_job_web.sql` (130, 182, 208, 239) — reads / writes the Journal link table → **unchanged**: every write reaches the graph through the mirror trigger → test M1–M8
- [ ] `supabase/sql/ai_job_web.test.sql` (4, 17, 22, 23, 24, 29, 120, 123, 126, 145) — reads / writes the Journal link table → **unchanged**: every write reaches the graph through the mirror trigger → test M1–M8
- [ ] `supabase/sql/ai_job_web_privacy.test.sql` (4, 19, 23) — reads / writes the Journal link table → **unchanged**: every write reaches the graph through the mirror trigger → test M1–M8
- [ ] `supabase/sql/bibliotheque.sql` (5, 55, 58, 59, 62, 63, 64, 65, 68, 101, 102, 107, 108, 109, 237) — reads / writes the Journal link table → **unchanged**: every write reaches the graph through the mirror trigger → test M1–M8
- [ ] `supabase/sql/bibliotheque.test.sql` (31, 59, 65, 66, 67, 91, 94, 97, 141, 153) — reads / writes the Journal link table → **unchanged**: every write reaches the graph through the mirror trigger → test M1–M8
- [ ] `supabase/sql/bibliotheque_cover.sql` (164) — reads / writes the Journal link table → **unchanged**: every write reaches the graph through the mirror trigger → test M1–M8
- [ ] `supabase/sql/ideas_tree.sql` (173, 201, 208) — reads / writes the Journal link table → **unchanged**: every write reaches the graph through the mirror trigger → test M1–M8
- [ ] `supabase/sql/journal_delete_53_54.sql` (3, 11, 13, 15, 26) — reads / writes the Journal link table → **unchanged**: every write reaches the graph through the mirror trigger → test M1–M8
- [ ] `supabase/sql/journal_entry.sql` (42, 52, 53, 56, 57, 58, 101, 121, 122, 123, 124, 127, 131, 150, 151, 155, 156, 161, 162, 167, 168, 169, 170) — reads / writes the Journal link table → **unchanged**: every write reaches the graph through the mirror trigger → test M1–M8
- [ ] `supabase/sql/journal_entry_nodes.sql` (8, 20, 21, 22, 23, 162, 175) — reads / writes the Journal link table → **unchanged**: every write reaches the graph through the mirror trigger → test M1–M8
- [ ] `supabase/sql/journal_link_hubs.sql` (9, 23, 70, 90, 105, 125) — reads / writes the Journal link table → **unchanged**: every write reaches the graph through the mirror trigger → test M1–M8
- [ ] `supabase/sql/journal_link_hubs.test.sql` (39, 57, 133, 136, 139, 145, 191, 218, 226, 232, 247, 252, 253) — reads / writes the Journal link table → **unchanged**: every write reaches the graph through the mirror trigger → test M1–M8
- [ ] `supabase/sql/journal_link_threshold.sql` (36, 54, 91, 97) — reads / writes the Journal link table → **unchanged**: every write reaches the graph through the mirror trigger → test M1–M8
- [ ] `supabase/sql/journal_name_links.sql` (5, 8, 230, 232, 234, 257, 259, 261, 300, 367, 371, 506, 508, 511, 513, 514) — reads / writes the Journal link table → **unchanged**: every write reaches the graph through the mirror trigger → test M1–M8
- [ ] `supabase/sql/journal_name_links.test.sql` (92, 105, 120, 134, 142, 144, 160, 163, 214, 215, 220, 223, 241) — reads / writes the Journal link table → **unchanged**: every write reaches the graph through the mirror trigger → test M1–M8
- [ ] `supabase/sql/journal_purge_keep_linked.sql` (37, 65, 96) — reads / writes the Journal link table → **unchanged**: every write reaches the graph through the mirror trigger → test M1–M8
- [ ] `supabase/sql/journal_purge_keep_linked.test.sql` (46, 61) — reads / writes the Journal link table → **unchanged**: every write reaches the graph through the mirror trigger → test M1–M8
- [ ] `supabase/sql/journal_scale.sql` (29) — reads / writes the Journal link table → **unchanged**: every write reaches the graph through the mirror trigger → test M1–M8
- [ ] `supabase/sql/journal_step_b.sql` (5, 74, 77, 78, 80, 81, 83, 85) — reads / writes the Journal link table → **unchanged**: every write reaches the graph through the mirror trigger → test M1–M8
- [ ] `supabase/sql/journal_step_b2.sql` (4, 20, 23, 24, 26, 27, 28, 29, 33, 59, 60, 63, 64, 75, 77, 78, 81, 228, 231, 234, 315, 320, 335) — reads / writes the Journal link table → **unchanged**: every write reaches the graph through the mirror trigger → test M1–M8
- [ ] `supabase/sql/journal_test_stamp.sql` (92, 93, 190, 223) — reads / writes the Journal link table → **unchanged**: every write reaches the graph through the mirror trigger → test M1–M8
- [ ] `supabase/sql/journal_test_stamp.test.sql` (48, 90) — reads / writes the Journal link table → **unchanged**: every write reaches the graph through the mirror trigger → test M1–M8
- [ ] `supabase/sql/laboratoire.sql` (192, 193) — reads / writes the Journal link table → **unchanged**: every write reaches the graph through the mirror trigger → test M1–M8
- [ ] `supabase/sql/laboratoire.test.sql` (4, 16, 59) — reads / writes the Journal link table → **unchanged**: every write reaches the graph through the mirror trigger → test M1–M8
- [ ] `supabase/sql/laboratoire_essai_label.sql` (3) — reads / writes the Journal link table → **unchanged**: every write reaches the graph through the mirror trigger → test M1–M8
- [ ] `supabase/sql/laboratoire_network.test.sql` (16) — reads / writes the Journal link table → **unchanged**: every write reaches the graph through the mirror trigger → test M1–M8
- [ ] `supabase/sql/laboratoire_versions.sql` (89) — reads / writes the Journal link table → **unchanged**: every write reaches the graph through the mirror trigger → test M1–M8
- [ ] `supabase/sql/laboratoire_versions.test.sql` (15, 34) — reads / writes the Journal link table → **unchanged**: every write reaches the graph through the mirror trigger → test M1–M8
- [ ] `supabase/sql/reminders_todo_v3.sql` (282, 308, 342) — reads / writes the Journal link table → **unchanged**: every write reaches the graph through the mirror trigger → test M1–M8
- [ ] `supabase/sql/stream_mark.sql` (447, 473, 511) — reads / writes the Journal link table → **unchanged**: every write reaches the graph through the mirror trigger → test M1–M8
- [ ] `supabase/sql/stream_private.sql` (355, 381, 418, 491) — reads / writes the Journal link table → **unchanged**: every write reaches the graph through the mirror trigger → test M1–M8
- [ ] `supabase/sql/stream_private.test.sql` (148) — reads / writes the Journal link table → **unchanged**: every write reaches the graph through the mirror trigger → test M1–M8
- [ ] `supabase/sql/stream_private_media.sql` (302, 313, 314, 315, 316) — reads / writes the Journal link table → **unchanged**: every write reaches the graph through the mirror trigger → test M1–M8
- [ ] `supabase/sql/stream_private_media.test.sql` (76, 161) — reads / writes the Journal link table → **unchanged**: every write reaches the graph through the mirror trigger → test M1–M8
- [ ] `supabase/sql/team_inputs.sql` (4, 16, 117, 118, 121, 133, 134, 135, 168) — reads / writes the Journal link table → **unchanged**: every write reaches the graph through the mirror trigger → test M1–M8
- [ ] `supabase/sql/team_inputs_ideas.sql` (30, 59) — reads / writes the Journal link table → **unchanged**: every write reaches the graph through the mirror trigger → test M1–M8

**PDFs, exports, reports**
- [ ] `scripts/archive-export.mjs` (141, 162, 250) — reads / writes the Journal link table → **unchanged**: every write reaches the graph through the mirror trigger → test M1–M8

**Server doors and reads (actions, routes, lib)**
- [ ] `app/atelier/(portal)/contacts/actions.ts` (138, 155) — reads / writes the Journal link table → **unchanged**: every write reaches the graph through the mirror trigger → test M1–M8
- [ ] `app/atelier/(portal)/journal/entry-actions.ts` (295, 418, 463, 464, 472, 533, 556, 856, 865, 870, 887) — reads / writes the Journal link table → **unchanged**: every write reaches the graph through the mirror trigger → test M1–M8
- [ ] `app/atelier/(portal)/journal/step-b-actions.ts` (79) — reads / writes the Journal link table → **unchanged**: every write reaches the graph through the mirror trigger → test M1–M8
- [ ] `app/atelier/(portal)/notes/actions.ts` (218, 604, 607) — reads / writes the Journal link table → **unchanged**: every write reaches the graph through the mirror trigger → test M1–M8
- [ ] `app/atelier/capture/inspiration-actions.ts` (268) — reads / writes the Journal link table → **unchanged**: every write reaches the graph through the mirror trigger → test M1–M8
- [ ] `app/atelier/reminders-actions.ts` (89) — reads / writes the Journal link table → **unchanged**: every write reaches the graph through the mirror trigger → test M1–M8
- [ ] `app/atelier/see-again/actions.ts` (70) — reads / writes the Journal link table → **unchanged**: every write reaches the graph through the mirror trigger → test M1–M8
- [ ] `app/atelier/works/actions.ts` (202) — reads / writes the Journal link table → **unchanged**: every write reaches the graph through the mirror trigger → test M1–M8
- [ ] `lib/ideas/link-check.ts` (13) — reads / writes the Journal link table → **unchanged**: every write reaches the graph through the mirror trigger → test M1–M8
- [ ] `lib/ideas/read.ts` (151, 230) — reads / writes the Journal link table → **unchanged**: every write reaches the graph through the mirror trigger → test M1–M8
- [ ] `lib/journal/day-read.ts` (285, 334, 446, 449) — reads / writes the Journal link table → **unchanged**: every write reaches the graph through the mirror trigger → test M1–M8
- [ ] `lib/journal/picked-links.ts` (120, 135) — reads / writes the Journal link table → **unchanged**: every write reaches the graph through the mirror trigger → test M1–M8
- [ ] `lib/journal/stream.ts` (243, 478, 509, 510) — reads / writes the Journal link table → **unchanged**: every write reaches the graph through the mirror trigger → test M1–M8
- [ ] `lib/journal/team-inputs.ts` (82, 83, 148, 151, 152) — reads / writes the Journal link table → **unchanged**: every write reaches the graph through the mirror trigger → test M1–M8
- [ ] `lib/library/read.ts` (197) — reads / writes the Journal link table → **unchanged**: every write reaches the graph through the mirror trigger → test M1–M8
- [ ] `lib/work-save-error.ts` (89) — reads / writes the Journal link table → **unchanged**: every write reaches the graph through the mirror trigger → test M1–M8

**Screens (desk)**
- [ ] `app/atelier/(portal)/contacts/journal-mentions.ts` (4, 30) — reads the link table, Pem's ticked links only, one direction → **must**: read the graph (both directions, facts + open proposals marked « proposé »), only when the section is unfolded (already so, `ContactJournalSection.tsx:24`) → test F1–F3

**Scripts, PC agent, cron**
- [ ] `scripts/ai-agent/stream.mjs` (252) — reads / writes the Journal link table → **unchanged**: every write reaches the graph through the mirror trigger → test M1–M8
- [ ] `scripts/embed-worker/measure-hubs.mjs` (67, 79) — reads / writes the Journal link table → **unchanged**: every write reaches the graph through the mirror trigger → test M1–M8
- [ ] `scripts/stress/ideas_tree_test.sql` (34) — reads / writes the Journal link table → **unchanged**: every write reaches the graph through the mirror trigger → test M1–M8
- [ ] `scripts/stress/phone-journal.mjs` (13) — reads / writes the Journal link table → **unchanged**: every write reaches the graph through the mirror trigger → test M1–M8

**Tests**
- [ ] `tests/idea-glimpse.spec.ts` (53, 54, 60) — reads / writes the Journal link table → **unchanged**: every write reaches the graph through the mirror trigger → test M1–M8
- [ ] `tests/ideas-by-typing.spec.ts` (49, 50, 125) — reads / writes the Journal link table → **unchanged**: every write reaches the graph through the mirror trigger → test M1–M8
- [ ] `tests/journal-name-leftover.spec.ts` (56) — reads / writes the Journal link table → **unchanged**: every write reaches the graph through the mirror trigger → test M1–M8
- [ ] `tests/journal-name-proposals.spec.ts` (48, 53, 84, 92, 101) — reads / writes the Journal link table → **unchanged**: every write reaches the graph through the mirror trigger → test M1–M8
- [ ] `tests/journal-reminder-and-tray-lines.spec.ts` (23) — reads / writes the Journal link table → **unchanged**: every write reaches the graph through the mirror trigger → test M1–M8
- [ ] `tests/journal-suite-chips.spec.ts` (30, 31, 32, 53, 60) — reads / writes the Journal link table → **unchanged**: every write reaches the graph through the mirror trigger → test M1–M8
- [ ] `tests/journal-voice-notes.spec.ts` (33) — reads / writes the Journal link table → **unchanged**: every write reaches the graph through the mirror trigger → test M1–M8
- [ ] `tests/kaizen-bug-batch.spec.ts` (23) — reads / writes the Journal link table → **unchanged**: every write reaches the graph through the mirror trigger → test M1–M8
- [ ] `tests/library-books.spec.ts` (41) — reads / writes the Journal link table → **unchanged**: every write reaches the graph through the mirror trigger → test M1–M8
- [ ] `tests/team-inputs.spec.ts` (238, 240, 250) — reads / writes the Journal link table → **unchanged**: every write reaches the graph through the mirror trigger → test M1–M8
- [ ] `tests/test-stamp.spec.ts` (141, 205) — reads / writes the Journal link table → **unchanged**: every write reaches the graph through the mirror trigger → test M1–M8
- [ ] `tests/voice-subject-picker.spec.ts` (57) — reads / writes the Journal link table → **unchanged**: every write reaches the graph through the mirror trigger → test M1–M8

## `tblrelations`

- [ ] live function `_merge_person_links(p_keep integer, p_lose integer)` — unchanged — moves person-to-person types only; Journal rows move by the trigger when `merge_contacts` re-points the link → test M6
- [ ] live function `graph_sync_oeuvre_contact_edges()` — unchanged — writes owner / location / buyer rows; new columns default to a fact → test R1
- [ ] live function `graph_sync_oeuvre_theme_edge()` — unchanged — same → test R1
- [ ] live function `graph_sync_working_group_work_edge()` — unchanged — same → test R1
- [ ] live function `graph_upsert_relation_edge(p_source_uid uuid, p_target_uid uuid, p_relation_type text, p_source_id integer)` — unchanged — used by the three above; not by the mirror (it needs its own key) → test R1
- [ ] live function `person_links(p_contact integer)` — unchanged — filters person types → test R1
- [ ] live function `replace_oeuvre_themes(p_oeuvre_id integer, p_theme_ids integer[])` — unchanged — through the theme trigger → test R1
- [ ] live function `replace_oeuvre_work_groups(p_oeuvre_id integer, p_group_ids text[])` — unchanged — same → test R1
- [ ] live function `save_person_link(p jsonb)` — unchanged — writes person types with `source_kind` said / visit…; the new write rule refuses only `journal` rows → test R2
- [ ] live view `edge_fact` — every connection with a uid on both ends → **must**: facts only and no Journal rows (`state = 'fact' and source_kind is distinct from 'journal'`): the report, the CSV export, the portfolio appendix and the graph backup CSV (read as the database owner, bypasses read rules) stay as today; rebuilt from its live text under an md5 guard (`2c9dc378…`) → test R3

**SQL files (doors, triggers, rules)**
- [ ] `supabase/sql/anon_read_lockdown.sql` (7, 13, 41, 42, 44) — unchanged — visitors have no grant on the table → test P3
- [ ] `supabase/sql/dead_columns_drop.sql` (4) — unchanged — old file, not re-run
- [ ] `supabase/sql/editions.sql` (13) — unchanged — comment only
- [ ] `supabase/sql/graph_foundation/04_tblrelations_node_fks.sql` (1, 3, 7, 8, 11, 19, 27, 29) — unchanged — old file; cascade on node delete is what removes a mirror row when its document node goes → test M8
- [ ] `supabase/sql/graph_foundation/04b_dedupe_tblrelations_uids.sql` (1, 4, 14) — unchanged — old one-off
- [ ] `supabase/sql/graph_foundation/05_relation_sync_triggers.sql` (1, 2, 6, 16, 25, 26, 59, 70, 114, 125, 163, 169, 176, 182, 189, 195) — unchanged — old file, the pattern the mirror follows
- [ ] `supabase/sql/graph_foundation/05b_backfill_synced_edges.sql` (5, 18, 24, 37, 43, 57, 63, 77, 83, 97) — unchanged — old one-off
- [ ] `supabase/sql/graph_foundation/05c_graph_sync_safe_insert.sql` (4, 9, 19, 28, 29, 51, 58, 93, 135, 170, 178, 186, 223, 268) — unchanged — old file; its `pg_trigger_depth` guard is NOT copied (links are written from inside other triggers and doors) → test M1
- [ ] `supabase/sql/graph_foundation/08_edge_fact_view.sql` (1, 25) — view text → **must**: replaced by the new SQL file (facts only) → test R3
- [ ] `supabase/sql/legacy/migration_v3_rls_fix.sql` (41, 42, 43) — unchanged — legacy file, not re-run
- [ ] `supabase/sql/people_spheres_dates_links.sql` (8, 157, 158, 159, 161, 164, 254, 261, 271, 303, 309, 335, 339, 341, 345) — unchanged — person links; `source_kind` check widened by one value (`journal`) → test R2
- [ ] `supabase/sql/rls_merge_permissive_policies.sql` (313) — unchanged — old file; the three write rules on the table are replaced by the new SQL file → test R2

**PDFs, exports, reports**
- [ ] `scripts/archive-export.mjs` (14, 147, 389) — copies every connection to `private/` with the service key → **must**: leave out `source_kind = journal` rows (they copy `journal_entry_link`, already filtered for others' private lines at :160) → test X1

**Server doors and reads (actions, routes, lib)**
- [ ] `app/atelier/(portal)/constellation/actions.ts` (77, 131, 150) — reads every connection to draw the map; insert / delete by id → **must**: read facts only (`state = fact`), Journal facts included (Q4); a note node is drawn with its label from `entity` (RLS: only for who may read it); writes unchanged, a `journal` row is refused by the write rule → test C1: the map as before plus Pem's Journal facts; a team member does not see a link to another member's private line
- [ ] `app/atelier/see-again/actions.ts` (5, 71) — unchanged — filters work-link types → test R1
- [ ] `app/atelier/works/actions.ts` (211) — unchanged — purge deletes by integer work ids; mirror rows have none, and a linked work cannot be purged (link holds it) → test R1
- [ ] `app/atelier/works/work-link-actions.ts` (5, 26) — unchanged — filters work-link types → test R1
- [ ] `lib/graph/node-ref.ts` (67) — **must**: `document` added to `GRAPH_NODE_TYPES` so the entity rows keep it (`lib/graph/entity-rows.ts:13` drops unknown kinds) → test D2
- [ ] `lib/work-links.ts` (2) — unchanged — type list

**Screens (desk)**
- [ ] `components/atelier/ConstellationCanvas.tsx` (4, 162) — unchanged — draws what the read returns → test C1
- [ ] `components/atelier/constellation/useConstellationPointer.ts` (123) — unchanged — same
- [ ] `components/atelier/work-drawer/WorkLinksSection.tsx` (4) — unchanged — work-link types only

## `source_kind`

- [ ] live check `tblrelations.tblrelations_source_kind_chk` — **must**: accept `journal` → test M1
- [ ] live column `tblrelations.source_kind` — **must**: `journal` on every mirror row; read rule keys on it → test M1, P1
- [ ] live function `person_links(p_contact integer)` — unchanged — filters person types → test R1
- [ ] live function `save_person_link(p jsonb)` — unchanged — writes person types with `source_kind` said / visit…; the new write rule refuses only `journal` rows → test R2

**SQL files (doors, triggers, rules)**
- [ ] `supabase/sql/people_spheres_dates_links.sql` (10, 158, 161, 162, 164, 196, 211, 225, 227, 254, 287, 302, 308) — unchanged — person links; `source_kind` check widened by one value (`journal`) → test R2

**Server doors and reads (actions, routes, lib)**
- [ ] `app/atelier/(portal)/contacts/people-actions.ts` (161, 203, 226) — unchanged — person links → test R2
- [ ] `app/atelier/fil/actions.ts` (495) — unchanged — person links (« said » moments) → test R2

## `source_ref`

- [ ] live column `lab_assessment.source_ref` — unchanged — other table, same word
- [ ] live column `lab_fact.source_ref` — unchanged — other table, same word
- [ ] live column `tblrelations.source_ref` — **must**: the Journal link id on a mirror row (digits only, one row per link: unique index) → test M1, M7
- [ ] live function `person_links(p_contact integer)` — unchanged — filters person types → test R1
- [ ] live function `save_person_link(p jsonb)` — unchanged — writes person types with `source_kind` said / visit…; the new write rule refuses only `journal` rows → test R2
- [ ] live function `save_recipe(p jsonb)` — unchanged — Lab, other table

**SQL files (doors, triggers, rules)**
- [ ] `supabase/sql/laboratoire.sql` (64, 85, 137, 139) — unchanged — Lab, other table
- [ ] `supabase/sql/laboratoire_network.sql` (165, 180, 181, 245, 247, 259, 260) — unchanged — Lab, other table
- [ ] `supabase/sql/laboratoire_versions.sql` (220, 222, 228, 229) — unchanged — Lab, other table
- [ ] `supabase/sql/people_spheres_dates_links.sql` (10, 159, 196, 212, 254, 288, 302, 308) — unchanged — person links; `source_kind` check widened by one value (`journal`) → test R2

**Server doors and reads (actions, routes, lib)**
- [ ] `app/atelier/(portal)/concepts/lab-actions.ts` (58, 123, 126) — unchanged — Lab, other table
- [ ] `app/atelier/(portal)/contacts/people-actions.ts` (162, 204, 227) — unchanged — person links → test R2
- [ ] `app/atelier/fil/actions.ts` (496) — unchanged — person links (« said » moments) → test R2
- [ ] `lib/ideas/read.ts` (324, 335, 388, 405) — unchanged — Lab, other table

## `nodes_node_type_check`


**SQL files (doors, triggers, rules)**
- [ ] `supabase/sql/graph_foundation/01_nodes_table.sql` (9) — **must**: the kind check gains `document` (new file replaces the constraint) → test D1
- [ ] `supabase/sql/journal_entry_nodes.sql` (14, 15) — unchanged — older version of the kind check; superseded by the new file

## `graph_register_node`

- [ ] live function `graph_register_node(p_type text, p_pk text)` — unchanged — called by the new document triggers and the mirror → test D1, M1
- [ ] live function `graph_trg_register_concept_node()` — unchanged — other kinds
- [ ] live function `graph_trg_register_contact_node()` — unchanged — other kinds
- [ ] live function `graph_trg_register_journal_entry_node()` — unchanged — other kinds
- [ ] live function `graph_trg_register_oeuvre_node()` — unchanged — other kinds
- [ ] live function `graph_trg_register_theme_node()` — unchanged — other kinds
- [ ] live function `graph_trg_register_working_group_node()` — unchanged — other kinds
- [ ] live function `graph_trg_sync_exhibition_node()` — unchanged — other kind

**SQL files (doors, triggers, rules)**
- [ ] `supabase/sql/graph_foundation/02_register_triggers.sql` (3, 65, 103, 141, 179, 217, 257, 267) — unchanged — old file; the document triggers follow it
- [ ] `supabase/sql/journal_entry_nodes.sql` (34, 199) — unchanged — old file

_157 places._

## Added by hand (names the generator was not given: `save_contact`, `entity`, `node_search_text`, the card section)

- [ ] live function `save_contact(p jsonb)` — writes the card's allowed fields → **must**: allow `other_names` (a list of names, trimmed, empty dropped), same conflict check as the other fields → test E1
- [ ] `app/atelier/(portal)/contacts/save-contact.ts` (25–51) — the field list of the door → **must**: carry `other_names` → test E1
- [ ] `components/atelier/ContactEditorPanel.tsx` (1574, Notes) — the card editor, desk and phone → **must**: a field « Autres noms » near the name, one name per chip / line, FR + EN copy → test E1 (desk + 375 px)
- [ ] `components/atelier/ContactJournalSection.tsx` (14–52) — folded, reads on unfold → **must**: same fold; shows linked lines, then proposals small and marked « proposé » (Q2) → test F1, F3
- [ ] `components/atelier/PersonPage.tsx` (512), `ContactEditorPanel.tsx` (1607) — show the section → unchanged → test F3
- [ ] live view `entity` — label per node kind → **must**: a paper's label (its name; RLS hides a private paper's) → test D2
- [ ] live function `node_search_text(uuid)` — text to embed per kind → unchanged: `document` falls to NULL, the PC marks the node « skipped » (no vector yet, PLAN) → test D1
- [ ] `scripts/embed-worker/index.mjs` (52–80) — embeds pending nodes → unchanged (see above) → test D1
- [ ] `lib/graph/entity-rows.ts` (13) — drops unknown kinds → unchanged once `document` is in the list → test D2
- [ ] `app/atelier/search/actions.ts` (121, service client) — semantic hits only come from nodes with a vector → unchanged: papers have none → test D2
- [ ] `app/api/export/csv/route.ts`, `app/atelier/(portal)/reports/edge-fact-actions.ts`, `scripts/backup-graph-csv.sh` — read `edge_fact` / `entity` → unchanged code; facts only through the view (R3); the backup (direct DB role) holds every fact, like the rest of the daily dump → test R3
- [ ] `docs/reference/graph.md`, `docs/ARCHITECTURE.md` (triggers / writers) — **must**: the mirror, the read rule, the two columns, `document` nodes → doc lines in the same commit

## Added after the sheet review (flow-reviewer, 01/12)

- [ ] mirror rule — **must**: `source_id` / `target_id` stay empty on every Journal row (the purge and the work-link reads use them) → test M1 asserts both null
- [ ] live index `tblrelations_uid_pair_type_uniq` (one row per pair and type) — **must**: rebuilt without Journal rows (two note → note links may exist; each keeps its own row), Journal rows unique on `source_ref` instead → test M9: two identical note → note links give two rows; deleting one leaves the other
- [ ] mirror values — live today: `proposed_by` pem / ai / team (check), `relation` about / suite / cite → `journal_<relation>`, maker pem → pem, team → team, ai → pc; state from ticked / refused dates → test M7 compares counts per (relation, maker, state) with the link table
- [ ] `lib/portfolio-graph-appendix.ts` (72–77, the portfolio PDF) — reads `edge_fact` by work id without checking the node kind → **must**: `source_node_type = 'oeuvre'` as well (belt; the view already leaves Journal rows out) → test R3
- [ ] `app/atelier/(portal)/journal/link-targets.ts` (58, the `#` / `@` picker) and `contacts/actions.ts` (438, 542, the duplicate check before a new card) — match Prénom / Nom / institution only → **must**: also « Autres noms » (case and accent blind) → test E5: typing a variant finds the card; a new card with a variant's name is flagged as a likely duplicate
- [ ] live function `node_search_text` (person branch) and trigger `graph_contact_embedding_dirty` (columns) — **must**: « Autres noms » in the person's text, and saving them marks the node to re-embed; md5 guard `c596c9cb…` → test E6
- [ ] paper nodes — **must**: registered as « skipped », not « pending », so the overview's waiting count (`embedding-status-actions.ts:54`) does not jump by 182 → test D1
- [ ] read function — **must**: (1) a person card that is private is an end only the admin reads (whatever the card rule says today, `Contact` lets the team read private cards — a known gap, not this build); (2) a hidden line is not an end (`hidden_at`); (3) both notes of a note → note link are checked → tests P4 (private card), P5 (hidden line: 3 links on live today), P6 (team line cites another member's private line)
- [ ] live view `entity` — **must**: rebuilt from its live text under an md5 guard (`863318fd…`), plus the paper branch → test D2, R1
- [ ] read cost — the rule runs a check only on Journal rows (CASE); Constellation and reports read the whole table → test R4: time of the full read as the team account on the copy, before / after. **Measured 01/12:** 4 237 rows, 16 ms → 55 ms with 200 Journal links (about 0.2 ms a link). Fine today (162); a follow-up line if links pass ~2 000
- [ ] follow-ups (TODO lines, not this build): `ai/actions.ts` 636 / 670 and `lib/library/read.ts` 94 match names without variants; `scripts/checks/live-checks.mjs` 92 and `scripts/stress/integrity.mjs` 70 check orphan nodes for works only — add papers; `nodes` stays readable by the team (a private paper's node shows that it exists, not its name)

## Final review (flow-reviewer, 01/12) — what changed after it

- **Deploy order (blocker 1):** the code reads `tblrelations.state` and `Contact.other_names`; pushed before
  `journal_graph.sql` is live, the Contacts tab, the Constellation and the card section break. Rule: SQL live first,
  then the push (hand-over note).
- **Private card in the duplicate check (blocker 2):** fixed — the variant read leaves private cards out for anyone
  but the admin (`contacts/actions.ts`).
- **M9 (twins):** built differently from the line above, on purpose: the pair index stays (`save_person_link`
  infers it by its exact predicate), so two identical note → note links share one connection; the delete branch gives
  it back to the twin left behind; a tick or a relation change on a twin never fails the save (unique clash →
  that twin keeps no row). Only note → note links can have twins; none on live.
- **C1:** the Constellation reads facts only; drawing Journal links is its own design step (Pem 01/12).
- **« Autres noms » field:** one input, names separated by commas (not chips); a name that holds a comma is split.
- **SQL:** the rules are checked after they are created (exactly four, the read rule asks the Journal's rule); a
  variant needs 4 letters or digits (spaces and dots not counted).
- **Not tested by a spec yet (follow-ups):** P2 for a hidden idea, R2 `save_person_link`, D2 private paper's label
  as the team, M8 through `journal_purge_tests`, E5 picker / duplicate check, F1–F3 as a spec, X1, C1. Walked by hand
  on the copy as Pem: F1, F3 (desk and 375 px), E1 (saved `{J Turell, Turel}` from the phone layout), Pem's case.
- `graph_journal_edge_readable` is callable by any signed-in user: the read rule needs it; it runs as the caller under
  their own read rules, so it tells nothing they could not read (exception to principle 4, written here).
