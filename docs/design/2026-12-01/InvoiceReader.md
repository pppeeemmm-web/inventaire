# Invoice / docket reader — design (2026-12-01)

Pem, 30/11: « if I feed an invoice and the supplier is not known, … extract the supplier, extract the addresses, all the
details, create a contact card, submit it to me, link up wherever the expense needs to show up, and even connect it to the
supplies that have been bought ». 01/12: « Docket / invoice reader: design it now » → « Designer. »
Status: **design only.** Pem 01/12: build **before the 10–17 Dec test week, but not tonight**, with a **batch** way in (« I have a full bag of them »). TODO §3 « Invoice reader »;
§5 11e (docket scan). Older notes: `archive/TODO_NOTES.md#docket-scan` (the Google Drive path, dropped 30/11).

## 1. What kind of thing, which home (PRINCIPLES §2, 8)

No new table, no new screen kind. Every piece already has its home:

| Piece | Home today | Door |
|---|---|---|
| The docket / invoice itself | Vault paper, `document` kind `facture`, folder « Invoices » (`lib/vault/folder-routing.ts:3`) | scan capture (`app/atelier/capture/actions.ts` `submitDocScanCapture`) |
| Its text | `ai_job` kind `scan` result (Tesseract, `scripts/ai-agent/scan.mjs`) | PC robot |
| The expense | `expense` (date, libellé, catégorie, type bill / receipt / docket / other, contact_id, HT, tva_rate, TTC, notes, receipt_ref, fiscal_year) | `saveExpense` → `save_expense` |
| Paper ↔ expense | `document.expense_id` | `attachFileToExpense` (`stock/supply-order-actions.ts:315`) |
| The supplier | `Contact` (role « Fournisseur », `isStockSupplierRole`) | `saveContact` / `createSupplierInline` |
| What was bought | `supply_order` + lines → `stock_item` | `saveSupplyOrder`, `linkExpenseToOrder`, `receiveSupplyOrder` |
| Proposals Pem decides | Bureau IA (as business cards and web lookups) | `ai_job` result + decision |

New: one `ai_job` kind **`invoice`** (the reading → a proposal) and one Bureau IA list « Factures à saisir ». The rule
stays: **the PC proposes, Pem decides; nothing is written to an expense, a card or an order without his click.**

## 2. What the field says (survey, sources at the end)

- **French invoice content.** A facture carries: date, a unique number, the seller's SIREN / SIRET, address, VAT number when
  required, HT / TVA / TTC by rate, the buyer. From the e-invoice reform: the client's SIREN and the delivery address too.
  A till ticket (ticket de caisse) carries less (shop, date, total, often the VAT by rate). Papers are kept **10 years**.
- **E-invoices: reception is compulsory since 1 Sept 2026 for every business, micro-entrepreneurs included** (through an
  approved platform, with the SIREN); issuing becomes compulsory for micro-enterprises on 1 Sept 2027. A Factur-X PDF
  carries its data as embedded XML — read exactly, no OCR. → Pem's SIRET / URSSAF status and an accountant (already open,
  TODO §3 « Accounts fit for an artist-author ») decide the platform; choosing one reaches outside (CLAUDE.md) = Pem's call.
- **Does a docket matter for tax?** Under **micro-BNC** the 34 % flat allowance replaces all real costs: dockets do not
  reduce tax. Under **déclaration contrôlée** (BNC réel) real costs are deducted and the proof must be produced on request.
  Either way the costs matter for running the studio: reverse pricing (cost of a work), supply stock, the year's spend.
  Which regime Pem is on: open (accountant).
- **Reading.** Open vision models (Qwen2.5-VL / Qwen3-VL) read receipts well on benchmarks, but every source says: measure
  on *your own* dockets; fine-tuning only pays after a few hundred labelled ones. Our scan reader already found Tesseract
  more faithful on text (it never writes a word that is not printed); a vision model is better at *which* number is the
  total. → **Tesseract text + the page image, then a structuring step** (local LLM asked for JSON, every number checked
  against the Tesseract text: a total that is not printed is dropped).

