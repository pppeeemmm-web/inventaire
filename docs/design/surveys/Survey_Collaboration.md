# Survey — working together: what Trello, Teams, Zoom and kanban teach the Hub (2026-11-30)

Status: survey for Pem, nothing to build from it without his word (the freeze holds). Asked by Pem 2026-11-30:
« collaborative tools will need improvement … draw teachings from Trello, Zoom, Teams etc., use kanban flow as
anchors … survey to be done ». Web research first (sources at the end, their quality noted), then the Hub's own pieces.

**Limits of this page:** one round of web searches, mostly vendor pages, guides and summaries — not the books
(Anderson's *Kanban*, Benson's *Personal Kanban*). Nothing on Loom or Microsoft Loop was found; Ftrack not covered.
Plan limits and prices of the tools are not checked here and change often.

## 1. What the field does

**Kanban (the anchor).**
- Two core practices: **make the work visible** and **limit work in progress (WIP)**; then explicit rules for each
  column, manage the flow, feedback loops, improve together.
- **A limit is what makes it a pull system:** a card enters a column only when there is room. A board with no limits
  and no stated rules « yields little improvement » — it is a picture, not a system.
- **Flow is measured, not felt:** cycle time (start → done), lead time (asked → done), throughput, a cumulative-flow
  chart to see where work piles up. Less work in progress = faster delivery at the same demand (Little's law).
- The aim is **predictable flow, not busy people**. *Personal Kanban* (Benson & DeMaria Barry, 2011) applies it to one
  person or a very small team: « limit your work in progress, visualise your work ».

**Trello (cards and boards).**
- **The card is the single source of truth:** one objective, the people on it, a due date, checklists, files,
  comments with `@mentions`.
- Only put people on a card they actually work on — or notifications drown everyone. **Few labels**: many labels made
  boards unreadable.
- Checklists break a card into steps; items can carry their own person and date and show on the calendar.
- **Small automations** (Butler): « when a card is assigned, move it to In progress », « archive Done after 7 days ».
  Simple rules are the sweet spot.

**Basecamp (asynchronous work).**
- Meetings are a last resort; written posts carry status, decisions and announcements; **automatic check-ins**
  (a recurring question answered in writing).
- **Hill charts:** each piece of work is a dot on a hill — uphill = still working out *how*, downhill = known, now
  doing. Progress shown without counting tasks.
- A written update states **progress and blockers**, not just activity; next steps named.
- Some decisions still need a short live moment; the rest stays written.

**Teams and Zoom (meetings).**
- After a meeting: a **recap** — notes, decisions, **action items** with owners and dates (Teams « Recap »,
  Zoom AI Companion « Next steps »).
- Every guide says the same: **a person checks the machine's summary before it is shared** (names wrong, actions
  misattributed).
- Summaries are kept for a limited time (one university page: 180 days on Zoom).

**Linear (one inbox for what comes in).**
- Work from outside the team (requests, reports, integrations) lands in a **triage inbox** first, outside the board;
  someone (a rotating « triage captain ») accepts, declines with a reason, or keeps it waiting for information.

**Creative production trackers (animation / VFX — ShotGrid, now Flow Production Tracking).**
- Each shot has a **status chain** from start to « final approved »; approving a version can move the shot's status.
- **Review with history:** notes, earlier versions and statuses beside the image being judged; clients annotate.

**Artists' studio software (Artlogic, Artwork Archive, Gallery Systems, Artsystems).**
- Strong on records (inventory, contacts, sales); none clearly documents **task boards or assistants' workflows** in
  what was found. The Hub's team side is already further than what these tools show publicly.

## 2. What the Hub already has (read in the code and docs, 2026-11-30)

