# Work custody model — owner, custodian, address

Owner-approved 2026-11-03. Every rule, screen and order that touches who owns a work, who holds it
or where it is must match this page. Verified against live code 2026-11-03.

## Terms

- **Contact** — a person, an institution or an organisation (`Contact`).
- **Address** — one of a contact's places (Places phase B: a `place` linked to the contact by `contact_place`, read through `contact_place_lines`: label + street, city…). A contact can have several; a place can be shared by several people.
- **Owner** — who holds the title (`Oeuvres.ContactID`).
- **Custodian** — who physically holds the work, always filled (`Oeuvres.LocalisationID`). A role, not a kind of contact.
- **Address of the work** — `Oeuvres.place_id`, a place in a building the custodian is linked to; any other is kept and flagged « lieu non relié au détenteur » (`oeuvre_place_unlinked`: audit rule 9, work card, Overview), never refused or moved (Pem 2026-11-23). Screens show the custodian's label for it; the street is behind it.
- **Buyer** — `Oeuvres.AcheteurID` (also set while reserved, before ownership moves).

Pem = Contact 13. Pem's addresses: **Atelier** and **Principal** (same street, 6 rue des Trois Frères Barthélemy, 13006 Marseille — two separate rows), **Rutali**.

## The table

| Stage | Owner | Custodian | Address |
|---|---|---|---|
| In production (everything before Available, catalogued / photo pending included) | Pem | Pem | Atelier |
| Available | Pem | Pem | Principal |
| Artist archive | Pem | Pem | Principal |
| Reserved / sale started, payment not cleared | Pem | wherever it is kept (Pem, gallery, outlet) | that custodian's |
| Consignment / loan | Pem | gallery / borrower | one of the custodian's |
| Sold, payment cleared, not delivered | buyer | Pem (or the gallery that holds it) | Principal (or the gallery's) |
| Sold, delivered | buyer | buyer | one of the buyer's |
| Gift, deed signed, not handed over | Pem | where it is (Pem, gallery, borrower) | that custodian's |
| Gift, handed over | recipient | recipient | one of the recipient's |
| « Confié » (framer, restorer, photographer — R7) | Pem | the craftsperson | one of the craftsperson's — **the work keeps its stage** (in production / available / archive) |

- **Ownership moves** when payment is complete and cleared (sale order « Soldée »), or when a gift is **handed over** (don manuel — Pem 2026-11-17; was: at the deed's signature). The gift deed is the dated record of the hand-over.
- **Custody moves** on delivery / hand-over, never at payment.
- **Every move out of Pem's place goes through an order** (R7 `work_order`, Business → Commandes): sale, consignment, loan (exhibitions included), gift, and « Confié » (needs `supabase/sql/work_order_r7_decisions.sql`, not applied yet). The work card's « Dépôt… / Prêt… / Vendu… / Don… » make a draft order.
- **The past, before the catalogue (Pem 2026-11-29, `CircaAndProvenance.md` §6 answers 7–8; `supabase/sql/provenance_step.sql`, not live yet):** a provenance step on the work card (gift, sale, inheritance — from Pem or between other people) sets today's owner and holder by itself when it is the work's latest step, with no order and no papers. Pem's own loan / deposit still running today goes through an order too: the step opens a reconstituted loan / deposit from its own date (« Retour prévu » = the reminder, or no term), and it comes back through « Rentré » in Commandes (Pem 2026-11-30).
- Pem's address follows the stage: Atelier while in production, Principal from Available on. An address picked by hand is kept until the next stage change.
- A custodian with one address gives the work that address automatically; with several, pick it in the drawer.

## Where it is enforced

- DB trigger `oeuvre_holder_check` ([`work_custody_model.sql`](../../supabase/sql/work_custody_model.sql)): the table above, per status.
- DB trigger `oeuvre_location_by_stage` (same file): the address rules. Runs only when the work row is saved.
- DB trigger `trg_contact_place_link_single` on `contact_place` ([`places_phase_b_switch.sql`](../../supabase/sql/places_phase_b_switch.sql), replaces `trg_contact_address_link_single` of 2026-11-12): same single-place rule from the link side — when a contact is left with one address, its works without an address get it (Pem excluded). Backfill linked #302, #2124, #2162, #2339, #2341 (Kaizen "linkage broken").
- Orders: [`orders-actions.ts`](../../app/atelier/(portal)/sales/orders-actions.ts) (`createWorkOrder`, `advanceWorkOrder`: each step moves the works and writes their history); exhibitions send through it ([`exhibitions/actions.ts`](../../app/atelier/(portal)/exhibitions/actions.ts)). The former `sales/actions.ts`, `consignments/actions.ts` and `gift-actions.ts` are gone (R7, 2026-11-17).

## Mismatches found 2026-11-03 (live code + DB) and their fix

| # | Where | Did | Table says | Fix |
|---|---|---|---|---|
| 1 | DB `oeuvre_holder_check` | Sold / gift refused while Pem holds the work | Paid, not delivered → custodian Pem | Sold / gift: owner ≠ Pem only |
| 2 | Sale completion | Owner **and** custodian → buyer at payment | Custodian moves at delivery | Completion moves owner only; "Mark delivered" moves custodian |
| 3 | Gift dialog | Owner and custodian → recipient at once | Custodian moves at hand-over | "Handed over" choice in the dialog; later hand-over in the drawer |
| 4 | Exhibitions "Add selection" | Wrote the venue as **owner** | Owner Pem, venue custodian, via an order | Creates a loan (or consignment) order to the venue |
| 5 | Exhibition works list | Works whose owner = venue | Works whose custodian = venue | Reads custodian |
| 6 | Drawer ownership | One contact for owner and custodian; reserved wrote the buyer as owner | Separate owner / custodian / address | Three rows; reserved keeps owner Pem, buyer stored as buyer |
| 7 | Drawer stage pills | Consigned / loan / sold set by hand | Out of Pem's place only through an order | Those pills follow orders; gift stays manual |
| 8 | Drawer custodian line | Read a removed table, showed Pem's city | Custodian + address | Shows custodian and address label |
| 9 | Inventory location column | Hardcoded "Pem - Atelier" | Custodian + address label | Shows both |
| 10 | Pem's address by stage | Agreed, never built; 1,162 works without an address | Atelier / Principal by stage | DB trigger + backfill of Pem-held works |
| 11 | Studio health | Counted missing custodian only (always 0) | — | Adds "no address" |
| 12 | Bulk edit | Any status / owner / location; address picker saved nothing | Orders move works | Status 1 / 2 / 3 only; owner / location fields removed; Pem address saved |

Re-checked against the R7 order code 2026-11-18 (TODO 9):
- **Custodian address on an order** — done. `work_order.address_id` is picked in the new-order form
  (a party with one address gets it), and each step that moves the works gives them that address.
  Orders made from an exhibition send or the phone sale have none when the party has several: the
  order now shows its address and lets one be picked while it runs (`setOrderAddress`; works already
  with that party and no address take it).
- **Cancelled sale of a consigned work** — done for a cancel before payment: `cancelWorkOrder` puts a
  reserved work still at the gallery back to « Consigné » (the deposit line was never closed).
  « Retour » after payment, before delivery, of a work sold out of a deposit / loan and still at that
  gallery (`returnSaleOrder`, Pem « do the retour fix too » 2026-11-18): the deposit line the payment
  closed « sold » is reopened, the deposit too if it closed with it (« Sortie » again), and the work
  goes back to « Consigné » / « Prêt » at the gallery (owner Pem, not paid). Delivered works, or works
  no longer at the gallery, still come back to Pem « Disponible ».
