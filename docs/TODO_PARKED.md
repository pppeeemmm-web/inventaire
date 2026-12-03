# PEM Hub — TODO, parked

> **Rating (read first).** Two dials follow each stamp: `[T-nnn] S·P`.
> - **S = size**, the architect's side: **S1** foundation — a pillar (the graph, doors / reads / access rules, triggers, the logic of a flow, the inputs map, the method, the data model), so it changes many screens · **S2** a feature or a whole screen · **S3** a fix or a small piece.
> - **P = pull**, Pem's side: **P3** daily friction or it blocks Pem · **P2** felt, livable · **P1** later / nice to have.
> - ✋ = Pem to rate the pull: he sets P, the ✋ goes. `?` = the lead has not checked the dial.
> - Order: inside a group P3 first, then S1 first. **Small fixes move no pillar** (Pem 03/12): an S3 fix goes in now only if it adds no table, door, trigger, read rule or link type and works through the doors that exist — the system stays sound and the big designs drop in later without redoing it. A fix that would move a pillar is no longer small: it waits for its S1 design (unless it loses data, leaks, or breaks a screen). S1 designs run one at a time, scope sheet first.
> - Building for other artists is in the back of the mind (T-184, T-088): modular pieces, the artist's own facts in data, not in code.

_Work that waits: parked ideas and what Pem has not given a GO to (§5), and checks that need an event to happen first, no build (§6). Same lines, stamps and dials as [`TODO.md`](./TODO.md) — nothing here is being worked on; a line moves back to TODO when Pem gives it a GO. Closed → [`DONE.md`](./DONE.md). Dropped → [`TODO_REFUSED.md`](./TODO_REFUSED.md)._

## 5. Parked — no GO
- [ ] [T-197] S2·P1 Public site, selling prints or open editions without a shop feel (Pem 02/12): no cart; « ask about this print » and Pem replies with a payment link, or a quiet separate « Éditions » page with a one-step checkout, away from the works. With T-086.
- [ ] [T-194] S2·P1 Public site, a « day of light » view (Pem 02/12, comment on the R8 report): the work as hung, window light sliding across the wall like a 3 fps 8 mm loop — colour temperature from dawn through noon and dusk to dark; made from a real time-lapse of the wall, not a filter on the picture (colours stay true). With T-086.
- [ ] [T-198] S3·P1 **Promised to Pem 02/12 — do first when the public-site work resumes:** (1) look at his works page and its scroll as he built it (« every work unique at that moment in space and time »), with a recording, before any look decision (T-086); (2) weigh one of his own light loops as GIF vs WebM/AV1 vs animated AVIF and show both weights (T-194).

- [ ] [T-184] S1·P1 The app as a product for other artists, in slices by need (Pem 02/12: « the node system, a basic inventory, much more… ramp up the price »): survey first — what artist / gallery inventory tools charge and for what (with sources); the big change is not the slices but giving each artist their own data (today the database is Pem's alone); the graph stays in every slice → research prompt [Day 1](./design/surveys/DeepResearch.prompts.md).
- [ ] [T-182] S2·P1 « Near me this week » from Pem's own network: the PC looks up what the galleries / curators / people on his cards are showing and proposes it on the map, like the first look at a card (T-175); survey first (Arthur's « Near Me », what listing a show there brings an artist) — Pem may run a deep research elsewhere; the map already shows works at their custodian's address, not exhibitions.
- [ ] [T-185] S2·P1 A catalogue raisonné made while the artist is alive (Pem 02/12): what it must hold, authentication, experts and their letters, disputes and court cases, the people around it (dealers, auction houses, institutions, archives), the firms that make them — research first → prompt [Day 2](./design/surveys/DeepResearch.prompts.md); could also be a slice of the product (T-184).

