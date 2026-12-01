# The principles

Status: **reference — agreed with Pem 01/12.** Changed only with Pem. Summarised one line per rule in `CLAUDE.md`.
Companions: [method](./METHOD.md) · [plan](./PLAN.md). Read against the live database and the code on 2026-12-01.

**What the system is for** (Pem, 13/11 and 01/12): keep trace of the work in all its forms; « create links between
nodes and extract meaningful insights »; « a proper assistant to guide me, to remind me, to offer, to recall … to give
me some steps back by giving me meaning ». Meaning comes from connections, their weights and their directions.
« Have we built the world we need? Not the one we can, but the one we need. »

Three groups: **the graph** (what the system is), **building** (how anything is made), **the feel** (how it answers the
hand). Numbers 1–13 keep the meaning they had in the earlier principles page, so code comments still point right.

---

## A. The graph — five rules

**G1. One graph.** Every record is a node. Every connection between two records is a row in the one connection table,
whatever screen made it. A link saved anywhere lands there in the same instant, by the database itself — as themes,
groups and owners already do. There is no second home for links.
*Today:* 7 kinds of record are nodes (works, people, notes, ideas, themes, working groups, exhibitions); papers, books,
applications, events, Lab entries and places are not. The Journal's 162 links live in their own table and never reach
the graph.
*Held by:* a check — every table that joins two records is wired to the graph, or listed with its reason and Pem's OK.

**G2. Facts and guesses stay apart.** A connection says where it comes from: typed by Pem, typed by the team, or
computed by the PC. A guess stays marked as a guess. **A guess is never computed from another guess** — only from
facts and from the texts themselves. Every answer can show its chain (« proposed because this note names Turrell, and
Turrell's card is linked to this idea »).
*Held by:* the source is required on every connection; computed connections live in a layer only the PC writes, which
can be thrown away and rebuilt without touching a fact.

**G3. Pem's rating is the weight.** A proposal is answered on a scale of 0 to 5, one tap: 0 = no (kept, never shown
again), 5 = exactly. A rated proposal becomes a link at that weight. Hand-made links take the same scale. Along a chain
the weights multiply, so a weak link passes on little and a chain of weak links fades by itself. Some far-fetched
proposals are kept on purpose — « it gives me some distance » — and shown small.
*Today:* answers are ✓ / ✗ only; nothing reads them back; all 3 782 connections carry the same strength.

**G4. Nothing is left out, nothing is thrown away, and not everything is computed.** Every input is registered in the
graph the moment it exists — that is cheap. Every closeness the PC computes above its threshold and every answer Pem
gives is kept. The heavy computing is spent on priorities: the best few per node, never everything with everything.
Approximate is fine; it says so.
**Meaning is read by walking.** A few good links per node are enough, as between people (« within six connections you
can reach anybody »): from a note, look one, two, at most three steps away, weights multiplying on the way. The walk is
a way of reading the same table — no new store. Links that everything shares (owner, place of storage) are left out of
the walk, or every work would be two steps from every other. The rare link that joins two groups with no other tie —
the bridge — is looked for on purpose. A note linked to nothing has no path: for it the meaning vectors give the first
foothold.

**G5. The PC does the groundwork; the cloud holds the results; the screens only read.** Vectors, closeness, names,
weights and learning are computed on the PC in batches. Supabase holds the records, the connections and **everything
Pem types or decides**. Files — images, scans, papers — live in Cloudflare's storage, never in the database. A screen
reads stored numbers, and only on demand: a section unfolded, a search, a tap on a name, the Constellation. Never while
a page loads or while typing. The PC keeps nothing that cannot be rebuilt from the cloud, the Vault and the repository.
*Follows:* the free plans hold (database 69 MB of 500 today); page-by-page vectors of documents stay on the PC; if
space ever tightens, the old versions of works are the first thing to archive as files.

---

## B. Building — fourteen

1. The database holds the rule; the screen only explains a refusal.
2. One door per record, on the server: it checks who asks and writes all or nothing. No table write from a browser file.
3. A door tells the truth: refused, or nothing changed, is never « ok ».
4. Only doors are exposed; helpers are not callable from outside.
5. **A screen fetches what it shows.** Scrolling is welcome: the part in view is fetched, the next part arrives as you
   scroll. What is forbidden is fetching a whole list to show its first lines.
