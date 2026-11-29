# Inputs — end-to-end checklist (2026-11-29)

Pem's goal for the session: « every input works and lands at the correct place, with whatever was designed to use
it ». One line per input: where it lands, who uses it, its state. Updated by the lead at each landing. States:
**works** (tested by Pem or proven on live data) · **fixed, to see on the phone** · **open** · **not built**.

| # | Input | Lands on | Then used by | State |
|---|---|---|---|---|
| 1 | Written note (double tap → line, or Écrire) | its day, Journal stream | `#` / `@` links (work, idea, person pages); search by words; « À revoir » | works; web / mail / phone links + scroll to the new note live (`eedc5bd`), **to see on the phone** |
| 2 | Voice note | its day; PC transcript (faster-whisper) | search by words (both versions); `#équipe` / `#equipe` team card 21 days | works; silent recording refused; search live (`6a24834`) |
| 3 | Inspiration photo | its day, with its text | `Relier`; search by caption; team reads | works; removal = hidden, « Remettre » 8 s (**to see**) ; « Oui, supprimer » moved right (`9aaa5bb`) |
| 4 | Document scan | Vault + card on its day; text read on the PC (Tesseract) → « Mettre dans le Journal » | team reads the text; entry takes `#` / `@` | works (Ganesh, FT); **open: a French page**; found by name or text from ☰ / ⌘K (`6281802`) |
| 5 | Share sheet | today's page at once (photo → inspiration photo, link / text → note, PDF → Vault + note) | same as 1 / 3 | live (`eedc5bd`), **to try from the phone** ; Réception partage form keeps the choices |
| 6 | Research note | Vault (« recherche »), one line on its day | opened in place / `/atelier/doc/<id>` | works; date on phone heading, buttons above, « Retour » (`af96298`); **open: Vault search beyond the folder (fix D, Pem's GO)** |
| 7 | ⚑ review (system only) | Kaizen | lead / sessions | **being tested** |
| 8 | Team member's input | held for Pem: accept / refuse / park (greyed) | the stream once accepted; count on the overview | **not built** — design + SQL S1–S6 wait for Pem's OK (`TeamInputs.md`); today a team note goes straight in |
| 9 | Correcting / moving | correction = its own entry; move = new day only | every reader of the day | **being tested** |
| 10 | Finding again | by words (☰ / ⌘K), from the work / idea, by day, by stream | — | words live (`6a24834`, scans `6281802`); stream filter live (`d3fc63f`) |

Links on the desk « Création » card and voice subjects: landed (`6281802`). Still open: the « TEST » photo (87) to remove.
