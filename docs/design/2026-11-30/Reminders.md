# Reminders — a plain to-do, from the Journal or the Rappels card

Status: **SQL live 2026-11-30** (`reminders_todo.sql` + `reminders_todo_v2.sql`, migrations `reminders_todo` / `reminders_todo_v2`, Pem « OK, apply it » / « OK, apply v2 »); mockup OK (Pem 30/11); app built 30/11 in worktree `wt-reminders`, uncommitted (card + phone section, Journal « → Rappel » / ⏰ chip / « ✓ Fait », « Pour vous », phone hub queue, field-task count fix); `reminders_todo_move_loose.sql` not run (own OK, after the count fix). Pem's answers (30/11): write it from both the Rappels card and a Journal line; a reminder written in the card is also on the Journal; the date is optional; ✓ leaves « Fait » on that day's page; anybody can give a reminder to anybody.

## 1. Which kind of thing, which home, what changes

- **Kind:** « any other task » (BuildingPrinciples §2): not studio work on a piece (`work_action`), not an idea (`concept`), not a process step (`suivi_reminder`).
- **Home:** `studio_task`, kind `rappel`. **No new table.** It already has the text (`action`), `due_at`, `status`, `completed_at`, `author_id`, `oeuvre_id`. Today it holds 8 field reports and nothing else.
- **Why not `suivi_reminder`:** it belongs to a process. A reminder with no process is read today as « a future idea » (Idées → « Rappels sans projet »), so a to-do there would land in the wrong place. The 7 process reminders stay where they are; folding them into `studio_task` is a later step.
- **What changes:** two columns on `studio_task`, three doors, five readers (§4).

## 2. The rule that ties it to the Journal

**A reminder is a Journal line with a date and a person on it.** Every reminder points to a line of the Journal (`journal_entry`):
- made from a Journal line (« → Rappel »): it points to that line;
- made in the Rappels card (« + Rappel »): the door writes the line on today's page and the reminder in one go (all or nothing).

So `#` and `@` work as everywhere (one shared picker, links in `journal_entry_link`), the trace stays on the day it was thought of, and nothing exists twice.

## 3. The scenario — steps Pem can check

1. **Desk, Vue d'ensemble, Rappels card → « + Rappel ».** One line: « Capturer les petits dessins des carnets », optional date (none), « Pour : moi » (default). Enter.
   → The card shows it under **Sans date**. Today's Journal page shows « ⏰ Rappel · Capturer les petits dessins des carnets ».
2. **Phone, Journal, a line already written** (« Les carnets bleus : croquis du chantier »). « ⋯ → Rappel », date « 15 déc. », « Pour : @Marie ».
   → The line stays as it was, now with a ⏰ chip. Marie sees it in « Pour vous » and in her phone's « Retard · Aujourd'hui » on 15/12. The calendar shows a ◔ on 15/12.
3. **The date passes.** On 16/12 the reminder is under **En retard** (card, phone queue, calendar status line).
4. **✓ on the card or the phone.** It leaves the lists. The page of the day it was ticked shows « ✓ Fait · Les carnets bleus… » (by whom). ↩ undoes it the same day.
5. **Change the date or the person** from the card row (⋯). Nothing else moves.

Mockup before build (principle 12): the Rappels card with « + Rappel » and « Sans date », the « → Rappel » sheet on the phone.

## 4. Flow trace

**Input → doors (server, check who asks, all or nothing, tell the truth):**
- `reminder_add(text, due date | null, for_person | null, entry | null)` — no `entry`: writes the Journal line on today, then the reminder.
- `reminder_set(id, due date | null, for_person | null)`.
- `reminder_done(id, done boolean)` — ✓ and ↩.

