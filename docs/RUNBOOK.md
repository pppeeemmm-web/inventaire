# The runbook — running PEM Hub without Claude

Status: **being written** — the outline (from the master plan of 20/11) and the backup chapter (from the backup page,
13/11) are in; the test week writes the rest (`PLAN.md` step 5). For whoever takes charge: Pem, a helper, or a later
Claude session.

## Outline

1. **What runs where, and what it costs per month:** Vercel (site + app), Supabase (database, sign-in), Cloudflare R2
   (images, Vault, backups), the domain, Google sign-in (calendar), Make / Buffer (Instagram drafts — optional; posting
   by hand works without them), the PC (Ollama, Whisper, the embed worker, the AI agent). Each with its account owner
   and renewal date — no passwords here; the rest is in Pem's private papers.
2. **Daily / weekly / monthly:** backups ran, the PC agent's « Dernier passage », the retention cron, the database size
   against the 500 MB free limit, newer versions of the models in use, stamps older than 30 days (`METHOD.md` §7).
3. **When something breaks:** symptom → first check → who to call. « Copier pour Claude » is the hand-off format for any
   helper, human or AI.
4. **Deploy and roll back:** a push to `main` deploys; roll back on Vercel by promoting the previous deployment (no git
   needed).
5. **Backups and restore:** below; the drill's real steps and times, run 01/12/2026.
6. **People:** add / remove a team member; the leaver checklist.
7. **What not to touch:** the triggers on works, the order guards, the read rules — one line each saying why.
8. **The PC:** restart its jobs after a Windows update; rebuild its vectors (`embed:worker --reembed-all`), with the time
   it takes; what stops if it dies (search indexing, transcription, descriptions, card reading — nothing else).

## Known risks (20/11, still true unless marked)

- **Maintenance after building stops:** many writers of `Oeuvres` and a large surface; an upgrade or an expired key
  can break a screen with nobody to read the code → pin versions, no dependency upgrades without a reason, the
  Vercel rollback above.
- **The PC is a single point** for indexing, transcription, descriptions and card reading → chapter 8.
- **Original image files exist in one copy only** — a risk Pem accepted (20/11). When wanted: three copies, two kinds of
  storage, one away from the studio (an external drive weekly; a private R2 bucket off-site).
- **Accounts and succession:** without access the archive is locked → chapter 1 lists every account and its owner.
- **The archive must outlive the app:** `npm run archive` (below), the introduction package for whoever takes charge.

## Backups — daily off-site copy of the database


### Schedule
- GitHub Actions workflow `.github/workflows/backup.yml`
- Cron: `17 3 * * *` (03:17 UTC daily)
- Also triggerable manually from the Actions tab (`workflow_dispatch`)

### What gets backed up
- Full `pg_dump` of the Supabase project — schema + data + grants (who may read what), all tables; owners are left
  out (`--no-owner`), so a restore needs the owner repair in « Recovery — full restore ».
- Excludes `pg_*` and `information_schema` (system noise).
- Gzipped, named `art-db-<ISO-timestamp>.sql.gz`, uploaded to
  `s3://${R2_BACKUP_BUCKET}/daily/`.

### One-time setup

### 1. Create the backup R2 bucket
Cloudflare dashboard → R2 → **Create bucket** named e.g. `art-db-backups`.

Add an Object Lifecycle Rule on the bucket:
- Prefix: `daily/`
- Action: Delete objects after **90 days** (or longer if you prefer)

This prunes old backups so cost stays bounded.

Optional second lifecycle rule (Slice 7):
- Prefix: `weekly/`
- Action: Delete after **365 days** (or match your retention policy)

### 2. Create a scoped R2 API token
R2 → **Manage R2 API Tokens** → Create:
- Permission: **Object Read & Write**
- Scope: **only** the `art-db-backups` bucket
- TTL: long (1 year, rotate yearly)

Copy the Access Key ID and Secret Access Key — you won't see them again.

### 3. Get the Supabase DB URL
Supabase dashboard → Project → **Project Settings → Database**
- Section **Connection string** → choose `URI` mode
- It looks like `postgresql://postgres:<password>@db.<ref>.supabase.co:5432/postgres`
- Copy it whole.

### 4. Add GitHub repo secrets
GitHub → repo → **Settings → Secrets and variables → Actions → New repo secret**:

