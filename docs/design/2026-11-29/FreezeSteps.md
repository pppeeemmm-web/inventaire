# Before the freeze — MasterPlan §5 steps 4, 7, 8, 9 + the Journal load time (plan for Pem)

Status: **plan, nothing built** (Pem « Yes, plan first », 2026-11-29). Freeze 2026-12-10, test week 10 → 17 Dec.
Read against live code and the live database on 2026-11-29. Each step is small; together about one batch.
SQL OKs are asked once, up front (list at the end); each file proved on a throwaway Postgres first.

## Step 4 — the checks that hold the principles (MasterPlan §5.4, BuildingPrinciples 2 and 6)

**Kind:** a check, not a screen. **Home:** `eslint-rules/` (beside `no-hardcoded-jsx-text`, `no-silent-catch`) and
`ship.ps1` / CI (the five checks become six). **No SQL.**

- **Today's debt (counted 2026-11-29):** 17 browser files (`'use client'`) write a table directly
  (`.from(…).insert / update / upsert / delete`): Audit, Fiscal, Inventory, Production, Themes, ConstellationCanvas,
  ContactsTab, OverviewCalendar, PipelineProcessModal, SessionJournalTab, SupplierHub, SystemTab, TeamPortalClient,
  DrawerContent, WorkForm, WorldMapTab, EnquiryClient (some hits may be `Set.delete` — the rule reads the call chain).
  69 calls to `revalidatePath('/atelier')`.
- **The rule:** `pem/no-browser-table-write` and `pem/no-new-atelier-refresh`, each with a baseline file listing
  today's debt by file and count. A new hit fails lint; the baseline may only shrink (a script refuses a baseline
  that grew). Nothing is rewritten now: the debt list is the work for after the pause.
- **Done when:** lint fails on a test file that writes a table from the browser, passes on main; the baseline is in
  the repo with today's 17 / 69; `ship.ps1` and CI run it.

## Step 5 (the open half) — Journal load time measured on the live site

- (The `?stream=0` « before » screens were retired 2026-11-30, `691b85b`; the old measurements stay as written.)
- Measure on `www.thepemworkshop.com` in Pem's Chrome: desk `/atelier/journal` (stream) vs `?stream=0` (the old day
  page, the « before »); phone `/hub` (stream) vs `/hub?stream=0`, at 390 px. Five loads each, median of time to
  the first day shown (a mark in the page) and total transferred. Read only, no code unless a mark is missing.
- **Done when:** the numbers are in `JournalDesign.md` and MasterPlan §5 item 5.

## Step 7 — usage count per tab (Pem: yes)

**Kind:** a count. **Home:** a new table — no existing one fits: `system_log` is the audit trail (kept, pruned by
rules), `broadcast_events` is posts. **SQL: yes.**

- `tab_use (day date, tab text, user_id uuid, n int, primary key (day, tab, user_id))` — one row per person per tab
  per day, a number, nothing else (no times, no pages, no device). Written only by the door `bump_tab_use(tab)`
  (definer, team only, upsert n + 1); read by admin only.
- The Atelier shell calls it once per tab opened (desk and phone), never in a loop; the phone `/hub` counts as
  « journal ». Fire-and-forget: a failed bump never blocks the screen.
- **Where Pem sees it:** Overview (admin) → a small card « Onglets — 30 jours »: tab, days used, opens, sorted. This is
  the input for the January « subtraction list » (§5 test week).
- **Done when:** opening tabs moves the count; the card shows 30 days; the team cannot read others' rows.

## Step 8 — receipts book export (« livre des recettes », micro-BNC)

**Kind:** a read + an export. **Home:** Fiscal (Revenus & dépenses), which already reads `payments`. **No SQL** (one
read of `payments` → `work_order` → party + works).

- **Columns (one line per payment received, refunds as negative lines on their own date):** date · payer (name) ·
  what (order ref + works #n titre) · amount · means (`method`) · reference (order ref / payment id). Year picker;
  CSV + PDF; a total per month and for the year; « 0 paiement » said plainly (today live: 0 payments).
- **Test data:** the Docker copy's mock year (the full test in the 10 → 17 Dec week) — live has no payment yet.
- **Done when:** the export on the copy matches its payments one for one; the phone opens it too (principle 10).

## Step 9 — « Ajouter une publication » (Instagram posted, by hand)

**Kind:** a record of what went out. **Home:** the existing `oeuvre_broadcasts` (one row per work per post:
platform, `external_url`, `broadcast_at`, `caption_final`, status) — written today only by the Make routes
(`app/api/inventory/broadcast/*`, 2 rows live). **SQL: yes** — a door, so a post with several works is written all
or nothing: `record_post(url, platform, posted_on, works[], caption)` (definer, team; refuses a URL already recorded
for that work; status « posted », `metadata.source = 'manual'`).

- **Where:** on the work card (« + Publication ») and in Diffusion: paste the Instagram link, tick the works (the
  card's work ticked first), date (today), caption optional. Each post becomes a line in the work's history
  (« Publié sur Instagram — lien »). Make keeps working unchanged.
- **Flow to check in the build:** readers of `oeuvre_broadcasts` — the three Make routes (confirm / feed / queue),
  Diffusion, the work card, version history / Journal if they show posts.
- **Done when:** a post with two works writes two rows in one go; a repeated link is refused by name; Make's rows
  still show.

## SQL to approve once (each proved on a throwaway Postgres, then live on Pem's word)

1. `tab_use.sql` — table + RLS (admin read) + `bump_tab_use(tab)` door.
2. `record_post.sql` — `record_post(...)` door on `oeuvre_broadcasts` (+ a unique (work, url) guard).

## Order

4 → 5 (measure) → 7 → 9 → 8 (its proof waits for the mock year). One commit per step, `flow-reviewer` on 7, 8, 9,
What's new for 7 (admin), 8 and 9. Then the freeze: no new feature until the test week is done.
