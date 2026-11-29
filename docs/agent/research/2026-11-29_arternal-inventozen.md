# Two art-software vendors: ARTERNAL and InventoZen

Research note from 2026-11-29. This was read-only desk research for Pem. Nothing was sent, no account or demo was requested, and no form was filled.
It feeds the Kaizen watch (the ⚑ review). **It decides nothing.** Every "for the Hub" line below is a proposal, not a GO.

Trigger: Pem had both sites open in Chrome and asked for a review.

## How to read the evidence
- **[R]** means the page was read in full by a fetch on 2026-11-29.
- Pages read for ARTERNAL: arternal.com/, /pricing, /reggie, /work-as-a-service (whitepaper), /smart-mail, /online-viewing-rooms and /privacy-policy. Not read: the CRM, Inventory and Sub-processors pages.
- Pages read for InventoZen: inventozen.com/, /inventozen-solutions/, /faq-en/, /inventozen-artists-testimonials/, /press/ and /essential-article-catalogue-raisonne/. Not read: the five module pages, tutorials, partners, privacy policy and legal notice.
- Every figure below is the vendor's own claim. Neither vendor gives a source or an audit.

---

## 1. ARTERNAL: an AI-agent CRM built for galleries that sell

**What it is.** ARTERNAL is a gallery CRM with inventory, Smart Mail (mass "personal" offer emails), online viewing rooms, invoicing and payments, reporting, websites and an iOS app [R]. It targets galleries, auction houses and advisories. **Artists are not customers:** they appear only as "Artist Accounts" at $75 per artist per month, bought and controlled by the gallery [R].

**AI.** "Reggie" is a set of AI agents that act as a registrar: intake (condition report, cataloguing, provenance), shipping quotes and paperwork, customs documents, and consignment agreements and expiries. The site says anything that needs judgement goes back to staff [R]. The whitepaper names further agents: Sal (offers "anchored to what each collector has actually viewed"), Miya (marketing), Dana (analytics) and Finn (finance). Only Reggie is described as live [R]. An MCP connector lets Claude or ChatGPT work on gallery data, on Enterprise or as an add-on [R].

**Collector surveillance is the core of the sell.** The site promises:
- email opens tracked in real time;
- clicks mapped to individual works;
- viewing-room dwell time "per artwork, to the second";
- trackable links sent over WhatsApp, iMessage and WeChat;
- collectors "auto-scored, ranked" [R].

**Pricing** (12-month term) [R]:

| Tier | Per user per month | Smart Mail sends | Inventory limit |
|---|---|---|---|
| Essential | $95 | 300 / month | 500 works |
| Principal | $195 | 1,000 / month | 1,500 works |
| Expert | $325 | unlimited | unlimited |
| Enterprise | custom | unlimited | unlimited |

Websites cost an extra $199 per month. Card payments cost 1.9% + €0.25 in the EU and 3.4% + $0.30 in North America. The Reggie page and the pricing page disagree on how Reggie is priced.

**Discretion claim versus the policy.** Marketing says "never shared. Built for galleries that value discretion" [R]. The privacy policy, effective June 2022, names FullStory, Google Analytics, FullContact enrichment and data brokers, and allows transfer of data if the company is sold [R]. That is a direct contradiction. The site makes no data-export or data-ownership promise.

**The whitepaper's argument** (Sean Green, CEO, 11 Jun 2026) [R]: gallery software failed because it turned dealers into data-entry clerks. Agents should *do* the work, and pricing should follow labour, not seats. Its figures: dealers spend "around 15%" of their time selling; a registrar costs "$65,000 to $130,000 a year"; gallery costs rose "an estimated 5%" in 2025 (Art Basel & UBS).

## 2. InventoZen: a French catalogue-raisonné archive for artists and estates

**What it is.** A Paris-based web archive (66 rue des Archives) for an artist's studio inventory and catalogue raisonné. Its tagline is "European leader in catalogues raisonnés" [R]. The primary users are living artists, families and estates. Galleries, collectors and scholars are reached through the public catalogue [R].

**Features as claimed** [R]:
- "over 2,000 customizable fields" and museum documentation standards for works, archives, provenance and exhibitions;
- image recognition that checks whether a work is already registered;
- a public website and e-shop connected to the inventory;
- printable PDF catalogues;
- an online catalogue that can be free or paid (daily, monthly or annual access);
- multilingual output;
- paid services for photography, digitisation, data entry and migration.

