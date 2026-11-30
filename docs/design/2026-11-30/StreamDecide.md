# Stream colours, step 2 — how to decide which is which (2026-11-30)

Status: **local draft**, design only. No code, no SQL written or run. Pem asked (30/11): start step 2 and design « how
to decide which is which »; **his answers of 30/11 are folded in** (given in the lead's chat, relayed). Step 1 is live
(colours by kind, three switches): [`StreamColours.md`](../2026-11-29/StreamColours.md). The places the build touches:
[`StreamColours2.scope.md`](./StreamColours2.scope.md). Read before: principles 1, 2, 8, 9, 13
([`BuildingPrinciples.md`](../2026-11-21/BuildingPrinciples.md)); the interview ([`InputsInterview.md`](../2026-11-29/InputsInterview.md)) §3, §6, §7.

**The change Pem made (30/11): the PC's guess is the colour.** « I'll trust your guesses, but I will be able to change
them. » No « à confirmer » step, no confirm count: the PC writes the colour itself, marked « guessed »; it shows like
any colour, with a small quiet sign that it was guessed, no prompt. Pem changes any colour by hand at any time and his
change wins — the PC never writes over it. The history of every colour is kept. This replaces StreamColours §2 steps
6–7 (« ✦ Opérations ? », « 4 à confirmer »).

**What waits for a colour today (live, read 30/11, tests and hidden lines left out):** 39 Journal lines (written
notes and voice notes with their line), 8 voice notes with no line, 2 scans — 49 items — plus the 2 research notes,
which the PC re-checks too (Pem: research notes « can be anything »). All of them get a guess, oldest first.

---

## 1. The three streams, in Pem's terms (Pem 30/11: « correct », « yes »)

| Stream | What it holds | Where this comes from |
|---|---|---|
| **Création** | Making the work and its thinking: a painting in progress, colour, gesture, light, technique and materials, a title, a series, an idea, a reflection (on art or on systems in general), what Pem sees in a museum, a book, a newsletter or the street **as food for the work**. | Pem 28/11 (relayed): « creative (the work, reflection, notes, connections, the book) » — [`FlowStreams.notes.md`](../2026-11-29/FlowStreams.notes.md) §1; step 1 table; Pem's corrections of 30/11 (§3). |
| **Affaires** | The work going out to people: people met or called, galleries and shows **for Pem's work**, sales, prices, collectors, calls for entries, transport, money coming in — and **another artist's auction or prices** (the market). | Pem 28/11: « business »; step 1: « a moment with a person → Affaires »; Pem 30/11: the market line. |
| **Opérations** | Running the studio and the system: the app, bugs and wishes for it (⚑), data, the phone, the AI desk, research documents used to improve the system, reminders to do a chore, supplies, studio admin. | Pem 28/11: « operations (the system itself) »; Pem 29/11 on the scanned FT article: « a research tool for improving the system » (FlowStreams §0); step 1: research note, ⚑ remark → Opérations. |

**One clash of words to know:** in the Kaizen menu, « Opérations & Stratégie » holds both « Système » and « Business »
(`lib/kaizen.ts`). In the streams, business is its own stream. Nothing changes in Kaizen; the PC follows this page.

**What a stream is not:** not a store, not a place an item moves to. An item stays on its day; a colour is a label on
it (principle 9). An item may carry one, two or three colours, **all drawn equal** (Pem 30/11). A lead (a gallery Pem
might approach) lives on that gallery's card, not in the stream; buying or borrowing a book lives on the book in the
reading list, not in the stream.

## 2. The rule the PC applies

**What it reads.** A written note: the latest correction's text (the original if none). A voice note: its subject +
transcript. A scan: the PC's own reading of it (first 3,000 characters) + the document's name. A research note: its
text. A line or a voice note with a photo: the text + « with a photo ». Nothing to read (a scan not read yet, an
empty transcript) → no guess yet: the item waits, plain edge, as today, and is guessed once its text exists.

**Step A — signals worked out by the program (no model):**

| Signal | Points to | Weight |
|---|---|---|
| a `#work` or `#idea` link on the item (a real link row) | Création | strong |
| `/hub`, « app », « bug », « écran », « data », « server », « sauvegarde », « Bureau IA », « remind me / rappelle-moi » | Opérations | strong |
| an `@gallery` / museum written **beside another artist's name** (« James Turrell @AlmineRech ») | Création — a show seen | strong |
| another artist's auction or prices (« subastas », « enchères », « auction », « vente » with an artist's name) | Affaires (second) — with Création main when the note is about the artist or the work seen | medium |
| an `@person` whose card is a collector, client, or a gallery / museum **for Pem's work** | Affaires | medium |
| words of selling and sending Pem's work: vente, prix, facture, devis, payé, acompte, collectionneur, acheteur, candidature, appel à projets, envoi, transport, assurance (d'une œuvre), contrat; sale, price, invoice, buyer | Affaires | medium |
| words of making and seeing: peinture, toile, couleur, geste, lumière, ombre, reflet, réfraction, pigment, huile, glacis, couche, cadre, titre, série, composition; painting, colour, layer; a photo on the item | Création | medium |
| words of supplies and admin: commande de matériel, fournisseur, stock, impôts, banque, URSSAF, assurance atelier | Opérations | medium |
| a scan filed in a Vault folder (letter, invoice, contract → Affaires; research, manual → Opérations) | that stream | medium — today both live scans have no folder |

