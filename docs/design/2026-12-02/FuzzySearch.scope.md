# FuzzySearch — a misspelled name finds the work (T-180)

Home: search (a read, no new kind). Graph: adds nothing — reads `Oeuvres.Titre`. Who builds: SQL + two server readers. Retires: nothing (the exact door `search_work_titles` stays; the ilike fallbacks stay for before the SQL is live).

Index: GIN trigram on the folded title serves the « similar » branch only; the exact branch may scan (about 1k works: instant).

Door: `public.search_works_fuzzy(p_q, p_limit)` — security invoker (the reader's own Oeuvres rules), authenticated only; exact words first, then pg_trgm word similarity ≥ 0.45; ≥ 3 characters.

| Reader | File | Today | Must | Test |
|---|---|---|---|---|
| Desk command palette (works) | `components/atelier/CommandPalette.tsx` → `searchMenuWorks` | accent-blind words, no typo tolerance | exact hits first, similar after, max 8 | copy SQL 1a; palette / phone UI NOT run in a browser (needs the SQL applied on the copy: `search_works_fuzzy` call falls back to exact hits when missing) |
| Phone ☰ search | `components/shared/PhoneMenuSheet.tsx` → `searchMenuWorks` | same | same, same door (one meaning phone = desk) | same function |
| `#` picker (Journal, notes, capture) | `link-targets.ts` `searchWorkTitles` | `search_work_titles`, ilike fallback | fuzzy door ≥ 3 chars, else the exact door (short words unchanged) | copy SQL 1a/1e; short word keeps exact door (code path) |
| Record drawer « Reprise d'une œuvre » | `works/record-actions.ts` | ilike substring | NOT CHANGED — typed-title lookup, a number is the usual key (TODO line) | — |
| Work-session picker | `session/actions.ts` `searchWorksForSession` | ilike on Titre + sizes, full catalogue | NOT CHANGED — filters a client list; also searches sizes (TODO line) | — |
| Sale / order work pickers | `sale/new/actions.ts`, `sales/orders-actions.ts` | ilike substring | NOT CHANGED (TODO line) | — |
| Share-triage | `share-triage/actions.ts:159` | ilike | NOT CHANGED | — |
| Inventory table filter | client filter on loaded rows | substring | NOT CHANGED — filters the loaded batch, not a door | — |
| Semantic search | `search/actions.ts` | pgvector | untouched | — |

Read rules: team reads every work, non-team only public ones, anon refused (copy SQL 2a, 2b, 3a). A deleted work is never returned (1b). Nothing is written.

Tests (all on the throwaway copy, one transaction that rolls back): `supabase/sql/fuzzy_search.test.sql` — « tracandi » finds the Traquandi works only, deleted hidden, exact before similar, flags, accents/case, nonsense = none, blank/null/short = none, limit capped, non-team reads public only, anon refused, grants and index.

Outside the sheet (TODO): the other `ilike('Titre')` pickers listed above; People (`@`) search has no fuzzy match.
