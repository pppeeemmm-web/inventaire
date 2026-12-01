# QR labels for studio places — scan a shelf, see what is on it (design for Pem)

Status: **design + mockup ([`QrLabels.mockup.html`](./QrLabels.mockup.html)); SQL live 2026-11-28 (`place_code_shape`,
`place_works` — Pem « Yes, apply both »); screens built 2026-11-28 (Pem « Yes, build »), local draft in worktree `qr-labels-27ca8b` — see §19.** Pem 2026-11-28: « Studio equipment (QR labels) — we do this now ». The open step of
[`Equipment.md`](Equipment.md) (« Labels », scenario steps 1 and 5, build step 6) and of
[`Places.md`](../2026-11-23/Places.md) §6 (box label, box page). Read against live code and the live database
(read only) on 2026-11-28.

## 1. Kind, home, what changes

| | Answer |
|---|---|
| **Kind** | A label is a **print of a place** (a read), and the place page it opens is **a view of a place** (a read). Nothing new is stored but the place's **code**. |
| **Home** | `place` (exists: kinds `studio · zone · furniture · container`, the tree, `code` with a live unique index, `photo_key`). What sits there already points at it: `stock_item.place_id` (equipment + materials), `Oeuvres.place_id` (works). The studio tree already lives in **Stock › Équipement** (`EquipmentView.tsx`), which already adds zones / shelves / boxes (`addStudioPlace`). |
| **What changes** | (1) every studio place gets a **code** (suggested, Pem may retype); (2) the place node in Équipement also lists **the works stored there** (paged, count from the database); (3) a short address **`/atelier/p/<id>`** opens that node (what the QR carries); (4) **« Imprimer les étiquettes »** → an A4 PDF sheet (QR + code + name + path) on the sheets the work labels already use; (5) the hub scanner understands a place QR too. |

No new table, no new screen: the place page **is** the Équipement view opened at that place. One SQL line (the
shape of a code, §5).

## 2. Survey (principle 11)

**On the iPhone**
- The **Camera app** reads a QR and offers to open its link in **Safari**; so does the Control Centre « Code
  Scanner ». Nothing to install. This is the way in.