| Name | Value |
| --- | --- |
| `SUPABASE_DB_URL`       | from step 3 |
| `R2_BACKUP_ACCOUNT_ID`  | your Cloudflare account ID |
| `R2_BACKUP_ACCESS_KEY`  | from step 2 |
| `R2_BACKUP_SECRET_KEY`  | from step 2 |
| `R2_BACKUP_BUCKET`      | `art-db-backups` (or whatever you named it) |

### 5. First run
Actions tab → **Daily Supabase backup** → **Run workflow** → check it completes green.
Open R2 → `art-db-backups/daily/` → confirm the `.sql.gz` is there and the size looks reasonable.

### Images and the readable archive (2026-11-13)

The daily job above covers the **database only**. Images and documents live in R2 and had no second copy.

`npm run archive` ([`scripts/archive-export.mjs`](../scripts/archive-export.mjs)) makes one on this PC — `%USERPROFILE%\PEM-Archive`, or `-- --out "E:\PEM-Archive"`:

- `images/` and `vault/`: every R2 object except `recycle/`, `share-inbox/`, `ledger/`. Repeat runs download only new or changed files.
- `index.html`: every work, searchable, with its journal entries — opens in a browser with no app and no network.
- `works.csv`, `journal/YYYY.md`, `data/json/*.json` (every table), `private/` (contacts).

It only reads. Prices, notes and contacts are inside: keep the folder private. This is a copy to read and to hand over, not a restore path for the database (use the pg_dump above for that); the images in it are what a restore would re-upload.

Weekly, automatic: `pwsh scripts/register-archive-task.ps1` (once; Windows scheduled task, Sunday 10:00, log in `%USERPROFILE%\PEM-Archive-last-run.log`; `-Out`, `-Day`, `-At`, `-Unregister`). A copy on a second disk or with a trusted person is still a manual step.

### Graph CSV exports (Slice 7 Phase 2)

**Workflow:** `.github/workflows/graph-csv-backup.yml`  
**Script:** `scripts/backup-graph-csv.sh`  
**Schedule:** Sundays 04:30 UTC (manual: Actions → **Weekly graph CSV backup**)

Exports `public.entity` and `public.edge_fact` with the same columns as admin `GET /api/export/csv` (UTF-8 BOM, CSV header row). Uploads to:

- `weekly/pem_entity_YYYY-MM-DD.csv`
- `weekly/pem_edge_fact_YYYY-MM-DD.csv`

Uses the **same** `SUPABASE_DB_URL` and `R2_BACKUP_*` secrets as the daily dump. No app deploy or admin session required.

**Recovery use:** open in Excel / LibreOffice / Google Sheets for catalogue relationships when Postgres or the app is unavailable. Not a substitute for `pg_dump` — no row-level restore, no images.

### Recovery — full restore (as run in the drill of 01/12/2026)

Run once on 01/12/2026 with Pem, into the throwaway Docker copy (`supabase_db_stress`, `scripts/stress/README.md`),
never into live. Dump used: `daily_art-db-2026-11-30T1356Z.sql.gz` (7.3 MB, 33 MB unzipped). Times are what it took.

1. **Download** (Pem, his Cloudflare login, ~3 min): R2 → `art-db-backups` → `daily/` → newest file. The browser saves
   it as `daily_art-db-<stamp>.sql.gz`. One file per day, back to September, no gaps (Pem, 01/12).
2. **Unzip** (<1 s): `gunzip -k <file>` — put it in its own empty folder.
3. **Restore into a fresh database** (3 s, 0 errors) — run as the database's admin, `supabase_admin` on a Supabase
   Postgres image (needed for the extensions and the `auth` / `storage` schemas). From Git Bash set
   `MSYS_NO_PATHCONV=1`, or `/tmp/…` paths get rewritten:
   ```bash
   docker exec supabase_db_stress psql -U supabase_admin -d postgres -c "create database restore_drill"
   docker cp <file>.sql supabase_db_stress:/tmp/drill.sql
   docker exec supabase_db_stress psql -U supabase_admin -d restore_drill -f /tmp/drill.sql
   ```
