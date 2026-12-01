# « c. » dates and the provenance box — design (no build)

Status: **design, answered by Pem 2026-11-29 (« defaults except 3 », §6).** Nothing built, no SQL written. The build is
its own batch (its SQL OKs asked once).

Pem 2026-11-27: « Provenance and history is a matter of recording sometimes less than perfect data. » A guessed date is
recorded and shown as « c. 1999 », never as certain; the gaps are themselves data — counted, and opened down to each
record to firm it up when the information turns up.

## 1. What the field does (from the standards, not fetched today — to check before the build)
- **EDTF** (Library of Congress, now ISO 8601-2:2019): a date carries a *qualifier* beside its *precision* —
  `1999~` approximate (« c. »), `1999?` uncertain, `1999%` both; `199X` unknown digit; ranges `1998/2000`.
  <https://www.loc.gov/standards/datetime/>
- **CDWA / museum cataloguing:** a *display date* in words (« c. 1999 », « fin des années 1990 ») plus an
  *earliest* / *latest* pair used to sort and search.
- **Spectrum** (object entry, acquisition, ownership history): every dated step keeps the date *and* a note on its
  source and reliability.
- What is worth copying: **precision and certainty are two different things.** « mars 1999 » can be certain or
  guessed; « 1999 » can be certain to the year. What is not worth copying now: unknown digits, full ranges.

## 2. What the hub already has (live DB, read 2026-11-29)
Precision (day / month / year) exists almost everywhere — but nowhere a « guessed » flag:

| Home | Date | Precision column | Guessed? |
|---|---|---|---|
| Work | `Oeuvres.Année` (DATE `YYYY-01-01`, read by `yearOf()`, 25 files) | none (always a year) | — |
| Work | `production_started_on` / `_completed_on` | `_precision` | — |
| Work | `fate_on` (destroyed / lost / stolen) | `fate_precision` | — |
| Work | creation steps `work_creation_step.on_date` | `date_precision` | — |
| Person | `Contact.born_on` / `died_on` | `born_precision` / `died_precision` | — |
| Moment | `moment.happened_on` | `precision` | — |
| Journal | `journal_entry.event_on` | `event_precision` | — |
| Constat | `condition_report.event_on` | `event_precision` | — |
| Stock | `stock_item.acquired_on` | `acquired_precision` | — |
| Orders | `signed_at`, `paid_at`, … (timestamps the app writes when a step happens) | — | never guessed, except a **reconstituted** order |
| Papers | `document` dates | — | to read at build time |

So « c. » is **one new value beside each existing precision**, not a new date model.

## 3. Proposal
**3.1 One qualifier per date.** Beside each `*_precision` (and for `Année`, alone) a boolean `*_circa`
(default false): « c. » = the date is a guess at the precision shown. « c. mars 1999 » is possible. Today's precision
columns stay as they are; the CHECKs are untouched.

