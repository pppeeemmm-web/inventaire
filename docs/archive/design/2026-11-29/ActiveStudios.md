# Active studios — an address becomes a studio, active from / until (design for Pem)

Status: **design + build, SQL proven on the throwaway copy, then applied on live 2026-11-29 (Pem « Apply both »); screens landed with it.** From the
sketch in [`QrLabels.md`](../2026-11-28/QrLabels.md) §11 (Pem 2026-11-28: « transform an address into an active
studio — a 6-month residency »; second round: « for the moment, only I can decide » → admin only). Read against live
code and the live database (read only) on 2026-11-29.

## 1. Kind, home, what changes

| | Answer |
|---|---|
| **Kind** | A studio is **a place** (kind `studio`, three live: Marseille Atelier inside the address « Principal », Tooreeney, Waterford). « Active » is **a read** of two dates against today — never typed, never stored. |
| **Home** | `place` (exists). The date pair already has a name and readers: `valid_from` / `valid_to` from [`place_validity_dates.sql`](../../../../supabase/sql/place_validity_dates.sql) (written for rule R3 « place vs date », **never applied**; `placeFitsDate` and the creation-place pickers already read them and no-op while they are missing). One pair, one meaning: « the place was in use from / until ». A residency's works: `work_period` (exists: `default_place_id` = the creation place of works of that period). |
| **What changes** | (1) the column pair goes live (+ « only Pem changes it », held by the database); (2) one door `make_studio` — an address → a studio inside it, its dates, and if asked a period pointing at it, all or nothing; (3) one door `set_place_active` — a studio's dates (Tooreeney, Waterford: past dates Pem enters); (4) Équipement lists active studios first, the others folded under « Anciens ateliers (n) »; (5) the creation-place pickers list active studios first. |

No new table, no new screen. Why no `is_active` column: it would be typed, and go stale the day a residency ends.

## 2. Survey (principle 11)

- **Field:** not web-researched in this session (unverified). The usual pattern for dated things is a from / until
  pair with « current » derived from today, which is what the R3 file already chose.
- **Device:** the phone and desk share `EquipmentView` (one component, phone-first layout); the address card is the
  contact editor's « Adresses » tab (desk + phone, `ContactEditorPanel`).
- **System:** `place.kind = 'studio'`, `place_tree` trigger fills `root_id`; `contact_place_lines` gives each address
  row its `building_id` (the address place); `work_period` + `work_period_sync_years` trigger. RLS on `place` = team.
  `is_admin()` = Pem.

## 3. Decisions (each open to Pem's « no »)

1. **One studio per address** (a direct child). « En faire un atelier » on an address that already has one shows its
   name and « Voir dans Équipement » instead (Principal → Marseille Atelier).
2. **The studio copies the address's town, country, street and coordinates** (map, search « made in », the Carte stay
   right). The address stays the contact's address: nothing on it changes.
3. **No dates = active.** Marseille stays active with no dates; Tooreeney / Waterford show active until Pem enters
   their past dates (one tap each in Équipement).
4. **Today** = the device's own date (Pem in Ireland or in France sees the same day he lives).
5. **Only Pem** creates a studio and sets or changes any place's dates — the database refuses anyone else (`42501`),
   the screens only hide the buttons from the team. The team still adds shelves and boxes inside any studio.
6. **The period is offered, not forced**: in the « En faire un atelier » sheet, « Commencer une période ici » is ticked
   when a start date is given; its name proposes « Résidence <ville> <année> ». Needs a start date (a period always
   has one).
7. Inactive studios stay **scannable and printable**: a QR on a shelf in Tooreeney still opens it.

## 4. Mockup (phone 375 px; desk = same sheet, wider)

```
Contact « Pem » › Adresses                     Équipement (root)
┌───────────────────────────────────┐          ┌───────────────────────────────────┐
│ Libellé   Résidence Cité des arts │          │ Équipement                        │
│ Ville     Paris    Pays  France   │          │ ┌───────────────────────────────┐ │
│ Rue       18 rue de l'Hôtel de V. │          │ │ Marseille Atelier         212 │ │
│ ─────────────────────────────────│          │ │ Atelier · actif               │ │
│ [ En faire un atelier ]   (admin) │          │ ├───────────────────────────────┤ │
└───────────────────────────────────┘          │ │ Paris Atelier              0  │ │
         │ tap                                 │ │ Atelier · actif jusqu'au 31/05│ │
         ▼                                     │ ├───────────────────────────────┤ │
┌─ En faire un atelier ─────────────┐          │ │ ▸ Anciens ateliers (2)        │ │
│ Nom    [ Paris Atelier         ]  │          │ └───────────────────────────────┘ │
│ Code   [ PAR ]  (facultatif)      │          └───────────────────────────────────┘
│ Actif du [01/12/2026] au [31/05/2027]        Studio node (admin)
│ ☑ Commencer une période ici       │          ┌───────────────────────────────────┐
│   Nom [ Résidence Paris 2026 ]    │          │ ← Retour   Tooreeney Atelier      │
│ ───────────────────────────────── │          │ [TOO]  Atelier   [Étiquettes]     │
│ [        Créer l'atelier        ] │          │ Inactif · 2009 – 2014  [Dates]    │
└───────────────────────────────────┘          └───────────────────────────────────┘
```

Every button ≥ 44 px; sheets are the existing `PhoneSheet` (sticky footer with the safe-area inset).

## 5. Flow trace — every reader of places of kind studio and of the date pair