**Step B — the local model** (on the PC, same as the other jobs, `gemma3:4b` unless `AI_STREAM_MODEL` says otherwise;
nothing leaves the PC) gets the text and the signals of step A as hints, and answers in a fixed format.

**When the program decides alone:** a strong signal and no other signal → that stream, without the model
(« sure » = 1). Examples: a note with `/hub` and nothing else → Opérations; a line linked to `#work` and nothing
else → Création.

**When two streams:** the PC gives a second stream only when **each** has a strong signal, or a strong and a
medium one (Torner's auction page: Création + Affaires). **At most two** from the PC; three only by hand.

**Lean Création, not « life »** (Pem's corrections, 30/11): a short line or a photo is not « life » by default — a
restaurant note was a snapshot of refraction, « Liquid » was Goya's paint pushed around like liquid. With a photo, or
about something seen, lean Création.

**When no colour (« ? »):** the PC writes no colour — the item keeps its plain edge, like a guess that found nothing —
only when nothing points anywhere:
- reading of personal taste with no work, no business and no system in it (the FT essay by a columnist: « nothing to
  do with the Hub », team members may like it);
- a garbled transcript;
- the model's answer fails the check below, or it says it is not sure (« sure » under 0.6).
No fourth stream (Pem 30/11).

**The prompt** (system message; the user message is the text, then `Hints: …` from step A):

```
You sort one note of an artist's studio journal into streams. The note may be French or English.
Streams:
- creation: making the work and its thinking — painting, colour, technique, materials, titles, series, ideas,
  reflections (on art or on systems in general), what the artist saw, read or photographed as food for the work,
  shows of other artists seen.
- business: the work going out to people — galleries and shows for the artist's own work, sales, prices,
  collectors, calls for entries, transport, money coming in; the art market (another artist's auction or prices).
- operations: running the studio and its software — the app, bugs, data, phone, reminders of chores, supplies,
  admin, research documents used to improve the system.
A short note about something seen is usually creation. Give one main stream; add a second only if the note clearly
belongs to both. If nothing fits — personal reading unrelated to the work, the art market or the studio, such as
news, politics or general essays — or you are unsure, give no stream. Answer JSON only:
{"streams": [..0 to 2 of "creation","business","operations", main first..], "sure": 0.0-1.0, "why": "<= 12 words"}
```

**The check before anything is saved** (in `stream.mjs`): the answer parses
as JSON; `streams` is a list of 0–2 distinct values from the three; `sure` is a number from 0 to 1; `why` is cut to 120
characters (it is shown in Bureau IA only; a long one never drops the guess). `sure` under 0.6 → no colour.
The 4B model sometimes packs the whole answer into one list — `["creation","sure",0.95,"…"]`, alone or as `streams`
(about 1 job in 6 failed on it, 30/11): it is read when there is no `sure` beside the list and every item is a stream
(any case), a field name, one number 0–1 (required) or one sentence (optional). An answer the check refuses is asked once more with a JSON schema as Ollama's `format`; refused again →
« ? », the job done with the reason kept (`unusable`). The job fails only when Ollama itself does (asked again on a
later pass, at most 3 times a day). The
program's strong signals win: if a `#work` / `#idea` link is there and the model leaves Création out, Création is put
first; an auction word with the model's colour but no Création → Création first, the market second (Pem on Torner). What is saved: the colour, marked « guessed », through the PC's own
door — which writes nothing if a hand colour is there (Pem's, or a team member's waiting one).

**When the PC looks.** Each pass of the PC agent (one-pass and `--watch`, after the voice and scan jobs, which make the
texts) looks for items with no colour of any kind and no guess yet, with a text to read, oldest first, **at most 20 per
pass**, and guesses each. An item is guessed once; again only if its job failed. A text corrected after its guess is
not re-guessed in this build (Pem changes the colour by hand if needed).

## 3. Real examples (live, 30/11) with Pem's corrections — the rule's test cases

The text is shortened; people who are not team are written with initials. « Expected » is what the PC must give;
`stream.mjs --try` runs every row and the build report shows the result.

| # | Item | Expected | Why |
|---|---|---|---|
| 1 | Voice 26 (14/11), 3 works linked: « recommencer à travailler d'après la couleur uniquement … libérer le geste » | Création | `#work` links, making words |
| 2 | Note 61 (28/11), work + idea: « Huile, indice de réfraction et saturation … » | Création | technique, links |
| 3 | Note 64 (25/11): first Tüchlein painting seen at the Prado (Bruegel) | Création | seen as food for the work; links |
| 4 | Voice 30 (18/11): « Check the data, how it is stored, and how it is sent to the server … » | Opérations | system words |
| 5 | Note 96 (30/11): « Remind me to check the app with the dev profile … /hub » | Opérations | `/hub`, « remind me » |
| 6 | Note 98 (30/11): « Add reading list … /hub » | Opérations | a wish for the app |
| 7 | Voice 72 (28/11): a list of possible titles (Impromptu, Capriccio, Liminal…) | Création | titles |
| 8 | Voice note without line (28/10) « Cadre coffre diorama »: a painting in a deep glazed box | Création | making |
| 9 | Voice 27 (18/11), work + idea: « tous les parfums des gens que je connais (P. F., Maman, M.-A., M.-J., M.) » | Création | links; the people are family, not business |
| 10 | Note 45 (23/11): « James Turrell @AlmineRech » | Création | Pem: a show seen in a newsletter; the gallery as a lead lives on its card |
| 11 | Note 47 (24/11): « Gustavo Torner Bayeu subastas 14-15/10/2026 Madrid » | Création, Affaires | Pem: an auction catalogue page, an artist he found interesting; the market second |
| 12 | Voice 28 (18/11): « the human as an endpoint among any other network nodes … » | Création | Pem: a reflection on systems in general |
| 13 | Note 99 (30/11), idea linked: « Get Ian Stewart book on infinity » | Création | Pem: the idea (infinity and limits); buying the book belongs to the reading list |
| 14 | Note 43 (18/11): « Restaurant vietnamien bd Libération » | Création | Pem: a creative snapshot (refraction, fish seen sideways) — needs its photo / « seen » lean |
| 15 | Note 58 (27/11): « Liquid » | Création | Pem: Goya's bullfight on board, paint pushed like liquid — a one-word line about something seen |
| 16 | Scan « Article ft 2026 2811 » (29/11) — Pem's own example | Opérations, Affaires, Création | Pem's choice by hand (three: only by hand); the PC, once it reads it, must not overwrite it |
| 17 | Scan « Jg ft 28112026 » (29/11): an FT columnist's essay | no colour | Pem: personal taste, nothing to do with the Hub |

**Tried 30/11 (part 2, `stream.mjs --try-cases`, gemma3:4b): 15 of 16 as expected** (#16 has no text yet). 11 settled
by the program alone; #8, #11, #12, #14, #15 by the model. **Miss: #17** (the FT essay) comes out Création, sure 0.95,
even with the « news, politics or general essays » line in the prompt — Pem's « no colour » by hand is the answer.
The model is also confident on junk (« t1 » on the copy → Création): a short line gets a colour unless nothing points
anywhere, as Pem asked.

**Known limit:** #14 and #15 are hard for a model from the words alone (« Restaurant vietnamien », « Liquid »). The
« lean Création » rule and a photo on the item help; if the PC still gets them wrong, Pem's hand change is the answer,
and the miss is noted in the build report — never a reason to tune the prompt on one example only.

## 4. What the build holds (short; the scope sheet has every place)

- **The colours: one new table, `stream_mark`** (`supabase/sql/stream_mark.sql`, own OK). Why no existing home fits
  (principle 8): the Journal's labels (`journal_entry_label`) hang on a Journal line only, but 8 voice notes have no
  line, and scans and research notes are Vault documents with no line; and a label has no « guessed » or « waits for
  Pem » state. One row = one item — a Journal line, a voice note **or** a document (exactly one of the three, a real
  reference) — its streams, and how it was set: **guessed** (the PC), **set** (Pem by hand, or Pem accepting a team
  member's change; may be « no colour » so the PC does not guess again), **waiting** (a team member's change, for
  Pem). One live colour per item; a changed colour keeps the old one as history (removed, never deleted). A voice note
  or a document deleted by the team takes its colours with it. **Read rule closed:** team and admin read the colours
  of items they can already read; a waiting change is read by its author and Pem only; visitors never.
- **The PC's run lives where every PC run lives:** `ai_job`, new kind `stream`, result `{ streams, sure, why, model,
  signals }` — the record of what was guessed and why. The colour itself is the `stream_mark` row it wrote.
- **Doors** (server, all or nothing, the truth on refusal):
  - `set_stream_mark(item, streams)` — Pem: the colour is set (wins over a guess; empty = « no colour »). A team member:
    their change waits for Pem.
  - `decide_stream_mark(mark, accept | refuse)` — Pem's answer to a team member's change, in « À décider » with their
    links.
  - `guess_stream_mark(item, streams, job)` — the PC only (service role): writes a guessed colour, refuses if any hand
    colour (set or waiting) is there or a guess already is.
- **Screens, phone and desk, same doors:** a guessed colour looks like any colour with a quiet sign (mockup); tap /
  long press on the phone, click on the edge on the desk, opens the three colours (Pem 30/11: yes). Scans and research
  notes get one edge each.
- **Bureau IA (the AI desk) shows the guesses** where it already lists the PC's results: what was guessed, on which
  item, why, and a « Changer » that opens the same three colours. The AI desk tidy-up is the lead's separate work.
- **Kaizen #44 in this build** (Pem « whatever's efficient »): on the Journal stream, a sticky bar at the top holding
  today's date, the Test switch, the three stream switches and the add button, plus a quick button back to the top.
- **What stays as is:** colours by kind until a guess or a hand colour exists (then the mark wins); the Month and
  Year views; moments, ⚑ remarks, work changes, studio sessions, idea sessions and « ✓ Fait » keep their colour by
  kind (a TODO line: by hand later).

## 5. Questions left for Pem — answered 30/11 on the mockup ([`StreamColours2.mockup.html`](./StreamColours2.mockup.html))

Pem 30/11: « A, B, Opér. — go ». So: (1) a guess shows with the **hollow top end** of its edge (A); (2) on the desk
the bar has a **« + » that opens** today's writing box (B); (3) on the phone the second row says **« Opér. »** so
« ↑ » always fits. The questions as they were asked:

1. **The quiet sign of a guess**: the mockup will show two (a hollow top end on the edge, or a small « ~ » beside the
   time) — pick one when you see it.
2. **Kaizen #44, desk**: does « the add button » mean today's writing box (text + Test + « Ajouter ») moving into the
   sticky bar, or a « + » that opens it? Mockup first.
3. **Kaizen #44, phone**: the phone's header is already pinned (☰, ✦, À décider, Jours). Add the three switches and a
   « ↑ » under it, and leave « add » to the capture box you already have — fine?