6. Reading is not saving: reads do not queue behind saves; a save returns the one thing that changed.
7. Counts are asked of the database, never computed from a loaded list.
8. One home per kind of thing. **The kinds are now nearly all there:** a new kind of thing needs a real case and says
   why no existing home fits.
9. **One log.** Everything that happens is a moment on one log — a note, a scan, a change to a work, a payment, a
   message from the system. Each thing keeps its home and its guards; the log is one *reading* over all the homes, never
   a second copy. The Journal is that log, filtered for the person looking: the sketchbook for Pem, each team member's
   own view, more later if ever wanted. A capture lands on the day's page.
   **Each item has its audience** — private, the team, or chosen people. The admin can reach everything, and everybody
   knows it; but opening someone else's private item is itself written on the log and that person is told.
10. Same doors, two designs: phone and desk through the same door, each face led by what the device does best. Some
    things are better done at the desk and others in the hand; neither device has to be good at everything, but
    neither is locked out.
11. **Look before building — at the frontier.** What exists in the device, in the system, and in the field: the
    internet, with sources, from the people who do it best today — for data, for speed, and for how a screen feels.
12. Scenario before build, proof on the throwaway copy before live. A line that fails is fixed and its own test run
    again; the full copy run is once per batch, and always before live SQL.
13. **One way to link, everywhere.** Wherever text is typed, a work, an idea or a person can be linked through one
    shared picker; the link is a real link **in the graph (G1)**, never only text. `#` and `@` are a way to call the
    picker, not something to look at: once picked, the symbol goes and the name shows as a link (italics). No match →
    « + Personne / + Œuvre » through their doors.
    **A link is always told apart by how it looks**, in three states: *linked* (italics — a real record, checked the
    moment it was picked), *proposed* (a quiet mark — the PC's guess on a plain name, waiting for Pem's rating), and
    plain text (nothing). To try in the design: suggestions as one types, the way a code editor completes a word after
    a few letters, with no symbol at all — a light look-up in the names already known, never a computation (G5).
    Also to try (Pem 01/12): **one call for everything** — a dot typed straight before a word (« .turr ») looks in
    every kind at once: people, works, ideas, places, papers; `#` and `@` stay as the narrower calls. On Pem's phone
    the dot sits beside the spacebar, one tap — which is the point: going quick. The list only suggests; Pem chooses.
14. **A build removes what it replaces — when it is safe.** Every plan lists what it retires: screens, switches, tests,
    pages. What is safe goes in the same build; the rest is listed and goes at the monthly tidy. Every deletion has
    Pem's OK. Nothing old is left to resurface.

### The map of homes (principle 8)

When Pem asks for something, the answer starts with « this is that kind, it lives there, here is what changes ». If it
cannot, it says why a new home is needed — before building. A kind is a label and a view is a read: a change of mind
costs a label or a view, not a table.

| Kind of thing | Home | Notes |
|---|---|---|
| A moment of the day: a line, a voice note and its transcript, a photo, a scan | The day's page of the Journal (`journal_entry`, `voice_note`, `inspiration_photo`) | Home the moment it is taken; sorting later = adding a link or a kind, never moving it. No separate inbox. |
| An idea, a conjecture | Idées (`concept`) | A moment can become an idea; the idea keeps the link to its moment. |
| A thought on the creative process itself | The day's page, kind « process », with its own view | Pem 21/11: « not an idea like the others ». |
| A remark on a work | The work's notes (`note_line`) | Also shows on the day's page it was written. |
| How a work was made (materials a restorer must know) | A remark on the work, kind « materials / making », said by voice at the easel | |
| A change to a work | The work (`Oeuvres`, `tblImage`) through `saveWork` | The day's page shows it from the version history. |
| A condition or restoration point | `condition_report` | |
| **A link between two things** | **The graph's connection table (`tblrelations`), whoever made it (G1)** | The Journal keeps its screen and its door (`journal_entry_link`); what it saves reaches the graph at once (plan, step 3). Facts and guesses told apart (G2). |
| Studio work to do on a work | `work_action` | |
| Any other task | `studio_task` | |
| An improvement to the app, a bug | Kaizen (`kaizen_item`) | Upkeep, never on the creative side. |
| A person, an organisation | `Contact` through `saveContact` | |
| A dated fact about a person with no life of its own (call, visit, mail, thanks) | `moment` | |
| A sale, loan, deposit, gift | `work_order` (+ lines, `payments`, `shipment`) | Keeps its guards. |
| An event, a call for entries | `suivi_process` (+ `event_work`, `event_contact`) | |
| A paper | The Vault (`document`) | Every paper points to its record. |
| A place — an address, a room, a rack, a box | `place` (a tree; people through `contact_place`) | |
| A design reference (site, exhibition look) | its own place, never mixed with ideas (Pem) | |

