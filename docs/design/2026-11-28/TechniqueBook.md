# Laboratoire — a network of what I found (redraw, design for Pem)

Status: **design + mockup (`TechniqueBook.mockup.html`), answers in §7 (29/11); nothing built in the app; build step 1 (SQL) written and proven on a throwaway copy, then **applied on live 29/11** on Pem's « Apply lab network » (`supabase/sql/laboratoire_network.sql`); no screen uses it yet. Build step 2 (versions) written and proven on a throwaway copy 29/11 — then **applied on live 29/11** on Pem's « Apply lab versions » (`supabase/sql/laboratoire_versions.sql`).** Redrawn 2026-11-29 after three rounds
of questions with Pem (§2). Read: `Laboratoire.md`, `LabPanel.tsx`, `LabBook.tsx`, `readLabBook` (`lib/ideas/read.ts`),
`supabase/sql/laboratoire.sql`, the two research files, `BuildingPrinciples.md`, `ARCHITECTURE.md` (Idées, Journal
links). Not read: the live rows of the Laboratoire tree (STATE says two conjectures).

Pem, 2026-11-28: « mainly I am writing a book on technique » · « just patches » · then, after three rounds:
« **the whole book wouldn't be a written book. It would be a node system.** »

This is the case `BuildingPrinciples.md` §2 names (a request that does not fit a label or a view → redraw the map).
The redraw keeps every built piece and changes how they hold together: **a tree becomes a network.**

---

## 1. What exists — and why it read as patches