**AI** is limited to the duplicate-image check. One artist's testimonial *hopes* for future AI image-misuse monitoring; that is not a listed feature [R].

**Price: not published.** Sales go through demo and appointment requests [R]. The ADAGP cataloguing grant is promoted as a way to fund the work [R].

**Maturity.** French press coverage runs from 2024 to 2025 (Le Figaro, Gazette Drouot, Quotidien de l'Art, Beaux Arts) [R]. The press page names the founder as Stanislas de Nervo. Client counts disagree across the site: "over 120", "more than 120 foundations and estates" and "more than 200 artists" [R]. The site states European or US hosting and a "strictly private database". The privacy policy was not read, so data ownership and exit terms are unknown.

---

## 3. What this means for the Hub and for Pem

1. **The Hub already does more than InventoZen's core job.** It holds about 1,180 works, follows museum standards, has a certificate-verify QR page (`/verify/[certId]`), collector share kits (`/c/[token]`) and FR/EN pages. InventoZen's real advantages are its *institutional credibility* ("catalogue raisonné" as a recognised genre, press coverage, ADAGP grants) and its *public catalogue format*. **Proposal:** treat "catalogue raisonné" as a publication standard the Hub can meet: stable work numbers, provenance and exhibition history, a citable public page. The vendor is not needed for that. **Question for Pem:** is a published catalogue raisonné (now, or for the estate later) a goal?
2. **ADAGP cataloguing grant.** It is worth checking whether Pem is eligible. It could fund photography or digitisation of the works on paper (about 70% of the catalogue) whatever tool he uses. This is research only; any application needs his written authorisation.
3. **ARTERNAL shows what galleries will run on Pem's work** once he is represented: tracking down to the second, ranked collectors and AI-drafted offers. For an artist this matters in contract talks. **Proposal:** add these to the gallery-terms checklist (see `2026-11-29_pricing-and-discretion.md` §3):
   - who owns the collector data about *his* works;
   - whether he gets the sales and enquiry data;
   - whether his images can be used to train models or be sent to third parties.
4. **Discretion as a design principle.** ARTERNAL's "discretion" marketing is contradicted by its own privacy policy. The Hub's rule that nothing reaches outside without Pem's authorisation is the opposite stance and a real difference. **Proposal:** never add per-viewer dwell tracking or collector scoring to `/c/[token]` or `/collection/[id]`. At most, record that a kit was opened, and say so to the recipient.
5. **The labour-not-licence idea fits the Hub.** The useful idea in the whitepaper is agents that do registrar work (condition reports, cataloguing from a photo, consignment expiry reminders) instead of asking for data entry. The Hub's capture and journal already lean this way. **Proposal for a later Kaizen review:** an "intake from photo" assistant that pre-fills technique, dimensions and support for Pem to confirm. It needs no third party.
6. **Neither product is a fit to buy.** ARTERNAL is for galleries, and an individual would pay a gallery seat price from $95 per month. InventoZen duplicates the Hub, its price is unknown, and its exit terms are unknown.

## Questions for Pem the research could not answer
- Is a catalogue raisonné, now or for the estate, part of the plan?
- Has a gallery you talk to mentioned using ARTERNAL or a similar CRM?
- ~~Should I read InventoZen's legal pages and the ADAGP grant?~~ Done, see Addendum 1.

---

## Addendum 1 (2026-11-29, later): InventoZen's legal pages and the ADAGP cataloguing grant

### InventoZen's legal pages [R]
Pages read: the EN privacy policy ("Version posted on 12/02/2023"), the legal notice (undated), the cookie policy ("last updated on 26 June 2025") and the FR mentions légales. The FR privacy policy was not read.

**Who they are.** INVENTOZEN is a SAS with a capital of **€1,000**. Its address is 2 bis rue de Gribeauval, 75007 Paris, and its RCS Paris number is 981 189 608. That number puts the company's registration around 2023 [?]. The publishing director is Diane de Polignac, and the site is hosted by OVHcloud in Roubaix, in the EU.

**No terms of service exist.** The footer links only to the legal notice, the privacy policy and the cookie policy. I found no CGU or CGV. As a result, nothing on the site says:
- who owns the artist's data, images and catalogue content;
- what licence InventoZen has over uploaded content;
- whether images are used for AI or training;
- how data is exported or deleted when an account ends;
- where liability stops.

Any contract would have to be read before anyone signs.

**The privacy policy is weak.** It covers the public website only, not the archive software. Several passages are copied from a template that names "Galerie Diane de Polignac" as the data controller. Consent is not listed as a legal basis, yet Google Analytics depends on it. No DPO is named. The cookie policy lists Google AdSense and YouTube cookies that the privacy policy does not mention, and it gives the email address as "contact@ex.cominventozen.com", which is a typo. Retention periods: 3 years for prospect data, 5 years after the end of a commercial relationship, and 13 months for cookies.

**What this means.** The 2024–2025 press coverage contrasts with a very small legal footprint (€1,000 capital, no terms, a template privacy text). A catalogue raisonné is meant to outlive its author. Placing one with a supplier that has no written exit or ownership terms is the opposite of the Hub's "the data stays Pem's" principle. **The conclusion in §3 point 6 stands, now with evidence.**

### The ADAGP "Dotation Catalogage des œuvres" [R]
Source: https://www.adagp.fr/fr/soutien-la-creation-artistique/aides-directes-aux-artistes/bourses/dotation-catalogage-des-oeuvres (undated, read on 2026-11-29). It is part of ADAGP's Fonds de soutien. ADAGP has no grant called "aide au catalogue raisonné".

**Purpose.** "permettre l'archivage des fonds d'œuvres et d'archives du travail d'un artiste-auteur … au moyen d'un outil numérique". The page calls it the occasion to begin work toward a catalogue raisonné.

**Amount.** **€6,000**, with no co-funding required. The budget must balance, and 100% must be spent within 12 months. One award per artist per year.

**Who can apply.** A living artist or an ayant droit who **has been an ADAGP member for at least 1 year**. Membership costs **€15.24 once** (one social share) and there is no annual fee. Joining needs an ID and a RIB.

**What it pays for:**
- materials, up to €2,000 (computers, phones, furniture and dehumidifiers excluded);
- **digitisation and photography of works, up to €2,000**;
- software purchase or subscription, with installation and set-up;
- marking the works and an atelier stamp;
- assistants or documentalists;
- **the artist's own remuneration**.

**What it does not pay for:** printed or self-published catalogues (including a catalogue raisonné), a website, storage renovation, or any single purchase over €2,000.

**Application.** In French, through the ADAGP members' extranet. The file needs:
- a CV of no more than 2 pages;
- a project text of no more than 2 pages;
- a portfolio of 10 or more images, no more than 20 pages;
- a balanced budget;
- the signed funding request.

Preference goes to projects that use a digital collection-management tool. A commission decides "souverainement": decisions give no reasons and cannot be appealed.

**Calendar.** Two sessions a year. The autumn 2026 session closed on 23 Oct 2026, and the spring 2027 date is not published yet [?].

**After the award.** Within 12 months: a report with every invoice and a link to the database (Excel, PDF or CSV export accepted).

**Tax and social.** The grant counts as main artistic income. URSSAF deducts about 16.2% unless an exemption is on file. It can affect CAF benefits.

### What it means for Pem (proposal, decides nothing)
- **The Hub fits the grant's purpose exactly**: a digital archive of works and documents, with a database link and CSV export at the end. The money could pay for **photographing the works on paper** (up to €2,000), the **time Pem spends cataloguing**, and Hub running costs as "logiciel". No outside archive product is needed.
- **The 1-year membership rule sets the timing.** If Pem is not yet an ADAGP member, the first session he could apply to is about 1 year after joining, likely autumn 2027 or spring 2028. Membership also brings droit de suite and reproduction-rights collection, which matter separately. **Joining is Pem's own act**: a form, an ID and a RIB. Claude only prepares.
- Not read yet: ADAGP's other grants listed on the same page ("Dotation prises de vues d'œuvres", "Dotation recherche"), the grant guide PDF, and ADAGP's list of collection-management tools.

### New questions for Pem
- ~~Are you an ADAGP member already?~~ **Not a member** (Pem, 2026-11-29). If he joined in December 2026, the earliest session he could apply to would be the first one after December 2027, probably spring 2028 [?]. Joining is his own act. Before deciding, read what membership commits him to: the full-rights mandate (reproduction, representation, droit de suite, collective rights) versus the collective-rights-plus-droit-de-suite option, and whether either limits how he publishes his own images on the Hub [?].
- Should I read the "prises de vues" photography grant next? It may fit the works on paper even better.
