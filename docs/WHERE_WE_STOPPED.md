# Where we stopped — before the pause

_The progress dashboard (TODO §5 idea), second version. Rewritten 2026-11-29 from [`TODO.md`](./TODO.md), [`agent/STATE.md`](./agent/STATE.md), [`MasterPlan.md`](./design/2026-11-20/MasterPlan.md) §5 and `scripts/principles-debt.json`; to reread when work starts again after 17 Dec 2026. Live code and `TODO.md` win over this page. The last version of this page is rewritten at the end of the test week (17 Dec) with its results._

## The calendar

Freeze now (MasterPlan §5 steps 1–9 are live): no new feature. 10 → 17 Dec: the test week — one mock year on the Docker copy, restore drill, R2 key rotation, the runbook « without Claude », the subtraction list. 17 Dec: wind-down.

## Progress per aim ([`STRATEGY.md`](./STRATEGY.md))

| Aim | Where it stands | Open (TODO) | First after the pause |
|-----|-----------------|-------------|------------------------|
| **1. Trace** — nothing lost, easy intake in the field | Built: the Journal stream as the default on desk and phone, phone terminal `/hub`, voice notes, phone photos shrunk before sending, business cards read by the PC AI (Bureau IA « Lancer » proven on Pem's PC), « Œuvres ajoutées », works bin, usage count per tab. | Phone outbox on mobile data (§3) · the desk hotkey for the Journal · a voice note in an idea whose Journal entry fails · handwriting batch after Pem's test | Phone outbox design (§3) |
| **2. Links and mapping** | Built: `#` / `@` links with one picker, People on one page on the `saveContact` door, Idées, places as a tree with QR labels and works in boxes, search on note lines, ✦ suggestions, Constellation, Laboratoire (SQL of steps 1–2 live). | « c. » for every date, then the provenance box (both answered, ready to build) · `@name` with no match · moments as a way of reading · Laboratoire step 3 and its screens · People leftovers | « c. » dates (its own batch, SQL OK first), then the provenance box |
| **3. Transmission** | Built: slideshow, portfolio PDF, collector share kit, in-app Aide + PDF guide, readable archive (`npm run archive`), « + Publication » by hand, legal drafts for the lawyer. Not built: the public site redesign (R8), legal pages on the site. | R8 (§3) · legal pages part 2 (waits on the lawyer / accountant facts) · papers: tear sheet, inventory list, labels (catalogue step 3) | Pem's R8 look decisions A–D, then one page per work — one page at a time, the present site stays up |
| **4. Value** | Built: custody model, order chain + papers, condition fields, approvals, versions + restore, editions, reverse pricing (first slice), receipts book in Fiscal. Live holds no payment, loan or sale yet: the mock year of the test week is the proof. | The mock year · catalogue gaps steps 1–8 (§4) · reverse pricing inputs (Pem, accountant) · editions leftovers | The mock year's failures, then catalogue gaps step 1 (read only, no SQL) |

Catalogue data (week-1 report, [`agent/reports/2026-11-28_system-overview.md`](./agent/reports/2026-11-28_system-overview.md)): 641 works with no year, 575 with no theme, most 2025–2026 works with no dimensions — Pem is filling these; the proposed phone « year pass » and « measuring pass » wait for Pem's GO.

## Code debt held by `principles:check` (may only shrink)

- **Table writes from a browser file:** 24 in 3 files — `Themes.tsx` 12, `PipelineProcessModal.tsx` 8, `SystemTab.tsx` 4. The public enquiry form, the Production columns and the Fiscal expense form write through server doors (`sendEnquiry`, `addActionType` / `deleteActionType`, `saveExpense` / `deleteExpense`).
- **Whole-Atelier refreshes** (`revalidatePath('/atelier')`): 69 in 20 action files — the largest `works/actions.ts` 11, `session/actions.ts` 9, `selection/actions.ts` 8.
- **Speed:** the full Inventory catalogue as admin on the live site had a baseline of 22–27 s; to be measured again (TODO §6) before any fix is chosen.

Each is a change to who writes what: Flow trace and Pem's GO per file, proof on the copy. Not freeze work unless Pem says so.

Open beside the three doors (each is SQL, Pem's own OK): the database still lets a browser insert an `inquiry` row directly; « a column with tasks is not deleted » is checked in the door, while the foreign key still cascades; an expense and its work links are saved in two steps; TRUNCATE is granted to `authenticated` on 71 tables and to `anon` on 5.

## In flight at the freeze

The « Now » block of [`TODO.md`](./TODO.md): the Journal desk hotkey, People leftovers, reverse pricing inputs, the Idées voice-note link, tests on the copy (auto-login, `e2e:writes:check` in `ship.ps1` / CI). TODO §1: the readers of the retired « Commentaires » field, one automated stress round.

## Waiting on Pem (§2)

Restore drill (20 min) · R2 key rotation · lawyer / accountant facts · the nine features live since 28/11 to try on the phone and desk (list in `agent/STATE.md`) · R4 / R6 desk look · site module contact fields · handwriting pages · API credits, one use at a time, before 17 Dec · the 11 test opens in « Onglets — 30 jours » · a second Instagram post of one work · « Emportée aujourd'hui » default · Vault old guides · Aide chapter 1 wording · Supabase redirect URLs · reverse pricing inputs.

## First after the pause, in order

1. Read `TODO.md` §1 and the test week's list of failures — anything left there first.
2. « c. » for every date, then the provenance box.
3. The code debt above, one file per batch (`SystemTab`, then `PipelineProcessModal`, then `Themes`), then the refreshes on the screens Pem finds slow.
4. One §3 design at a time, whole screen before code: phone outbox → R8.
5. Catalogue gaps step 1 (no SQL), then step 2 (one SQL file).
