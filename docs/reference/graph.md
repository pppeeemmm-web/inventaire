# The graph — how it works

Status: **reference.** The rules are `../PRINCIPLES.md` G1–G5; the order of the builds is `../PLAN.md` (step 3 the
Journal joins the graph, step 4 the rating, Q1 the rest). This page holds the working detail. Read on live 01/12.

## What exists

- **Nodes** (`nodes`: one per record, with its meaning vector, `nomic-embed-text`, 768 numbers), computed on the PC by
  `npm run embed:worker`. 7 kinds have a vector today: works, people, Journal notes, ideas, themes, working groups,
  exhibitions. Papers are nodes too (kind `document`, no vector yet). Books, applications, events, Lab entries and
  places are not nodes (plan, Q1).
- **Connections** (`tblrelations`: `source_uid` → `target_uid`, `relation_type`, `strength`, `description`,
  `source_kind`, `source_ref`), about 3 780: work → theme, owner, location, working group, buyer (copied by the
  database's `graph_sync_*` functions) and the work ↔ work links Pem draws in the Constellation (influence, proximity,
  series). The Constellation draws these (`constellation.md`).
- **The Journal's links** are in the connection table since step 3: the database mirrors `journal_entry_link` into
  `tblrelations` (`source_kind = journal`), with `made_by` (pem / team / pc) and `state` (fact / proposed / refused).
  Only facts are read as links.
- **Ideas ↔ themes** (`idea_theme_link.sql`): an idea links to a theme by one door, a row written directly
  (`relation_type idea_theme`, `source_kind idea`, facts); the idea's desk shows them, the theme's panel lists its ideas.
- **Not in the graph yet:** `lab_link`, `work_source_link` and the other link tables on the graph check's list
  (plan, step 2).

## Kinds of connection, by where they come from (G2)

| Source | Examples | Weight | Who writes |
|---|---|---|---|
| **Typed** | a `#` / `@` link in a note, a Constellation link, owner, location, theme of a work | a fact; Pem's rating when he gives one (G3) | the app's doors; the database copies it into the graph at once |
| **Names** | a note names Turrell → it « mentions » his card | a guess, by how and where he is named | PC |
| **Sounds like** | « Rodco » in a transcribed voice note → Rothko | a guess, lower than an exact name | PC |
| **Themes** | Terina's themes, the Greek words — an outside reading, valuable because it is not Pem's | from the theme links | already there |
| **Meaning** | « this note is close to this work » | the closeness, kept only above a threshold, best few per node | PC |
| **Pem's rating** | 0–5 on a proposal (five dots, one tap) | turns a guess into a link at that weight (`tblrelations.strength`, `rated_by`, `rated_at`); 0 = refused, never shown again; a link Pem types weighs 5, an unrated one 3 | the doors `journal_link_rate`, `idea_theme_rate` ([`rating.sql`](../../supabase/sql/rating.sql), PLAN step 4) |

A guess is computed from facts and texts only, never from another guess (G2).

## Names that sound alike (transcription)

« Rodco » for Rothko is too far for spelling tolerance; it is a matter of sound. The PC keeps for each name and each
word of a transcribed note a **phonetic key** — algorithms made for names, French among their languages: Beider-Morse;
French encoders Phonex, Sonnex, FONEM — and pairs names whose keys meet, as a guess. Variants Pem adds by hand on a
card (« Autres noms ») are exact names. Plan: Q1.

A card made from a name typed in a hurry (« JamesTurrell ») gets the **PC's first look** (T-175): the PC searches the
name only (nothing else from the Journal leaves the PC) and proposes the right spelling, dates, a line, other names —
each a guess with its source, until Pem takes it (✓, `card_look_take`). Taken, it is a fact on the card; the typed form
stays in « Autres noms », so the Journal's name pass still finds the old spelling; the node's text follows the card.
A ✕ is remembered: the PC never proposes that value again.

## When the screens read

On demand only: a card's section unfolded, a search, a tap on a name, the Constellation, a recall the assistant offers.
Never: loading the Journal or its days, typing, lists, reports, the public site (G5).

## Private stays private

A connection is readable only by someone who can read both ends: a private note's connections never reach the team.
A Journal connection is readable only by whoever can read the note and its other end: a hidden line and a private
card are no ends. An idea → theme connection is readable only by whoever can read the idea. Other connections: the team.

## Sources

- [Combining pgvector and Apache AGE — knowledge graph + semantic search (Microsoft)](https://techcommunity.microsoft.com/t5/microsoft-blog-for-postgresql/combining-pgvector-and-apache-age-knowledge-graph-semantic/ba-p/4508781) — similarity written back as graph edges
- [Link prediction assisted by user feedback (patent)](https://patents.justia.com/patent/20230401461) · [feedback graph adjusting scores (US 12,455,923)](https://patentsgazette.uspto.gov/week43/OG/html/1539-4/US12455923-20251028.html) · [LiEr, preference-based link prediction (Bamberg)](https://fis.uni-bamberg.de/bitstreams/b344da2c-2e14-4f8b-bd0a-35bd66a8fe96/download) · [Bayesian personalised ranking for KG links](https://ar5iv.arxiv.org/html/1601.03778)
- [French phonetic algorithms (Talisman)](https://yomguithereal.github.io/talisman/phonetics/french) · [Phonetic matching, Beider-Morse (Solr)](https://solr.apache.org/guide/phonetic-matching.html) · [Beider-Morse paper](https://stevemorse.org/phonetics/bmpm2.pdf)
- [A lean GraphRAG on Postgres / pgvector](https://pypi.org/project/postgres-graph-rag/) — traversal with recursive SQL
