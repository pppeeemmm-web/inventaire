# Works in boxes — every screen says where a stored work is (plan for Pem)

Status: **plan + mockup ([`WorksInBoxes.mockup.html`](./WorksInBoxes.mockup.html)), answered by Pem 2026-11-29, nothing built.** Pem 2026-11-28
« Yes, plan it ». Follows [`QrLabels.md`](./QrLabels.md) §20: « Ranger » / « Sortir » are built and switched off
(`SCAN_STORE_LIVE = false`) until this lands. Readers read on `origin/main` and the live database, 2026-11-28.

## 1. Kind, home, what changes

| | Answer |
|---|---|
| **Kind** | A **read**: « where is this work » = its holder's address line + the path inside it (« Marseille Atelier › Coin broyage › MRS-1-3 »), and « sorti de … » when it is out of its box. Plus **two database rules** about the existing pointers. |
| **Home** | Existing: `Oeuvres.place_id` / `home_place_id`, the `place` tree, `contact_place_lines` (a holder's addresses). No new table, no new column. |
| **What changes** | One shared « where » helper used by the 4 screens that show a work's place; the studio places loaded once beside the addresses; the stage rule keeps a work in its box; `home_place_id` is cleared by the database when another writer places the work; then « Ranger » / « Sortir » switched on. |

Why not add boxes to `contact_place_lines` (the list the screens read today): boxes would then show as addresses on
Pem's contact card, in order address pickers and on the Carte's people pins. The list stays « a person's addresses »;
boxes hang under them.

## 2. The rule (one place, used by every screen)

`lib/places/work-where.ts` — `whereOf(work, addresses, studioPlaces)`:
1. The holder's own line for `place_id` (as today) → that line, no path.
2. Else walk up from `place_id` through the studio places until a place the holder has a line for (the place itself
   or its building) → that line + the path walked (« Coin broyage › MRS-1-3 »), codes shown when a place has one.
3. Else (a studio not linked to Pem as an address, e.g. Tooreeney) → the studio's own name, town and coordinates +
   the path.
4. `home_place_id` set → « sorti de MRS-1-3 » after it.
Returns `{ text, town, country, lat, lng, path[], out }` — text for lists and exports, town / coordinates for the map.

**Studio places loaded once:** the shell's post-paint bundle (`fetchAtelierShellPostPaint`, beside
`contact_place_lines`) adds the live studio tree: id, parent, name, code, kind, town, country, lat, lng — a few hundred
rows at most (reference data, like themes). Work rows add `home_place_id` to what the shell reads.

## 3. Flow trace

**Writers of `place_id` / `home_place_id`** (unchanged unless said): `place_works` (scan door, live), `saveWork` (form,
drawer; non-admin → « à valider »), batch edit, orders (`orders-actions.ts`: works leaving Pem), sale cascade
(`cascade-actions.ts:338` copies the place), version restore (`version-actions.ts`), `oeuvre_location_by_stage`
(trigger), `contact_place` link trigger for other holders.

**Readers and what changes**

| Reader | File | Today with a box | Change |
|---|---|---|---|
| Work card / drawer « Où » | `WorkDrawerPipelineSection.tsx:238-247` | blank | `whereOf` text, path bar, « sorti de … » |
| Place picker (drawer, form) | `LocationAddressPicker.tsx`, `WorkForm.tsx:190`, drawer `:499` | shows « any »; a pick clears the box | the current box shown as the selected first option (« MRS-1-3 · Étagère 3 — actuel »); choosing an address moves it out, as asked |
| Œuvres list « Où » column, sort, export column | `Inventory.tsx:236-245, 369, 891, 943` | « Pem » only | `whereOf` text (without « sorti de », Pem 2026-11-28) |
| Œuvres phone list | `InventoryPhone.tsx` | does not show the place | no change |
| Reports + their CSV / XLSX / PDF | `lib/reports/works-table.ts:229`, `Reports.tsx:138` | empty place | `whereOf` text |
| Carte « Œuvres » | `WorldMapTab.tsx:553-563` | a box of another studio → Pem's main town | `whereOf` town / coordinates |
| Équipement « Œuvres ici » | `place-actions.ts listPlaceWorks` | an out work vanishes | out works listed under « sorties », with where they are now |
| Audit rule 9 / « lieu non relié » | `work-rules-checks.ts:150`, `rules-actions.ts:130` | Marseille boxes fine (compares the building, linked to Pem); a box at **Tooreeney / Waterford is flagged**: those two studios are not linked to Pem as places (live 2026-11-28) | none in code — link Pem to the two studios (question 4) |
| Order sheets / PDFs | `orders-actions.ts:1291` (`placeAddressLine`, walks to the building) | fine | none |
| Version restore | `version-actions.ts:113` | restores `place_id` only, keeps a stale « sorti » | restores `home_place_id` too; the stale comment fixed |
| Archive export | `scripts/archive-export.mjs` | exports both columns | none |

**Triggers on `Oeuvres` touched:** `oeuvre_location_by_stage` (rule A below), new `oeuvre_home_place_clear` (rule B);
`snapshot_oeuvre` and `oeuvre_history` unchanged (a move is a version, as today).

## 4. Database rules (SQL, throwaway copy first, Pem's written OK before live)

