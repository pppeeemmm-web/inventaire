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
- Should I read InventoZen's privacy and legal pages and the ADAGP grant conditions next? (Reading only.)
