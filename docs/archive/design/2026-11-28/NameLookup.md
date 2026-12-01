# Unknown names looked up by the PC (design for Pem)

Status: **design, answers in (Pem 2026-11-28), nothing built.** Pem: « You build a local AI thing to pull website details and stuff like
this from suggestions of contacts that are not yet in the database » — after writing « Tintoretto at Thyssen Museum
Madrid » on an inspiration photo, where clicking the names did nothing. TODO §1 line « `@name` … no match ».

## Which kind of thing, which home, what changes

- **Kind:** a *suggestion* for a contact card — the same kind as a business card read by the PC (Bureau IA « Lire les
  cartes de visite »). Not a new record type.
- **Home:** the existing queue `ai_job` (its kind `web` is already reserved and « left waiting until this agent can
  read it », `scripts/ai-agent/index.mjs`), the existing suggestion list on Bureau IA, and the contact door
  `save_contact` when Pem accepts. No new table, no new door, no new screen.
- **What changes:** (1) an `@name` with no match can be kept as « à chercher » instead of only « + Personne »;
  (2) the PC agent learns the `web` job; (3) the suggestion row on Bureau IA shows what was found and where.

## The flow (scenario Pem can check)

1. Pem types `@Thyssen` in a note or a photo text. No contact matches. The picker offers, under « + Personne
   « Thyssen » », a second line **« 🔎 Chercher « Thyssen » sur le PC »**.
2. Choosing it writes the text as it is and queues one `ai_job` (kind `web`, the name and the sentence around it,
   the entry / photo it came from). The name shows dotted-underlined: « recherche en attente ».
3. Next PC pass (Lancer sur ce PC, or Windows sign-in): the agent searches the web for the name + the words around
   it (« Thyssen Museum Madrid »), opens the first official-looking pages, and the local model (Ollama, nothing sent
   to an outside AI) fills a card: name, kind (person / institution / gallery…), website, city, country, email /
   phone only as printed on the official page, the source pages.
4. Bureau IA → « Proposé par le PC »: the card with its sources. **Accepter** opens the contact editor prefilled
   (Save = `save_contact`, as for business cards); the dotted name in the note becomes the real `@` link.
   **Ignorer** keeps the text as it is.

## Not a contact

A historical artist (Tintoretto) is not someone Pem will write to: the agent proposes nothing for a person dead long
ago, and says so (« artiste historique — pas une fiche contact »). Such names fit better as `#` links to an idea
(the Temperone conjecture) or a theme.

## Pem's answers (2026-11-28) — these replace the scenario above where they differ

1. Search engine: **Google** is fine (the name and the words around it leave the PC; nobody is contacted).
2.–3. **The `@` is the trigger:** any `@name` with no match launches the search (anyone, person or institution) —
   no separate « 🔎 Chercher » line, the « + Personne » blank card is no longer the only answer.
4. **Keep everything** the pages show (emails, phones, addresses, website), with the source page.
5. Historical names (Tintoretto): later, an art-history network of painters for a world map — its own design, not
   contact cards. For now the agent says « artiste historique » and proposes nothing.