- [ ] [T-170] S2·P1 Ideas and themes in the space of the flow: scale, a z-axis (Pem, during the idea ↔ theme build) → [scope sheet](./design/inputs/IdeaThemeLink.scope.md).
- [ ] [T-167] S3·P1 « Not for sale » (NFS) stamp on a work — like archive, almost a veto (Pem, from Kaizen #31 on #2166) → [KaizenAppOnly](./design/inputs/KaizenAppOnly.md).

- [ ] [T-125] S1·P1 A card's role becomes its spheres (Kaizen #71, Pem: « this gallery is also the workshop of an artist, so it's a mixed status »; People.md step 4): `Contact.Role` is one value, read by the contacts list / filter / sort / phone list, the person page, the reports pivot, the supplier tests (`isStockSupplierRole`, supply orders, supplier export), the public `/galerie` gate (`Role === 'gallery'`), save-contact and the team types; a scope sheet, SQL on the copy, a mapping of the 15 role values; the line above then asks « organisation? » of the spheres, not of the role.
- [T-118] S2·P1 Products beyond editions (prints of other kinds, licences, merchandise): the 18/11 design note is in `archive/design/2026-11-18/Products_Engine.notes.md`; editions are built.
- [T-119] S2·P1 A list for the insurer: the policy as a Vault paper, a value per work (price or last order line), one saved report « Liste pour l'assureur » per place (value, photo, last condition, total). To ask the insurer first: are works at the studio covered, at what value, what list they want.
- [T-120] S2·P1 Materials for conservation by voice: a voice note on a work tagged « Matériaux », its transcript in a « Matériaux » block on the work card; later the local AI proposes a short list (support, preparation, paints, medium, varnish).
- [ ] [T-124] S2·P1 A card whose role is Institution leads with its institution name everywhere (lists, pickers, PDFs: `contactListLabel` / `contactProseLabel`), the person in charge shown as « Responsable » (`PersonneResponsable`); needs a scope sheet.
- [ ] [T-127] S2·P1 Invoice reader (Pem 30/11, after the Bibliothèque): batch-scanned invoices read on the PC — « if I feed an invoice and the supplier is not known, … extract the supplier, extract the addresses, all the details, create a contact card, submit it to me, link up wherever the expense needs to show up, and even connect it to the supplies that have been bought »; reuses the scan reader, Bureau IA card proposals, supply orders and « Créer la dépense »; designed → [InvoiceReader](./design/invoice-reader/InvoiceReader.md) (Pem 01/12: micro-BNC at first, keep the payment method, always offer « Créer la fiche », PDFs by email; build S1 with the batch « Lot de factures » before the test week, not tonight).
- [ ] [T-128] S2·P1 A list of masters to draw from (Pem: « if there's a lib somewhere »): artists as person cards with the sphere « Artiste », looked up from Wikidata or the Getty Union List of Artist Names through the `@name` lookup, so a note like « Liquid » (Goya's bullfight on board) links its master.
- [ ] [T-130] S2·P1 Working together (Trello, Teams, Zoom, kanban as the anchor): the survey is written — Pem answers its four questions, then pick what to design → [Survey_Collaboration](./design/surveys/Survey_Collaboration.md).
- [ ] [T-131] S2·P1 Voice memos as batch instructions for the AI advisors (cloud or local): a memo marked « Instruction » is queued for them → design first (which advisors, what they may do alone, what waits for Pem's OK) → [RecorderPause](./archive/design/2026-11-27/RecorderPause.md).
- [ ] [T-121] S3·P1 Accounts a contact's site only cites (Bureau IA « Comptes cités sur ces pages, pas à cette fiche », e.g. Therapeia's 8 resident artists) as potential leads: one tap makes a lead card (who, the site it came from), Pem decides each — kept apart from the contact they were found on.
- [ ] [T-122] S3·P1 A contact's own new account found by a site re-read never reaches the card: `cardChanges` (lib/ai-card-suggestion.ts) leaves socials out, so Bureau IA shows « Rien de nouveau » and no « Ouvrir et vérifier » for it.
- [ ] [T-123] S3·P1 A card that mixes a person and an institution (Astrid / Therapeia) splits into two cards joined by the existing Relations link: one tap from the card, Pem picks which fields go where.
- [ ] [T-126] S3·P1 An institution card shows Naissance / Décès with a cut-off placeholder (« années 1990, 1999, 03/1 »): hide them when the card has no first or last name.
- [ ] [T-129] S3·P1 A scan while writing a Journal note links the place / work → [QrLabels §12](./archive/design/2026-11-28/QrLabels.md).
Separate systems (another time, maybe another tool)
- [T-134] S1·P1 ✋ The system as a product for other artists.
- [T-132] S2·P1 Budgets, forecasts, accountancy — VAT per sale from the transaction → [notes](./archive/TODO_NOTES.md#vat)
- [T-133] S2·P1 Photothèque (~4 000 photos): a library → [notes](./archive/TODO_NOTES.md#phototheque)
- [T-135] S2·P1 11e. Docket scan by OCR (iPhone scans → PC batch proposes each expense / supply purchase, scan in Vault « Factures ») → [notes](./archive/TODO_NOTES.md#docket-scan)

Ideas
- [T-136] S2·P1 Progress dashboard: aims → done / open / estimate / target (the « where we stopped » note is its first version).
- [T-137] S2·P1 Storage risk watch: temperature, damp, leak per place; a reminder to check the works stored there; a warning on a move into it → [notes H2](./design/catalogue-gaps/CatalogueGaps.notes.md#h2-risk-watch-on-works-places-and-moves-idea--not-now)
- [T-139] S2·P1 Mailing / newsletter from the app (a deferred feature: needs a GO).
- [T-140] S2·P1 Writings as an output.
- [T-141] S2·P1 Journal entries as Constellation nodes — big → [notes](./archive/TODO_NOTES.md#journal-phase-2)
- [T-143] S2·P1 AI reading of inspiration pictures (style, technique, guessed author kept apart from the typed one) through a closed word list and a format check before anything is saved — waits on the local AI working reliably.
- [T-138] S3·P1 Carrier tracking updates pushed by API.
- [T-142] S3·P1 A « no year » filter in Inventory to date works in batch (641 works have no year) — only if wanted.
- [T-144] S3·P1 Palette likeness: works ordered by closeness to one picked colour, and works whose whole palette resembles a given work's (reads `tblImage.palette`, no new data).

On hold
- [T-147] S2·P1 F7 daily digest email · F6 feature switches · F8 background job outbox — [archive/STATUS.md](./archive/STATUS.md)
- [T-148] S2·P1 Other background jobs / queues (the AI agent has its GO) · broader field OCR · transactional email (explicit no-GO in `CLAUDE.md`).
- [T-145] S3·P1 Procession layout « not working »: reopen only with repro steps.
- [T-146] S3·P1 Place « from / to » dates (`supabase/sql/place_validity_dates.sql`, not applied).

## 6. To check once, when it happens (no build)

- [ ] [T-150] S3·P2 Kaizen #41 on your iPhone: paste or drop a screenshot into an idea's « Écrire dans cette idée » — it should land on today's page, linked to the idea (built and checked by reading the code only: a real paste would have saved a real photo).
- [ ] [T-149] S3·P1 The archived TODO notes (`archive/TODO_NOTES.md`) with no line of their own here — security (switch the content policy from report-only), semantic search (`QDRANT_*` still on Vercel), custody follow-ups, money pipeline, production span, staged session photos, session write paths, supplies, inputs, previews: each checked against the code once, then a line here or a line in DONE.

- [ ] [T-151] S3·P2 Search after the old « Commentaires » field: run `npm run embed:worker` on the PC once (search now reads note lines).
- [ ] [T-152] S3·P2 Speed on the live site as admin: Inventory full catalogue (baseline 22–27 s), 3 work cards + Overview (5.5–10 s), Audit / Logistics first open, a day on the phone.
- [ ] [T-158] S3·P2 A business card captured on the phone end to end: Bureau IA badge → « Lancer sur ce PC » → « Cartes lues » → Save.
- [ ] [T-153] S3·P1 « Partager » an order paper on the iPhone (share sheet).
- [ ] [T-154] S3·P1 Constellation: the arrow on the first real « painted on / derived from / answers » link, and undoing a real link delete.
- [ ] [T-155] S3·P1 Slideshow: full screen + swipe on an iPhone.
- [ ] [T-156] S3·P1 Physical printing: one real labels sheet (L7163 image + QR, L7651 QR) with a QR scanned, and a 300 dpi print.
- [ ] [T-157] S3·P1 Live site: an old service worker (`sw.js`) never blocks pages.
- [ ] [T-159] S3·P1 Team inputs with a team member's account, during the mock-up session: their note waits (« En attente de Pem »), « N à décider » shows on the Journal header, the Fil and the Overview; Accepter / Plus tard / Refuser each do what they say.