**3.2 One way to show it — one function.** `formatDated(on, precision, circa)` in `lib/` (FR « c. 1999 », « c. mars
1999 »; EN « c. 1999 », « c. March 1999 ») used by every reader that prints one of these dates: work card, Inventory
column + sort + export, reports / pivots, PDFs (portfolio, labels, certificates), public site (`/works`, a work's
page), Chronologie, person page + timeline, Journal day page + stream + phone Aujourd'hui, moments, Garde /
Historique, the order papers of a reconstituted order. A guessed year sorts with its year. On the public site « c. »
shows as typed (an artist's own catalogue says « c. »).

**3.3 One way to type it.** Every date input of the list gets the same « c. » toggle beside its precision picker
(one shared component, phone = desk, 44 px). Typing « c. 1999 » or « ~1999 » in a year box sets it too.

**3.4 Counted by the database (principle 7).** One read-only view `date_guesses` (home, record id, which date, the
date, its precision) = the union of every `*_circa = true`. The Overview « Santé des données » gets a line
« n dates c. à préciser » (count asked of the view), which opens the list grouped by home; each row opens the record
at its date field. Firming a date up = untick « c. » (and change the date). The « Compléter » pass can take a « c. »
mode later (one work at a time), same door `saveWork`.

**3.5 Writers.** Each date already has its door (saveWork, saveContact, saveMoment, journal_move_entry, condition
report, stock door): each passes `*_circa` through; the Journal stays append-only — a « c. » on an entry's day is set
by its writer or by `journal_move_entry` (which already carries precision), never by an edit.

**Size (from the code, rough):** SQL one file (≈ 11 boolean columns + the view + door parameters, the doors rebuilt
from their live bodies) · one formatter + one input piece · ≈ 40 files touch these dates (`_precision` in 37,
`yearOf(` in 25, overlapping). A full batch, not a slice; every reader in one go (« approved design = build it all »).

## 4. The provenance box (parked on rule 10 — the questions below unpark it)
As drafted in [`ProvenanceInput.md`](../2026-11-27/ProvenanceInput.md), now with the « c. » above:
- **Where:** the work card, a « Provenance » section, oldest step first; « + Étape » opens one line.
- **A step:** Quand (day / month / year + « c. ») · Quoi (don · vente · succession · prêt · dépôt · perdu ·
  retrouvé · autre) · De → À (`@` picker, « + Personne ») · Note · Papier (Vault, optional).
- **Home:** a step is a **moment** (`moment` kind `provenance_<quoi>`, `moment_person` roles « de » / « à »,
  `moment_work`) — the home exists, has precision, corrections and privacy, and is already read by the Journal and
  the person timelines. No new table.
- **The last step decides today's owner and holder** — the one place where rule 10 matters: for a move out of Pem's
  hands, either the step alone sets owner / holder, or it opens a reconstituted order (as on 2026-11-17). The box
  writes through one door (`save_provenance_step`, all or nothing: the moment, its people, and — if the rule says so
  — the order and the owner / holder change).
- **Historique / Garde:** they read the step's own date (« c. 1999 »), with « noté le 29/11/2026 » beside it.
- **First case:** #2410 / #2412 (Pem → Marie Josèphe Maroselli c. 1999 → Paule Maroselli 2013), #2411 (Pem → Paule
  c. 1999); a card for Marie Josèphe (born 1943, died 2013); the three works then read owner / holder Paule, place
  Madrid, public.

## 5. Questions for Pem (quick-fire, one line each is enough)
1. « c. » = guessed. Do you also want « ? » (doubtful, maybe wrong) apart from « c. » (roughly right), or is one mark enough?
2. Is « c. mars 1999 » useful, or is « c. » only ever on a year (simpler input: « c. » only when the precision is year)?
3. A decade (« années 1990 ») — needed, or always « c. 1995 »?
4. The public site: show « c. 1999 » as is? (default yes)
5. The count « n dates c. à préciser »: on the Overview health card (default), or only in the « Compléter » pass?
6. Works with no year at all (641): counted in the same line, or kept apart (they are already the « Année » gap)?
7. Rule 10 for the past: a move out of your hands before the catalogue — does the provenance step alone change owner / holder, or does it also make a reconstituted order (papers, Revenus & Dépenses)?
8. A move between other people (Marie Josèphe → Paule, inheritance): the step alone changes today's owner / holder — yes?
9. Historique / Garde: show the true date (« c. 1999 ») and « noté le … » beside it — both (default), or only the true date?
10. A past gift makes the work « Don », so public: default yes, or ask at each step?
11. A step with no paper (no deed): fine as is, with a note « pas d'acte » — yes?
12. Build order: « c. » everywhere first, then the provenance box using it (default) — or both in one batch?

## 6. Pem's answers (2026-11-29, chat: « defaults except 3 »)
1. One mark only: « c. » (no separate « ? »).
2. « c. » also on a month (« c. mars 1999 »).
3. **Decades: yes** — « années 1990 ». So the precision values gain `decade` (stored as the decade's first day,
   `1990-01-01`, a CHECK like the year one: `YYY0-01-01`); « c. » can sit on it too (« c. années 1990 »). Every
   `*_precision` CHECK and `Année` (no precision column today → it gets `annee_precision` year / decade) change in the
   same SQL file; sorting puts a decade with its first year.
4. « c. 1999 » shows as is on the public site.
5. The count « n dates c. à préciser » sits on the Overview health card (decades counted with it: a decade is a date to firm up).
6. The 641 works with no year stay apart (they are the « Année » gap, not « c. »).
7. A provenance step out of Pem's hands before the catalogue: the step alone changes owner / holder — no order, no papers.
8. A move between other people (inheritance): the step alone changes today's owner / holder.
9. Historique / Garde show the true date and « noté le … » beside it.
10. A past gift makes the work public.
11. A step with no deed is fine, noted « pas d'acte ».
12. Build order: « c. » everywhere first (with decades), then the provenance box.
