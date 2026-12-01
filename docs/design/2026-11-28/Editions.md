# Editions — build plan (2026-11-28)

Status: **local draft**. SQL proven on the Docker copy (rolled back), then **applied live 2026-11-28** on Pem's « Apply editions.sql » (migration `editions`; checks after: columns, unique swap, grants, triggers as expected; the 9 live lines unchanged). Types regenerated. **Screens built 2026-11-28** (local draft, uncommitted) and run on the Docker copy in Chrome: see §7. The fix `editions_guard_definer.sql` was applied live the same day on Pem's « Apply the fix » (§7).

Pem 2026-11-28: « Build now. » — per copy: « if we can know, we track. If we don't, we go by the reseller. The counts, therefore. » Earlier answers kept: one catalogue entry per edition (R6 Q7); a new run when the stock is gone (CatalogueGaps §I); sold by Pem → each copy tracked, sold outside → counts (CatalogueGaps answer 8).

Read live 2026-11-28 (Supabase, read only): `work_order_line_one_open`, `work_order_after_step`, `oeuvre_holder_check`, `oeuvre_order_exists`, `oeuvre_fate_close_orders`, constraints of `work_order` / `work_order_work` / `shipment_work`, grants. Live: 9 orders, 9 lines, 0 editions, 0 « Lancement d'édition » events. The Docker copy carries the same order functions (md5 equal; only `oeuvre_fate_close_orders` differs, untouched here).

## 1. Which kind of thing, which home

