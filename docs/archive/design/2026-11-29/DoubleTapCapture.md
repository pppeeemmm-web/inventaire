# Double tap → one input box with three forks — design for Pem

Now (2026-11-29): **built on Pem's answers (§6) and « now », proved on the throwaway copy (`tests/capture-fork-box.spec.ts`,
4 of 4); to try on Pem's iPhone** — the microphone start and the Back Tap can only be proved there. As built, two
differences from §3: the line and the recorder do not live inside the box — touching the line opens the writing sheet
« Écrire » opens (keyboard up), touching 🎙️ opens the recorder « Vocal » opens (recording starts) — the fallback of §7,
one more card on screen, each door kept whole; so no typed text is kept by the box itself (the writing sheet already
refuses to close on a started text). 📄 opens the phone's chooser at once and carries the pictures to the document
screen. The double tap works on every phone screen that shows the bar. The status line below is the original.

**Fault found on the live site the same day (Pem: « nor is the double tap working … the usual writing card that's
open »):** Pem's double tap is the iPhone's Back Tap, whose Shortcut still opens the old address with `?write=1`; the
first build only answered the new `?capture=1` and left the old address on the writing sheet, and its test never
opened the old address. Fixed: an address with `?write=1` the page is **opened with from outside** now opens the box
(the Shortcut needs no change); the app's own « Écrire » moves and a mention (`?write=#1234`) keep the writing
sheet. The in-app double tap also accepts a slower, wider finger (two taps within ½ s and 44 px). Lesson kept in the
test: the spec opens the address Pem's phone really opens.

Status: **design, nothing built** (Pem 2026-11-29: « opening a writing note is stupid, do input box choice as described
before », then « Yes, design it »). Split out of [`FlowStreams.notes.md`](../../../design/inputs/FlowStreams.notes.md), where it was
parked with the three timelines; this note stands alone and needs none of them. Mockup:
[`DoubleTapCapture.mockup.html`](./DoubleTapCapture.mockup.html) (open it on the phone, double tap the page).
Read against live code 2026-11-29 (`aa5d3b9`). Pem's own words of 28/11 are not in the repository: §6 lists what I
could not settle from the notes.

## 1. Which kind of thing, which home, what changes

- **Kind:** a way in to capture doors that exist. No new record, no new door, no SQL.
- **Home:** the phone input bar (`components/shared/PhoneInputBar.tsx`), which already owns the writing sheet, the
  recorder and the document link.
- **What changes:** a double tap no longer decides for Pem that the capture is a written note. It opens one small box,
  just above the bar, that holds the three forks at once — **note · voix · document** — and the first touch inside it
  chooses.

## 2. Today (seen in the code)

- No double tap exists inside the app: no handler anywhere on the Journal or the hub.
- The fast way in from outside is an address. `?write=1` opens the writing sheet (`DayWriteSheet`) with the keyboard
  up; `?review=1` opens the bug / idea sheet (the triple Back Tap). A double Back Tap pointed at `?write=1` therefore
  lands in a writing note every time — the behaviour Pem calls stupid: the phone chose before Pem did.
- The bar's four buttons (tap = do, hold = choose, [`PhoneBarTapHold.md`](../2026-11-27/PhoneBarTapHold.md)) stay as
  they are: they are the way in when the thumb is already on the bar.
- Use, live, last 90 days (same count as that note): voice notes 22, photos 21, typed notes 7. Writing is the least
  used of the three, and it is the one a double tap opens.

## 3. The box

One box, one line high, sitting on the bar. Nothing is chosen when it opens and the keyboard stays down.

```
┌───────────────────────────────────────────────┐
│  Écrire sur aujourd'hui…              🎙️   📄 │
└───────────────────────────────────────────────┘
```

| Touch | What happens | Door (exists) |
|---|---|---|
| The line | The keyboard rises, the line grows as Pem types; `#` and `@` open the shared picker; « Envoyer » writes the line on today's page | the writing sheet's own save (`DayWriteSheet`) |
| 🎙️ | Recording starts at once, in the box: a timer, ⏸ pause, ■ stop. Stop saves the voice note on today's page | the recorder the bar's « Vocal » button starts (`onVoice`) |
| 📄 | The iPhone's own chooser opens (take a photo · photo library · choose a file); the picked file goes to the document capture | `/atelier/capture?mode=doc` |
| Outside the box, or a swipe down | The box closes. Nothing is written | — |

Rules:

- **No fork is taken by default.** The box never raises the keyboard and never starts the microphone by itself.
- **Recording needs the touch on 🎙️.** iOS refuses a microphone that starts without a touch on the page, so a Back Tap
  can never start a recording alone; the box makes that one touch the only one.
