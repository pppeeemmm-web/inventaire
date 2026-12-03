# PEM Hub — site map (authoritative routes & surfaces)

**Audience:** engineers and studio operators. **Diagrams:** Mermaid blocks below render on GitHub and most Markdown previews.

**Stack:** Next.js 15 App Router, Supabase auth, R2 (EU endpoint). **i18n:** FR/EN via [`defineMessages`](lib/i18n/messages/) modules + legacy [`lib/i18n/dictionary/`](lib/i18n/dictionary/); client `t()` uses [`resolveMessage`](lib/i18n/resolve-message.ts). CI: `npm run i18n:check` ([`HANDOFF_SLICE4.md`](docs/archive/HANDOFF_SLICE4.md)).

---

## 0. Supabase / GitHub operator checklist (repo ships SQL — you apply in project)

| Step | Artifact | Notes |
|------|----------|--------|
| Dead schema drop | [`supabase/sql/dead_columns_drop.sql`](supabase/sql/dead_columns_drop.sql) | Run in Supabase SQL Editor; then [`grant_audit_queries.sql`](supabase/sql/grant_audit_queries.sql). Recreate any view dropped by `CASCADE` without removed columns. |
| Audit TTL + prune | [`supabase/sql/audit_log_ttl.sql`](supabase/sql/audit_log_ttl.sql) | Defines `audit_log_prune()`. Run SQL once; smoke `select audit_log_prune();` |
| Weekly prune automation | [`.github/workflows/audit-prune.yml`](.github/workflows/audit-prune.yml) | Requires repo secret `SUPABASE_DB_URL` (same pattern as backup). Enable after first manual prune succeeds. |
| Share inbox (share target / triage) | [`supabase/sql/share_inbox.sql`](supabase/sql/share_inbox.sql) | Required for [`share-receive`](app/atelier/share-receive/route.ts) inserts. |

---

## 1. Route index (App Router)

### Public (no login)

