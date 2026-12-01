# Flow streams — Pem's reflection of 2026-11-28 (notes, nothing built)

Status: **later (Pem 2026-11-29: « later in todo because there seems to be confusion »).** The reading below did not
match Pem's idea well enough; rethink it with Pem before asking the questions. Nothing built, no SQL.

**The double tap is no longer part of this note** (Pem 2026-11-29: « opening a writing note is stupid, do input box
choice as described before »): it has its own design, [`DoubleTapCapture.md`](../../archive/design/2026-11-29/DoubleTapCapture.md), and needs none
of what follows. Question 4 and 5 below moved there.

## 0. Pem's own example (2026-11-29, in his words, on the scanned article « Article ft 2026 2811 »)

« This kind of document could be in the operation stream … with the use of colors, this would be a way to visualize
better. Everything has moments. Basically, that's what we decided. This scan is a research tool for improving the
system. That's why it's in the operations. And it can be used in the business as well, and the creative. But it's
mainly an improvement document that I can use with you, for instance, to overview the system. »

What this settles, as I read it (to confirm with Pem before any build):
- **Everything is a moment**, a scan included; a stream is not a store.
- **One main stream per moment, and it may also count in the others**: this article is mainly operations, also
  business and creative. So a moment carries one main stream and zero, one or two secondary ones — a label, not a move.
- **Colour is the overlay**: one page of the day, each moment marked with its stream's colour (the main one strong,
  the others as small marks), so the three can be read together or one at a time — the phone included, where three
  columns do not fit.
- **Operations is not only bugs**: it holds what improves the system, such as research documents Pem reads with Claude.
- A scan gets its stream when it is made or when its text is put in the Journal; the default for a scan is not
  settled (Pem's example was operations; an invoice or a letter would be business).

## 1. Pem's words (as relayed by the lead session on 2026-11-29; the 28/11 original is not in the repository)
- Three parallel timelines: **creative** (the work, reflection, notes, connections, the book), **business**, and
  **operations** (the system itself). They can be **overlaid** to show the whole life of the activity.
- Capture: a **double tap** opens an input prompt with **forks** — note, voice, document.
- A **long press / gesture** opens **sliding cards, like a tree**, to send the note to an idea, a contact or another
  kind **without opening cards**; then everything **recollapses**.
- A quick **triage slider**.
- Links: `#` internal, `@` contact, **Instagram / website as their own kinds**.

## 2. A reading against what exists (principles 8, 9, 13)
**Three streams = three filters of the one stream, not three stores.** Principle 9 keeps one Journal stream paged by
day; the map of homes already says which side each kind is on:

| Stream | What it holds today (homes) | What it would show |
|---|---|---|
| Creative | Journal entries (spark, reflection, process…), voice notes, inspiration photos, note lines on works and ideas, Idées and their changes, work changes (versions), the Laboratoire | the day's making and thinking |
| Business | moments with people, orders / payments / shipments, Pipeline steps and deadlines, events, papers sent | who, which works, money, calls |
| Operations | Kaizen (bugs, improvements), the AI desk jobs, system log, the hub's own What's new | the system's own life |

So a stream is a **label set over one feed** (« kind → stream »), and « overlay » is the same day page with one, two
or three streams switched on — three lanes side by side on the desk (time running down, one column per stream),
one lane at a time with a switch on the phone. A kind belongs to one stream by default; a capture can be re-sorted by
a label, never moved (principle 9: sorting = a label or a link). The Journal stream already reads most of these
homes; the business lane needs the virtual moments view ([`VirtualMoments.md`](../moments/VirtualMoments.md))
so orders and Pipeline steps count on their day without being copied.

**Capture with forks = the input bar that exists, opened by a gesture.** The phone input bar already writes a line,
a voice note or a photo on today's page; a double tap anywhere on the Journal opening it with three forks (note ·
voix · document) is a new door to the same writers. iOS limits (`Survey_JournalCapture.md`): a double tap inside the
page is fine; outside the page it is « Back Tap » → a Shortcut opening the page.

**Sliding cards like a tree = the `#` / `@` picker as a gesture.** Sending a note to an idea or a contact is writing
a link (principle 13, one picker, a real link row). The tree: first level = kinds (Idée · Œuvre · Personne · Lieu ·
Lien web), slide right = the recent / matching records of that kind, release = the link is written, the cards fold
back. Nothing new in the data: the same link tables (`journal_entry_link`, the people link of moments).

**Triage slider = the « à trier » state, one gesture per item.** Today a voice note is « à trier » until linked. A
slider over the day's unsorted captures (left = keep as is, right = open the tree) reads that state.

**Instagram / website as their own kinds.** A URL is today plain text in a note (Kaizen #36: a link in a written note
stays text). Proposal: a link of kind « web » (URL, title, site: instagram / website / other) beside `#` and `@`, so a
note can point at a post or a page like it points at a work; the AI desk « web addresses » item (TODO §3) would read
the same rows.

## 3. Questions for Pem
1. Three streams — are these the right three, and is « the book » creative (with the Laboratoire) or its own lane?
2. Overlay on the desk: three columns side by side, or one column with coloured marks per stream?
3. On the phone: one stream at a time with a switch, or all mixed with colours?
4. Double tap: anywhere on the Journal, or only on a day's page? And should it work outside the app (Back Tap)?
5. The forks: note · voix · document — is « document » a photo / scan, or also a file from the phone?
6. The tree: which kinds on the first level, in which order? (proposal: Idée · Œuvre · Personne · Lieu · Lien web)
7. Triage slider: what does each direction do?
8. Instagram / website links: one kind « web » with the site detected, or two kinds?
9. Should operations (bugs, system) ever show beside the creative stream, or only on its own?
10. Order of building, when it comes: links « web » first (small, fixes #36), then the tree, then the lanes?