## 3. Scenario (steps Pem can check)

1. **Scan.** « Scanner un document » (phone or desk), as today, one docket = one scan. New: a choice on the scan screen
   « Facture / ticket » (off by default). On: the paper is filed `kind 'facture'` in « Invoices » and, after the text
   reading, an `invoice` job is queued. A PDF invoice from an email, dropped on the desk, takes the same road (its own text
   layer; a Factur-X PDF gives its XML, read exactly).
2. **PC reads** (`scripts/ai-agent/invoice.mjs`, same shape as `card.mjs` / `scan.mjs`):
   `{ supplier: { name, siren, siret, vat_no, address, postcode, city, country, phone, email, web },
     number, date, due_date, currency, totals: { ht, tva, ttc, by_rate: [{ rate, ht, tva }] }, payment: card|cash|transfer|cheque|null,
     lines: [{ label, qty, unit_price_ht, total_ht }], kind: facture|ticket, text, model }` — only what is printed.
3. **Matching, on the server when the proposal is opened** (reads only):
   - supplier → existing card by SIRET / SIREN (exact) › VAT number › email or web domain › folded name; else « nouvelle fiche » with the read fields;
   - **already entered?** same supplier + same number, or same supplier + same date + same TTC → « déjà saisie » with a link;
   - open supply orders of that supplier with no expense, nearest date / amount → « commande SO-… ? »;
   - category guess from the supplier's past expenses, else from words (« beaux-arts », « encadrement », « SNCF »…).
4. **Bureau IA « Factures à saisir »** — one row per docket: the image left, the proposal right, every field editable:
   Fournisseur (existing card ✓ / « Créer la fiche » with the read fields), Dépense (date, libellé, catégorie, type,
   HT / TVA / TTC, n° de facture → `receipt_ref`), Commande (link / none), Lignes (shown; slice 3 sends them to stock).
   Buttons: **Créer la dépense** (one server door: card if asked → expense → paper attached → order linked, all or nothing),
   **Écarter** (the paper stays in the Vault, the proposal leaves), **Plus tard**.
5. **After.** The expense shows in Fiscal with its paper (`ExpenseFiles`), on the supplier's card history, on the order.
   The Journal shows the scan as today, with « → Dépense #… » once entered.

## 3b. The bag of dockets (batch) — Pem 01/12: « I want a batch scanning because I have a full bag of them »

One docket = one paper stays the rule; the batch only makes many of them in one go. Two ways in, both ending as a
« Lot de factures » on the desk:
1. **Desk scanner** (IJ Scan Utility is on the PC): 4–6 dockets on the glass per pass, each saved as its own image if the
   scanner crops them apart (to try once with Pem), else one image per pass; drop the whole folder on the desk drop zone.
