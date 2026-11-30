# Delacroix's Journal as Hannoosh rebuilt it — reading note

Status: reading note by Claude, 2026-11-30, from Pem's copy of the article. Answers the three open questions of
[`Survey_DelacroixJournal.md`](../../design/2026-11-21/Survey_DelacroixJournal.md) §3. Nothing to build from it
without Pem's word.

**The article, full text in the Vault:** [Hannoosh 2010 — Histoire d'une édition : le Journal de Delacroix (article,
texte)](https://www.thepemworkshop.com/atelier/doc/2aa88ed2-6d19-4bb0-9c3f-152a17d6af75) — Michèle Hannoosh,
« Histoire d'une édition : le Journal de Delacroix, archéologie et reconstitution d'un document », *RIHA Journal* 0001,
14 April 2010, CC BY-NC-ND 3.0 (text kept as published, pictures removed, captions kept). Online:
<https://journals.ub.uni-heidelberg.de/index.php/rihajournal/article/view/68266>.

## 1. What he wrote on, and whether a page was one day

- **Two supports for the Journal itself.** 1822–1824: notebooks (cahiers). From 1847: printed yearly agendas, one
  dated page per day — the receipt for the first agenda he bought in 1847 survives in the Piron papers.
- **A page is a printed day, not a closed day.** He writes a later remark inside an earlier note when it belongs to its
  subject: a September 1855 remark sits inside the note of 23 March 1855. A note also runs on over the next pages, so a
  page dated 18 April can carry the end of 21 April. Earlier editors put everything back in date order and lost the sense.
- **The endpapers of each agenda** hold a year's address book (friends, clients, artists, suppliers, models), reading
  references, accounts and investments, colour recipes, canvas sizes. A name can be dated by when it was written: a
  composer's address noted in February 1856 proves a contact no other source showed.
- **Beside the agendas:** small notebooks and albums for walks and travel — drawings from one end, written thoughts from
  the other end turned over; « petits cahiers », « livres bleus », loose sheets, press cuttings slipped between pages,
  copies of letters, lists. The Journal refers to them by name; they extend it.

## 2. How he reread

- He rereads, copies out, comments, corrects, offers alternatives, and sends one note to another or to several others.
- **His cross-references point to the date printed on the page, not to the day of writing.** That is why the old
  editions sent readers to notes that had nothing to do with the subject.
- Copying a passage without comment can be the comment: a page of Dante copied during an illness, two weeks before he
  writes that he is better and back at work — an earlier editor dropped it as unimportant.

## 3. How the dictionary notes point back

In 1857 he drafts a Dictionnaire des beaux-arts inside the 1857 agenda: the subjects are listed on its pages and each
entry's content is a reference back to a Journal note — « Romantisme, agenda [18]53, 18 mars ». The dictionary is a
retrospective index of the Journal, made by rereading it.

## 4. What it means for the Hub (lessons only, no build)

| Delacroix's practice | In the Hub today | Gap, if any |
|---|---|---|
| A page is a printed day; content can belong elsewhere | A note has its own day (`event_on`) apart from when it was written; `journal_move_entry` moves it, keeping both | None: keep « written on » and « placed on » apart, as now |
| A later remark written into an earlier note | A correction is a new entry pointing to the old one (`corrects_id`), the original kept | A **later remark attached to an earlier entry** (not a correction), shown in place with its own date — an idea for Pem |
| References to a page by its date (« agenda 53, 18 mars ») | `#` links a work or an idea, `@` a person | **A link to a day** — an idea for Pem |
| Endpapers: a year's addresses, recipes, canvas sizes | Contacts, Laboratoire recipes, stock and equipment | The day a person first appears is evidence: keep the first mention of a person as a moment (People design) |
| Notebooks cut up by an heir to quote them | Works in boxes, places, scans kept with their pages | Never split a record to reuse a part: link to it instead; the archive export keeps items whole |
| Two copies by Robaut, the first more faithful | Voice recording beside its transcript, scan beside its reading | None: keep the original next to any copy or machine reading |
| A dictionary built by rereading | Idées, the « process » view, ✦ suggestions | A view « what I wrote about X over the years » built from links — already the direction of Idées |

## 5. Questions for Pem — answered 2026-11-30

1. A later remark attached to an earlier entry: yes, as a thread — « linking remarks on the same topic … ways to check
   the whole feed, to go back to a specific date, just like SMS feed ».
2. A link to a day in any text: « Yeah, it's a good idea. »
3. The day a person first appears: « why not », then « design it ».

All three designed together → [`ThreadsDaysFirstTrace.md`](../../design/2026-11-30/ThreadsDaysFirstTrace.md) + mockup.
(Note: « Ajouter une suite » and the desk « aller au » already came from the first reading of this article on
2026-11-22, `JournalDesign.md` §2.)
