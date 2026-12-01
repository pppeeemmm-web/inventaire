> **Replaced by [`docs/PRINCIPLES.md`](../../PRINCIPLES.md) (01/12).** Kept until the docs cleanup merges what is left of it and moves it to `archive/`.

# The graph, from the ground up — foundation (2026-12-01)

Status: **foundation, agreed in principle by Pem 2026-12-01; slices below not built.** Every later piece that links,
suggests, recalls or explains is checked against this page. Read it before any plan that touches links.

## 0. Why this page

Pem, 01/12: « the graph concept was the basis, but it was so much the basis that it was forgotten » — « like a marshland:
you appreciate the landscape but you don't understand that the living organisms are influenced by what is below your
feet ». The aim of the system: « a proper assistant to guide me, to remind me, to notify me, to offer, to recall … to give
me some steps back by giving me meaning » — maps built from connections, weights and directions, the way Pem looks at
things, computed in batches so that nothing loads while he waits.

What went wrong: the graph (`nodes` + `tblrelations`) was built in the spring around the works. The Journal, ideas,
notes and people were built in November with their own link table (`journal_entry_link`) and never wired in. Closeness
of meaning is computed and thrown away. Pem's yes / no are stored and never read back. Each part was described truthfully;
the whole was not. That is the drop this page exists to stop.

## 1. What exists (read on live 2026-12-01)

- **Nodes** (`nodes`: one per record, with its meaning vector, nomic-embed-text 768): 1 181 works, 104 Journal notes, 84
  people, 31 ideas, 27 themes, 6 working groups — 1 438.
- **Connections** (`tblrelations`: `source_uid` → `target_uid`, `relation_type`, `strength`, `description`,
  `source_kind`, `source_ref`): 3 782 — work → theme 1 297, work → owner 1 181, work → location 1 181, work → working
  group 85, **work ↔ work made by Pem in the Constellation: influence 23, proximity 20, series 9**, work → buyer 4.
  The Constellation draws these.
- **Outside the graph:** `journal_entry_link` (143: note ↔ work / idea / person / book / note), the ✦ guess (writes
  there), the name pass (writes there), `lab_link`, `work_source_link`. Notes, ideas and people are nodes **with no
  connection**.
- **Thrown away:** every closeness of meaning (the ✦ guess per note, search per question). **Unused:** Pem's yes / no
  on proposals (`validated_at` / `rejected_at`).

## 2. The principle

**One graph. Many signals. Computed on the PC, stored as numbers, read by the screens.**

1. Every record is a node (already true).
2. Every connection between two records — typed by Pem, by the team, derived by the PC — is a row in the graph, with
   where it comes from and its weight. A link that does not reach the graph does not exist for meaning.
3. The PC (the studio machine, its local models) does all the heavy work in batches: vectors, closeness, names, weights,
   learning. Nothing heavy runs on the server, nothing is computed on a click.
4. The screens read ready rows by index — milliseconds whatever the size. The price is freshness: a new note is
   connected at the PC's next pass (shown « en attente », never wrong).
5. Connections are read both ways. Direction is kept only where it means something (A influenced B, the order of a series).

## 3. Connections — kinds, weight, source

Each connection: `from` node, `to` node, `kind`, `weight` (0–1), `source` (who or what said so), `computed_at`,
`model` (for derived ones). Kinds, from most to least trusted:

| Source | Examples | Weight | Who writes |
|---|---|---|---|
| **Typed** | `#2410` or `@Paule` in a note, Constellation links, owner, location, theme of a work | 1 (fact) | the app's doors (copied into the graph by the PC or a trigger) |
| **Names** | a note names Turrell → « mentions » his card | by how and where he is named | PC |
| **Sounds like** | « Rodco » in a transcribed voice note → Rothko | lower than an exact name | PC (phonetic keys, §5) |
| **Themes** | Terina's themes, the Greek words — an outside reading, valuable because it is not Pem's | from the theme links | already there |
| **Meaning** | « this note is close to this work » | the closeness, kept only above a threshold, top few per node | PC |
| **Pem's decisions** | ✓ on a proposal → stronger; ✗ → buried (kept, never shown) | overrides | the app's doors |