- **The home-screen hub keeps its own sign-in, apart from Safari** (an iOS rule since iOS 7: a home-screen web app
  has its own cookies, [Apple forum](https://developer.apple.com/forums/thread/700143),
  [WebKit bug 181849](https://bugs.webkit.org/show_bug.cgi?id=181849)). A scanned link opens in Safari, not in the
  hub icon. So **Pem signs in once in Safari too**; after that every scan opens straight on the shelf. Not signed in →
  the login page, then back to the shelf (`/login?next=…`, already how the middleware works).
- **The hub's own « Scanner » tile does not scan on an iPhone today.** It uses the browser's barcode reader
  (`BarcodeDetector`), which Safari on iOS ships switched off ([caniuse](https://caniuse.com/mdn-api_barcodedetector),
  [WebKit bug 281848](https://bugs.webkit.org/show_bug.cgi?id=281848)); on the iPhone the page falls back to typing a
  number. Fix if wanted: a small reader that runs in the page (ZXing compiled to WebAssembly, loaded only on the scan
  page, [example](https://dev.to/ilhannegis/barcode-scanning-on-ios-the-missing-web-api-and-a-webassembly-solution-2in2)) — a new
  dependency, so it is question 4. Not tried on Pem's phone; caniuse says « disabled by default » up to iOS 27.2.

**Printing**
- A printed QR scans reliably from about **10 × its width** (rule of thumb; ≥ 2 cm in practice, ISO floor 1 cm —
  [Bitly](https://bitly.com/blog/minimum-size-for-qr-code/), [QRStuff](https://www.qrstuff.com/blog/?p=69)). Error
  correction **M or higher** for print.
- The app already prints A4 label sheets (`lib/export/labels.ts`, Avery L-series layouts). For places:
  - **L7165 · 2 × 4 · 99 × 68 mm** → QR 40 mm, read from ~40 cm: shelves, furniture, zone doors. *(Survey only — the one-sheet choice is §8.)*
  - **L7160 · 3 × 7 · 63.5 × 38 mm** → QR 29 mm, read from ~30 cm: boxes, drawers.
  - L7651 (38 × 21 mm) is too small for a place (QR ~17 mm) — not offered.
- The **L** numbers are laser sheets; the same layouts exist for inkjet as **J8165 / J8160**. A studio with
  pigments, oil and solvents dirties paper: **polyester / « heavy duty » sheets** resist oil and water
  ([Avery L4775](https://huntoffice.co.uk/avery-heavy-duty-labels-laser-1-per-sheet-210x297mm-white-ref-l4775-20-20-labels-57219X.html))
  — or clear tape over a paper label. Question 3.

**Live database (read 2026-11-28, no names copied)**
- `place`: 47 rows — 40 `address`, 3 `motif`, 1 `other`, **3 `studio`**; **0 codes, 0 photos, no zone / furniture /
  container yet**. One studio sits under an address (the Principal) and holds 145 works; the two others hold none.
- `place.code`: text, **unique among live places, case-insensitive** (`place_code_live_uq`); no database function
  reads or writes it. No shape rule yet.
- `stock_item.place_id` → `place` (on delete set null), 0 placed lines yet.
- RLS on `place`: team reads and writes all (`place_team_all`); places are never deleted (`trg_place_never_deleted`).

## 3. Decisions in this design (each one open to Pem's « no »)

1. **The QR carries the place's id, not its code** (decided, Pem 2026-11-28) — `https://www.thepemworkshop.com/atelier/p/123`. Places.md §6
   said `/p/<code>`; the change is so a code can be retyped (a shelf moved, a better name) without killing labels
   already stuck. The code stays the thing **printed large and typed**: `/atelier/p/MRS-1-3` works too, and the
   scanner's box accepts a code (a code always starts with a letter, a work number never does — §5).
2. **Codes are suggested, short, by studio**: studio letter(s) → zone number → shelf number → box number.
   `MRS` (Marseille) › `MRS-1` (Coin broyage) › `MRS-1-3` (Étagère 3) › `MRS-1-3-2` (Boîte 2). The next free number under
   the parent; Pem can type another. A code is given **when the place is added** (the « + Lieu » sheet shows it) and,
   for the three existing studios, on the first « Imprimer ».
3. **One place screen.** `/atelier/p/<id>` opens **Stock › Équipement at that place** (phone and desk, same read).
   The node shows, top to bottom: the path bar (each step tappable), the code in large type + « Étiquette »,
   the places inside (with counts), **Équipement & matériel** (the Stock lines placed there), **Œuvres ici** (first
   24 thumbnails by number + « Voir les n » → the Œuvres list filtered to this place; the count comes from the
   database). « + » adds there as today (🎙️ Dire / photo / typed).
4. **Labels print from the tree**: on a place, « Imprimer les étiquettes » → *ce lieu* or *ce lieu et tout ce qu'il
   contient* → one sheet, J8160 / L7160 (§8) → first free label on a part-used sheet → PDF. On the phone the PDF opens in the
   share sheet (AirPrint or send to the PC). The label: **code large**, name, the path in small type (« Marseille ›
   Coin broyage »), the QR on the right, « FRAGILE » if set. Always the live address, never localhost (same rule as
   work labels).
5. **A code changed after printing** → the old label still opens the right place (it carries the id); the place
   shows « étiquette à réimprimer » until printed again.
6. **An archived place** (a box thrown away) → its label opens a line « Ce lieu n'existe plus — son contenu est
   dans … » (its parent), never a blank page.

## 4. Flow trace

**Input → writers**
- `place.code` — new writer: `addStudioPlace` (sets the suggested code on insert) and a new `setPlaceCode(id, code)`
  in `equipment-actions.ts` (team check, shape check, « code déjà pris » refused with the place that holds it —
  principle 3). Both server files, through the RLS-guarded table, as `addStudioPlace` does today. Today's writers of
  `place`: `addStudioPlace`, `period-source-actions.ts` (creation places — never studio-tree kinds, code untouched),
  `save_contact_places` (people's places — no code). None of them writes `code`.
- No new writer of `stock_item` or `Oeuvres`: placing still goes through `save_stock_item` and the work form.

**Triggers on `place`**: `trg_place_tree` / `trg_place_tree_children` (parent / root — untouched),
`trg_place_never_deleted` (untouched), `graph_place_text_dirty` (fires on name / address / town / country only, not
on `code` — no graph rebuild per code). Checked live 2026-11-28.

**Every reader of `place` and what changes**

| Reader | Changes? |
|---|---|
| Équipement view (`EquipmentView.tsx`, `listEquipment` / `studioTree`) | **yes** — code large on the node, « Étiquette », « Œuvres ici » section, opens at `?place=` |
| New `/atelier/p/[ref]` (server page: id or code → document redirect to `/atelier/stock?view=equipment&place=<id>`) | **new** — SITE_MAP §2 row |
| New read `listPlaceWorks(placeId, cursor)` (+ exact count) | **new** — principle 5 / 7 |
| Label PDF (`lib/export/labels.ts`, `selection/actions.ts` QR drawing) | **yes** — the QR / sheet helpers shared, a place label drawer beside the work one |
| Hub scanner (`/atelier/scan`, `parse-work-id-from-scan.ts`) | **yes** — reads `/atelier/p/<id>` and typed codes; work QR unchanged |
| Œuvres list filter by place (`?place=` on `/atelier/inventory`) | **check at build** — reuse if the filter exists, else « Voir les n » opens the place's works by search |
| Work card « Où » / path bar (Places.md §6) | no — reads the path, not the code; code shown if the card already shows the path |
| Search (`oeuvre_search_text`) | no — does not read `place.code` today; « search a code » is a later step (Places.md §6) |
| Map, Chronologie, creation places (`period-source-actions`, `time-place-actions`) | no — they skip studio-tree kinds |
| People's places (`contact_place_lines`, `save_contact_places`) | no — addresses, no code |
| Archive export (`scripts/archive-export.mjs`) | no — exports `place` whole; the code rides along |
| Phone `/hub`, Journal, reports / pivots, public site, cron | no — none reads `place.code` |

## 5. SQL (proven on the throwaway copy; live 2026-11-28, Pem « Yes, apply both »)

[`supabase/sql/place_code_shape.sql`](../../../../supabase/sql/place_code_shape.sql) — one check: a code is capitals and
digits in dash-separated parts, starts with a letter, at most 16 characters. So « 1234 » in the scanner box is always
a work, `/p/1234` always a place id, and a code prints the same everywhere. Live has 0 codes: nothing to fix first.
Test: [`place_code_shape.test.sql`](../../../../supabase/sql/place_code_shape.test.sql) — run 2026-11-28 on a scratch
database in the Docker stress copy (`supabase_db_stress`), dropped after: shapes accepted (`M`, `M-1`, `M-1-3`,
`TOO-A-12`, null), refused (`1234`, `12-3`, `m-1`, `M 1`, empty, `-M`, `M-`, `M--1`, `M_1`, 17 characters), duplicate
live code refused, an archived place frees its code — **all checks passed**.

## 6. Scenario (steps Pem can check)

Seed, once: signed in in Chrome on the iPhone (Pem's default browser), or scan from the hub's own Scanner (§14).

1. Phone → Stock › Équipement → **Marseille** → the node shows « code : MRS » (suggested) → **« + Lieu »** zone
   « Coin broyage » → code **MRS-1** shown → inside it, furniture « Étagère 3 » → **MRS-1-3** → inside, box « Pinceaux » →
   **MRS-1-3-1**.
2. On **MRS-1-3** → **« Imprimer les étiquettes » › ce lieu et tout ce qu'il contient** → the one sheet (**J8160**), first label
   **1** → PDF with two labels (MRS-1-3, MRS-1-3-1) → AirPrint or send to the PC → print.
3. Stick « MRS-1-3 » on the shelf. Open the iPhone **Camera** (or Chrome's scanner, or the hub's Scanner), point at it → « Ouvrir » → **Étagère 3**:
   the path « Marseille › Coin broyage › Étagère 3 », what is placed there, the box inside, « Œuvres ici : 0 ».
4. On that page → **« + » › 🎙️ Dire** « molette en verre, balance au centième » → the two lines land on MRS-1-3
   (today's walk, nothing new).
5. Retype the code to **MRS-1-4** → « étiquette à réimprimer » shows → scan the old label → still Étagère 3.
6. Desk → Stock › Équipement → Marseille › Coin broyage › Étagère 3: the same lists; « Œuvres ici » shows the works
   placed there once some are (none yet).

## 7. Build steps — see §17 (the full list, with the scanner and the phone queue)

## 8. Pem's review of the mockup (2026-11-28)

- Screens 1–5 « look okay » (« it works fine — still needs real conditions to tune, but we keep building »). The
  mockup's tab row scrolled sideways → now wraps (no sideways scroll at 360 px).
- **QR carries the id — decided** (« I'd rather change a letter than reprint a whole set »).
- **Sheets — « that's a lot of options, I don't know » → one sheet for everything:** 3 × 7 · 63,5 × 38,1 mm
  (21 per A4, QR 29 mm, read from ~30 cm — enough for a shelf and a box). The PC has Canon inkjet tools, so the
  inkjet version **Avery J8160** (laser twin L7160, same layout); for the dirty corners, clear tape over the label.
  The 99 × 68 mm choice leaves the print sheet (it stays in the code for work labels).
- **Pem uses Chrome on the iPhone, not Safari** (passwords there). See §9.
- **Batch scans in and out of storage, offline** — new ask, see §10.
- **Studios have a status: active or not; an address can become a studio** (a 6-month residency) — new ask, see §11.
- Asked: does the scanner work with the Journal and the ⚑ bar? See §12.

## 9. Opening a scan in Chrome, not Safari

- **Set Chrome as the iPhone's default browser** (Réglages › Chrome › App de navigation par défaut › Chrome). The
  Camera's yellow link pill then opens in Chrome, where Pem is signed in. Reports differ on whether every iOS build
  honours this for the Camera ([MacRumors](https://forums.macrumors.com/threads/change-standard-qr-code-browser.2371319),
  [Brave community](https://community.brave.com/t/brave-wont-stick-as-default-ios-browser-safari-opens-with-qr-code-scans/183943))
  — to try on Pem's phone; the Control Centre « Code Scanner » may still pick Safari.
- **Sure way: Chrome's own scanner.** Long-press the Chrome icon › « Scanner un code QR » (or the Chrome widget)
  — the page opens in Chrome directly ([How-To Geek](https://www.howtogeek.com/296113/how-to-scan-a-qr-code-using-chrome-on-your-iphone/)).
- **Neither opens the hub's home-screen icon** — iOS never sends a link to a home-screen web app. Pem's other
  remark (the double-tap opens a browser, not the standalone app) is the same iOS rule seen from the other side.
- The real fix for « stay in the hub » is a scanner **inside** the hub (§10): scan from the hub, stay in the hub.

## 10. The hub's scanner, batch scans and no signal

**What « the Scanner tile does not scan on an iPhone » means.** The hub's Scanner page shows the camera and asks the
browser to read the QR in the picture. That reading is a browser feature (`BarcodeDetector`) that Chrome on Android and
on computers has, but that **Apple keeps switched off in iOS** — and every browser on an iPhone, Chrome included, runs
on Apple's engine. So on Pem's iPhone the page shows « no barcode reader » and offers to type the number. The fix is
to ship the QR reader with the app itself (a small, well-known open-source reader, ZXing, loaded only on that page):
it then reads QR codes on every phone. A new dependency; costs a little download on the Scanner page only.

**Batch scans (Places.md §6 « tidy-up session », designed 2026-11-23, not built).** Scan the place first, then the
works one after another: each scan adds a line « #1234 → MRS-1-3 (était : Atelier) » with a beep / vibration;
« Terminer ». Taking works out is the same in reverse (scan the works → « sortis de MRS-1-3 », the box is remembered as
their home, `Oeuvres.home_place_id`). Who did it and when is kept on each move. This needs the in-hub scanner above:
with the Camera app, each scan would open a new page.

**No signal (Pem 2026-11-28: batch the scans, update the database later — this reverses the 2026-11-23 answer
« no phone queue »).** Proposal: during a tidy-up session the scans are **held on the phone** (who, which work,
which place, the time) and shown as « en attente (n) »; as soon as the network is back the phone sends them, one
by one, through the same server door (`placeWorks`), and each line turns « enregistré » or « refusé — pourquoi »
(principle 3; e.g. the work was moved meanwhile by someone else). Nothing is lost if the phone is closed: the list
stays on the phone until sent. Only scans of a tidy-up session wait this way — not every save of the app. A
background queue is a deferred feature by the house rules: **needs Pem's GO** (question 3).

## 11. Active studios — an address that becomes a studio (Pem 2026-11-28, to design apart)

Pem: « a status for working places like a studio: active or not; transform an address into an active studio — e.g.
a 6-month residency: the new place becomes a studio, everything will be created there. »
What exists: a studio is a place of kind `studio` (three today), possibly inside an address (the Atelier inside the
Principal); a **period** (`work_period`: name, `start_on`, `end_on`, `default_place_id`) already says « works of this
period were made at this place » (Chronologie, Carte « Création »).
Sketch (not part of the labels build): on an address, « En faire un atelier » adds a studio place inside it (one
tap; the address stays the contact's address); the studio gets **active from / until** dates (a residency: six
months; Marseille: open-ended); « active » is read from today's date, never typed. Creating a residency studio
also offers to start a period pointing at it, so works made there get it as their creation place. The Équipement
tree, the « + Lieu » sheet and the label print then show active studios first, inactive ones folded.
One column pair on `place` (SQL, throwaway first) — **its own design note and GO**; handed to the lead as a TODO item.

**Pem 2026-11-28, second round:** « for the moment, only I can decide » → turning an address into a studio and its
active dates are **admin only**. Timing « as you wish » → **after the labels**, its own note.

## 12. The scanner with the Journal and the ⚑ bar — parked

Pem 2026-11-28: « park it now, I'm not sure I need this — maybe try to convince me ». Parked (kept idea, TODO §5).
The case for it, for later: Pem's mission is *trace*. Today a Journal note says « recalibré la balance » or « boîte
humide, déplacé les dessins » and the shelf never knows. With a scan-to-link, the place page grows its own history
(repairs, damp, moves, who came), and the yearly « still there? » pass reads it. Cost: small — the `#` picker already
links records; the scan would be one more way to pick. The case against: `#MRS-1-3` typed does the same once places
are searchable by code. Verdict: wait until places have codes and Pem has used them a month.

## 13. Answers, round two (Pem 2026-11-28)

| # | Question | Answer |
|---|---|---|
| 1 | Studio letters | **MRS / TOO / WAT** (examples in this note and the mockup now use them) |
| 2 | Canon = the printer? | Yes — « but with so many stickers, maybe a different solution; what's your estimate? » → §16 |
| 3 | GO in-hub scanner + phone queue | **GO** — « and in general we need to ramp up the offline capabilities » → §14, §17 |
| 4 | Works on the place page | « Presentation is your choice. **A list / report** on equipment only, works only, or combined is one important feature » → §15 |
| 5 | QR on precious single tools | not answered — still open |
| 6 | Active studios timing | « as you wish » → after the labels (§11) |
| 7 | Journal / ⚑ links | parked (§12) |

Chrome is already Pem's default browser (to check again); Chrome's own QR scanner was new to Pem.

## 14. The in-hub scanner and the tidy-up session with a phone queue (GO 2026-11-28 — design)

**Kind / home / what changes.** A scan is a *pick* (a read); a tidy-up session is **a batch of moves of works into or
out of a place** — the write is the work's `place_id` (exists) and `home_place_id` (exists, empty), its history the
work's versions (`oeuvre_versions`: who, when — exists). No new table. What changes: (a) the Scanner page reads QR codes
on any phone; (b) a new server door **`place_works`** (designed in Places.md §5 as `placeWorks`, never built); (c) a
small list kept **on the phone** for scans not sent yet.

**(a) The reader.** The open-source ZXing reader compiled to WebAssembly (npm `barcode-detector`, which fills in the
browser's missing `BarcodeDetector`; only switches on where the browser has none). The reader file is **served by
our site**, not fetched from a third-party CDN at scan time, and loaded only on the Scanner page. It reads the work QR
(`/atelier/works/<id>`), the place QR (`/atelier/p/<id>`), a typed work number or a typed place code (`MRS-1-3`).
Outside a session, a scan **opens** the thing (as today); inside a session, it **adds a line**.

**(b) The session, on the phone.**
1. Scanner › « Ranger » → scan the place (or pick it) → header « Ranger dans MRS-1-3 · Étagère 3 ».
   Or « Sortir » → no place first; each work scanned is taken out of where it is.
2. Scan works one after another: beep + vibration, a line « #1234 → MRS-1-3 (était : Atelier) ». The same work twice
   → one line. A place scanned mid-session switches the target (« maintenant : MRS-1-3-1 »).
3. « Terminer » sends the lines. With signal: each turns « enregistré », « déjà là » or « refusé — pourquoi ».
   Without: « en attente (n) », kept on the phone.

**(c) No signal.** Every line is written **on the phone first** (the browser's own storage, IndexedDB), then sent.
The phone sends what waits when the network comes back, when the Scanner page opens, and on « Envoyer maintenant »;
the hub menu shows « ⏳ 3 scans en attente » until they are sent. Each line carries: the work, the place (or « sortie »),
the time of the scan, a line id (so a line sent twice is applied once). Limits said plainly:
- The page must be **opened once with signal** (the app's service worker keeps « Aujourd'hui » and the reader file, not the Scanner page itself). Open the
  session in the corridor, walk into the cellar, scan; it sends on the way out.
- The waiting list lives in **that browser** on that phone: scans made in Chrome wait in Chrome. Unsent lines are
  shown big, never silent. iOS may wipe a site's storage after weeks unused: the hub warns from the first day a
  line waits.
- Full offline (the hub opening with no signal at all, captures waiting, the Journal) is the wider « offline
  ramp-up » Pem asked for — **its own design**, handed to the lead as a TODO item.

**The door `place_works(rows jsonb)`** — SQL, security definer, team only, one call per batch, an answer per line
(principle 3): `moved` / `already_there` / `refused` + why. Rules, in the database:
- the place is a live place of the studio tree (same test as Stock, `place_in_studio`);
- the work is Pem's (holder 13) — a work held by someone else is refused « détenue par … — passe par une commande »;
- **moved meanwhile:** if the work's place was changed by someone else **after the scan time** (read from the
  version history), the line is refused « déplacée entre-temps vers MRS-2 par Clara » — the phone never overwrites
  a newer move with an old scan;
- « Sortir » sets `home_place_id` to the box it left (« sorti de MRS-1-3 ») and `place_id` to that box's studio;
  putting it back anywhere in the studio tree clears `home_place_id`;
- a line sent twice changes nothing the second time (« déjà là » / « déjà sortie »);
- each move is one version of the work through the existing trigger (who = the signed-in person who sent it);
- **a team member's scan moves the work at once** (Pem 2026-11-28 « at once »), not through « à valider » — the
  history names who did it.

**SQL — [`place_works.sql`](../../../../supabase/sql/place_works.sql), live 2026-11-28 (Pem « Yes, apply both »).** Proven 2026-11-28 twice:
(1) [`place_works.test.sql`](../../../../supabase/sql/place_works.test.sql) on a scratch database (minimal live shapes):
forbidden for non-team; moved + one version by the caller; a retry → `already_there`, no new version; another
person's later move → the older scan `refused moved_meanwhile` (their move kept), a newer scan → moved; the caller's
own two lines in one batch (in, then out, sent out of order) → applied in scan order; « Sortir » → home = box,
place = studio; resent → `already_out`; put back → home cleared; refused: not held by Pem, a contact's floor, an
archived box, no such work, bad input; grants: `authenticated` yes, `anon` no — all checks passed, database dropped.
(2) On the full stress copy (`supabase_db_stress`, every live trigger on `Oeuvres`), in one transaction rolled back:
a team user moved a work of Pem's into a new box, took it out, put it back — the stage rule kept the picked place,
the version row names the user (`changed_via` « session »).

**Flow trace — readers of a work's place that a scan now changes:** work card « Où » / path; Œuvres list and its
place filter; the place page « Œuvres ici » (§15); Carte « Œuvres » mode (pins at the root's coordinates —
unchanged since the root does not change inside a studio); `oeuvre_location_by_stage` (fires on `place_id`: a picked
place is kept — checked live 2026-11-28, the « picked » test); audit rule 9 / `oeuvre_place_unlinked` (Pem's studio
is linked to Pem — no flag); version history and restore (`restoreOeuvreVersion` restores the place too); archive
export; search (does not read the place today). Orders keep their own rule (works leaving Pem's hands): the door
refuses works not held by Pem, so the two never cross. To be re-run by `flow-reviewer` on the real diff.

## 15. The place page as a list / report (Pem: « one important feature »)

The place page shows three groups — **Équipement**, **Matériel** (Stock lines not filed under Équipement), **Œuvres** —
with chips on top: *Tout · Équipement · Matériel · Œuvres*, and a switch *ce lieu seul · avec tout ce qu'il contient*.
« Exporter » turns what is on screen into a **PDF** (to print, or tape inside the lid: the contents sheet of
Places.md §6) or a **CSV** (for the accountant, the insurer). Same read on phone and desk; works in pages, counts from
the database (principles 5, 7). Examples: « all equipment in Marseille, with state » (insurance), « works stored in
TOO », « everything in box MRS-1-3-1 » (the lid sheet). A view is a read: no new data.

## 16. How many stickers — an estimate

Not counted — a guess to size the choice, from the three studios and the 1,178 works (live count 2026-11-23):
- **Places:** per studio roughly 5–10 zones, 10–30 pieces of furniture, 20–80 boxes / drawers → **~50–120 per
  studio**, ~150–300 in all, made over months, not at once. On J8160 sheets (21 each): **8–15 sheets.** Inkjet is fine.
- **Works** (back labels, already printable from Sélection): up to **~1,200** → ~57 sheets if all at once. This is
  where sheets get heavy.
- **The « different solution »: a small thermal label printer** (no ink; a roll of labels; prints one label from
  the phone the moment a box is made). Common makes print over Wi-Fi / AirPrint on 50–62 mm rolls. Not priced or
  checked against Pem's phone here — say if worth a proper survey; the app then adds a « roll » page size beside the
  A4 sheet (a small change: the PDF page is the label).
- Advice: start with **one J8160 pack** for the first studio's places; decide on a label printer if printing one by one
  becomes a chore (felt twice, house rule).

## 17. Build list — one GO for all, SQL OKs asked once

Pem's GO 2026-11-28 covers the scanner + phone queue; « we keep building » for the labels. One batch, in order, each
a local commit in this worktree, landed by the main session:
1. **SQL `place_code_shape.sql`** — live 2026-11-28.
2. **SQL `place_works` door** — live 2026-11-28 (§14). After it: `npm run gen:types`.
3. Codes: suggestion on « + Lieu » (MRS / TOO / WAT, then numbers), `setPlaceCode`, « étiquette à réimprimer ».
4. `/atelier/p/[ref]` → the place page (Équipement view at `?place=`) with the three groups, chips, « avec tout ce
   qu'il contient », archived place line.
5. Place label sheet (J8160 / L7160, this place / with its contents, first free label) + list export PDF / CSV (§15).
6. In-hub reader (ZXing, self-served), place QR + typed codes understood.
7. Tidy-up session « Ranger » / « Sortir », the phone list, sending, « ⏳ n en attente » in the hub menu.
Checks: `i18n:check`, `typecheck`, `lint`, `flow-reviewer` on the diff; phone at 375 / 360 px in Chrome; the queue
tried with the network cut in the browser; a printed test sheet scanned by Pem on the iPhone.

## 18. Questions for Pem (quick-fire)

Answered: team scans move works **at once**; both SQL files applied live — « Yes, apply both » (Pem 2026-11-28).

1. Precious single tools (the camera, the press): a QR on the tool too, or only on its place?
2. Thermal label printer: worth a proper survey now, or sheets first?

## 19. Built (2026-11-28, Pem « Yes, build ») — local draft, not committed

- **Codes:** « + Lieu » shows a code (parent code + next number), editable; the code button on a place opens « Code de
  l'étiquette » (a studio without one proposes its first three letters — Pem types MRS / TOO / WAT once). Same shape as
  the database check; « déjà pris » / « refusé » said plainly. `addStudioPlace`, `setPlaceCode`.
- **The place page** = Équipement at `?place=`: code, « 🏷️ Étiquettes », chips *Tout · Équipement · Matériel · Œuvres*,
  « avec tout ce qu'il contient », « ⇩ PDF » / « ⇩ CSV » (the list of what is shown), « Œuvres ici · n » (24 thumbnails a
  page, count from the database). `/atelier/p/<id or CODE>` opens it; an archived place → its parent with a line.
- **Labels:** one sheet (J8160 / L7160, 3 × 7), this place or with everything inside, first free label; code, name
  (2 lines), path (2 lines), QR 26 mm → `https://www.thepemworkshop.com/atelier/p/<id>`.
- **Scanner:** reads QR on any phone (the browser's reader, else ZXing WebAssembly served from `public/zxing/`; the
  site's security policy now allows WebAssembly: `'wasm-unsafe-eval'`). Modes Ouvrir · Ranger · Sortir; lines kept on
  the phone (IndexedDB) until the door answers; sent on scan, on « Envoyer maintenant », when the network comes back and
  when the page opens again.
- **Checked 2026-11-28** in Pem's Chrome against a dev server on the live database, **reads only**: Marseille opened
  from `/atelier/p/2` (144 works, 24 shown, « Voir 120 de plus »); an unknown code → « introuvable »; label PDF, CSV and
  PDF list produced (caught in the page, nothing downloaded); phone 390 px and Scanner 360 px, no sideways scroll; a scan
  held « offline », kept through a reload, sent when the page came back and **refused** by the door (work #287 not held
  by Pem) — database unchanged after (no version, no place, no code). Not tried: the camera (a permission prompt), the
  reader on an iPhone, a real move into a box (it writes), the production build with the new security policy.
- **Not built:** the « ⏳ n en attente » badge in the hub menu (the Scanner page shows it); a scan while writing a
  Journal note (parked, §12).

## 20. Flow review (2026-11-28) — « Ranger » / « Sortir » switched off until the readers learn boxes

The `flow-reviewer` read every reader of what the build changes. Fixed in the same draft: a tab switch drops the QR's
`place` / `gone` / `place_missing` from the address; a second QR opening while the view is on screen is followed;
`/atelier/p/<id>` opens only a live place of the studio tree (an address id → « introuvable »; an archived box walks up
to the first live place). Checked in Chrome.

**Not fixed — why « Ranger » / « Sortir » are off (`SCAN_STORE_LIVE = false` in `app/atelier/scan/page.tsx`).** Built and
tested, but a work stored in a box would show wrong elsewhere. These screens look its place up among places linked to a
person (`contact_place_lines`), where a box never appears:
1. Work card / drawer « Où » and the work form picker: blank, and picking anything clears the box
   (`WorkDrawerPipelineSection.tsx`, `LocationAddressPicker.tsx`, `WorkForm.tsx`).
2. Œuvres list « Où » column: only « Pem » (`Inventory.tsx`).
3. Reports and their exports: empty place (`lib/reports/works-table.ts`, `Reports.tsx`).
4. Carte: a work in a box of another studio drawn at Pem's main town (`WorldMapTab.tsx`).
And on the database side:
5. `oeuvre_location_by_stage`: a later stage change can move a work out of a box of a studio that is not the stage's
   linked place (Tooreeney, Waterford) — data, not display.
6. `home_place_id` (« sorti de … ») is read by no screen, and orders, `saveWork`, batch edit and version restore never
   clear it — an out work later lent keeps its box, the box cannot be archived, the next « Sortir » says « déjà sortie ».
The fix, one batch: a shared « where is it » read that walks up from a box to its building (the four screens, path bar
« Marseille › Coin broyage › MRS-1-3 », « sorti de … » shown), the stage rule keeping a box anywhere in a studio tree,
and `home_place_id` cleared when a work leaves Pem or is placed by any other writer (SQL, throwaway first, Pem's OK).
Then `SCAN_STORE_LIVE = true`. Adding boxes to `contact_place_lines` instead was rejected: boxes would show as addresses
on Pem's contact card.

Also from the review: the service worker precaches `public/` by default, so the 0.95 MB reader file is stored once on
every device that installs it (desk and phones) — kept, since it lets the Scanner read without network; to limit it to
phones that open the Scanner, exclude `zxing/**` from the precache.