**SQL (needs Pem's OK, proof on the throwaway copy first):** `studio_task` + `for_contact_id` (the person it is for: anyone in Contacts with an account) + `journal_entry_id`; the three doors; kind `rappel` written only by its doors.

**Triggers:** `studio_task_touch` (exists, unchanged).

| Reader | Changes? |
|---|---|
| Rappels card + its count (`OverviewTab`, counts from the database) | **yes**: process reminders + `rappel` tasks; groups En retard · Aujourd'hui · Demain · 7 jours · Plus tard · **Sans date**; « + Rappel ». |
| Calendar ◔ marks + status line (`OverviewCalendar`) | **yes**: dated `rappel` tasks. |
| « Pour vous » card (`OverviewMine`) | **yes**: reminders given to me by someone else. |
| Phone queue « Retard · Aujourd'hui » (`field-inbox/data.ts`) + hub badge count | **yes**: my dated `rappel` tasks. |
| Journal day page (`lib/journal/day-read.ts`, stream, phone) | **yes**: ⏰ chip on the line; « ✓ Fait · … » read from `completed_at` (a read, no new line). |
| Production triage (`Production.tsx`, reads `studio_task`) | **check**: must keep reading `kind = 'field'` only. |
| Idées « Rappels sans projet » (`LooseReminders`) | no: reads `suivi_reminder` only. |
| Pipeline reminders (`PipelineProcessModal`, `usePipelineLoad`) | no: later fold. |
| « Needs you » count (`atelier-data-actions.ts:91`, counts every open `studio_task`) | **yes**: add `kind = 'field'`, else each reminder counts as an open field task. |
| Admin delete (`system/actions.ts` `deleteStudioTask`) | no: admin only; the Journal line stays. |
| Production triage, phone field inbox (`Production.tsx:120`, `field-inbox/data.ts:145`) | no: already `kind = 'field'` (checked 30/11). |

**SQL proof on the throwaway copy (30/11, rolled back, file run twice):** `supabase/sql/reminders_todo.sql`. Add without a line writes the line (kind `note`) + the reminder; for a non-team person → `not_team`; empty → `empty`; second reminder on the same line → `exists`; a browser insert or update of kind `rappel` → refused by the policies, field reports still insert; set / done return `changed: false` when nothing moved; a team member cannot tick someone else's reminder (`not_allowed`) but can give one to Pem; non-team and anon refused; `todo_list` counts by group, filters me / given / pipe, Pipeline reminders come with their process name. The move of « Test manuscrit » is apart: `reminders_todo_move_loose.sql`, with its own OK, after the count fix above is live.

## 5. The to-do list on the overview

Pem 30/11: « a to-do list somewhere in the overview ». The **Rappels card becomes that list**, proposed name **« À faire »**: every open reminder, mine and the ones I gave, dated or not, Pipeline reminders included (each opens its process). « Tâches locales » keeps its name: it is the PC's queue (transcriptions, indexing), not Pem's. On the phone the same list, same groups, is a tab « À faire » next to the Journal (mockup: [`Reminders.mockup.html`](./Reminders.mockup.html)).

## 6. Pem's answers and what is still open

1. « Pour » = anyone on the team with an account — **yes** (Pem 30/11).
2. Open reminders on 30/11 (8). The 7 on a process stay on their process (the link is the point: a follow-up of that application) and show in « À faire »; the 1 with no process moves into the new list:

| Date | Reminder | Process |
|---|---|---|
| 13/11 (late) | Test manuscrit : photographier ~10 pages de carnet, les transcrire (qwen2.5vl, PC), noter la qualité | none → moves |
| 15/12 | SIRET : décider (sans SIRET en PACA, pas d'AIC 2027) | DRAC AIC 2027 |
| 15/12 | Paréidolie : liste de galeries + dessins à valider | Paréidolie 2027 — galerie |
| 15/12 | Therapeia : valider projet, portfolio, période | Therapeia |
| 15/01/27 | CoG : appel 2027 publié ? | CoG 2027 |
| 01/02/27 | Montrouge 2028 : appel publié ? | Salon de Montrouge 2028 |
| 01/06/27 | Récits de Paysages : l'appel 2027 est-il publié ? | DRAC Récits de Paysages 2027 |
| 01/10/27 | Arts at CERN : appels de l'automne | Arts at CERN — appels 2027 |

3. The card's name: « À faire » or keep « Rappels »?

## 7. Flow review 30/11 — what it found, what changed

- **Pipeline reminders with no process** (voice-note follow-ups `notes/actions.ts`, field-inbox routing, order custody / cooling-off `sales/orders-actions.ts`) dropped out of `todo_list` (inner join) → `reminders_todo_v2.sql`: left join; they show with no process.
- **A private line's text** would be copied into `studio_task` (read by the team) → v2: `reminder_add` refuses a private line (`private`); the Journal menu offers « → Rappel » on team lines only.
- **A deleted line** (only the admin Test purge deletes) left an open reminder with no line → v2: FK `on delete cascade`.
- **First paint** (shell = Pipeline reminders only) vs `todo_list`: the card, signal and phone title read « … » until `todo_list` answers.
- **Editing a reminder someone gave me** reset it to its author (empty « Pour » = author in `reminder_set`) → the panel names « moi » by contact id and saves only once the team is read.
- **« ✓ Fait » on an otherwise empty day** was hidden → counted in the stream's empty test and day counts line (`✓ n`).
- **The other day pages** (`/hub/today`, desk `?stream=0`) now show the ⏰ chip, « ⏰ → Rappel » (next to the Test stamp) and « ✓ Fait ».
- **Step 5** (change date / person from the card): a card row opens its Journal line (`/atelier/journal?day=…`, `todo_list.entry_day`), where the ⏰ chip opens the panel; a Pipeline row opens Pipeline.
- **A failed `todo_list` read** said « Rien à faire » → says the list could not be read.
- `getUnreadReminderCountCached` stays the cheap Pipeline count (its prop reaches no screen).
- Counts are always over the whole list; the card's filter (Tout / Pour moi / Donnés / Pipeline) narrows the rows only.

## 8. Lead's flow review 30/11 — `reminders_todo_v3.sql` (written, proven on the copy, NOT live) + app

- **Held team inputs:** `reminder_add` refuses another author's held line (`held`); `todo_list` and the new `todo_done` read a reminder only through a line the reader can see (inner join under RLS), so a held line's reminder is seen by its author and the admin only. A line **refused** or **hidden** closes its reminder (`dismissed`, never « ✓ Fait », cannot be ticked: `closed`); a **parked** line keeps it open, seen as the line is (parked = later). Un-hiding does not reopen it.
- **Team only:** `studio_task` select policy + `is_team()`; `todo_list` / `todo_done` answer nothing outside the team.
- **Corrections:** a reminder's text is its line's latest visible correction (`reminder_line_text`).
- **One open reminder per line** (unique partial index); the Test purge counts the reminders its cascade deletes (dry run + answer; rebuilt from the live body with the @name lookups delete).
- **Counts from the database:** `todo_list` counts `mine_late`, `mine_today`, `given_to_me` (phone hub metrics, « Pour vous »); `todo_done` gives its total (the day read logs a hit cap).
- **App:** calendar marks and the signal open a reminder as the card rows do (Journal line / process; the signal scrolls to the list); `addReminder` has two shapes (a line given → no text, no links); a « + Rappel » line gets its `#12` work links like any typed line; `linkErrorText`; 44 px pills, date and chip; the chip on `/hub/today` opens the panel in one tap; `?stream=0` shows the chip; « Needs you » counts every open task but reminders (`neq 'rappel'`); the archive export writes `studio_task` + `suivi_reminder` and each reminder beside its line; the reminder doors no longer revalidate an unused cache tag.
- **Order:** v3 live **before** the app lands — the day read calls `todo_done`, which only v3 creates.