**A. The stage rule keeps a work in its box** (Pem 2026-11-28: works follow the artist unless sold — so only a box is
kept, a work at the top of a studio still moves as today). Today, when a work of Pem's changes stage (status, catalogued, photo), the
rule moves it to Pem's place labelled for that stage (« atelier » / « principal ») unless it already sits inside that
place's tree. A box in another studio is not inside → the work leaves its box silently. New: a work whose place is a
**zone, piece of furniture or box of any studio** stays where it is. (A work at the top of a studio is question 1.)

**B. « Sorti de … » never goes stale.** The database clears `home_place_id` when the work leaves Pem (holder ≠ Pem), or
when another writer changes its place without touching `home_place_id` (an order, the form, batch edit). The scan door
sets both on « Sortir » and clears it on « Ranger », so it is not affected. With it, an out work lent to a gallery no
longer blocks archiving its old box and the next « Sortir » does not answer « déjà sortie ».

Both proven on the throwaway copy and on the stress copy (real triggers, rolled back) before asking.

## 5. Scenario (steps Pem can check, after it lands)

1. Scanner › « Ranger » → scan MRS-1-3 → scan #1234 → « enregistré ».
2. Œuvres list: #1234 « Où » = « Pem · Marseille Atelier › Coin broyage › MRS-1-3 ».
3. Open #1234: « Où » shows the same path; the picker shows « MRS-1-3 · Étagère 3 — actuel ».
4. Carte « Œuvres »: #1234 in Marseille. A work in a box at Tooreeney: in Tooreeney.
5. Change #1234's status (« Disponible ») → it stays in MRS-1-3 (rule A).
6. « Sortir » → scan #1234 → « sortie de MRS-1-3 »; the work card shows « sorti de MRS-1-3 » (not the list, Pem 2026-11-28); Équipement › MRS-1-3 lists
   it under « sorties ».
7. Lend #1234 through an order → « sorti de » disappears (rule B); MRS-1-3 can be archived once empty.
8. Report « Inventaire » → the place column carries the path; its PDF too.

## 6. Build steps (one batch, each a local commit)

1. SQL `works_in_boxes.sql` (rules A + B) + test; throwaway + stress proof; **Pem's written OK**; live.
2. `whereOf` helper + studio places in the post-paint bundle + `home_place_id` in work rows.
3. The four readers (drawer + picker, list, reports, Carte) + version restore.
4. Équipement « sorties »; the « ⏳ n en attente » badge in the hub menu (scans waiting on the phone).
5. `SCAN_STORE_LIVE = true`.
Checks: typecheck, lint, i18n, `flow-reviewer` on the diff; the Œuvres list and drawer in Chrome at desk and 390 px;
one real « Ranger » of a work Pem names, then « Sortir », then back — with Pem watching.

**Overlap:** `Inventory.tsx` and the phone Œuvres files were changed today by the Œuvres session (on `origin/main`): this
batch starts from `origin/main`, in a fresh worktree.

## 7. Pem's answers (2026-11-28)

- **Tooreeney, Waterford:** « those places don't hold works unless I lost them — they were rental places ». Former
  studios. Rule 3 of §2 stays (a box there would still read « Tooreeney › … »), but it is not expected to happen.
- **Q1 — « works follow the artist if they are not sold, as a general practical rule ».** So today's stage rule is right
  for a work at the top of a studio (it goes to Pem's current place). Rule A only protects a **box** (zone, furniture,
  box) — a deliberate placement — from being undone by a stage change.
- **Q3 — « sorti de … » only on the work card for now.** Not in the Œuvres list column (mockup panel 1 shows it — to be
  dropped at build).
- **Q4 — link them « where he used to work ».** Not as live links: as **past** links (role « travaillait ici », with an
  end date), recorded with the active-studio design (QrLabels.md §11: Tooreeney and Waterford = inactive studios). No
  live link → nothing to change for this batch; a box there would be flagged, which is right for a place Pem left.
- **Q2 — « Move it out » (Pem 2026-11-29):** the « Lieu » menu on a work in a box shows the box as its current choice;
  picking an address moves the work out of the box to that address (through the form's door, as today; rule B then
  clears any « sorti de »). The menu stays a way to move a work without the phone.

## 8. Questions for Pem (quick-fire)

1. For the past links to Tooreeney and Waterford: the years you worked there (roughly is fine)? — for the
   active-studio design, not needed for this batch.

**The plan is complete for this batch:** build steps §6, SQL rules A + B to prove then ask for the written OK.

## 9. Questions asked on 2026-11-28 (answered in §7)

1. A work at the **top** of a studio (Tooreeney, not in a box) when its stage changes: stay in Tooreeney, or move to
   Marseille as today's rule does?
2. The place picker on a work in a box: is « choose an address = takes it out of the box » right, or should the
   picker refuse while it is in a box (« use the Scanner »)?
3. « Sorti de … » shown in the Œuvres list column too, or only on the work card?
4. Tooreeney and Waterford are not linked to you as places (Marseille is). Link them to your card (role « travaille
   ici »), so works stored there are not flagged « lieu non relié » and read « Pem · Tooreeney › … »? (Two rows on your
   card, through the existing people-places door — a data change, asked before it is made.)