| Path | Purpose |
|------|---------|
| `/` | Landing: server `metadata` (indexable, OG/Twitter) in [`app/page.tsx`](app/page.tsx); client shell in [`components/public/LandingPage.tsx`](components/public/LandingPage.tsx) — orbits, language toggle, optional portfolio PDF modal, circadian sky (viewer's real sun/moon, see below) |
| `/works` | Public works / portfolio layout (collections from atelier config) |
| `/practice` | Artist practice / démarche |
| `/about` | Biography / CV |
| `/enquiry` | Visitor contact / enquiry (optional `?oeuvre_id=` / `?order=<work_order id>` for after-sales routing) |
| `/verify/[certId]` | Certificate of authenticity verification (QR target; `SUPABASE_SERVICE_ROLE_KEY` required server-side) |
| `/card` | Printable business card sheet (`noindex`) |
| `/c/[token]` | Collector share kit (TODO 11b): token checked server-side (service role), the kit's frozen public works (one per screen on the phone, ticked prices, « Vendue » greyed), « Cette œuvre m'intéresse » / « Écrire à l'atelier » → one `inquiry` tagged with the kit (Triage chip « Kit · <name> »); revoked / expired / unknown → neutral page; opens counted without cookie (not robots, prefetch or team); `noindex`. Made from Thèmes / Groupes (group row), Inventory selection dock « Partager… » or a contact card (« Kits envoyés »: Prolonger / Retirer); `app/atelier/kits/actions.ts`; SQL `supabase/sql/collector_share_kit.sql` |
| `/c/[token]/pdf` | The kit's PDF (portfolio engine, preset collectionneur) from the private Vault, only while the kit is active; counts downloads |

### Auth

| Path | Purpose |
|------|---------|
| `/login` | Sign-in; `?next=` return path after success |
| `/login/reset-password` | Set a new password: from the emailed reset link (via `/auth/callback?next=`), or **Change password** for a signed-in email account. Sign out / Change password: [`AccountActions`](components/shared/AccountActions.tsx) in the Atelier header (desktop) and at the bottom of the phone ☰ menu sheet ([`PhoneMenuSheet`](components/shared/PhoneMenuSheet.tsx)); Change password hidden for Google-only accounts (`app_metadata.providers` without `email`); Sign out = `signOut({ scope: 'local' })` (this browser only) + full load of `/login` |
| `/auth/callback` | Supabase OAuth callback |

### Team (login required — see middleware)

| Path | Purpose |
|------|---------|
| `/hub`, `/hub/today` | **Phone « Aujourd'hui »** (R2, [design](docs/archive/design/2026-11-17/PhoneToday.notes.md)), outside the Atelier shell — **the one day screen on the phone** (today or `?day=`; [phone navigation design](docs/archive/design/2026-11-18/PhoneNav.notes.md), option A, 2026-11-18): header ☰ (menu sheet over the page) · date · ‹ › · 📅 (`/atelier/journal` = list of days), summary, pulse, « À revoir » (one item), works of the day, writings + voice notes + inspiration photos of the day (« ⋯ » = Relier / hide / verify, lazy [`DayTools`](components/hub/DayTools.tsx)), session note + admin « Modifier la séance », ✦ suggestions, folds; shared [`PhoneInputBar`](components/shared/PhoneInputBar.tsx) (Écrire = [`DayWriteSheet`](components/shared/DayWriteSheet.tsx) on the day shown; `?write=1` / `?write=#1234` opens it). Phone menu ([`PhoneMenu`](components/shared/PhoneMenu.tsx) → [`PhoneMenuSheet`](components/shared/PhoneMenuSheet.tsx), same on `/hub`, `/hub/fil` and the Atelier phone header): « #numéro ou titre » search, 9 tiles with counts ([`app/hub/menu-actions.ts`](app/hub/menu-actions.ts)), « Tout le reste », « Actions » (ex-Bureau), account. Streams: header + bar first, each section as its query finishes (Suspense, [`app/hub/today/page.tsx`](app/hub/today/page.tsx)). Width ≥ 768 px → `/atelier/overview`. The old launcher (`HubLauncherClient`) was deleted 2026-11-18 (Pem's OK). |
| `/hub/fil` | **Le Fil on the phone** (admin; [`FilClient`](components/hub/FilClient.tsx), desk: the Overview's left column [`OverviewFil`](components/atelier/overview/OverviewFil.tsx)): what the team puts in, one place. First, **« À décider »** ([design](docs/archive/design/2026-11-29/TeamInputs.md), [`FilDecideSection`](components/atelier/overview/FilDecideSection.tsx); folded on the desk): a team member's input waits for Pem — Accepter / Plus tard / Refuser ([`decideTeamInput`](app/atelier/(portal)/journal/entry-actions.ts); accepting confirms the author's own suite link and the link to an idea they planted) and their other suggested links rated 0–5 with the five dots (`rateJournalLink`, [`RatingDots`](components/shared/RatingDots.tsx)); read [`lib/journal/team-inputs.ts`](lib/journal/team-inputs.ts); opened from the phone Journal header's « N à décider ». Then the tabs Création · Fiches · Kaizen (accepted unless Pem removes them). |
| `/atelier` | Redirect hub: bare `/atelier` → `/atelier/overview` (query kept since 2026-11-18, so `?work=<id>` from `/atelier/works/[id]` opens the drawer — it was dropped); legacy `?tab=<id>` → `/atelier/<id>` (other query params preserved, e.g. `?contact=`); `?map=<uuid>` → `/atelier/constellation?map=`; see §3 |
| `/atelier/overview` | **Slice 3B — Vue d’ensemble** (`routeTab=overview`); panel [`OverviewTab.tsx`](components/atelier/overview/OverviewTab.tsx) |
| `/atelier/map` | **Slice 3B — Carte** (`routeTab=map`; sidebar Commercial since 2026-11-02); [`WorldMapTab.tsx`](components/atelier/WorldMapTab.tsx); R4 « Création » mode via `?mode=creation` (+ `&from=YYYY-MM&to=YYYY-MM` from the Chronologie) |
| `/atelier/chronologie` | **R4 — Chronologie** (`routeTab=chronologie`; Catalogue, desktop menu only): [`ChronologieTab.tsx`](components/atelier/chronologie/ChronologieTab.tsx); `?place=<place id>` (from a Carte pin), `?from=&to=` (a span); data [`loadTimePlaceData`](app/atelier/time-place-actions.ts) |
| `/atelier/journal` | **Main field tab** (owner 2026-11-12): Hub → `?today=1` opens today, `?day=YYYY-MM-DD` opens that day (⌘K journal hits and inspiration-photo text hits, Constellation panel); day page = quick row ✍️ Écrire · 🎙 Dicter · 🎤 Note vocale (`VoiceNoteSheet`) · 📷 Capture (admin), entries, **Œuvres du jour** with the field-session form embedded (`SessionNewClient embed`, loads only when opened), then folded Création / voice notes / works changed. Was **Slice 3B — Journal sessions** (`routeTab=journal`); [`SessionJournalTab.tsx`](components/atelier/SessionJournalTab.tsx). Index = field-session days + days with entries, Kaizen Création items or voice notes + today (**Écrire aujourd'hui**). Day page has **Entrées du jour** (`journal_entry`, append-only, team; `#1234` links works), the day's Kaizen **Création** items (read from `kaizen_item`, not copied), voice notes, and works changed (admins); empty sections say so. Phone (2026-11-18): **list of days only** — a day (tap, date jump, ✦ bar, `?day=` / `?today=1`, `?write=` kept) opens in the day screen `/hub?day=`; « Écrire aujourd'hui » → `/hub?write=1`; desktop unchanged; entry form has 🎙 dictation (Web Speech → provenance `voice`, unverified) and a concept picker; entries render light Markdown ([`EntryText.tsx`](components/atelier/journal/EntryText.tsx), display only); AI link suggestions ✦ (admin rates 0–5 with the five dots, `rateJournalLink` → `journal_link_rate`, [`rating.sql`](supabase/sql/rating.sql)) — [`JournalDayExtras.tsx`](components/atelier/journal/JournalDayExtras.tsx), actions [`journal/entry-actions.ts`](app/atelier/(portal)/journal/entry-actions.ts) (2026-11-12) Admins: "✦ n suggestions to review" button under the day-list header opens the oldest day with open suggestions. Date jump above the day list ("Go to" + date → that day or the nearest day with content). |
| `/atelier/kaizen-ops` | Kaizen → **Opérations & Stratégie** (`routeTab=kaizen-ops`, 2026-11-02): App / Système / Business pills + À valider (**App** = reports from the review window « ⚑ Revue » — desk header button or Ctrl+Shift+K, [`ReviewWindow.tsx`](components/atelier/review/ReviewWindow.tsx), Document Picture-in-Picture; states proposé → ouvert → à vérifier → confirmé, Approuver / Confirmer for Pem); holds the **What's new** panel (`?whatsnew=1`); old `/atelier/kaizen?view=website|business|system|review` and `?whatsnew=1` forward here. Sidebar badges from `kaizenUnseenCounts` / `markKaizenSeen` (`kaizen_seen`) |
| `/atelier/ai` | Kaizen → **Bureau IA** (`routeTab=ai`, admin, Pem « go for ai build » 2026-11-18), phase 1, read only: [`AiDesk.tsx`](app/atelier/(portal)/ai/_components/AiDesk.tsx), data [`loadAiDesk`](app/atelier/(portal)/ai/actions.ts) — engines as this server sees them (OpenAI key yes / no, card photo + text engine, Ollama models), queues waiting for the PC (voice notes, search index, image descriptions, business cards with a photo) with the command for each. Design: [`AiDesk.notes.md`](docs/archive/design/2026-11-18/AiDesk.notes.md). Phone: ☰ → Kaizen → Bureau IA (admin) |
| `/atelier/aide` | Kaizen → **Aide** (`routeTab=aide`, owner GO 2026-11-18): in-app guides, FR + EN. [`Aide.tsx`](app/atelier/(portal)/aide/_components/Aide.tsx) + [`AideMarkdown.tsx`](app/atelier/(portal)/aide/_components/AideMarkdown.tsx) (markdown subset, no HTML); chapters in [`lib/aide/`](lib/aide/) (`team.fr.ts` / `team.en.ts`, one `verified` date per chapter); `?ch=<id>` opens a chapter, `?g=admin` the admin guide (admins only). Parser shared with the PDF: [`lib/aide/markdown.ts`](lib/aide/markdown.ts). « Télécharger le guide (PDF) » → `/atelier/aide/guide.pdf` (§4). Every Atelier screen: « ? » in the top bar or the « ? » key → [`HelpPanel.tsx`](components/atelier/HelpPanel.tsx), the chapter for that screen ([`lib/aide/screen-map.ts`](lib/aide/screen-map.ts)) + search; phone ☰ « Aide pour cet écran » (same map). Vault « Aide et guides » links here |
| `/atelier/system` | Redirects to `/atelier/kaizen-ops?view=website` (2026-11-02): Kaizen → Opérations & Stratégie → **Système** (section `website`, renamed) = app/site entries + the site tools ([`SystemTab.tsx`](components/atelier/SystemTab.tsx) `embedded` renders the tools only) |
| `/atelier/portfolio` | **Slice 3B — Portfolio config** (`routeTab=portfolio`); [`PortfolioConfigShell.tsx`](components/atelier/PortfolioConfigShell.tsx) |
| `/atelier/site` | **Slice 3B — Site public** (`routeTab=site`); same shell as portfolio |
| `/atelier/analytics` | **Slice 3B — Analytics** (`routeTab=analytics`); same shell as portfolio |
| `/atelier/kaizen` | **Redirect** (2026-11-18, R1): Kaizen « Création » moved to **Idées** (`/atelier/concepts`) — data moved by [`kaizen_creation_to_ideas.sql`](supabase/sql/kaizen_creation_to_ideas.sql) (6 ideas, 18 work lines, 2 entries to Business; the Création rows kept, done). `?whatsnew=1` / `?view=…` forward to `/atelier/kaizen-ops`. The Kaizen screen ([`Kaizen.tsx`](app/atelier/(portal)/kaizen/_components/Kaizen.tsx), [`kaizen/actions.ts`](app/atelier/(portal)/kaizen/actions.ts), `kaizen_item`) now serves Opérations & Stratégie only: no « Création » choice for new entries (default Business); old Création entries still show on their Journal day |
| `/atelier/contacts` | **Slice 3B — Contacts** (`routeTab=contacts`; sidebar Commercial since 2026-11-02); [`ContactsTab.tsx`](components/atelier/ContactsTab.tsx); `?contact=<id>` opens editor then strips param. From a work drawer, ↗ on a contact opens the same editor in a pop-up over the drawer ([`ContactQuickModal.tsx`](components/atelier/work-drawer/ContactQuickModal.tsx), Kaizen #34) — no navigation |
| `/atelier/stock` | **Fournitures / Supplies** (Studio group, `routeTab=stock`): [`SuppliesTab.tsx`](components/atelier/supplies/SuppliesTab.tsx) with `?view=` **stock** ([`SupplierHub.tsx`](components/atelier/SupplierHub.tsx)) · **count** (`StockTake`) · **restock** ([`SuppliesRestock.tsx`](components/atelier/supplies/SuppliesRestock.tsx): out of stock / below minimum, grouped by supplier, order draft per device, copy order) · **orders** (`SupplyOrders`) · **equipment** ([`EquipmentView.tsx`](components/atelier/supplies/EquipmentView.tsx): studio tree → what sits where, item card, « Dire » voice walk split on the device, or « Envoyer au PC » → the studio PC's Ollama (ai_job kind `equipment`) → « Proposé par le PC (n) » to tick; [`equipment-actions.ts`](app/atelier/(portal)/stock/equipment-actions.ts)) |
| `/atelier/inventory` | **Slice 3 — Inventaire tab** (segment route): same shell as `/atelier` with `routeTab=inventory`; panel in [`Inventory.tsx`](app/atelier/(portal)/inventory/_components/Inventory.tsx); canonical URL for field inventory on phone |
| `/atelier/sales` | **Ventes tab, opens on « Commandes »** (R7 slices 1–2, 2026-11-17: list + « + Nouvelle commande » draft form [`NewOrderForm.tsx`](app/atelier/(portal)/sales/_components/NewOrderForm.tsx) + step / cancel buttons): all orders — sale / consignment / loan / gift — from `work_order` + `work_order_work` ([`Orders.tsx`](app/atelier/(portal)/sales/_components/Orders.tsx), read [`orders-actions.ts`](app/atelier/(portal)/sales/orders-actions.ts); brief [`R7_Orders.notes.md`](docs/archive/design/2026-11-17/R7_Orders.notes.md)). The former Sales panel (`Sales.tsx`, old `sale_order`) is gone from the code. Papers (slice 3): [`lib/orders/order-paper.ts`](lib/orders/order-paper.ts), `makeOrderPaper` / `attachSignedCopy`, Vault `Commandes/Ventes · Dépôts · Prêts · Dons`. Payments (2026-11-18): « Encaisser » records them (`recordOrderPayment`, never above price + shipping, DB guard `payments_within_price`); « Soldée » ticks « Payé ». Shipments follow their orders; order lists read in batches of 100 ([`lib/supabase/in-chunks.ts`](lib/supabase/in-chunks.ts)). R7 leftovers (2026-11-18): « Modifier » a line's value on a draft or signed order (`updateOrderLineValue`; draft → draft paper remade, signed → note « refaites le papier »; locked once paid / out / given); « Partager » on each paper sends the file itself (phone: share sheet with the PDF, computer: download) via [`app/api/export/order-paper/route.ts`](app/api/export/order-paper/route.ts) (team only, order documents only; the Vault bucket has no CORS) + [`lib/orders/share-paper-client.ts`](lib/orders/share-paper-client.ts). `routeTab=sales` |
| `/atelier/pipeline` | **Slice 3 — Pipeline tab** (segment route): `routeTab=pipeline`; panel in [`Pipeline.tsx`](app/atelier/(portal)/pipeline/_components/Pipeline.tsx); server actions remain [`app/atelier/pipeline/actions.ts`](app/atelier/(portal)/pipeline/actions.ts) |
| `/atelier/production` | **Slice 3 — Production tab** (segment route): `routeTab=production`; panel in [`Production.tsx`](app/atelier/(portal)/production/_components/Production.tsx) Desktop: drag a card to another column moves the to-do (onto Catalogue = back to production); forward onto Photography stays on ✓. « Confiées hors de l'atelier » (R7, read only, folded): works on a running « Confié » order (`fetchEntrustedOut`), « chez <party> depuis <date> » + the order; same « chez … » badge on their board cards. |
| `/atelier/stock-take` | Redirects to `/atelier/stock?view=count` (Stock-take moved into **Fournitures → Comptage**, 2026-11-02); panel [`StockTake.tsx`](app/atelier/(portal)/stock-take/_components/StockTake.tsx) |
| `/atelier/notes` | **Redirect** to `/atelier/journal` (R1 step 7, 2026-11-17: Notes live in the Journal); `?note=<id>` → `/atelier/journal?day=` of that note. Voice-note server actions stay in [`app/atelier/(portal)/notes/actions.ts`](app/atelier/(portal)/notes/actions.ts) |
| `/atelier/reports` | **Slice 3 — Rapports tab** (segment route): `routeTab=reports`; panel in [`Reports.tsx`](app/atelier/(portal)/reports/_components/Reports.tsx); PDF export [`app/atelier/reports/actions.ts`](app/atelier/(portal)/reports/actions.ts) |
| `/atelier/exhibitions` | **R6 « Expositions & événements »** (segment route, `routeTab=exhibitions`): [`EventsTab.tsx`](components/atelier/events/EventsTab.tsx) — list + event view (desktop) / venue view (phone); reads + one-field writes in [`event-actions.ts`](app/atelier/(portal)/exhibitions/event-actions.ts); floor plan + layouts still in [`actions.ts`](app/atelier/(portal)/exhibitions/actions.ts); calendar OAuth return; dev-only `?demo=1` fixture (nothing written). Brief [`R6_Events.notes.md`](docs/archive/design/2026-11-17/R6_Events.notes.md) |
| `/atelier/concepts` | **Idées — the tree of ideas fed by the Journal** (2026-11-23, nav key `concepts`; route and code names unchanged) (segment route): `routeTab=concepts`, `?concept=<id>` opens that idea's desk; panel [`IdeasHome.tsx`](components/atelier/concepts/IdeasHome.tsx) + [`IdeaDesk.tsx`](components/atelier/concepts/IdeaDesk.tsx); reads `GET /api/ideas`; doors [`idea-actions.ts`](app/atelier/(portal)/concepts/idea-actions.ts) (older [`actions.ts`](app/atelier/(portal)/concepts/actions.ts) kept for reminders and the Pipeline). **Documents per concept** ([`ConceptDocuments.tsx`](components/atelier/concepts/ConceptDocuments.tsx), actions [`concepts/document-actions.ts`](app/atelier/(portal)/concepts/document-actions.ts)): Vault `document` rows with `concept_id`, three kinds via `document.source` — `file` (R2 `vault` bucket; ≤4 MB via `uploadDocument`, larger via `createVaultUploadUrl` + `finalizeVaultUpload`, max 50 MB), `link` (`external_url`, Drive/Proton/web), `local` (`local_location`, plain-text "machine — path", copy only). Schema: [`document_concept_links.sql`](supabase/sql/document_concept_links.sql) |
| `/atelier/themes` | **Slice 3 — Thèmes tab** (segment route): `routeTab=themes`; panel in [`Themes.tsx`](app/atelier/(portal)/themes/_components/Themes.tsx) |
| `/atelier/logistics` | **Slice 3 — Logistique tab** (segment route): `routeTab=logistics`; panel in [`Logistics.tsx`](app/atelier/(portal)/logistics/_components/Logistics.tsx): R7b shipment cards (checklist), actions in [`sales/cascade-actions.ts`](app/atelier/(portal)/sales/cascade-actions.ts) (`fetchShipments`, `advanceShipment`…; the old `logistics/actions.ts` « mark delivered » was removed 2026-11-18, Pem) |
| `/atelier/vault` | **Slice 3 — Coffre tab** (segment route): `routeTab=vault`; panel in [`Vault.tsx`](app/atelier/(portal)/vault/_components/Vault.tsx); server actions [`app/atelier/vault/actions.ts`](app/atelier/(portal)/vault/actions.ts) |
| `/atelier/library` | **Bibliothèque — other people's books** (Commercial group after Coffre; phone ☰ tile next to Idées; Pem 2026-11-30): a book is a Vault paper (`document.reading_status` not null, folder « Bibliothèque », no new table). `routeTab=library`; `?book=<id>` opens the book page (drawer on the desk, sheet on the phone). Panel [`LibraryHome.tsx`](components/atelier/library/LibraryHome.tsx): À trouver · À lire · En cours · Lu columns (« Laissé » folded), search by author / title, support filter, counts from the database, pages of 30; book page [`BookPage.tsx`](components/atelier/library/BookPage.tsx) + form [`BookForm.tsx`](components/atelier/library/BookForm.tsx); reads `GET /api/library`; one door `saveBook` → `save_reading` in [`library/actions.ts`](app/atelier/(portal)/library/actions.ts); SQL [`bibliotheque.sql`](supabase/sql/bibliotheque.sql). The Vault never edits, moves or deletes a book paper. **Purchase (slice C):** « Créer la dépense » on the book page ([`BookExpense.tsx`](components/atelier/library/BookExpense.tsx), `createBookExpense`): a Fiscal expense (`save_expense`, category « Documentation & formation », paid to the author's card or another) carried by the book paper (`document.expense_id`); the person page's history shows it as « Achat · amount · 📖 title » (`readPersonTimeline` source `expense`, kind `purchase`) and leaves the same book out of that person's papers. |
| `/atelier/fiscal` | **Slice 3 — Revenus & Dépenses tab** (segment route): `routeTab=fiscal`; panel in [`Fiscal.tsx`](app/atelier/(portal)/fiscal/_components/Fiscal.tsx); client-side `expense` fetch + French BNC tax framework; **Par année** sub-tab ([`FiscalByYear.tsx`](app/atelier/(portal)/fiscal/_components/FiscalByYear.tsx), income via `fetchIncomeEntries` in [`lib/sales/income.ts`](lib/sales/income.ts)): per-year income / expenses / net, year to date vs last year, pivot (2026-11-03); **Livre des recettes** sub-tab ([`ReceiptsBook.tsx`](app/atelier/(portal)/fiscal/_components/ReceiptsBook.tsx), read `readReceiptsBook` in [`receipts-actions.ts`](app/atelier/(portal)/fiscal/receipts-actions.ts), lines in [`lib/fiscal/receipts-book.ts`](lib/fiscal/receipts-book.ts)): micro-BNC receipts book, one line per payment on its `payment_date`, a refund as a negative line on its `refunded_at` day (cash basis — the dashboard counts money in the year it becomes definitive), pages of 100, month / year totals from the server, CSV + PDF (2026-11-29) |
| `/atelier/broadcast` | **Slice 3 — Diffusion tab** (segment route): `routeTab=broadcast`; admin-only panel in [`Broadcast.tsx`](app/atelier/(portal)/broadcast/_components/Broadcast.tsx); server actions [`app/atelier/broadcast/actions.ts`](app/atelier/(portal)/broadcast/actions.ts) |
| `/atelier/audit` | **Slice 3 — Audit tab** (segment route): `routeTab=audit`; admin-only ledger + pending review in [`Audit.tsx`](app/atelier/(portal)/audit/_components/Audit.tsx); server actions under [`app/atelier/audit/`](app/atelier/(portal)/audit/) |
| `/atelier/constellation` | **Slice 3 — Constellation tab** (segment route): `routeTab=constellation`; thin wrapper [`Constellation.tsx`](app/atelier/(portal)/constellation/_components/Constellation.tsx) → [`ConstellationCanvas.tsx`](components/atelier/ConstellationCanvas.tsx); cloud maps + `?map=<uuid>` deep link; server actions [`app/atelier/constellation/actions.ts`](app/atelier/(portal)/constellation/actions.ts) |
| `/atelier/works/new` | Create work (`WorkForm`) |
| `/atelier/works/[id]` | QR label / "Copy link" target, also the QR on export label sheets (`buildLabelsPdf` / `buildLabelsHtml`, 2026-11-15) ([`work-physical-bridge-url.ts`](lib/atelier/work-physical-bridge-url.ts)); redirects to `/atelier?work=<id>` (drawer). Added 2026-11-03 (was a 404) |
| `/atelier/works/[id]/edit` | Redirects to `/atelier?work=<id>` (drawer) |
| `/atelier/scan` | Hub **Scanner** ([QrLabels.md](docs/archive/design/2026-11-28/QrLabels.md) §14): QR reader on any phone (the browser's `BarcodeDetector`, else ZXing WebAssembly from `public/zxing/`), typed work number or place code. **Ouvrir** → the work drawer or the place; **Ranger** (scan the place, then works) / **Sortir** → lines held on the phone (IndexedDB, [`scan-queue.ts`](lib/mobile/scan-queue.ts)) and sent to the `place_works` door ([`sendPlaceScans`](app/atelier/(portal)/stock/place-actions.ts)), one answer per line |
| `/atelier/p/[ref]` | What a place QR label opens ([QrLabels.md](docs/archive/design/2026-11-28/QrLabels.md) §3): place id (printed) or code (typed) → redirect to `/atelier/stock?view=equipment&place=<id>`; an archived place → its parent with `&gone=`; unknown → `&place_missing=` |
| `/atelier/complete` | **Compléter** (admin, phone first; Pem « OK » 2026-11-28): the works missing one field — `?field=year\|dims\|tech\|support\|title` — one at a time (image, #n, title, what is known), type the value, « Je ne sais pas » rides in `?skip=`; 20 per page, « n restantes » asked of the DB with the Overview health line's own filter ([`lib/atelier/health-gaps.ts`](lib/atelier/health-gaps.ts)). Year mode keeps the year pass's order (Therapeia / Paréidolie selection, drawings by technique, the rest); dimensions = most recent works first. Saves through `saveWork` (only the typed field proposed, `__base_json`). Opened from the phone Overview's « Santé des données » lines (dims, technique, support, année, titre) and ☰ → Catalogue → « Passe des années » (`?field=year`) |
| `/atelier/year-pass` | Redirect → `/atelier/complete?field=year` (`?skip=` kept) — the year pass is the pass's « Année » mode |
| `/atelier/share-receive` | **POST** `multipart/form-data` — PWA **Web Share Target** or browser form from share triage (`files` optional; `title` / `text` / `url` optional). Persists to `share_inbox` + R2; an **admin** share (not `stay=1` from the triage form, not `mode=newWork`) then lands on today's Journal page through `landShareInboxOnJournal` and **303** to `/atelier/journal?day=`; otherwise (team, or landing failed → `err=journal`) **303** to triage. Unlanded rows kept 30 days. **GET** → redirect share triage ([`app/atelier/share-receive/route.ts`](app/atelier/share-receive/route.ts); requires [`supabase/sql/share_inbox.sql`](supabase/sql/share_inbox.sql)) |
| `/atelier/share-triage` | Lists `share_inbox` rows; detail view + **device import** form (files / title / text / URL) for iOS and parity with share target ([`app/atelier/share-triage/page.tsx`](app/atelier/share-triage/page.tsx), [`ShareTriageClient.tsx`](components/atelier/ShareTriageClient.tsx)) |
| `/atelier/session/new` | **Verb 1 — field session:** photo-first painting panel (picture → title → dimensions → support → technique → notes) committed by a **single** button; multi-shot staging, optional `?work=<id>` pre-link, optional **location + weather** snapshot (`lib/field-context.ts` → [`GET /api/field-weather`](app/api/field-weather/route.ts) Open-Meteo proxy), `work_session` draft → submit (`pending_review`) or admin apply → `tblImage` via [`SessionNewClient`](components/atelier/session/SessionNewClient.tsx) + [`app/atelier/session/actions.ts`](app/atelier/session/actions.ts). New works carry `Technique`/`Support` from the field. Applied photos are visible and removable per painting (`removeAppliedSessionImage` → admin `deleteWorkImage`, R2 soft-delete to `recycle/`); a committed painting is review-only and links out to the work form for field edits. Requires [`supabase/sql/work_session.sql`](supabase/sql/work_session.sql); empty-slot cleanup in [`work_session_prune_empty_items.sql`](supabase/sql/work_session_prune_empty_items.sql) |
| `/atelier/field-inbox` | Field inbox — the day's field pulse (`getFieldPulseData`) in [`FieldInboxClient.tsx`](components/atelier/FieldInboxClient.tsx); linked from `/hub/today` and the notes actions; `noindex` |
| `/atelier/sale/new` | Phone sale form (team only, else a « forbidden » panel): works, contacts, statuses, techniques, groups loaded server-side → [`SaleNewClient.tsx`](components/atelier/sale/SaleNewClient.tsx); opened from the phone menu « Actions » |
| `/atelier/sign/setup` | Admin draws a signature on a canvas, stored on the linked contact (`Contact.signature_r2_key`) → [`SignSetupClient.tsx`](components/atelier/sign/SignSetupClient.tsx); used by order papers; no menu link (direct URL) |
| `/atelier/doc/[id]` | One **research note** alone on its page, formatted and printable (team; the Vault `document` of kind « recherche », read by [`readResearchNote`](app/atelier/(portal)/journal/research-actions.ts), drawn by [`MarkdownDoc`](components/shared/MarkdownDoc.tsx)); opened from the note's line in the Journal stream ([`JournalDayResearch`](components/journal/JournalDayResearch.tsx)). Design: [`ResearchEntries.md`](docs/archive/design/2026-11-29/ResearchEntries.md) |
| `/atelier/capture` | Field **capture** — no/unrecognized `mode` → redirect `/hub`; `?mode=doc` multi-page scan → vault PDF; `?mode=card` business card (2026-11-18): Live Text into the box → « Analyser » = fixed rules, instant, no AI; « Améliorer avec l'IA » separate, 30 s limit (photo reading + tidy-up, [`card-actions.ts`](app/atelier/capture/card-actions.ts)); photo shrunk on the phone, kept on « Créer le contact » in the Vault (`cards/K_<id>_<hash8>.avif`, folder Business, `document.contact_id`) ([`CaptureCardClient`](components/atelier/capture/CaptureCardClient.tsx)) |
| `/atelier/documents/new` | Ring C **documents** — stub + links (`kind="documents"`) until COA / paperwork flow ships |
| `/atelier/issue/new` | Ring C **issue** — maintenance report form → `studio_task` ([`IssueNewForm`](components/atelier/IssueNewForm.tsx), [`field/actions`](app/atelier/field/actions.ts)) |
| `/atelier/triage` | **Triage deck** (social post drafts waiting to go out + open site enquiries) on the shared [`SwipeDeck`](components/shared/SwipeDeck.tsx): one card at a time, left = reject / archive, right = approve, ✕ ✓ buttons, ← → keys; the decision waits 6 s behind « Annuler » before it is sent ([`TriageDeckClient.tsx`](components/atelier/TriageDeckClient.tsx)). Distinct from **share-triage**. |
| `/atelier/slideshows` | **Diaporamas** (Catalogue, 2026-11-15): saved slideshows — play / rename / delete ([`SlideshowsTab.tsx`](components/atelier/slideshow/SlideshowsTab.tsx)); a new one starts from « Diaporama » in the selection bar ([`SlideshowPlayer.tsx`](components/atelier/slideshow/SlideshowPlayer.tsx)); actions [`app/atelier/slideshow/actions.ts`](app/atelier/slideshow/actions.ts); team table `slideshow` ([`slideshow.sql`](supabase/sql/slideshow.sql)) |
| `/maps` | Index of saved constellation maps → open in Atelier (`noindex`) |

### Partner portals (login + row-level checks in page)

| Path | Purpose |
|------|---------|
| `/collection/[collector_id]` | Collector: `Contact.auth_user_id` + `ContactID`; lists works with `AcheteurID` |
| `/galerie/[gallery_id]` | Gallery partner: `Role === 'gallery'`; active consignment works |

### Static / generated metadata

| Path | Purpose |
|------|---------|
| `/~offline` | PWA offline fallback ([`app/~offline/page.tsx`](app/~offline/page.tsx)): served by the service worker ([`app/sw.ts`](app/sw.ts), `next.config.ts`) when a page can't load offline |
| `/robots.txt` | [`app/robots.ts`](app/robots.ts) — allow `/`; disallow atelier, hub, galerie, collection, maps, login, card, `c/`, `api/`, `auth`, `_next`; points to `sitemap.xml` |
| `/sitemap.xml` | [`app/sitemap.ts`](app/sitemap.ts) — indexable public URLs: `/`, `/works`, `/about`, `/practice`, `/enquiry` |
| `/Atelier_Studio_Bible.pdf` | Old Studio Bible link: 307 → `/atelier/aide` (Studio Bible retired for the Aide, 2026-11-18) |
| `/manifest.webmanifest` | Next route [`app/manifest.ts`](app/manifest.ts): `start_url` `/hub`, icons, **`share_target`** POST → [`/atelier/share-receive`](app/atelier/share-receive/route.ts) (same field names as that handler: `title`, `text`, `url`, file parts). |
| Apple touch (iOS home screen) | [`app/layout.tsx`](app/layout.tsx) — `link rel="apple-touch-icon"` → **`/pwa-icon-180.png`** (180×180 PNG; generated from `pwa-icon-192.png` via Sharp). Manifest icons stay 192 / 512 in `app/manifest.ts`. |

---

## 2. Middleware & layouts

**Session refresh:** [`middleware.ts`](middleware.ts) runs Supabase cookie refresh on navigations (skips RSC/Flight).

**Document redirect to login** when unauthenticated and path matches:

- `/atelier`, `/hub`, `/galerie`, `/collection`, `/maps` (and subpaths)

**Layouts:** [`app/atelier/layout.tsx`](app/atelier/layout.tsx), [`app/hub/layout.tsx`](app/hub/layout.tsx), [`app/collection/layout.tsx`](app/collection/layout.tsx), [`app/galerie/layout.tsx`](app/galerie/layout.tsx) — team shell / portal chrome as applicable.

---

## 3. Atelier — tabs and deep links

Orchestrator: [`components/atelier/TeamPortalClient.tsx`](components/atelier/TeamPortalClient.tsx).

**RSC data spine (`app/atelier/page.tsx`, segmented tab `page.tsx` routes):** shared loader [`loadAtelierShellProps`](lib/atelier/load-atelier-shell-props.ts) — exact `Oeuvres` count + **first keyset chunk** only; reference tables are **empty sentinels** on first paint and hydrate in one client-triggered server round-trip via [`fetchAtelierShellPostPaint`](app/atelier/atelier-data-actions.ts) (contacts, `contact_place_lines` (people's places, Places phase B), techniques, themes, `OeuvreStatus`, groups, presentations). `TeamPortalClient` runs that action when `atelierShellNonce` changes after navigation/refresh. Tab navigation uses [`atelierTabHref`](lib/atelier/tab-routes.ts) for all **25** segmented tabs (Slice 3 + 3B — see route table §2 and [`tab-routes.ts`](lib/atelier/tab-routes.ts)). Legacy `?tab=` on `/atelier` still redirects for bookmarks. `exhibition` rows are **not** loaded here — the events tab ([`EventsTab.tsx`](components/atelier/events/EventsTab.tsx)) fetches its own list (`listEvents`) and each event's detail by id (`loadEvent`). The **Carte** tab ([`WorldMapTab.tsx`](components/atelier/WorldMapTab.tsx)) performs its **own** anon `contact_place_lines` (people's places, Places phase B) read for map pins. Unread `suivi_reminder` rows are passed as `initialReminders` from [`listUnreadSuiviReminders`](app/atelier/reminders-actions.ts); mutations revalidate via `revalidateRemindersTag()` + `router.refresh()`.

**Partial catalogue (loaded œuvres fewer than DB total):** [`TeamPortalClient.tsx`](components/atelier/TeamPortalClient.tsx) shows a top **subset** strip (`data-testid="atelier-oeuvres-subset-banner"`, optional second **Load next batch** control), keeps the bottom paging bar (`data-testid="atelier-oeuvres-paging-bar"`), and passes `oeuvresPaging.totalCount` into tabs so list/pivot/overview numbers are not mistaken for the full catalogue. Overview adds `data-testid="atelier-overview-subset-caption"`; **Rapports** adds `data-testid="reports-subset-note"`; **Thèmes** / **Portfolio** add `data-testid="atelier-themes-subset-note"` / `data-testid="atelier-portfolio-subset-note"`. Playwright: [`tests/atelier-oeuvres-paging-bar.spec.ts`](tests/atelier-oeuvres-paging-bar.spec.ts), [`tests/reports-tab.spec.ts`](tests/reports-tab.spec.ts) (subset note when partial).

### Atelier bootstrap server modules (not HTTP routes)

| Module | Role |
|--------|------|
| [`app/atelier/reminders-actions.ts`](app/atelier/reminders-actions.ts) | `getUnreadReminderCountCached`, `listUnreadSuiviReminders`, `markSuiviReminderRead`, `insertSuiviReminder`, `revalidateRemindersTag` — RSC + client-refresh path for `suivi_reminder`; « À faire » (2026-11-30): `listTodo` (`todo_list`), `todoTeam`, `addReminder` / `setReminder` / `doneReminder` (`reminder_add` / `_set` / `_done`, `studio_task` kind `rappel`) |
| [`lib/atelier/load-atelier-shell-props.ts`](lib/atelier/load-atelier-shell-props.ts) | **`loadAtelierShellProps`** — shared RSC props for `/atelier` and segmented tab routes |
| [`lib/atelier/tab-routes.ts`](lib/atelier/tab-routes.ts) | **`atelierTabHref`**, legacy `?tab=inventory|sales|pipeline|production|stock-take|notes|reports|exhibitions|concepts|themes|logistics|vault|fiscal|broadcast|audit|constellation` → segment route redirects |
| [`app/atelier/atelier-data-actions.ts`](app/atelier/atelier-data-actions.ts) | **`fetchAtelierShellPostPaint`** — post–first-paint bundle: contacts, `contact_place_lines` (people's places, Places phase B), reference tables for the shell; `fetchAtelierContacts` / `fetchAtelierContactAddresses` are thin deprecated wrappers |
| [`app/atelier/atelier-open-actions.ts`](app/atelier/atelier-open-actions.ts), [`app/atelier/works/drawer-open-actions.ts`](app/atelier/works/drawer-open-actions.ts) | **One read per screen open** (TODO 18, 2026-11-16): `loadAtelierShellOpen` (post-paint lookups + Journal / Kaizen badges + contact conflicts, + Overview's See again / reminders when the page opens on Overview), `loadOverviewOpen`, `loadWorkDrawerOpen` (all work-card sections). Existing guarded actions run in `Promise.all`; client side primes in a layout effect and sections take their slice via [`lib/atelier/open-reads.ts`](lib/atelier/open-reads.ts) (fallback = own action; reloads after edits call their action directly) |
| [`app/atelier/system/ledger-attachment-actions.ts`](app/atelier/(portal)/system/ledger-attachment-actions.ts) | `uploadLedgerAttachment` — team-gated R2 upload for System Ledger screenshots (`ledger/*` keys; metadata in `system_log.attachments`) |
| [`app/atelier/system/actions.ts`](app/atelier/(portal)/system/actions.ts) | `deleteStudioTask` — admin-only delete on `studio_task` (Hub “pulse” task list) |
| [`app/atelier/reports/actions.ts`](app/atelier/(portal)/reports/actions.ts) | `generateTablePdf` — pdfkit export of the table a report shows (any source) |

These are **`'use server'`** modules (callable from Server Components and from the client after hydration), distinct from `app/api/**` route handlers. Domain **writes** for works, contacts, etc. remain in `app/**/actions.ts` per CLAUDE.md.

### Query string contract

| Param | Behavior |
|-------|----------|
| `?tab=<Tab>` | Opens tab (`Tab` union in `TeamPortalClient`; persisted in `localStorage` as `pem_team_tab`). **`?tab=inventory`** / **`?tab=sales`** / **`?tab=pipeline`** / **`?tab=production`** / **`?tab=stock-take`** / **`?tab=notes`** / **`?tab=reports`** / **`?tab=exhibitions`** / **`?tab=concepts`** / **`?tab=themes`** / **`?tab=logistics`** / **`?tab=vault`** / **`?tab=fiscal`** / **`?tab=broadcast`** / **`?tab=audit`** / **`?tab=constellation`** → server redirect to segment routes (other query params preserved) |
| `?work=<OeuvreID>` | Opens **WorkDrawer** for work after load; stripped from URL after open |
| `?map=<uuid>` | Constellation tab loads cloud map via `loadConstellationMap`; canonical URL `/atelier/constellation?map=`; bare `/atelier?map=` redirects to segment route; param stripped after load |
| `?exhibition=<processId>` / `?event=<processId>` | Events tab selects that `suivi_process` id ([`EventsTab.tsx`](components/atelier/events/EventsTab.tsx); route `/atelier/exhibitions`) |
| `?calendar=google_ok` / `microsoft_ok` / `*_err` | OAuth return banner in the events tab; params cleaned from URL |

### Tab list (desktop group order)

Desktop sidebar (`TeamPortalClient` `GROUPS`, Pem 2026-11-14; verified 2026-11-18): **Kaizen** (`audit` admin only, `ai` admin only, `kaizen-ops`, `aide`) → **Catalogue** (`inventory`, `reports`, `themes`, `constellation`, `chronologie`, `slideshows`) → **Terrain** (`production`, `journal`) → **Studio** (`overview`, `pipeline`, `exhibitions`, `concepts`, `stock`) → **Commercial** (`sales`, `contacts`, `map`, `logistics`, `fiscal`, `vault`, `library`) → **Public** (`site`, `portfolio`, `analytics`, `broadcast` admin). No Admin group (2026-11-12); Création left Kaizen for Idées and Notes moved into the Journal (2026-11-18). **Phone:** no sidebar — ☰ opens the menu sheet (`components/shared/PhoneMenuSheet.tsx`: search, 9 tiles, « Tout le reste », « Actions »).

**Full tab ids:** `overview`, `inventory`, `reports`, `constellation`, `production`, `logistics`, `sales`, `exhibitions`, `vault`, `library`, `contacts`, `map`, `pipeline`, `fiscal`, `concepts`, `themes`, `stock`, `stock-take`, `notes`, `system`, `portfolio`, `audit` (admin), `ai` (admin), `aide`, `broadcast` (admin). Now redirects: `notes` → Journal, `stock-take` → Fournitures count, `system` → Opérations & Stratégie › Système, `kaizen` → Idées / kaizen-ops.

### Major client surfaces

- **Inventory** — [`app/atelier/inventory/_components/Inventory.tsx`](app/atelier/(portal)/inventory/_components/Inventory.tsx) (`/atelier/inventory`): list / grid / pivot (phone: own saved view, default grid; controls behind one **Filtres & vues** button); virtual scroll; embedded WorkDrawer preview; desktop toolbar **Images ZIP** downloads the current filter's images via [`SelectionImagesDownloadModal`](components/atelier/SelectionImagesDownloadModal.tsx) → `POST /api/export/work-images` in numbered batches of ≤100 works (same modal as the Curation dock). **Couleurs** panel ([`ColourFilterPanel.tsx`](app/atelier/(portal)/inventory/_components/ColourFilterPanel.tsx)): colour-wheel families with / without, nearby shades, coverage or monochrome-first ranking over the whole catalogue's cover palettes; drawer palette legend opens it on one family. **Périodes** panel ([`PeriodSourceManager.tsx`](components/atelier/PeriodSourceManager.tsx)) edits periods + source values; Période / Source filters, Période column, pivot dims ([`lib/work-periods.ts`](lib/work-periods.ts)). Playwright: [`tests/inventory-virtual.spec.ts`](tests/inventory-virtual.spec.ts), [`tests/atelier-oeuvres-paging-bar.spec.ts`](tests/atelier-oeuvres-paging-bar.spec.ts).
- **WorkDrawer** — phone (<768px) opens in **field mode**: image, title, Identity (technique, support, size…), comments/history; status, pipeline, period, QR, finance, cost, voice notes, constats, groups, sessions folded under **Tous les champs** (`DrawerContent` `allFields`, 2026-11-12). Canonical edit: shell in [`WorkDrawer.tsx`](components/atelier/WorkDrawer.tsx); inner panels under [`components/atelier/work-drawer/`](components/atelier/work-drawer/) (`DrawerContent`, pipeline, finance, notes/version, groups, images, **Constats** `ConditionReportsSection` (condition reports + issues/photos; kind Examen / Destruction / Perte sets Destroyed / Lost, `supabase/sql/condition_report_fate.sql`; `app/atelier/works/condition-actions.ts`), **Période & source** `WorkPeriodSourceSection` (`app/atelier/works/period-source-actions.ts`), `drawer-widgets`, `drawer-content-utils`).
- **Reports** — [`Reports.tsx`](app/atelier/(portal)/reports/_components/Reports.tsx) (`/atelier/reports`): Access-style reports: **source** tabs Œuvres / Production / Kaizen / Ventes / Contacts (`?source=` from each section's **Rapport** button), **Champs** panel (tick, order, filter any field), optional pivot, saved reports (`saved_report`); Print, XLSX, CSV + PDF (`generateTablePdf`). Works-based sources use the currently loaded œuvres batch (`generateWorksTablePdf` in [`reports/actions.ts`](app/atelier/(portal)/reports/actions.ts)); column model in [`lib/reports/works-table.ts`](lib/reports/works-table.ts). Playwright: [`tests/reports-tab.spec.ts`](tests/reports-tab.spec.ts).
- **Expositions & événements (R6)** — [`EventsTab.tsx`](components/atelier/events/EventsTab.tsx) (`/atelier/exhibitions`): accepted events of three kinds (`suivi_process.type` `exposition` / `collaboration` / `edition`, not `perdu` / `annule`; model [`lib/events/event-model.ts`](lib/events/event-model.ts)); works = the event's selection (a work group, after `supabase/sql/r6_events.sql`) + the works on its R7 orders (`work_order.process_id`), where each one is from the orders; « Créer la commande » opens Commandes prefilled (`?new=loan|consignment|entrusted&process=<event>`); « À préparer » = `suivi_etape`; phone at the venue (Arrivée / Accrochage / Salle / Décrochage). Parts that need the R6 SQL sit behind `R6_EVENTS_SQL_LIVE`. Playwright: [`tests/exhibitions-tab.spec.ts`](tests/exhibitions-tab.spec.ts).
- **Idées** — [`IdeasHome.tsx`](components/atelier/concepts/IdeasHome.tsx) (`/atelier/concepts`): the tree of ideas (desk) / list by last moment (phone), one idea's desk [`IdeaDesk.tsx`](components/atelier/concepts/IdeaDesk.tsx); reads [`/api/ideas`](app/api/ideas/route.ts). Playwright: [`tests/hub-mobile-capture.spec.ts`](tests/hub-mobile-capture.spec.ts) (narrow overflow).
- **Themes** — [`Themes.tsx`](app/atelier/(portal)/themes/_components/Themes.tsx) (`/atelier/themes`): catalogue themes + working groups, mosaic preview, analytics panel; context-menu rename / ctrl+delete. **Theme notes** (TODO 23): [`ThemeNotesPanel.tsx`](app/atelier/(portal)/themes/_components/ThemeNotesPanel.tsx) under the mosaic (desktop) / under the tapped row (phone), read + saved by [`theme-notes-actions.ts`](app/atelier/(portal)/themes/theme-notes-actions.ts); live since 2026-11-18 (`supabase/sql/theme_notes.sql` applied; `THEME_NOTES_SQL_LIVE` in [`lib/theme-notes.ts`](lib/theme-notes.ts)); the panel also lists the theme's linked ideas (`readThemeIdeas`). `?theme=<id>` opens that theme (an idea's theme chip lands there). Playwright: [`tests/themes-groups-contextmenu.spec.ts`](tests/themes-groups-contextmenu.spec.ts).
- **Logistics** — [`Logistics.tsx`](app/atelier/(portal)/logistics/_components/Logistics.tsx) (`/atelier/logistics`): R7b shipment cards — open ones, finished on request; each step through `advanceShipment` (`sales/cascade-actions.ts`), « Delivered » moves the orders on. Playwright: [`tests/atelier-logistics-tab.spec.ts`](tests/atelier-logistics-tab.spec.ts).
- **Vault** — [`Vault.tsx`](app/atelier/(portal)/vault/_components/Vault.tsx) (`/atelier/vault`): documents; upload, preview, search/filter, COA generation; **Types** filter lists that type's files from every folder (folder shown per row), built-in types then custom ones (e.g. `CV`); Overview count excludes `.keep` folder markers; **Aide et guides** link → `/atelier/aide` (2026-11-18; the Studio Bible — download, ⌘K, regeneration — retired with the Aide batch 6; « Studio Bible » no longer offered as a type when filing). Playwright: [`tests/atelier-vault-tab.spec.ts`](tests/atelier-vault-tab.spec.ts).
- **Fiscal** — [`Fiscal.tsx`](app/atelier/(portal)/fiscal/_components/Fiscal.tsx) (`/atelier/fiscal`): expenses tracker, French BNC tax framework, pivot on `expense` rows; recettes from the sale orders' payments; « Livre des recettes » ([`ReceiptsBook.tsx`](app/atelier/(portal)/fiscal/_components/ReceiptsBook.tsx)) with CSV / PDF. Playwright: [`tests/atelier-fiscal-tab.spec.ts`](tests/atelier-fiscal-tab.spec.ts).
- **WorldMapTab** — [`WorldMapTab.tsx`](components/atelier/WorldMapTab.tsx) (`?tab=map`): Leaflet map; contacts / œuvres / **Création** modes; geocode via [`app/api/geocode/route.ts`](app/api/geocode/route.ts) with client-side cache. Contact pins prefer `contact_place_lines` (people's places, Places phase B) rows with city/country, else **`Contact` card** `Ville`/`Pays` when no geocodable address row exists. Œuvres pins sit at the **work's address** (`localisation_address_id`), else the custodian's card city (R4). Pin offsets are stable (hash of the key, no random jitter). **Création** (R4, 2026-11-17): where works were made — one pin per `place` at its own coordinates (no geocoding), from [`loadTimePlaceData`](app/atelier/time-place-actions.ts) (whole catalogue, `effectivePlace`): solid = mostly own places (« Création » lines), ring = read from the period's studio; dotted = a field session's GPS for works without their own place (named after the nearest place within 2 km, never written); Pem's route between studios in period order; period chips; popup thumbnails link to the work, « Voir dans le temps » → `/atelier/chronologie?place=`.
- **ChronologieTab** — [`ChronologieTab.tsx`](components/atelier/chronologie/ChronologieTab.tsx) (`/atelier/chronologie`, R4): one horizontal axis — period bands, rows Œuvres (month bars, year veil, hatched « sans année » per period) · Séances · Journal & notes · Création · Sorties (`work_order` dates); Œuvres + Séances open, the rest folded; zoom Tout / 2 ans / 6 mois, ‹ ›; click a month or drag a span → panel (works as `WorkChip`, sessions → Journal `?day=`, orders → `/atelier/sales?order=`) + « Voir sur la carte ». A long gap before the work starts (Youth 1997–2000) folds into one label.
- **Voice notes** — in the Journal since R1 step 7 (2026-11-17): a voice note is a Journal entry spoken instead of written. On its day it shows as its PC transcript entry (`journal_entry.voice_note_id`), or on its own among the entries until that exists (audio, title, live words); the old Notes screen (list, filters, transcript edit, delete) is gone and `/atelier/notes` redirects. Capture: [`VoiceNoteSheet`](components/shared/VoiceNoteSheet.tsx) + [`app/atelier/notes/actions.ts`](app/atelier/(portal)/notes/actions.ts) — **record first** (Pem 2026-11-14): opening the sheet starts the recorder (big red button, timer, level, bytes received); Stop saves at once (`createVoiceNote`, `created_at` = recording start), then « Enregistrée · 0:42 » + replay and optional details (`updateVoiceNoteDetails`); upload failure = red « Pas enregistrée » + Retry (audio kept in memory while open); screen lock / background on phones = stop + save; auto-stop before the 4.5 MB Server Action cap (Opus asked at 32 kbit/s); mic refused → where to allow it ([`lib/voice/mic-permission.ts`](lib/voice/mic-permission.ts)) or « Écrire une note » (typed note, local draft). No kind / project chips any more (stored `kind` / `bucket` kept; new notes get memo · general). Work link optional (notes can be general). **Relier…** on the Journal entry ([`VoiceNoteLinkPanel.tsx`](components/atelier/journal/VoiceNoteLinkPanel.tsx), ex Notes triage): link to a work (#number) / idea / Pipeline project / constat on the work, or an opt-in dated reminder (`routeVoiceNote`: owner or admin); linked notes listed on concept cards, work drawer, Pipeline project drawer ([`LinkedVoiceNotes.tsx`](components/atelier/LinkedVoiceNotes.tsx)). Next-action follow-up → `suivi_reminder` (no `process_id`) → Hub inbox reminder cards + Pipeline reminders panel (✕ dismiss); not `studio_task`, which stays for material issue reports in Production. Playwright: [`tests/voice-notes.spec.ts`](tests/voice-notes.spec.ts).
- **WorkForm** — create-only at `/atelier/works/new`.
- **ImageLoupe** — [`ImageLoupe.tsx`](components/atelier/ImageLoupe.tsx): Inventory list + grid thumbnails; hover 350 ms (computer) → full image on the free side of the screen, contained; long press 450 ms (touch) → full screen, tap closes (the closing tap does not open the work).
- **WorkRef** — [`WorkRef.tsx`](components/atelier/WorkRef.tsx): `#1234` link with a 16 px thumbnail and the title (R4 2026-11-17); hover 300 ms / hold 450 ms = the picture large with its caption (`LoupeView` from `ImageLoupe`, the small card is gone). Previews: `fetchWorkPreviews` (one batched call per render burst, [`lib/work-preview-cache.ts`](lib/work-preview-cache.ts)). Used in the journal list, entry text mentions, Kaizen, session capture, contact works, work-card links and sessions, Overview Fil / « Pour vous », Broadcast.
- **WorkChip** — [`WorkChip.tsx`](components/atelier/WorkChip.tsx) (R4 preview rule « a work number never travels alone »): `row` (40 px thumbnail, 44 px tall) or `chip` (24 px) — thumbnail + `#id` + title, « Sans titre · year · technique » when untitled; hold / hover = the loupe with its caption. Journal day (✦ rows, works, Kaizen, changed attributes), phone « Aujourd'hui » (works, ✦ rows, folds), voice-note « Relier », Fiscal cost lines, Chronologie panel.
- **Work drawer → Links to other works** — [`WorkLinksSection.tsx`](components/atelier/work-drawer/WorkLinksSection.tsx) + `app/atelier/works/work-link-actions.ts` (`tblrelations`, types in `lib/work-links.ts`); shown with all fields (not in phone field mode).
- **See again** — [`SeeAgainCard.tsx`](components/atelier/SeeAgainCard.tsx) + [`see-again/actions.ts`](app/atelier/see-again/actions.ts): top of the Journal today page (under the quick row) and Overview right column. Three seeded picks a day (seed = Paris date): an entry from this week of an earlier year (else one 30+ days old), a work with no journal link and no hand-made relation, a close pair by embedding (`match_nodes`, service role) with no relation. Link = a picker: type (`lib/work-links.ts`) + ⇄ direction, saved as a `tblrelations` row `from → to` (via `insertConstellationRelation`); Not related / Don't show again = `see_again_dismissed` (own rows); Write about it = journal form with `#id` (event on the journal page, `?write=` from Overview). No AI text.
- **SystemTab** — [`SystemTab.tsx`](components/atelier/SystemTab.tsx) (no route since `/atelier/system` redirects to Kaizen → Système — [`system-log.md`](docs/reference/system-log.md)): manual **`system_log`** ledger (`event_type` null), optional **`attachments`** (R2 `ledger/*` via [`ledger-attachment-actions.ts`](app/atelier/(portal)/system/ledger-attachment-actions.ts)). Its Kaizen-embedded « Regenerate Studio Bible » tool was removed with the Aide (batch 6, 2026-11-18).
- **Broadcast** — [`Broadcast.tsx`](app/atelier/(portal)/broadcast/_components/Broadcast.tsx) (`/atelier/broadcast`): admin-only diffusion queue (server-gated); sidebar: Public group (admin only). Playwright: [`tests/broadcast-tab.spec.ts`](tests/broadcast-tab.spec.ts).
- **Audit** — [`Audit.tsx`](app/atelier/(portal)/audit/_components/Audit.tsx) (`/atelier/audit`): admin ledger + pending review + version tooling entrypoints; sub-tab **Règles** (2026-11-17, [`WorkRulesPanel`](components/atelier/WorkRulesPanel.tsx)): runs the work rule checks of `docs/reference/work-rules.md` §2 on demand, read only. Playwright: [`tests/audit-tab.spec.ts`](tests/audit-tab.spec.ts).
- **Constellation** — [`Constellation.tsx`](app/atelier/(portal)/constellation/_components/Constellation.tsx) → [`ConstellationCanvas.tsx`](components/atelier/ConstellationCanvas.tsx) (`/atelier/constellation`): visual graph curation; cloud maps + `?map=` deep link; server actions [`app/atelier/constellation/actions.ts`](app/atelier/(portal)/constellation/actions.ts). Playwright: [`tests/constellation-cloud-maps.spec.ts`](tests/constellation-cloud-maps.spec.ts).

---

## 4. HTTP route handlers (`app/api/**`, `app/**/route.ts`)

| Route | Auth | Purpose |
|-------|------|---------|
| `POST` | Bearer `CRON_SECRET` | [`app/api/cron/return-window/route.ts`](app/api/cron/return-window/route.ts) — counts delivered sale orders (`work_order`) whose 14-day return period ended (cooling-off; sold works stay « Vendu ») |
| `GET` (Vercel cron, monthly — `vercel.json`) / `POST` | Bearer `CRON_SECRET` | [`app/api/cron/retention/route.ts`](app/api/cron/retention/route.ts) — legal retention (A.2 n° 3): calls `retention_page_view_inquiry()` ([`supabase/sql/retention_page_view_inquiry.sql`](supabase/sql/retention_page_view_inquiry.sql), service role only): page views > 25 months, enquiries > 3 years with no follow-up (contact email, order, kit sent to a contact or still live); a route because a scheduler calls it |
| `GET` | Supabase session cookie (2026-11-13; was open) | [`app/api/geocode/route.ts`](app/api/geocode/route.ts) — geocoding helper for the Atelier map |
| `GET` | Supabase session cookie | [`app/api/field-weather/route.ts`](app/api/field-weather/route.ts) — Open-Meteo current conditions proxy for field sessions (`latitude` / `longitude` query) |
| `GET` | `is_admin()` session | [`app/api/export/csv/route.ts`](app/api/export/csv/route.ts) — Slice 7 graph CSV export (`?view=entity` \| `edge_fact`; UTF-8 BOM) |
| `GET` … | Bearer `INVENTORY_BROADCAST_SECRET` | [`feed`](app/api/inventory/broadcast/feed/route.ts), [`queue`](app/api/inventory/broadcast/queue/route.ts), [`confirm`](app/api/inventory/broadcast/confirm/route.ts), [`event`](app/api/inventory/broadcast/event/route.ts) — Make/n8n broadcast chain; shared in-process rate limit [`lib/inventory-broadcast-rate-limit.ts`](lib/inventory-broadcast-rate-limit.ts) → HTTP 429 |
| `POST` | Supabase session cookie, ≤30 / min per user | [`app/api/system/log-error/route.ts`](app/api/system/log-error/route.ts) — client runtime errors → `system_log` (`RUNTIME_ERROR`), from [`lib/error-reporter/client.ts`](lib/error-reporter/client.ts) |
| `POST` | Team session | [`app/api/export/work-images/route.ts`](app/api/export/work-images/route.ts) — ZIP of the selected works' images, ≤100 works per batch (Inventory « Images ZIP », Curation dock) |
| `GET` | Team session, order documents only | [`app/api/export/order-paper/route.ts`](app/api/export/order-paper/route.ts) — an order paper's file from the Vault, for « Partager » |
| `GET` | Team session; admin guide `is_admin()` | [`app/atelier/(portal)/aide/guide.pdf/route.ts`](app/atelier/(portal)/aide/guide.pdf/route.ts) — `/atelier/aide/guide.pdf?g=team\|admin&lang=fr\|en`: the Aide as a PDF, built on demand ([`lib/aide/pdf.ts`](lib/aide/pdf.ts), fonts + OFL licences in [`lib/aide/pdf/fonts/`](lib/aide/pdf/fonts/)); a route because the answer is a file |
| `GET` | Supabase session cookie (RLS of each table) | [`app/api/journal/stream/route.ts`](app/api/journal/stream/route.ts) — the Journal stream's next page of days (`?before=&days=`) and the « Mois » / « Années » lines (`?grain=day\|month\|year`), a work's mentions for the desk rail (`?work=`) and one exact day again after an action (`?day=`), from [`lib/journal/stream.ts`](lib/journal/stream.ts); a route because reads must not queue behind saves (PRINCIPLES 6) |
| `GET` | Supabase session cookie (RLS of each table) | [`app/api/ideas/route.ts`](app/api/ideas/route.ts) — Idées: the list by last moment (`?stage=&offset=`, counts from `idea_list`), a Laboratoire field's book (`?book=`: its ideas in order with recipes and grids, `readLabBook`; 401 / 404 / 400 like `?id=`) and one idea's desk (`?id=`: its moments through the Journal's day read, history, documents, works, branches, linked ideas), from [`lib/ideas/read.ts`](lib/ideas/read.ts); a route because reads must not queue behind saves (PRINCIPLES 6) |
| `GET` | Supabase session cookie (team; RLS of each table) | [`app/api/library/route.ts`](app/api/library/route.ts) — Bibliothèque: one status column (`?status=&q=&kind=&offset=`, pages of 30), counts per status (`?counts=1`, asked of the database) and one book's page (`?id=`: the book, its moments through the Journal's day read, idea, works, same author), from [`lib/library/read.ts`](lib/library/read.ts); a route because reads must not queue behind saves (PRINCIPLES 6) |
| `GET` | Supabase session cookie (401), team `is_team()` (403); each bundled read keeps its own guard and RLS; `no-store`, network-only in the service worker | [`app/api/open/[screen]/route.ts`](app/api/open/[screen]/route.ts) — one read per screen open (T-188): `journal` the Journal day screen's list, days and roles (`loadJournalBootstrap`), `teamvoice` /hub's team voice card (`getTeamVoiceCard`, T-212), `workpreviews?ids=` the work chips' previews, at most 500 numbers (`fetchWorkPreviews`, T-212), `hubwork?id=&lookups=` the phone /hub work card (`loadHubWorkCard`, T-212; the action stays as fallback), `work?id=&cost=&returnHint=` the work card's sections (`loadWorkDrawerOpen`), `row?id=` one work's list row to open its card from a link (`fetchOeuvreById`), `shell?since=&overview=` the Atelier frame's reads (`loadAtelierShellOpen`), `overview` the Overview's (`loadOverviewOpen`, every section since T-188 slice 3; `is_admin()` picks the team member's or the admin's set), `contact?id=` the person page's sections and a count per section (`loadContactCardOpen`, [`lib/atelier/contact-open-read.ts`](lib/atelier/contact-open-read.ts); a private card answers 404 to a non-admin), `contacts` the contacts list's sphere chips and, per card, e-mail / phone / cities / search text / work counts (`loadContactListOpen` → `readContactListIndex`; private cards left out for a non-admin); taken by [`lib/atelier/open-reads.ts`](lib/atelier/open-reads.ts); a route because reads must not queue behind saves and behind each other (PRINCIPLES 6: the work card waited ~13 s in the Server Action line, [SlowScreens.scope.md](docs/design/2026-12-02/SlowScreens.scope.md)) |
| `GET` | OAuth state | [`app/api/calendar/google/callback/route.ts`](app/api/calendar/google/callback/route.ts), [`microsoft/callback`](app/api/calendar/microsoft/callback/route.ts) |

Domain mutations remain in **`app/**/actions.ts`** server actions; these routes are integration/OAuth/read surfaces (see CLAUDE.md exception list).

---

## 5. Exhibitions ↔ pipeline (data model)

- **Table:** `suivi_process` — one row per “process” (types include `vente`, `exposition`, `residence`, `expedition`, `consignment`, …).
- **Exhibition project:** rows with `type = 'exposition'` and schedule (`date_debut` / `date_fin`); listed in **Exhibitions** tab. Granular work uses **`suivi_etape`** rows keyed by `process_id`.
- **Link from commercial pipeline:** column **`exhibition_process_id`** on a pipeline `suivi_process` row points to the **`exposition`** row. Created from **Pipeline** process modal: insert `exposition` process, then `UPDATE` current process `exhibition_process_id = <new id>`. Drawer button **Open exhibition project** → `/atelier/exhibitions?exhibition=<id>`.
- **Product meaning:** the exposition process is a **first-class sub-process** (own steps, calendar, floor plan), not a single checklist étape on the parent deal row. The **originating pipeline process** remains the commercial track that **references** the exhibition umbrella.
- **Delete exhibition:** the events tab (« Infos & notes » → delete, `deleteExhibitionProcess`) clears `exhibition_process_id` on any referencing processes, then deletes the `exposition` row.

---

## 6. Mermaid — product topology

```mermaid
flowchart TB
  subgraph public ["Public"]
    landing["/"]
    works["/works"]
    practice["/practice"]
    about["/about"]
    enquiry["/enquiry"]
    card["/card"]
    plink["/c/token"]
    robots["/robots.txt"]
    smap["/sitemap.xml"]
  end

  subgraph auth ["Auth"]
    login["/login"]
    oauthcb["/auth/callback"]
  end

  subgraph team ["Team authenticated"]
    hub["/hub"]
    atelier["/atelier"]
    worksNew["/atelier/works/new"]
    scan["/atelier/scan"]
    shareRecv["/atelier/share-receive"]
    shareTri["/atelier/share-triage"]
    maps["/maps"]
    hub -.->|"field row"| shareTri
  end

  subgraph portals ["Partner portals"]
    coll["/collection/id"]
    gal["/galerie/id"]
  end

  subgraph integrations ["Integrations"]
    geo["api/geocode"]
    br["api/inventory/broadcast/*"]
    calg["api/calendar/google/callback"]
    calm["api/calendar/microsoft/callback"]
  end

  landing --> login
  works --> login
  hub --> atelier
  atelier --> worksNew
  atelier --> scan
  atelier --> shareTri
  shareRecv --> shareTri
  maps --> atelier
  login --> oauthcb
  oauthcb --> hub
  oauthcb --> atelier
```

---

## 7. Mermaid — exhibition vs pipeline row

```mermaid
flowchart LR
  deal["suivi_process deal row"]
  expo["suivi_process type exposition"]
  steps["suivi_etape rows"]

  deal -->|"exhibition_process_id FK"| expo
  expo --> steps
```

---

## 8. Admin vs editor (short)

- **Admin:** `is_admin()` RPC — hard delete, image delete, Audit review, Broadcast, some destructive studio tasks.
- **Editor:** `is_team()` without admin — soft delete works; existing-work edits may enqueue `pending_changes`.

---

## 9. R2 / assets

- **Public images:** `NEXT_PUBLIC_R2_PUBLIC_URL` + keys from `lib/data.ts` helpers.
- **Private vault:** EU S3 endpoint `https://<account_id>.eu.r2.cloudflarestorage.com` only.
- **System ledger screenshots:** object keys prefix **`ledger/`** on the main paintings bucket; **`system_log.attachments`** stores `{ key }[]`. Lifecycle (Cloudflare console): delete **`ledger/`** objects after **30 days** — see `CLAUDE.md` Phase D; UI tolerates expired keys (`onError` on thumbnails).

---

## 10. Changelog discipline

When adding a **page**, **tab id**, **API route**, or **Atelier bootstrap `app/atelier/*-actions.ts` module** surfaced to operators, update this file (and the in-app Aide, `lib/aide/`, if the team does it by hand).

Older "Recent doc sync" notes (2026-05 → 2026-10): [`docs/archive/SITE_MAP_DOC_SYNC_2026.md`](docs/archive/SITE_MAP_DOC_SYNC_2026.md).
