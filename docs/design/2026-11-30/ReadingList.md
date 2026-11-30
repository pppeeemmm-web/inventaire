# Reading list — other people's books, read / to read / to find

Status: **design agreed, build GO'd by Pem 30/11 (freeze exception: « You build it now »), in its own worktree.** Mockup: [`ReadingList.mockup.html`](./ReadingList.mockup.html) (Pem: « roughly okay »). SQL has its own OK. Before any code: a scope sheet (`npm run scope -- document journal_entry_link …`), reviewed first.

Pem, 2026-11-30: « a reading list with books, of course, or whatever support reading may take … read, to read, to find ». « All books go into the same record. » « We find books in our heads by author and title. » « The Laboratoire's book is a different story. If we are dealing with other people's books, I probably need some home to display it. The same with bookmarks. »

## 1. Which kind of thing, which home, what changes

- **Kind:** a source by someone else that Pem reads — a book above all, also an article, a PDF, a website, audio. It moves through stages: to find → to read → reading → read (or dropped).
- **Not this:** Pem's own technique book (Laboratoire, `TechniqueBook.md`) — that is his writing, a node system. Kept apart (Pem 30/11).
- **Where it is stored: the Vault (`document`), no new table.** A paper there is already a file, a link (`external_url`) or a physical copy (`local_location`, `source = 'local'`), with an author card (`contact_id`), an idea (`concept_id`), works (`oeuvre_ids`), a date and a folder. One book = one paper, entered once.
- **Where it is shown: its own screen, « Bibliothèque »** — other people's books and Pem's bookmarks (the 453 Chrome bookmarks are one Vault document today, `4423a9af…`). Why not the Vault screen: it mixes invoices, certificates and order papers by folder; a reading list is read by status, author and what it gave. Why not Idées: a book is not an idea; the ideas it plants link to it.
- **Why not `studio_task`:** « to find » is a stage of the book, not a task; a reminder to buy it can still be added in « À faire » and point to the book's Journal line.

## 2. What changes (data — SQL, its own OK)

1. `document.reading_status` — `a_trouver` · `a_lire` · `en_cours` · `lu` · `laisse`; null = not a reading. Plus `read_on` (date, with `c.` like every date). A book « à trouver » also says how it will be got (Pem 30/11: « buy or borrow … first hand or second hand »): `neuf` · `occasion` · `emprunt`, optional.
2. `journal_entry_link.document_id` — a Journal line can link to a paper (already designed in `IdeasDesign.md` §2b, same rules as the other link columns). Every note written or dictated about a book, on any day, then shows on the book, on its author's page and in its ideas.
3. The kind of support (livre, magazine, article, PDF, site, audio): `document.kind`, values to agree in the scope sheet.

Doors: create / change a reading through one server door (writes the paper and, from the Journal, the link — all or nothing). Read rule closed (team / admin), opened only on purpose.

## 3. The scenario — steps Pem can check

1. On today's page Pem writes « Read Mishima by Yourcenar » (desk or phone, typed or dictated).
2. On the line, « 📖 Livre »: a small form — title, `@` author, support, status (« à lire », « je l'ai » fills the place). It makes the paper in the Vault and links the line to it.
3. Later, in any line, `#Yourcenar` or `#Mishima` finds it: the shared `#` picker gets a third group, **« Livres »**, searched by **author and title** (Pem: that is how we find a book in our heads).
4. « Bibliothèque » (desk tab; phone list): books by status — À trouver · À lire · En cours · Lu — each with its author, support, where the copy is, and its moments, the ideas it started, the works it fed. Bookmarks in their own section.
5. « Lu » sets the date read; the line « Lu · Mishima » shows on that day's page (a read, like other changes).

## 4. First records (Pem 30/11)

- **Ian Stewart, *Infinity: A Very Short Introduction*** (Oxford UP, 2017, 160 p., ISBN 978-0198755234) — **à trouver**. Pem reads in the original language first; seen in Spain in Spanish (*El infinito. Una introducción*, Apple Books Mexico lists 2020; publisher not confirmed); no French edition found.
- **Marguerite Yourcenar, *Mishima ou la vision du vide*** (Gallimard, 1980) — **à lire**, Pem has it.
- ***Philosophie Magazine*, numéro spécial « Les idées de demain » 2026** — **à trouver**, `emprunt`: not yet lendable at the library; Pem: it comes out every 2 months, so lendable in about two months. A magazine issue: support `magazine`.
- ***Le Grand Livre des Pierres*** — **à lire**, in Pem's wishlist at the library. Author: Josy Marty-Dufaut (Éditions Ouest-France, new enlarged edition — read from Pem's photo, 30/11).
- Already on the Journal 30/11 in Pem's words (04:07 the reading-list request, 04:08 Stewart, 04:09 Mishima) and written for him at his request (#102 Philosophie Magazine, #103 Le Grand Livre des Pierres): those lines get linked to their books when the build lands.

## 4b. Import from the library (Pem 30/11)

Pem keeps a **wishlist on his library account** (« ma liste de souhaits dans la bibliothèque »). An import would read that list once and make one paper per book (« à lire » or « à emprunter »), authors as person cards. The library is the Alcazar, Marseille's municipal library (Pem 30/11). Its account saves the loan history and the wishlist as pages: Pem's two of 30/11 are read into [ReadingList.library](./ReadingList.library.md). Otherwise: a file export is the easy case; a page copy, or a screenshot read by the PC, otherwise. Claude never signs in to Pem's library account; Pem exports or copies the list. Its own step, after the Bibliothèque.

## 5. Open — for the scope sheet or Pem

1. Bookmarks: keep them as one document shown in Bibliothèque, or one paper per bookmark (453 — then search and `#` find them too)?
2. Other people's books the Laboratoire cites (Doerner, Mayer, Cennini…): also in Bibliothèque, with the Laboratoire's source cards pointing to them? (Pem's own book stays apart either way.)
3. Several authors on one book: `document.contact_id` holds one; the others through `@` on the book's lines, or a small link list?
   Decided (Pem 30/11, « overall, yes »): no table for authors and no new sign — an author is a person card with a sphere « Auteur » (one SQL row, its own OK), `@` names the person, `#` finds the book by author or title; business lists and pickers leave « Auteur » cards out where only business people matter. The book form makes the author's card in the same step.
4. Phone place of « Bibliothèque » (menu tile, or inside Idées).
5. Not in this build: looking up a book's details by machine (ISBN, publisher) — the `@name` PC lookup could do it later, its own GO.

## 6. Complete system (Pem 30/11: « I want the thing to be complete … it will eventually include the receipt as well » → « Yes, add all three »)

First case: *Spirituelles Odyssées*, bought from Éric Petr (card 965) at his show, Galerie Patrick Reygade (card 35),
March / April 2026, 38 €; the receipt is in Pem's bag, to be scanned (it gives the day).

1. **A Journal line that names a person shows on that person's card** (their history), on the book and on the day: one
   record, three places. This is the People item « journal entries that name the person in the timeline » (TODO Now),
   built here.
2. **A line links to papers** (`journal_entry_link.document_id`, §2.2): the book and the receipt scan alike. From the book,
   the card or the day, the receipt is one tap away.
3. **« Achat » as a kind of moment**, beside call / visit / meeting (`moment.kind` check gets `purchase` — SQL, its own OK),
   so a person's history says plainly what happened. Whether the purchase line is a `moment` or a Journal line shown as
   one is settled in the scope sheet (principle 9: one stream; no second record of the same event).

Open: is such a purchase a studio expense for the accounts or a personal one (asked 30/11, no answer yet).