4. **Count against live** (~5 min, read-only on live): every table of `public`, `auth`, `storage`. Works 1 181 = 1 181,
   versions 11 771 = 11 771, connections (`tblrelations`) 3 800 = 3 800. Contacts 63 vs 84 and journal entries 82 vs
   106 were fully explained by what changed after the dump (the 63 older contacts all there; 31 entries added, 7
   deleted since — the 7 deleted ones were in the backup). Nodes 1 390 + 21 + 31 − 7 = 1 435 ✓. Compare by id or
   `created_at`, not by total alone.
5. **Make the app run on it** (~10 min the first time; most of the drill). Restoring into a running Supabase stack's
   own database gave 17 harmless « already exists » errors on Supabase's built-in parts, and then three real gaps:
   - **No permissions.** The dump was made with `--no-privileges` (until 01/12), so no role (visitor, signed in, server) could read any
     table. Fixed on the copy by reading live's grants (817 lines: tables, columns, functions, sequences) and
     replaying them. On a real incident live is gone: **the grants must be in the backup** — see « Open » below.
   - **The login service would not start.** The `auth` schema and its tables came back owned by the admin, not by
     `supabase_auth_admin`. Fixed with `alter schema auth owner to supabase_auth_admin`, the same for its tables and
     functions (`storage` → `supabase_storage_admin`), usage on `auth` for `anon` / `authenticated` / `service_role`,
     then a restart of the auth, rest and storage containers.
   - **Today's code on yesterday's data crashes.** The app at `main` asked for a column added after the dump
     (`document.reading_status`) → 500 on the Contacts page. **Run the app at the commit of the dump's day:**
     `git log -1 --before="<dump time UTC>" origin/main` (here `a8e00e1`), checked out in the stress worktree.
6. **Sign in.** Pem signs in with Google, which a copy on this PC cannot offer. For the drill his account on the
   copy only got a throwaway password. On a fresh hosted project: switch Google sign-in on there first.
7. **Look** (Claude, in the browser pane): the Journal on 30/11, the works list (1 180 counted), a work's card, a
   contact's card with their works — all load; 77 pages, no server error. Images do not show: they are not in this
   backup (R2 `paintings` / `vault`, second copy in `%USERPROFILE%\PEM-Archive`).

Total: about 25 minutes of work, of which 3 minutes of Pem's.

**Open after the drill:**
- Grants: `scripts/backup.sh` no longer passes `--no-privileges` (Pem « Yes, fix it », 01/12). Proved on the
  throwaway copy: a dump with grants restored into a fresh database with 0 errors and all 1 524 table grants and
  944 visitor column grants back. Still to see: the first real daily dump after the push — restore it once and count
  the grants.
- `PEM-Archive` has no second copy (none known to Pem, 01/12): an external disk or a trusted person.
- The newest dump on 01/12 evening was 30/11 13:56, not a 03:17 run of 01/12; Pem: one per day, not a concern now.
- Pem copies `.env.local` to his private backup.

### Recovery — single row / table

Faster than a full restore for a one-off "I just deleted the wrong row":

1. Download + gunzip the dump.
2. Extract just the table you need: `pg_restore` doesn't work on plain-text dumps, but you can grep for the COPY block:
   ```bash
   awk '/^COPY public\."Oeuvres"/,/^\\\.$/' art-db-<stamp>.sql > oeuvres-rows.sql
   ```
3. Load into a scratch DB, query for the row, then re-INSERT into prod.

### Recovery drill schedule
Once per quarter, steps 1–7 of « full restore » above into the throwaway copy, never live. Last run: 01/12/2026
(counts matched; three gaps found, see above). A backup you never test is wishful thinking, not a backup.

**The PC's side** (not in the dump; checked 01/12/2026): `.env.local` (the app's keys) — to copy to Pem's
private backup; the hand-made model `qwen3-context` — its recipe is in the repo
(`scripts/ollama/qwen3-context.Modelfile`, base `qwen3:14b`, rebuilds with `ollama create`). The weekly archive ran
Sunday 29/11 10:00 with no failure (1 180 works, 2 634 images, 24 documents, `archive-info.json`); next 06/12.

**Archive reminder (2026-11-13):** each `npm run archive` run inserts a `system_log` row (`event_type = 'ARCHIVE_RUN'`); Overview → Local jobs shows the age of the last copy and turns red after 14 days.