| Field practice | In the Hub | Gap |
|---|---|---|
| Make work visible | **Production** board: columns (`work_action_type`), a card per task on a work (`work_action`), phone one stage at a time | — |
| Limit WIP, pull | Nothing: a column takes any number of tasks | **No limit, no rule per column** |
| Flow measured | Each task keeps `created_at`, `done_at`, `paused_at` | **Nothing reads them**: no cycle time, no « where it piles up » |
| Card = source of truth | The work's card holds its notes, tasks, papers, history | — |
| People on a card | `@` links a person in text; reminders get `for_user_id` (live 30/11) | Tasks on the board have **no « who »** |
| Checklists with dates | Pipeline (`suivi_process`) steps with reminders; studio tasks; reminders | Three places for « to do » (board, Suivi, reminders) — the map of homes says one (`studio_task`) |
| Small automations | Database triggers (statuses, custody, reminders yearly) | — (rules live in the database, by principle) |
| Async written updates | The Journal stream; team inputs (accept / refuse / park); the Fil | **No « blocker » or « where is it » signal** on a task |
| Recap after a meeting | Voice note → transcript on the day's page; Bureau IA proposes, Pem confirms | **No « actions » drawn from a talk** |
| A person checks the machine | Everywhere: Bureau IA, scans, ✦ suggestions — Pem confirms | — (already the rule) |
| Triage inbox | Team inputs « N à décider »; Kaizen for app bugs; the ⚑ review sheet | Several entry points, but each has its home — no gap |
| Status chain + review with history | Work statuses; versions + restore; condition reports | No « review » of a work in progress with notes on the image |

## 3. What is worth taking (to discuss — no build)

1. **WIP limits on the Production board**, one number per column, shown as « 3 / 4 »; over the limit, the column
   says so (the database holds the rule, the screen explains). The simplest, most proven kanban lesson.
2. **Read the dates the tasks already keep:** « temps moyen par colonne », and a chart of where tasks wait — no new
   data, a read.
3. **A « bloqué » mark with a reason** on a task (the written « blocker » of async teams), shown on the board and in
   the day's stream.
4. **« Qui » on a task**, from the reminders' `for_user_id`, so a team member sees « mes tâches » — after deciding
   whether board tasks and reminders become one home (`studio_task`, map of homes §2).
5. **Actions from a voice note** (the meeting recap lesson): Bureau IA proposes « actions » from a transcript, Pem
   confirms each — the same accept pattern as cards and colours.
6. **A hill for big pieces of work** (a series, an exhibition): « still searching » vs « now making », moved by
   hand — fits Pem's creative work better than counting tasks. Worth a mockup before any decision.

## 4. Not worth copying

