# TODO — refused / dropped

_Items taken off the list on purpose, with the reason, so they are not proposed again by accident. Reopen only with the owner's GO._

## 2026-11-30

- **The studio's website as the PC agent's contact address** (sent to Wikidata and every site the `@name` lookup reads) — Pem 2026-11-30: « Use generic identity, not my website. » The agent stays `PEM-Hub-studio-agent/1.0`, `AI_WEB_CONTACT` unset.

## 2026-11-21 (from the review of github.com/aion88 — wiki-inspi)

- **Pinterest-style boards / moodboards for inspiration pictures** — Pem 2026-11-21: « No way we are bringing in Pinterest… I'm not looking for mood boards. » Inspiration stays a picture on the Journal day with one line of text.
- **History of the text beside an inspiration photo** (keep the old text when it is changed) — Pem 2026-11-21: « just a matter of writing a few words… not so important that it needs extra architecture. » A change replaces the text.
- **A « doctor » command that checks the user's setup and prints fixes** — Pem 2026-11-21: not needed.

## 2026-11-14

- **"Frame only" in Export** — Pem 2026-11-14: not wanted.

## 2026-11-13 (owner: "if it hasn't been done, drop it")

- **Mobile rationalization 2.2** — share-triage as canonical photo funnel. Blocked on: 2–3 owner painting sessions with friction notes.
- **Phase 3 decision (owner)** — regroup hub tiles by verb, or keep 10-tile layout?
- Follow-ups from 2.x (Commentaires ungated, reorder/replace image gating, `attachShareInboxFilesToWork` audit) — tracked in the plan doc.
- **E2E suites fail against a DEV_AUTO_LOGIN dev server** (2026-07-30). `playwright.config.ts` has `reuseExistingServer: true`, so a running `npm run dev` with `DEV_AUTO_LOGIN_*` set makes `/` and `/login` render the authenticated shell — 7 public-shell specs fail (public-seo, login-i18n ×3, landing-mobile-nav ×2, command-palette). `test:e2e:field` fails 10 more (hub-field-launcher ×7, atelier-shell-tab-hop, atelier-mobile-action-bar, hub-mobile-capture, session-new). `session-new.spec.ts` fails at line 17 with `session-new-root` visible but no `session-date-input` — i.e. the `!sessionId` branch, session never opened. Needs a clean run (auto-login off, or a dedicated Playwright server) to separate real regressions from environment. Not attributed to the 2026-07-30 session refactor: 9 of the 10 field failures are in specs that refactor never touched.

Reason: not done in four months, the field workflow moved on (the Journal day is the field tab since 2026-11-12, Hub rows changed); the E2E note describes a test-environment problem, not an app bug.

## 2026-11-13 — old ideas F2–F10 (owner)

- **F2** Public-site preview link (`?preview=<token>`) — unnecessary: an edit to the site is public as soon as it is saved, and that is fine.
- **F3** Quick add from a phone photo with AI-suggested fields — far-fetched, not worth the effort, misplaced.
- **F4** Saved searches in Inventory — already exists (Inventory "Filtres & vues").
- **F9** Field OCR on its own — folded into one plan for all local reading AIs (TODO "To build" 1b).
- **« + œuvre » inside a work session** (TODO 22, R3 leftover) — dropped 2026-11-18 (Pem « drop it »): a note left by a build session, no need behind it; the phone recording screen and work sessions stay separate.

## 2026-11-29 — month / year bands in the Journal stream (owner)

- **Notes placed on « un mois » / « une année », shown in their own band** (« Novembre 2026 — sans jour précis ») — refused 2026-11-29 (Pem « Yes, days only »): the stream is by day; what runs across days is an idea. The move panel and the desk composer offer a day only (docs/archive/design/2026-11-29/StreamTiers.md).

## 2026-11-30 — inputs review leftover

- **« Retirer le texte » for a photo's text** — dropped 2026-11-30 (Pem « No idea what you're saying »): no one could say where the request came from.

## 2026-12-01 — design notes sorted

- **Importing the Alcazar loan list and the wishlist into the Bibliothèque** — dropped 2026-12-01 (Pem « I don't need that »); the data note is in `archive/design/2026-11-30/ReadingList.library.md`.