Input: Pem's tap → `makeStudio` / `setPlaceActive` (Server Actions, admin check) → SQL doors `make_studio` /
`set_place_active` (security definer, `is_admin()`, all or nothing) → writes `place` (one insert or one update),
`work_period` (one insert, optional). Triggers: `place_tree` (root_id = the address), `trg_place_studio_admin`
(new: refuses a non-admin studio or date change), `work_period_sync_years`, `graph_work_period_text_dirty` (search
re-index of all works when a period is added — as today for any period).

| Reader | File | Changes? |
|---|---|---|
| Équipement tree (phone + desk) | `equipment-actions.ts` `studioTree` / `listEquipment` → `EquipmentView.tsx` | **Yes**: reads the dates, sorts active first, folds the others, shows « actif / inactif · dates », admin « Dates » sheet. Returns `isAdmin`. |
| Équipement « + Lieu » (zone / furniture / box) | `addStudioPlace` | No: adds under the place you are in; a studio is reached from the sorted root list. Team may still add inside any studio. |
| Labels, QR address, scanner, list export | `place-actions.ts` (`studioTree`, `buildPlaceLabels`, `resolvePlaceRef`, `placeHeader`, `exportPlaceList`, `place_works`) | No: one place's subtree; inactive studios stay printable / scannable (decision 7). A new studio has no code until Pem gives one (as today). |
| Contact editor « Adresses » (phone + desk) | `ContactEditorPanel.tsx` | **Yes**: admin-only « En faire un atelier » on a saved address row (needs `building_id`); « Atelier : <name> » when one exists. |
| Creation-place pickers (work drawer « Création », phone record) and every other `sortPlaces` list (Inventory place filter, batch edit, « Gérer périodes et sources ») | `loadPeriodSourceData` (now keeps `kind`) → `WorkCreationHistory.tsx`, `WorkRecordPhone.tsx`, `Inventory.tsx`, `BatchEditModal.tsx`, `PeriodSourceManager.tsx` via `sortPlaces` | **Yes (by the columns)**: R3 `placeFitsDate` starts working — a dated line only offers places in use at that date (Tooreeney once dated). `sortPlaces` puts active studios first. |
| `saveCreationStep` R3 refusal | `period-source-actions.ts` | Starts working (refuses a place outside its dates: `place_date`, copy exists). |
| Périodes (« Gérer périodes et sources ») / Chronologie | `use-period-source.ts`, `savePeriod`, `autoPeriodFor` | New period appears like any other; works dated inside it get the studio as creation place (`effectivePlace`). No code change. |
| Carte « Création » | `WorldMapTab.tsx` (creation places + periods) | New studio is a creation place with the address's coordinates. No code change. |
| Search text « made in » | SQL `oeuvre_search_text` | Reads the period's place name / town; new period → all works re-indexed (existing trigger). No change. |
| Where a work is (`work-where.ts`), whereabouts, sales cascade, event table | `lib/places/work-where.ts`, `lib/events/whereabouts.ts`, `cascade-actions.ts` | No: they read kind / tree, not dates. A studio inside an address resolves through the address line (rule 2) as Marseille does. |
| Places phase B checks, `places_check()` | SQL | No: new studio has `parent_id` = address, `root_id` filled by trigger. |
| Hub `/hub` scanner | `place-actions.ts` | No (above). |

## 6. Steps Pem can check

1. Contacts › Pem › Adresses: a saved address shows « En faire un atelier » (not shown to a team account).
2. Tap it: name « <Ville> Atelier », dates, « Commencer une période ici » ticked with « Résidence <Ville> <année> ».
   Create → toast « Atelier créé » (+ « période créée »).
3. Stock › Équipement: the new studio is listed among the active ones, with « actif jusqu'au … ».
4. Open Tooreeney → « Dates » → 2009 → 2014 → it moves under « Anciens ateliers (2) » (folded).
5. A work's « Création » line dated 2020: Tooreeney is no longer offered; dated 2011: it is.
6. Périodes: « Résidence <Ville> <année> » with the studio as its place.
7. Same steps on the phone (375 px): buttons reachable, nothing clipped.

## 7. SQL (`supabase/sql/active_studios.sql` + `.test.sql`) — proven on the copy, live 2026-11-29

- `valid_from` / `valid_to` on `place` (as `place_validity_dates.sql`, which this file supersedes) + range check.
- Trigger `trg_place_studio_admin`: a signed-in non-admin may not insert a `studio`, turn a place into one, or change
  `valid_from` / `valid_to` (service role / migrations pass).
- `make_studio(p_address_id, p_name, p_code, p_from, p_until, p_period_name)` → `{studio, period}`; refusals
  `forbidden`, `not_address`, `already_studio` (with its id), `bad_name`, `bad_code`, `code_taken`, `bad_range`,
  `period_needs_start`.
- `set_place_active(p_id, p_from, p_until)` → `{place}` or `{unchanged: true}`; refusals `forbidden`, `not_found`,
  `not_studio`, `bad_range`.
- Grants: execute to `authenticated` only (both check `is_admin()` first); `anon` revoked.

Proof (2026-11-29): `active_studios.test.sql` passed on a scratch database in the copy's container; the file applied
to the copy itself; `tests/active-studios.spec.ts` (@writes) passed against this worktree's app on the copy (port 3078,
phone 375 px): team sees no « Dates » and both doors / the table refuse it; Pem makes a studio + period from an
address; Équipement lists it active; an old studio dated 2009–2014 folds under « Anciens ateliers ».

After Pem's OK, the lead applies it live, runs `npm run gen:types`, and the casts on the date columns can go.