- Notifications for everything (Trello's own advice: fewer people on a card).
- Many labels and colours — the stream colours are already three, on purpose.
- Live meetings as the default; AI summaries shared without a person reading them.
- Utilisation dashboards (« who is busy ») — kanban itself says flow, not busyness.
- A separate tool beside the Hub: the studio software studied shows the cost of apps that do not talk to each other.

## 5. Questions for Pem

1. Who works with you, and how often — so the size of « team » features is right?
2. Which of §3 (1–6) answer a friction you have felt at least twice?
3. Board tasks, Pipeline steps and reminders: one list of « to do » for a person, or keep three places?
4. The hill for a series or a show: worth a mockup?

## Sources

Quality: Wikipedia and the Agile Alliance are the steadier references for kanban; the rest are vendor pages, guides
and forums — read as practice reports, not proof.

- Kanban — [Wikipedia, Kanban (development)](https://www.Wikipedia.com/wiki/Kanban_(development)) ·
  [Agile Alliance](https://www.agilealliance.org/?p=8027291) ·
  [Kanban book notes (Anderson)](https://github.com/keyvanakbary/learning-notes/blob/master/books/kanban.md) ·
  [Umbrex, Kanban method](https://umbrex.com/resources/frameworks/organization-frameworks/kanban-method/) ·
  [Smartsheet, Kanban software development](https://smartsheet.com/kanban-software-development) ·
  [freeCodeCamp, What is Kanban](https://www.freecodecamp.org/news/what-is-kanban-the-agile-methodology-defined-and-how-to-use-it-for-your-software-development-team-2/) ·
  [Knowledge Train, the 4 Kanban principles](https://www.knowledgetrain.co.uk/agile/kanban-principles) ·
  [Kanban and lean](https://sitharaj88.github.io/software-engineering/sdlc-agile/kanban-lean)
- Trello — [Atlassian, board best practices](https://www.atlassian.com/blog/trello/trello-board-best-practices) ·
  [Atlassian, Trello tips](https://www.atlassian.com/blog/trello/gigantic-list-trello-tips?nb=1) ·
  [Atlassian community, organising team tasks](https://community.atlassian.com/forums/Trello-questions/How-do-you-organize-team-tasks-effectively-using-Trello/qaa-p/3020002) ·
  [Lark, Trello for project management](https://www.larksuite.com/en_us/blog/trello-project-management) ·
  [Computerworld, Trello tips](https://www.computerworld.com/article/3235922/10-tips-and-tricks-for-trello-beginners.html)
- Basecamp / async — [Basecamp, How we communicate](https://basecamp.com/guides/how-we-communicate) ·
  [37signals, How we communicate](https://37signals.com/how-we-communicate) ·
  [Basecamp, Hill charts](https://basecamp.com/features/hill-charts) ·
  [Plane, asynchronous collaboration](https://plane.so/blog/what-is-asynchronous-collaboration-definition-benefits-and-best-practices) ·
  [Weekly async updates template](https://echai.ventures/startingup/r/weekly-async-updates--r-weekly-async-updates) ·
  [Jeremiah Lee, async practices](https://jeremiahlee.com/posts/remote-async-work/practices)
- Teams — [Microsoft, Recap a Teams meeting](https://support.microsoft.com/en-us/teams/meetings-events/recap-a-teams-meeting) ·
  [Microsoft Learn, review notes, decisions and action items](https://learn.microsoft.com/en-us/training/modules/facilitator-in-microsoft-teams/5-review-outcomes) ·
  [Microsoft, Copilot in Teams meetings](https://support.microsoft.com/en-us/office/use-copilot-in-microsoft-teams-meetings-0bf9dd3c-96f7-44e2-8bb8-790bedf066b1)
- Zoom — [Zoom community, Next steps in meeting summaries](https://community.zoom.com/t5/Zoom-AI-Companion/How-to-improve-Next-Steps-in-Meeting-summary/m-p/154490) ·
  [Brown University, Zoom AI Companion overview](https://ithelp.brown.edu/kb/articles/zoom-ai-companion-overview) ·
  [UMN, Zoom AI Companion](https://it.umn.edu/services-technologies/zoom-ai-companion)
- Linear — [Linear docs, Triage](https://linear.app/docs/triage) ·
  [Linear, managing unplanned work](https://linear.app/docs/triage-manage-unplanned-work) ·
  [Linear changelog, triage responsibility](https://linear.app/changelog/2023-10-12-triage-responsibility)
- Production trackers — [Autodesk, Flow Production Tracking features](https://www.autodesk.com/uk/products/flow-production-tracking/features) ·
  [Autodesk help, tracking statuses](https://help.autodesk.com/cloudhelp/ENU/SG-Tutorials/files/SG_Tutorials_tu_tracking_statuses_html.html)
- Artists' studio software — [Artlogic, artist studio software](https://artlogic.net/products/artist) ·
  [Artlogic, Helen Booth case study](https://artlogic.net/resources/case-studies/helen-booth-case-study) ·
  [Capterra, Artwork Archive vs Artlogic](https://www.capterra.co.uk/compare/169087/170623/artwork-archive/vs/artlogic) ·
  [Gallery Systems, studios and estates](https://www.gallerysystems.com/artist-studio-and-estate-management-solutions/) ·
  [Artsystems, artist studio software](https://artsystems.com/solutions/artist-studio-software/)
