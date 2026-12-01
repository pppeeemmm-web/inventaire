# Moteurs d'IA dans PEM Hub / AI engines in PEM Hub

**Status: read from the code and `.env.local` on 2026-11-18** (Pem asked « which AI engines are doing anything on the websites, on the system »). The production environment variables on Vercel were **not** visible: where a feature depends on a key set there, it says so.

## In one line

The **public website** (`/`, `/works`, `/about`, `/practice`, `/enquiry`, the collector kit `/c/…`) uses **no AI at all**. In the **Atelier**, AI is optional everywhere: when an engine is not set up or cannot be reached, the feature does less, nothing breaks.

## Engine by engine

| What it does | Engine | Where it runs | On the live site |
|---|---|---|---|
| Meaning-based search (⌘K) and the Journal's ✦ suggestions | **Ollama**, model `nomic-embed-text` — turns text into vectors | **Pem's PC** (`127.0.0.1`), through `npm run embed:worker`; the vectors are stored in Supabase (`nodes.embedding`, pgvector) | The stored vectors are used. A brand-new search phrase is turned into a vector only when Ollama can be reached; on Vercel, search falls back to plain text. |
| Contact from a web address (name, role, city read from the page) | **Ollama** `llama3.2:1b` on Pem's PC, or **OpenAI** when a key is set | Pem's PC / OpenAI's servers | Only if Vercel has an `OPENAI_API_KEY` (none in `.env.local`). |
| Business card — the optional « AI » pass after the text is read | **OpenAI**, model `gpt-4o-mini` unless `OPENAI_VISION_MODEL` says otherwise | OpenAI's servers | Same: only with the key on Vercel. |
| Business card — reading the text | **Apple Live Text** on the iPhone | On the phone itself | Yes. Nothing is sent anywhere for this step. |
| Voice notes — transcripts of recorded notes | **faster-whisper** large-v3 (Whisper) | **Pem's PC**, batch `scripts/transcribe/voice_batch.py` (venv) | Only once the batch has run on the PC; the Overview « Local jobs » card counts what waits |
| `@name` with no card, and a contact's site re-read (« Relire son site », Bureau IA) | Search, in order: **Wikidata** public API, then **OpenStreetMap Nominatim** (both free, no account; Nominatim's [usage policy](https://operations.osmfoundation.org/policies/nominatim/): ≤ 1 request a second, an identifying User-Agent, no bulk or periodic use — one name when Pem writes it), then the name tried as a web address; **Mojeek** web search is supported with `MOJEEK_API_KEY` but not used (Pem 2026-11-30: free sources only); every page read honours its site's robots.txt and only public addresses are fetched (never this PC or the local network); reading: **gemma3:4b** (Ollama; `AI_WEB_MODEL` overrides, never downloaded) | **Pem's PC**, `scripts/ai-agent/web.mjs` (ai_job kind `web`, [`ai_job_web.sql`](../../supabase/sql/ai_job_web.sql), 2026-11-30, SQL live 2026-11-30) | Only when the PC agent runs. The search words go to the search engine and the pages are fetched from their sites; the reading stays on the PC. A proposal on Bureau IA; nothing saved until Pem saves the contact editor. Not used (research 2026-11-30): Google (robot check; official API closed to new users, ends 2027-01-01), Brave (card + public credit on our site), AI search services (the query would go to an outside AI) |
| Équipement « Dire » — naming the spoken list (« Envoyer au PC ») | **gemma3:4b** (Ollama; `AI_EQUIPMENT_MODEL` overrides) | **Pem's PC**, `scripts/ai-agent/equipment.mjs` (ai_job kind `equipment`, 2026-11-28) | Only when the PC agent runs; the lines come back as « Proposé par le PC » to tick. Nothing leaves the PC. |
| Image descriptions (search by what a picture shows) | **Ollama** `gemma3:4b` | **Pem's PC**, `scripts/describe-run.ps1` (task « PEM describe batch ») | The stored descriptions are used; new ones only after the batch runs |
| Voice notes — live dictation | The browser's own speech recognition (Safari → Apple, Chrome → Google) | The browser / phone service | Yes, on the phone. The app calls no transcription service itself. |
| Social captions for Diffusion | **OpenAI or Anthropic**, connected inside **Make.com** | Make.com, outside this repo ([`reference/broadcast.md`](./broadcast.md)) | Only while the Make scenario runs. The app gives Make the title, technique, sizes and Pem's caption seed; Make writes the caption. |

## Not AI (looks like it, isn't)

- **Colour families** of a picture (Inventory → Couleurs): computed pixel by pixel ([`lib/image-palette.ts`](../../lib/image-palette.ts)).
- **« Revoir »** picks: a seeded random draw per day.

## What leaves Pem's machines

- To **OpenAI**: a business-card photo, or a web page's text, only if `OPENAI_API_KEY` is set on Vercel.
- To **Make.com** (and its AI): work titles, techniques, sizes and caption seeds of works marked « Prêt pour diffusion ».
- Everything Ollama and Whisper do stays on Pem's PC.

_Corrected 2026-11-18 (same evening): the first version missed the Whisper transcripts and the gemma3 image descriptions. AI desk: [`archive/design/2026-11-18/AiDesk.notes.md`](../archive/design/2026-11-18/AiDesk.notes.md)._

**Local only (Pem 2026-11-18).** No OpenAI: the **Bureau IA** screen (`/atelier/ai`, admin) queues work in `ai_job`; the PC agent (`npm run ai:agent`) runs it on the PC's models, one job at a time, **one pass then it stops** (Pem 2026-11-19 « on when I need it »): started by Bureau IA « Tout lancer » (one pass does everything waiting, Pem 2026-11-30) through the `pem-ai:` link, and once at Windows sign-in — both set up by `scripts/register-ai-agent.ps1`, both run `scripts/ai-agent/start-hidden.vbs` (no window, log `scripts/ai-agent/agent.log`); it checks in to `ai_agent` at the start and end of a pass (`--watch` keeps it running, by hand). The Bureau IA menu entry (admin) has a badge: voice notes + index backlog + queued jobs + cards to check (`aiDeskBadgeCount`). Phase 3, business cards (2026-11-19): every card photo kept at capture queues an `ai_job` (kind `card`); the agent checks the key is that contact's Vault card photo (`cards/K_<id>_<hash8>.avif` + its `document` row), reads it with Ollama `gemma3:4b` (`scripts/ai-agent/card.mjs`; try one with `npm run ai:agent -- --try <key>`) and stores the suggestion; Bureau IA lists what it would add (rule in `lib/ai-card-suggestion.ts`: empty fields only, missing rows added), « Ouvrir et vérifier » pre-fills the contact editor and the job is accepted on its Save. Web (2026-11-30, `ai_job_web.sql` live 2026-11-30): an `@name` that matches no card in the shared picker is queued by its record's door (`queue_name_lookup`); the agent (`scripts/ai-agent/web.mjs`; try one with `node scripts/ai-agent/web.mjs --try-name "<name>" "<words around it>"`) proposes a new card with its source pages, or « artiste historique » (a person with a date of death), or nothing; Bureau IA « Accepter » opens a new contact card pre-filled and its Save links the name (`decide_web_job`). « Relire son site » re-reads one contact's own web addresses on demand, and on a rhythm (Pem 2026-11-30): each pass queues at most two — a contact in an open Suivi (« prévue » / « en cours ») whose site was not read for 30 days first, then any contact with a web address not read for a year (`scheduleSiteRereads`; never while that contact's last re-read waits, nothing while four wait for Pem, once a day in `--watch`); a re-read with nothing new closes itself, any other joins the cards list. Every value of a web reading carries the page it was read on; it also brings social accounts (Wikidata, OSM, links on the pages), the people in charge the sources name (Wikidata director / chair / founder, team pages), birth and death dates for a historical person, and, when no source gives a website, the name tried as a web address (marked « adresse trouvée par le nom »). Artfacts / Artsy: only the profile link Wikidata records (P13700 / P8943 / P2042) — artfacts.net refuses programs and has no public API, so it is never read (free sources only, as above). « Artiste historique » needs a Wikidata date of death (never the model's opinion).

## How to check the one unknown

Bureau IA → « Clé OpenAI sur ce serveur » (oui / non) on the live site. Local only means it should read « non »: if « oui », delete `OPENAI_API_KEY` in Vercel → the project → Settings → Environment Variables (Production).

## Where it lives in the code

- Card AI: [`lib/contact-card-vision.ts`](../../lib/contact-card-vision.ts), [`app/atelier/capture/card-actions.ts`](../../app/atelier/capture/card-actions.ts)
- Web-address reading: [`lib/contact-url-enrich.ts`](../../lib/contact-url-enrich.ts)
- Embeddings: [`lib/graph/embedding-config.ts`](../../lib/graph/embedding-config.ts), [`app/atelier/search/actions.ts`](../../app/atelier/search/actions.ts), [`scripts/embed-worker/`](../../scripts/embed-worker)
- Dictation: [`lib/voice/web-speech.ts`](../../lib/voice/web-speech.ts)
