# F6 slice 1 — step 0 report (side session f6-step0, 2026-12-02)

Brief: « Step 0 of F6 slice 1 » (mock + phone spike). All work left UNCOMMITTED in worktree
`app-worktrees/f6-step0-a48668` (branch `claude/f6-step0-a48668`).

## 1. Mock-up

`docs/design/2026-12-02/OnTopCard.mock.html` — static, app tokens from `app/globals.css`, Sofia Sans + Instrument Serif.
Light by default (Pem's `/hub` runs `data-theme="light"`, seen in the spike), button top right switches to dark.
Six frames, each labelled FR + EN: 1 desk work side card (G2) · 2 folded strip (G3) · 3 person two-deep over the work (G6) ·
4 phone sheet 85 % · 5 phone peek strip 64 px over the input bar · 6 phone close by tap on the visible top.
Header of each card = kind badge + name (F3); grip, ↗ open in tab, ⇲ fold, × never covered; no dimming on desk.

Screenshots (this folder): `mock-1-desk-work-side-card.jpg`, `mock-2-desk-folded-strip.jpg`,
`mock-3-desk-person-over-work.jpg`, `mock-4-6-phone-sheet-peek-close.jpg` (+ `dark-*` versions).

## 2. Phone spike (Q1, option A) — evidence only

Files (spike, keep or drop):
- `app/hub/spike-work-card-actions.ts` (new) — one server read on the tap: `is_team` → work (`fetchOeuvreById`) +
  `fetchAtelierShellPostPaint` + the work's theme / group ids + `is_admin`, with timing / size measure.
- `components/hub/SpikeWorkCard.tsx` (new) — capture-phase click on any `/atelier/inventory?work=N` link on `/hub`
  (plain left click only) → read + `WorkDrawer` via `dynamic()` / `import()` in parallel, both started by the tap.
- `app/hub/layout.tsx` — mounts `<SpikeWorkCard />` (2 lines + import).
Typecheck clean. Not lint-checked, not for landing as is.

Measured on the dev server (`npm run dev`, PC → live Supabase, read only), browser pane at 375 px.
**No 4× CPU slowdown**: the pane has no CPU throttle control — not measured.

| | value |
|---|---|
| `/hub` first load: extra requests from the spike | **none** (no WorkDrawer chunk, no spike read; the 2 `POST /hub` are the page's own) |
| tap → card visible, clean page (3 runs) | 1 930 / 2 253 / 2 155 ms |
| of which server read | 1 651 / 1 752 / 1 866 ms |
| server breakdown | `is_team` 160–260 ms → work 690–920 ms → lookups 1 750–2 100 ms |
| each lookup alone | **addresses (`contact_place_lines` view) 1 544 ms**; nonBusiness (3 serial reads) 507; contacts 279; place 297; technique 279; getUser 133 |
| payload (JSON) | work 1.2 KB; contacts **15.6 KB**; addresses 10.4 KB; all others < 1.2 KB each; total ≈ 32 KB, **6 KB on the wire** |
| drawer code (dev, unminified) | 2.4 MB wire / 9.7 MB decoded — dev only, see prod below |
| drawer code (production build, `next build` exit 0) | 16 chunks, **808 KB raw / 229 KB gzip** (upper bound: some chunks may be shared with what `/hub` already loaded). `/hub` first load JS stays 354 KB (the drawer is not in it) |
| second tap while a card is open | 7.0–7.7 s: the open drawer fires ~9 server actions of its own (images, palette, sessions…) and Next runs server actions one at a time, so the card read queues behind them (principle 6) |

Contacts are **not** large (≈ 15 KB, 0.3 s). The slow part is the addresses view.

## Recommendation

**A, with the lighter read**: the tap door returns the work + the small lookups (techniques, supports, formats, themes,
statuses, groups, presentations, contacts list, the work's theme / group ids) and **no addresses**; the location picker
(`WorkDrawerPipelineSection` → `LocationAddressPicker`, the drawer's only user of `addresses`) loads the addresses when it
opens. Expected: drawer read ≈ work + nonBusiness ≈ 0.7–0.9 s from this PC; on Vercel (next to Supabase) well under that.
Also: the card read must not be a server action queued behind the drawer's own reads — make it a GET route handler
(allowed exception needs a stated reason in SITE_MAP §4) or cache the lookups once per `/hub` visit after the first tap,
so a second tap pays only the work (~0.2 s on Vercel).
The real `WorkDrawer` opens full screen on the phone today (see `spike-hub-375-real-workdrawer.jpg`): the G2 sheet
(85 %, page top visible) is the `OnTopCard` frame's job, not the drawer's.
B stays the fallback if Pem finds A slow on the iPhone SE after the lighter read.