**Built (PR #14, `laboratoire.sql` live, only Pem writes, team reads):** in Idées, an idea « Laboratoire » with
children carrying a `lab_role` (champ · chapitre · but · conjecture · règle · recette · matière · terme) and a
`position`; a recipe card (ingredients, steps, version number, the grid of limits — 13 criteria × literature / trials,
✓ ~ ✗ ? + score); « Essai » = a Journal entry labelled `essai`, linked to the recipe; « 📖 Livre » = the tree printed
in order (`GET /api/ideas?book=`).

**Why it read as patches** (Pem: « all the elements are there », but recipes « buried », « locked into a tree », « the
consultation is different from what you write it with »):
1. **A tree, where the knowledge is a web.** Chalk sits in one place; but chalk is in the Velázquez medium, in a
   ground, in Rembrandt's highlights, in the transparency question. A tree forces one parent.
2. **The book was a print-out of cards**, not something written or consulted.
3. **Among ordinary ideas**: the Laboratoire sits between ideas « that are less important » — « strangely placed ».
4. **A recipe is overwritten on save** (`save_recipe` deletes and rewrites ingredients, steps and grid). Pem: « it
   doesn't overwrite, that's for sure ».
5. **The recipe card is not usable at the bench**: no hands-free mode, buried in a drawer.

**What is right and stays:** recipes with ingredients and steps, the grid (with more criteria), trials as Journal
moments linked to a recipe, only Pem writes, the Lexique terms, the capture through the phone input box.

---

## 2. What Pem said (three rounds, 2026-11-28/29)

**Purpose.** « Keeping a record of what I found and did » — « so that I'm not wasting time doing this thing again »; to
make a colour again and « know how it behaves, where I can get information from »; and **souvenirs** (« very
personal »). Readers someday: a working painter, a conservator, a collector, me in ten years. **Never finished.** No
date; a funding call one day, « why not ». Not a treatise: « a reference of what I did, what my inspirations are, what
I could invent recipe-wise or process-wise to achieve a goal ». Any medium, any technique.

**How the search goes.** Questions start the process — « a big black box of impressions, results, disappointments ».
Like alchemy: chalk → calcium carbonate → inert? in oil? in water? opacity? — and the next material. A goal drives it
(transparency: an oil colour with the chroma and transparency of glass paste — impossible, so a balance). The masters'
idiosyncrasies are questions (Rembrandt's thin, light-catching highlights: an egg-oil emulsion with chalk and Venice
turpentine? a « mayonnaise » rheology). Sources: Natural Pigments, Rublev, National Gallery findings, books; ideas
mainly, Pem knows where to find them; PDFs rarely. Old notes: handwritten, patchy, « mainly in my head ».

**The network.** « Chalk is only a node in the network. Another node would be the Velázquez medium, which contains
chalk. » A master's effect and a goal are nodes. The goal is the main way in. Opening a node: « everything linked to
it… and the relations to the other nodes ». Node kinds: add support, ground, tool, pigment supplier « and whatnot — you
suggest ». Link kinds: « why not » to the list. Map or lists: « as you see fit ».

**Recipes and trials.** Amounts: « whatever I knew at the time » — sometimes reconstructed (a glass-powder medium whose
recipe was on the tube, now smudged, rebuilt from memory). **The binder amount is the key variable**: too much oil →
yellowing, wrinkling (« alligator skin »), adhesion, drying time; on the pigment as the rule for the best oil colour,
and on a recipe to get another effect. A change never overwrites: versions, each with its feedback. A trial is
feedback linked to the recipe (no photos so far). Behaviours seen: darkens if not mixed (oxidises), keeps its gloss.
The grid is fine; add what was forgotten: **gloss retention, embu (sinking-in)**, and the rest.

**At the bench.** Desk for study questions; the phone when making paint or preparing a support (gessoed paper):
« **you cannot touch anything else while you're doing it. The screen must stay on** »; all the information « without
tapping too much »; text-to-speech — « explore solutions with the restrictions I brought up ».

**Home and who.** « Whatever goes into the laboratoire comes from ideas, mainly. » « It shouldn't be far off. » Not
private, but « only interesting to me, and I don't want anybody else to mingle with my findings… especially
non-practitioners ». Recipe display: Xavier de Langlais does it simply (« could be better »); look at food recipe
books. A work's « questions behind it »: in its note lines, maybe linked — not wanted now. Language: whichever comes.
Claude proposing nodes and links: « why not testing it? ». The existing nodes and recipe cards: **move them in**.

---

## 3. Survey (short — what was looked at)

| Looked at | What it gives here |
|---|---|
| Cennini, Pacheco, Doerner, Mayer (the treatises) | The record of a practice; recipes boxed in context; glossary and pigment catalogue as reference matter ([Noteaccess Cennini](https://noteaccess.com/Texts/Cennini/Contents.htm), [Pacheco 1649](https://ia600104.us.archive.org/30/items/artedelapinturas00pach/artedelapinturas00pach.pdf), [Doerner DDB](https://deutsche-digitale-bibliothek.de/item/HVTEOMYG4UERQIVMKGE72JNWBYNW7JFL), [Mayer](https://en.wikipedia.org/wiki/The_Artist%27s_Handbook_of_Materials_and_Techniques)) |
| Mayerne manuscript (BL Sloane 2052) | **The closest to Pem**: a working record, dated trials, failures crossed out, not a book ([Making and Knowing handout](https://artechne.wp.hum.uu.nl/wp-content/uploads/sites/256/2017/11/HANDOUT-Workshop-ART-KNOWLEDGE_Reconstructing-ROSETTA-recipes-MS-Sloane-2052.pdf)) |
| Making and Knowing, *Ms. Fr. 640* | Entries, essays from reconstructions and a glossary, all linked: knowledge as a web ([edition](https://ideasimagination.columbia.edu/news/making-and-knowing-project-launch-of-english-translation-of-bnf-ms-fr-640), [project](https://makingandknowing.org/about-the-project)) |
| Scrivener, Quarto (book drafting) | Kept for later: an export « as a book » if a funding call asks ([Scrivener](https://nationalcentreforwriting.org.uk/resources/structuring-your-novel-in-scrivener/), [Quarto](https://quarto.org/docs/books/book-structure.html)) |
| Recipe apps' « cook mode » | Screen kept on, step by step, read aloud, « next step » by voice ([StepChef](https://apps.apple.com/us/app/stepchef/id6757906313), [Allspice guided cooking](https://www.allspicelabs.com/docs-guided-cooking/), [WP cook mode](https://bootstrapped.ventures/cook-mode/)) |
| iPhone web app limits (Pem's SE 2020) | Screen Wake Lock works in home-screen web apps **since iOS 18.4** ([Safari 18.4 notes](https://developer.apple.com/documentation/safari-release-notes/safari-18_4-release-notes.md), [WebKit 254545](https://bugs.webkit.org/show_bug.cgi?id=254545)) · text-to-speech (`speechSynthesis`) built in · voice commands (`webkitSpeechRecognition`) exist since iOS 14.5 but continuous listening is reported unreliable ([caniuse](https://caniuse.com/web-speech), [Apple forum](https://developer.apple.com/forums/thread/775699)) · headphone « next » through the Media Session API (Safari 15+) needs audio playing ([web.dev](https://web.dev/articles/media-session), [iOS notes](https://dbushell.com/2023/03/20/ios-pwa-media-session-api/)) |

---

## 4. The redrawn map

| Thing | Kind | Home | Change |
|---|---|---|---|
| A node: material, mixture / medium, recipe, goal, master's effect, question, finding, support, ground, process, term | An idea with a Laboratoire kind | `concept` with `lab_role` (exists) | **Kinds renamed and added** (SQL, §5). « champ » and « chapitre » go: no tree |
| Where it is seen | A view | **« Laboratoire » — its own entry beside Idées** (same data, own screen); the Idées list hides Laboratoire nodes | A view, not a new store (« comes from ideas, mainly »): an idea becomes a node by giving it a kind |
| A relation between two nodes | A typed link | **New** `lab_link` (from node, to node, kind, note) | Why new: ideas link today only through a shared Journal moment or `parent_id`; there is no idea ↔ idea link |
| What a recipe contains | Ingredient lines | `recipe_ingredient` (exists) + **amount as known** (number + unit, ratio, or words: « a bit of », « reconstructed ») | A line can point to a material node, so « contains » is read from the recipe — written once (one source per number) |
| A recipe's versions | History | **New** `recipe_version` (snapshot of ingredients + steps + note « what changed ») | `save_recipe` stops overwriting: each save that changes a line makes vN+1; trials say which version |
| A trial, an observation, a museum visit | A moment | The Journal (exists): label `essai`, linked to the node(s) by `#` | Nothing new — the phone input box already writes it |
| Behaviours (adhesion… gloss, embu) | The grid | `lab_assessment` (exists) | **Criteria added** (§5) |
| The binder amount | A fact | On the pigment node (the rule, with source) and on a recipe line (the effect wanted) | A « facts » field on material nodes: oil absorption, refractive index, opacity, toxicity — each with its source (SQL, small) |
| Tools, equipment | Stock | `stock_items`, category Équipement (exists) | A recipe step points to it (exists) |
| A pigment supplier | A contact | `Contact` (exists) | A material node links to it (`lab_link` to a contact — or later) |
| Sources (Natural Pigments, Rublev, a book, Kremer's sheet) | Source nodes | A node of kind *source* (title, URL, author, page); a file in the Vault when there is one | |
| Claude's proposals | ✦ suggestions | The review flow: proposed nodes / links, Pem accepts or refuses; nothing written without it | A test first (§6, step 6) |
| A « book » | An export, later | — | « 📖 Livre » leaves; when a funding call asks, an export walks from a goal through its links |

**Who.** Only Pem writes (unchanged); the team can read (Pem: not private) but nobody else adds, links or comments.
Nothing leaves the Hub.

**Node kinds** (Pem: « you suggest »): Goal · Question (was conjecture) · Finding (was règle: « holds », with its
evidence) · Master's effect · Material (pigment, binder, filler, solvent, resin…) · Mixture / medium · Recipe ·
Process (grinding, gessoing, layering…) · Support · Ground · Source · Term. Tools → Stock; suppliers → Contacts;
trials and visits → the Journal.

**Link kinds:** contains · serves (a goal) · explains · seen in (a painting, a museum, a work) · comes from (a source) ·
variant of · replaces · reacts with · failed because · needs (a tool) · sold by (a supplier). Each link may carry a
short note (« ~10 % », « only in water »).

### Opening a node (desk)

Title, kind, the notes (whichever language comes); its **facts** (materials); its **recipe** if it has one; then
**everything linked, grouped by link kind** (« contains », « serves », « seen in »…), each item one click away; the
**trials and moments** from the Journal, newest first; a **small map** of its neighbours (one step out) beside it.
« + Link » picks a node with the same `#` picker as everywhere (principle 13). The whole-network map is the
constellation's job later, not now.

### Ways in

Search (one box: any node, any word) · **Goals** first (Pem: the main way in) · recent nodes · ✦ to review. No chapters.

---

## 5. The recipe at the bench — hands-free

Constraints from Pem: gloves or dirty hands, nothing else can be touched, the screen must stay on, all the
information without tapping much. Options, by how sure they are on an iPhone SE web app:

| # | What | Sure? |
|---|---|---|
| 1 | **Screen stays on** (Wake Lock) while « Faire » is open | Yes on iOS 18.4+ — check Pem's iOS version |
| 2 | **One page that fits**: amounts at the top in large type, current step huge, next step small below; no scrolling | Yes |
| 3 | **The whole screen is « next »**: a tap anywhere — a knuckle, the back of a gloved finger, a stylus — moves on; a long press goes back | Yes (thin nitrile usually works on the screen; thick gloves do not — to try) |
| 4 | **Read aloud**: each step spoken when it comes (built-in voice, French or English as the step is written); one tap at the start, with clean hands, starts the session | Yes |
| 5 | **Timed steps go on by themselves**: « repos 24 h » / « broyer 10 min » becomes a spoken countdown, then the next step | Yes |
| 6 | **Voice commands**: « suivant », « répète », « combien d'huile ? » | **To test** — Safari's speech recognition is reported unreliable when it listens continuously |
| 7 | **Earbuds**: a tap on the earbud = next step (media controls) | **To test** — needs the page to « play » audio for iOS to send the button |

A trial note at the bench stays what it is: the phone input box → today's page, labelled `essai`, linked to the
recipe and its version (« v2 darkens if not stirred »).

**The recipe page** (cookbook order, de Langlais simplified): what it is for (one line) · version and the last
trial's verdict · **ingredients with amounts as known**, the binder amount highlighted · steps, numbered, with time and
tool · warnings · « Faire » (the hands-free mode) · versions (v1, v2… each with « what changed » and its trials) ·
the grid · links.

---

## 6. Build steps (each its own GO; SQL on the throwaway copy first, live on Pem's OK)

1. **SQL 1 — the network**: `lab_role` values renamed / added (§4), « champ » / « chapitre » retired; `lab_link`
   (typed, both ends Laboratoire nodes or a contact, RLS: team reads, admin writes through one door); grid criteria
   added (gloss retention, embu, yellowing, wrinkling, darkening — to confirm); amount as known on ingredient lines;
   facts on material nodes.
2. **SQL 2 — versions**: `recipe_version` + `save_recipe` makes a version instead of overwriting.
3. **Move in**: the two conjectures and the recipe cards become nodes of the new kinds; their tree becomes links;
   the root « Laboratoire » and its chapters retire (Pem checks the list first).
4. **Screens**: « Laboratoire » entry (search, goals, recent, ✦), the node page (desk + phone), the recipe page;
   Idées hides Laboratoire nodes; « 📖 Livre » removed.
5. **« Faire »** on the phone: options 1–5 of §5; then a test of 6 and 7 on Pem's phone.
6. **✦ test**: Pem names 3 source pages and dictates 5 notes; Claude proposes nodes and links; Pem accepts or
   refuses; we count what was useful before building more.
7. Later, only if asked: the network map, an export « as a book » for a funding call.

---

## 7. Decided (Pem 2026-11-29)

1. Kinds and link kinds as in §4: « we build it this way, we'll see ».
2. Grid criteria added: gloss retention, embu, yellowing, wrinkling, darkening, cracking, blooming.
3. Material facts: **all of them** (oil absorption, refractive index, opacity, toxicity, drying…) — « that's the fun
   part ».
4. iPhone on iOS 27.0.1 → the screen can stay on (needs 18.4+).
5. Gloves: unknown → « tap anywhere » tried at the bench; read aloud is there either way.
6. Read aloud: whatever is convenient → the language the step is written in.
7. « Laboratoire » in the ☰ menu beside Idées.
8. Sources: **one node per article** (it carries its website).
9. « 📖 Livre » and the chapters retire (« so empty… right now, no »; chapters may come back later).
10. ✦ test: Pem asked what it means → explained in the session (open).

## 7b. Questions left (as first asked)

1. The kinds and link kinds in §4: anything wrong or missing?
2. New grid criteria: gloss retention, embu, yellowing, wrinkling, darkening — others (« cracking », « blooming »)?
3. Material facts: oil absorption, refractive index, opacity, toxicity, drying — which others matter to you?
4. Your iPhone's iOS version (Settings → General → About)? The screen staying on needs 18.4 or later.
5. The gloves you wear when making paint: thin nitrile, latex, or thick?
6. Read aloud: in the language the step is written in, or always one language?
7. « Laboratoire » as its own entry in the ☰ menu beside Idées — right place?
8. A source node for each website (Natural Pigments, Rublev), or one per article you used?
9. Dropped: « 📖 Livre » and the chapters (Fonds → Pigments → …). OK to retire them?
10. The ✦ test (step 6): which 3 pages would you give it?