- **One box, no card inside a card.** The line and the recorder live in the box itself; only the document fork leaves
  it (the iPhone's chooser, then the document screen that exists).
- **Typed text is kept** if the box is closed by mistake: it comes back with the same text until it is sent or
  cleared (kept in the page, not saved).
- Phone contract: 375 px wide, no sideways scroll at 360; each of the three targets ≥ 44 px; the box sits above
  `--pem-phone-bar-h` and the safe area; with the keyboard up it follows the keyboard.

## 4. Where the double tap works

| Where | How | Note |
|---|---|---|
| Inside the app, on the phone | A double tap on the Journal stream, on a place that is not a link, a button, a picture or a text field | A single tap keeps doing what it does. Double-tap zoom is switched off on the stream so the gesture is free (`touch-action: manipulation`) |
| Outside the app | Back Tap (two taps on the back) → a Shortcut → the hub address with `?capture=1` | The address opens the box on any phone screen of the hub. `?write=1` keeps opening the writing sheet for the links that mean « write » |
| The desk | Not in this build | The desk reaches the same three doors from the composer at the top of today's page; the over-any-application hotkey is its own open item (TODO « Now ») |

Proposed default: the in-app double tap on the **Journal stream only** (the phone's home), and `?capture=1` on every
phone screen. A double tap on every screen would fight with the lists and cards that already use a tap.

## 5. Scenario — steps Pem can check on the phone

1. On the Journal, double tap an empty part of the page → the box appears above the bar, keyboard down, nothing
   recording.
2. Touch 🎙️ → the timer runs at once. Speak, touch ■ → the box closes, the voice note is on today's page.
3. Double tap again, touch the line, type « essai #1189 », « Envoyer » → the line is on today's page, linked to
   work 1189.
4. Double tap, touch 📄 → the iPhone asks photo / library / file; pick one → the document screen opens with it.
5. Double tap, touch outside → the box closes, nothing is written.
6. Lock the phone, unlock, tap the back twice (the Shortcut now points at `?capture=1`) → the hub opens with the box
   up, no keyboard, nothing recording.
7. Type three words, close the box by mistake, double tap → the three words are still there.

## 6. What I could not settle — four questions (answered by Pem 2026-11-29)

Pem: 1 « everywhere » · 2 « The iPhone's chooser » · 3 « Unchanged » · 4 « now » (a stated exception to the freeze).

1. **Where:** the Journal stream only (proposed), or every phone screen?
2. **« Document »:** the iPhone's own chooser (photo, library, file — proposed), or the camera straight away?
3. **The bar's « Écrire » button:** unchanged (proposed: it means « write », the keyboard comes up), or does it open
   this box too?
4. **When:** this is a new feature. Build after the test week (17 Dec), or now as a stated exception to the freeze?

## 7. Flow trace (for the build — no data changes)

- **Input:** a double tap on the stream, or `?capture=1` on the address, or the event the bar already listens to.
- **Writers:** unchanged — the day line save of `DayWriteSheet`, the voice note upload behind `onVoice`, the document
  capture page. The box calls them; it writes nothing itself.
- **Triggers:** none touched.
- **Readers:** unchanged — today's page of the stream, the desk Journal, « à trier », search.
- **Files, as read today:** `components/shared/PhoneInputBar.tsx` (a `forkBox` state beside `writing`, `?capture=1`
  read where `?write=` is read); a new `components/shared/CaptureForkBox.tsx` (the box; the line reuses the writing
  sheet's field and save, the recorder reuses the voice sheet's); the phone stream component (the double tap, with
  the exclusions of §4); copy FR + EN in one messages module; a What's new line; the Aide chapter of the phone bar.
- **Check before coding:** whether the recorder and the write field can be lifted out of their sheets without
  copying them — if not, the box opens each sheet already in its state (recording started, or keyboard up), which
  keeps one writer each and costs one more card on screen.
- **Proof:** a spec on the throwaway copy (`@writes`): box opens on a double tap with nothing focused and nothing
  recording; a typed line lands on today; `?capture=1` opens it; the phone guard at 375 px. The microphone and the
  Back Tap can only be proved on Pem's iPhone.

## 8. Risks

- **A double tap while scrolling** opens the box by accident → it opens only when both taps land within 300 ms and
  12 px of each other, and never from a tap that ended a scroll.
- **Text selection:** a double tap on a word selects it on iOS. The stream's text keeps that; the box opens only from
  empty space between and beside the cards.
- **Back Tap unreliable** (it failed on Pem's first try, a thick case can stop it): the in-app double tap does not
  depend on it.
- **Size:** small — one new component, two files touched, no SQL. The unknown is §7's « check before coding ».