Size: never « everything with everything » — the best few per node, above a threshold.

## 4. Learning (locally, without Claude)

Learning = the PC adjusts weights from what Pem decides, and nothing is thrown away.
1. **Now:** every ✓ / ✗ moves the weight of that connection and of its kind (if Pem refuses many « meaning » proposals
   for one work, that work's meaning links weaken).
2. **Next:** a small model on the PC learns from all decisions which signals predict a ✓ (name + theme + closeness +
   Constellation neighbours…) and scores every candidate connection the same way — retrained in the PC's batch, no
   cloud, no Claude (field: link prediction tuned by user accept / reject feedback; sources).
3. **Later:** a map — each node gets a position computed from the whole network (graph embedding, e.g. node2vec, run on
   the PC, stored as numbers): the Constellation becomes a map of meaning, not only of hand-drawn links.

## 5. Names that sound alike (transcription)

« Rodco » for Rothko is too far for spelling tolerance; it is a matter of sound. The PC keeps for each name and each
word of a transcribed note a **phonetic key** (algorithms made for names, French among their languages: Beider-Morse;
French encoders Phonex, Sonnex, FONEM) and pairs names whose keys meet, at a lower weight than an exact name. Pem's ✓
confirms, his ✗ buries. Variants Pem adds by hand on a card (« Autres noms ») are exact names.

## 6. When the screens read (and when they never do)

Read on demand only: an artist's or a work's card section unfolded, a search, a tap on a name, the Constellation, a
« recall » the assistant offers. Never: loading the Journal or its days, typing, lists, reports, the public site.

## 7. Private stays private

A connection is readable only by someone who can read **both** ends (a private note's connections never reach the team).
Written into the graph's read rules from the first slice; the one point to get exactly right.

## 8. Slices (each its own scope sheet; ETA before the 10 Dec test week where possible)

- **G1 — the Journal joins the graph** (~1–2 days): the PC copies `journal_entry_link` into the graph; artist names,
  « Autres noms » and phonetic keys → « mentions »; the artist card reads « Dans le Journal » from the graph (this is #83).
  SQL its own OK.
- **G2 — meaning is kept** (~1–2 days): the PC stores the top closenesses as « close to » connections; the ✦ guess
  reads them instead of computing per note (replaces the #95 patch).
- **G3 — learning** (~2 days): decisions move weights; the small local model.
- **G4 — the map** (after the test week): graph positions, the Constellation drawn from them.

## 9. Rules — few

One rule, enforced by a check, replaces several: **a new link between records must reach the graph.** Other rules that
only patched this gap are reviewed and dropped when G1 lands, so the rulebook shrinks.

## 10. For Pem

1. Is « one graph, many signals, computed on the PC, read on demand » the system you have in mind?
2. G1 → G3 before the test week, G4 after: is that the right order?
3. The #95 patch (works suggestions): apply its SQL now so suggestions resume until G2, or set the PC back?

## Sources

- [Combining pgvector and Apache AGE — knowledge graph + semantic search (Microsoft)](https://techcommunity.microsoft.com/t5/microsoft-blog-for-postgresql/combining-pgvector-and-apache-age-knowledge-graph-semantic/ba-p/4508781) — similarity written back as graph edges
- [Link prediction assisted by user feedback (patent)](https://patents.justia.com/patent/20230401461) · [feedback graph adjusting scores (US 12,455,923)](https://patentsgazette.uspto.gov/week43/OG/html/1539-4/US12455923-20251028.html) · [LiEr, preference-based link prediction (Bamberg)](https://fis.uni-bamberg.de/bitstreams/b344da2c-2e14-4f8b-bd0a-35bd66a8fe96/download) · [Bayesian personalised ranking for KG links](https://ar5iv.arxiv.org/html/1601.03778)
- [French phonetic algorithms (Talisman)](https://yomguithereal.github.io/talisman/phonetics/french) · [Phonetic matching, Beider-Morse (Solr)](https://solr.apache.org/guide/phonetic-matching.html) · [Beider-Morse paper](https://stevemorse.org/phonetics/bmpm2.pdf)
- [A lean GraphRAG on Postgres / pgvector](https://pypi.org/project/postgres-graph-rag/) — traversal with recursive SQL