| Thing | Home | New? |
|---|---|---|
| The edition (« Paysage, sérigraphie, 30 + 5 EA ») | a work row in `Oeuvres`, marked by `edition_kind` (`limited` / `open`), `edition_size`, `edition_ea`, `edition_hc` | 4 columns |
| A printing (« run 1, 28/11, 20 + 5 EA, chez l'imprimeur X ») | `edition_run` | **new table** — no existing home holds « n copies made on a date »: the « Lancement d'édition » event is the project (printer, prep ticks), the run is the count; the run points to its event (`process_id`) |
| The master work(s) | `tblrelations` `derived_from` (exists, several allowed, Constellation draws it) | no |
| Run cost | an `expense` on the edition (`expense_oeuvre`, exists) | no |
| Price per copy | `Oeuvres.Prix` of the edition | no |
| A copy leaving (sold, given, lent, consigned, to the framer) | an order line (`work_order_work`) with `copy_set` (`num` / `ea` / `hc`), `copy_n` (the number when known), `copies` (how many when counted) | 3 columns |
| « 30 · 3 vendus · 1 offert · 7 en dépôt · 16 au studio » | view `edition_stock`, asked of the database | new view (a read) |

The edition row never moves: it stays En production / Disponible / Archive (and Détruite / Perdue by constat), owned and held by Pem. Its copies carry the sales. « Épuisée » is a read (studio = 0), not a status.

## 2. The rules the database holds (`supabase/sql/editions.sql`)

1. A copy number is used once: sold, given or reserved on a sale / gift not cancelled, or out on an open deposit / loan / Confié. Its only way out of a reseller's deposit is a sale **through** that deposit. (`ord_err_copy_busy`)
2. A number exists only once printed (`ord_err_copy_no`): copy 25 cannot be sold while 20 are printed.
3. A line never takes more copies than are where it takes them from: the studio, or the reseller's deposit for a sale through it (`ord_err_no_copies`). Two clicks at once wait on the same lock per work as today.
4. A sale through a reseller names that deposit (signed or out) from its draft (`ord_err_parent`), and keeps it (`ord_err_parent_locked`).
5. A copy sold through a deposit does not close the deposit's line (`work_order_after_step` skips edition lines): the gallery keeps the rest.
6. The edition row stays the studio's (`edition_status_studio`); a work already on an order cannot become an edition (`edition_has_orders`); an edition with runs or copies stays one (`edition_has_copies`); the announced size never drops below what is printed (`edition_size_below_printed`).
7. Runs stay within the announced edition (`edition_run_over_size`) and never fall below what is sold or out (`edition_run_below_out`).
8. A unique work: unchanged — one open sale / gift and one open deposit / loan / Confié; copy fields refused (`ord_err_not_edition`). The old « one line per work per order » becomes « per work, set and number », so copies 7 and 8 sit on one order.

Proof: `supabase/sql/editions.test.sql` on the Docker copy (real triggers), inside a transaction rolled back — « editions: all checks passed », run twice (re-runnable). Nothing stays on the copy.

## 3. Mockups

**Work card — « Édition » block** (desk; phone the same lines, read only except « + Tirage »):
```
Édition limitée · 30 + 5 EA                         [ + Tirage ]
Tirée de  #1411 Paysage (huile)   ·   Prix par épreuve 200 €
┌──────────────────────────────────────────────────────────────┐
│ Numérotées   30 annoncées · 20 tirées                         │
│   3 vendues · 2 réservées · 7 en dépôt (Galerie X) · 8 studio │
│ EA           5 annoncées · 5 tirées · 1 offerte · 4 studio    │
└──────────────────────────────────────────────────────────────┘
Tirages   n°1 · 28/11/2026 · 20 + 5 EA · Atelier Y · ↗ Lancement
Épreuves  7/30  réservée — V-2026-004 · M. Z
          8/30  réservée — V-2026-004 · M. Z
          3 ex. vendues par Galerie X — V-2026-005 (numéros inconnus)
          EA 2/5 offerte — G-2026-002 · M. Z
Coût du tirage  640 € (dépense 28/11)
```

**A sale of copy n°7** (order form, the work picked is an edition):
```
Vente · M. Z
 #2001 Paysage — édition 30 + 5 EA          Prix 200 €
   Épreuve  (•) Numérotée  ( ) EA  ( ) HC
   N°  [ 7 ] / 30        ← 8 libres au studio : 1–6, 9–20 …
   (ou)  Nombre d'épreuves sans numéro  [  ]
 [ + Une autre épreuve ]
```
Signed → nothing moves on the work (no « Réservé »); the card shows « 7/30 réservée ». Paid → « 7/30 vendue », a COA « Épreuve 7/30 », bon de commande « Paysage, sérigraphie, épreuve 7/30 ». The edition stays Disponible.

**A gallery's sales** (numbers unknown): from the deposit D-2026-003 (10 copies), « Vente depuis ce dépôt » → a sale with that deposit as parent, « 3 épreuves » → paid → the card reads « 7 en dépôt », the deposit stays out. Closing the deposit brings the 7 back to the studio.

## 4. Scenario Pem can check (after the SQL and the screens)

1. New work « Paysage — sérigraphie », technique Gravure, mark « Édition limitée 30 + 5 EA », price 200 €, link « Tirée de #1411 ».
2. « + Tirage » : n°1, today, 20 numbered + 5 EA, printer Atelier Y, the « Lancement d'édition » event. The card reads « 20 tirées · 20 studio ».
3. Try « + Tirage » 11 more numbered → refused « plus que les 30 annoncées ».
4. Sale to M. Z of copies 7 and 8 → the card: « 2 réservées · 18 studio »; the work stays Disponible.
5. A second sale of copy 7 → refused « épreuve 7/30 déjà prise ».
6. Deposit to Galerie X, 10 copies, numbers unknown → « 10 en dépôt · 8 studio ». A second deposit of 9 → refused « 8 au studio ».
7. From the deposit, « Vente depuis ce dépôt », 3 copies, paid → « 3 vendues · 7 en dépôt »; the deposit is still out.
8. Gift of EA 2/5 to M. Z, handed over → « EA : 1 offerte · 4 studio »; the deed reads « épreuve d'artiste 2/5 ».
9. Cancel the sale of 7 and 8 → back in the studio.
10. Close the deposit → « 3 vendues · 0 en dépôt · 17 studio ».
11. Public site: « Édition de 30 + 5 EA », price per copy if shown, always Disponible until « Épuisée ».

## 5. Flow trace

**Input:** the work card (edition fields, runs), the order form / phone sale (copy set, number, count, parent deposit).

**Writers:** `saveWork` (`app/atelier/works/actions.ts`, + the 4 keys in `lib/work-pending-keys.ts` so a team edit goes to review) · new `saveEditionRun` / `deleteEditionRun` (team, server action, RLS `is_team()`) · `createWorkOrder` (copy fields per line, `parent_order_id` for a sale through a deposit) · `advanceWorkOrder`, `cancelWorkOrder`, `returnSaleOrder` (status moves) · `updateOrderLineValue` · `makeOrderCoas`, `makeOrderPaper`, `issueInvoice`.

**Triggers:** `work_order_line_one_open` (replaced), `work_order_after_step` (replaced), new `trg_oeuvre_edition_guard`, `trg_edition_run_check`, `trg_work_order_edition_parent`; unchanged but read: `trg_oeuvre_holder_check` (never fires on an edition's sale: the edition row is not updated), `oeuvre_fate_close_orders` (a destroyed edition removes all its copies from open orders — right), `payments_within_price` (order level, unchanged), `trg_zz_oeuvre_history` (no line per copy; the card's copies list is the record).

**Readers and what changes (screens step, after the SQL):**

| Reader | File | Change |
|---|---|---|
| Work card | drawer / `WorkForm` | « Édition » block (§3) reading `edition_stock`, `edition_run`, the edition's lines; the stage pipeline offers no sale / deposit status for an edition |
| Order form + order lines | `NewOrderForm`, `orders-actions.ts` `createWorkOrder` | copy picker per edition work, several lines per work; DB codes shown in plain words |
| Step moves | `advanceWorkOrder` :588–700, `cancelWorkOrder` :741, `returnSaleOrder` :1048 | `moveWorks` skips edition ids; the « parent deposit » guess at « paid » (:621–635) skips editions (the parent is set at the draft) |
| Line value | `updateOrderLineValue` :460 | by line id, not (order, work) — `.maybeSingle()` breaks with two copies |
| Pre-checks | `circulationError`, `busyWorks` | an edition passes (status 2); its copies are checked by the DB |
| Order list / detail | `fetchWorkOrders` :122, `fetchOrderCascade` cascade :170, `makeOrderPaper` :1219 | « épreuve 7/30 » / « 3 épreuves » on each line |
| COA | `makeOrderCoas` cascade :469 | one COA per copy line, « Épreuve 7/30 » |
| Invoice | `issueInvoice` cascade :572 | line label with the copy |
| Shipment | `openShipmentForOrder` cascade :305–351 (`unique (shipment_id, oeuvre_id)`) | one box line per edition; its copies listed from the order lines (no SQL) |
| Margin / cost | `fiscal/cost-actions.ts` :133–144 | an edition's « latest paid sale » = price per copy, run cost spread per copy printed |
| Cooling-off hint | `cooling-off-actions.ts` :37–44 | per order, not per work, for an edition |
| Fil drafts, time-place, events | `fil/actions.ts` :215, `time-place-actions.ts` :95, `exhibitions/event-actions.ts` :95, :266 | copy label beside the title; the « Lancement d'édition » event lists its runs |
| Audit rules | `audit/rules-actions.ts` :79 | rules that infer a work's status from its orders skip editions |
| Inventory | Œuvres list desk + `InventoryPhone.tsx` | « Éd. 30 · 16 studio » chip; an edition counts once |
| Phone | `/hub` dossier, phone sale (`sale/new`, `SaleBuyerPicker`) | counts read only; the sale's copy picker |
| Public site | `app/works/page.tsx` :244 | « Édition de 30 + 5 EA »; « Épuisée » when studio = 0 (server reads `edition_stock`, service role) |
| Share kit | `app/c/[token]/kit-data.ts` :67–102 | availability of an edition = studio > 0 |
| Constellation | `tblrelations derived_from` | none (exists) |
| Docs | `ARCHITECTURE.md` §3 / §4, `reference/work-rules.md` | rows for the three new triggers and the two replaced ones |

Not built (said, not silent): copy numbers per run (a number is unique across the edition: run 2 of an open edition continues at 51); a damaged / lost single copy (correct the run's count with a note); stock-take of edition copies by place.

## 6. SQL to apply (one OK for both)

- `supabase/sql/editions.sql` — A–J above, one transaction (`apply_migration`).
- `supabase/sql/editions.test.sql` — proof only, Docker copy, never live.

After applying: `npm run gen:types`, `npm run typecheck`, then the screens (§5), `flow-reviewer` on the diff, FR + EN copy.

## 7. Build and checks (2026-11-28)

Built (local draft, worktree `editions-67c250`): the card's « Édition » block (`WorkEditionBlock.tsx`, desk and phone share it), the order form's copy picker and « Épreuves venant de » (studio or a reseller's deposit), copies on order lines (labels on the Commandes list, bon de commande, COA, invoice), the phone sale's « N° / Nombre », « Éd. 30 » beside the status in lists, « Édition de 30 + 5 EA » / « Épuisée » on the public works pages (read with the service role: no new public grant).

Run on the Docker copy (Chrome, admin account of the copy): #1200 marked « limitée 30 + 5 EA » → run n°1 « 20 + 5 EA » → sale of 7/30 and 8/30 signed, paid, delivered: the work stays Disponible, held by Pem, « 2 vendues · 18 au studio » → deposit of 10 counted copies, out → sale of 3 from that deposit, paid: commission 540 € (40 %), the deposit stays out, « 5 vendues · 7 sorties · 8 au studio ».

Found and fixed on the way: the work-row guard ran as the signed-in user and could not call the internal helper (« permission denied for function edition_printed »): saving an edition failed for everyone. Fixed live 2026-11-28 by `supabase/sql/editions_guard_definer.sql` (two `alter function … security definer`, applied on Pem's « Apply the fix »). The test now also runs as a signed-in admin, and fails without the fix.

Not proven: certificates and papers (the local file stub did not start: openssl missing), the phone layout at 390 px (Chrome window in the background), the shipment box for several copies (one box line per edition, as designed).

## 8. More proof sets: EI / PP and BAT (2026-11-29)

Pem 2026-11-29 (« yes »): besides the numbered run, EA and HC, an edition announces and counts **EI** (épreuves d'imprimeur, PP in English) and **BAT** (bon à tirer, one at most). `supabase/sql/editions_pp_bat.sql` live (migration `editions_pp_bat`), proven by `editions_pp_bat.test.sql` on the Docker copy as a signed-in admin. Card: setup fields, run fields, one count line per set; order form: the set picker offers what the edition announces. Checked in Chrome on the copy (« 30 + 5 EA + 2 EI + BAT », run n°2 « 2 EI + 1 BAT »).