### Phone and desk (principle 10)

- **The phone is a full terminal, not a trimmed version**; it is led by what a thing in the hand does best: taking in —
  picture, voice, writing, remark. **The desk** is led by room, a mouse, search: reading, seeing at a glance,
  connecting, reviewing.
- **Pem's iPhone SE 2020:** no Action Button; Back Tap can run a Shortcut that opens the capture page; a second
  home-screen icon may keep its own sign-in, so it is a Shortcut into the one installed app; no web « share target » —
  the share sheet reaches the hub through a Shortcut; recording runs only while the page is in front; a note taken
  with no signal needs a queue on the phone.

---

## C. The feel — six rules (from Pem's 60 reports of 20/11 → 01/12 and his reading of 01/12)

« The UX is about ease, efficiency, focus on the data we need to focus on. » « Loading time is the result of good
construction. »

**F1. Every tap answers.** Something visible changes at once, or the refusal is said; only the thing that changed is
fetched again, never the page. **A tap never hides or moves something else.**
*Reports #74, #77, #85, #92, #94; the delay on ✓ / ✗.*

**F2. A list folds.** Done, discarded and reviewed things leave or collapse; proposals stay small. Less scrolling is
better, and where it cannot be avoided it is smooth (principle 5). *Reports #58, #70, #75, #78.*

**F3. A thing says what it is.** A title is never alone: a glimpse, a kind, one name per kind of thing across the app.
*Reports #67, #68, #73, #76, #79, #82.*

**F4. Everything links.** Wherever a thing is shown, it can be linked from there — principle 13 seen from the hand.
*Reports #57, #69, #83.*

**F5. The data leads.** What Pem came to see is the largest thing on the screen. Badges, who-did-what, counters and
controls are small and to the side; there is a scale, and it is the same everywhere.

**F6. Open on top, never away.** A preview, a hover, a card over the page — the depth of the screen — is used before
leaving the page. Closing it returns exactly where one was. When a new tab is what is wanted, every link is a real
link: the middle button or Ctrl-click opens it beside. On the desk, hotkeys and the mouse's other gestures (long press,
right and middle buttons); on the phone, what the device offers (long press, Back Tap, the share sheet). Which gestures
are worth using is part of the survey; a gesture is a shortcut, never the only way to reach something.

*Held by:* one shared piece per rule, used everywhere, with a check (the link field and the work thumbnail are already
held this way); a survey of the state of the art before the pieces are built (principle 11); and a walk through the
screen as Pem before every review.

---

## D. Where the system goes — the test for anything queued

The kinds of things are there. What is missing is not another field. Every item in `TODO.md` and `PLAN.md` is
held against three questions, and waits if it answers none:

1. **Does it connect?** — the graph (A).
2. **Does it give back?** — maps, timelines, digests, dossiers, the speech about the work: the system takes in a great
   deal and returns little. « Vision builds constellation, maps, connections, and useful things like timelines, to
   raise the value of the data or to put it in perspective. »
3. **Does it remove?** — a screen, a step, a wait.

**The tabs stay as they are** (Pem 01/12: « I changed almost everything recently, we're gonna leave it to settle for a
while »). Two observations of his are kept for when they are looked at again, nothing more:
- The sidebar's sections can suggest differences that are not real: « Field » is not a kind of thing, and production
  tasks and the Pipeline are close kin (both are steps on works towards an end).
- The sections could one day mirror the three streams — creative, business, operations (the three « halls »,
  `STRATEGY.md`).

Real teamwork — and any wider audience — stands on the audience rule of principle 9.

---

## E. Already designed

Principle 9's « one reading over every home » is `VirtualMoments.md` (26/11, « Moments as a way of reading », open in
TODO §3) — the principle names what that design builds.