2. **iPhone, Notes → « Scanner des documents »** in automatic mode: docket after docket, about 2 s each, one PDF for the
   whole bag; get the PDF to the PC (Files / iCloud or a mail to himself — Pem's own tools) and drop it on the desk.
   (iOS does not offer the app's share target, so the PDF goes through the PC.)

The desk « Lot de factures »: many images, or a multi-page PDF → **one Vault paper per page / image** (kind `facture`,
« Invoices »), each with its text reading then its `invoice` job; a thumbnail strip shows them as they land; a page can be
joined to the previous one (a two-page invoice) or dropped before sending. The PC reads them over the night; Bureau IA
« Factures à saisir » fills up and Pem goes through it at his pace. A PDF invoice from an email takes the same drop.
Until it is built: keep the bag as it is (originals are kept 10 years); nothing to scan yet.

## 4. Slices (each its own scope sheet, landed the same day)

- **S1 — read and enter, with the batch.** The scan choice, the desk « Lot de factures » (images / multi-page PDF → one
  paper each, §3b), `invoice` job + robot, the Bureau IA list, matching of supplier (existing only) and « déjà saisie »,
  « Créer la dépense » with the paper and how it was paid. SQL: `ai_job` kind `invoice` + team insert rule (as `cover`),
  `expense.payment_method` (card / cash / transfer / cheque), the one door `enter_invoice` (expense + paper, all or nothing).
- **S2 — new supplier card + order link.** « Créer la fiche » from the read fields (similar-card warning as today);
  linking an open supply order. Also moves `createExpenseForOrder` (`supply-order-actions.ts:250`, a direct table insert)
  behind the expense door (principle 2).
- **S3 — lines to stock.** Read lines matched to `stock_item` names; an order's lines received from the docket.
- **S4 — Factur-X.** The XML inside a Factur-X PDF read directly (exact, no OCR). Reception through an approved platform =
  Pem + accountant.

## 5. Gaps found in the code (to settle in S1's sheet)

- No **payment method** and no **VAT amount** column on `expense` (only `tva_rate`, one rate per expense; a multi-rate
  ticket needs either one rate or HT / TVA by rate in `notes`). The `expense` DDL is not in the repo: read live before SQL.
- `expense.type` is checked by the door only (`bill | receipt | docket | other`), no database check.
- `createExpenseForOrder` writes the table directly (not the door) — fix in S2.
- Scans have no Vault routing rule; a docket scan must land in « Invoices » (`KIND_FOLDER` facture → Invoices).

## 6. Pem's answers (01/12)

1. Regime: « micro-BNC at first », unless a big purchase (none expected); a first-year allowance on contributions and the
   artist-author status are for the accountant. → Dockets are for running the studio (costs, stock, prices), not for tax.
2. Dockets come mostly from art supplies, framing, meals, miscellaneous. → categories to guess first.
3. Keep how it was paid: « Certainly ». → `expense.payment_method` in S1.
4. An unknown shop: always offer « Créer la fiche » (« Of course »). → S2, the read fields prefilled.
5. PDF invoices by email « from whatever company ». → the desk drop takes PDFs in S1; Factur-X in S4.
6. Build « before [the test week], but not now », with a batch way in (§3b).

## 6b. The questions as asked

1. Your regime: micro-BNC or déclaration contrôlée? (Accountant — decides whether dockets are for tax or for management.)
2. What do most dockets come from: art supplies, framing, transport, meals, printing, rent?
3. How do you pay: card, cash, transfer? Should the expense keep it (one new column)?
4. A docket from an unknown shop: always offer « Créer la fiche », or only for shops you will buy from again?
5. Do invoices also reach you as PDFs by email (Factur-X)? From whom?
6. Build S1 after the test week, or as an exception before it?

## Sources

- [Facturation électronique — réception obligatoire au 1er septembre 2026 (entreprendre.service-public.gouv.fr)](https://entreprendre.service-public.gouv.fr/actualites/A18953)
- [Mentions obligatoires sur une facture (service-public)](https://entreprendre.service-public.gouv.fr/vosdroits/F31808?region=france)
- [Mentions obligatoires d'une facture (economie.gouv.fr)](https://www.economie.gouv.fr/entreprises/gerer-son-entreprise-au-quotidien/gerer-sa-comptabilite-et-ses-demarches/mentions-obligatoires-dune-facture-tout-savoir)
- [Artiste-auteur : fiscalité, déclaration de revenus, TVA, CFE (service-public)](https://entreprendre.service-public.gouv.fr/vosdroits/F32113)
- [BOFiP — BNC, frais réels](https://bofip.impots.gouv.fr/export/pdf/8457)
- [Facture électronique et micro-entrepreneur (Sage)](https://www.sage.com/fr-fr/blog/facture-electronique-micro-entrepreneur-septembre-2026/)
- [ReceiptBench — MLLMs on real-world receipts (ACL 2026)](https://aclanthology.org/2026.acl-long.2135.pdf)
- [Invoice processing with vision LLMs (codesota)](https://codesota.com/guides/invoice-processing-vllm)
- [Qwen2.5-VL-3B receipt LoRA, model card (CORD-v2)](https://friendli.ai/models/hoin1218/receipt-qwen25vl-3b-lora)
