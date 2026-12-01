// Ends with process.exitCode, never process.exit() after the fetch (Node on Windows aborts on an open handle).
// The graph check (G1, METHOD §5, PLAN step 2) — BLOCKS a push. Every connection between two records belongs in the
// one connection table (`tblrelations`). So every live table that points at two or more other records (foreign keys to
// two or more other public tables; auth and self-references left out) is either WIRED — a trigger on it calls a
// `graph_sync_*` function or writes `tblrelations` — or LISTED in scripts/checks/graph-links.json with its reason.
// The list may only shrink or carry a reason (Pem's OK for each new entry). A listed table that is now wired is named,
// so its entry is removed.
//
// READ ONLY, through the Supabase Management API read-only endpoint (same token as access-checks.mjs).
// Usage: node scripts/checks/graph-links.mjs  — exit 1 on a table neither wired nor listed, or if it cannot run.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const stop = (why) => { console.log(`\n!!!!! GRAPH CHECK FAILED — ${why}\n`); process.exit(1); };

const envFile = process.env.PEM_ENV_FILE ?? path.join(root, '.env.local');
if (!fs.existsSync(envFile)) stop(`no ${envFile}: the graph links were not checked`);
const env = fs.readFileSync(envFile, 'utf8');
const val = (k) => (new RegExp(`^${k}\\s*=\\s*(.*)$`, 'm').exec(env)?.[1] ?? '').trim().replace(/^["']|["']$/g, '');
const token = val('SUPABASE_ACCESS_TOKEN');
const ref = /^https:\/\/([a-z0-9]+)\.supabase\.co/.exec(val('NEXT_PUBLIC_SUPABASE_URL'))?.[1];
if (!token || !ref) stop('SUPABASE_ACCESS_TOKEN or NEXT_PUBLIC_SUPABASE_URL missing in .env.local');
const list = JSON.parse(fs.readFileSync(path.join(root, 'scripts/checks/graph-links.json'), 'utf8'));
const listed = { ...list.debt, ...list.columns };

const SQL = `
  with fk as (
    select c.conrelid, c.confrelid from pg_constraint c
     where c.contype = 'f' and c.connamespace = 'public'::regnamespace
       and c.confrelid <> c.conrelid
       and (select relnamespace from pg_class where oid = c.confrelid) = 'public'::regnamespace
  ), t as (
    select conrelid, string_agg(distinct confrelid::regclass::text, ', ') refs
      from fk group by conrelid having count(distinct confrelid) >= 2
  )
  select (select relname from pg_class where oid = t.conrelid) as tbl, t.refs,
         exists (select 1 from pg_trigger g join pg_proc p on p.oid = g.tgfoid
                  where g.tgrelid = t.conrelid and not g.tgisinternal
                    and (p.proname like 'graph_sync%' or p.prosrc ilike '%tblrelations%')) as wired
    from t
   where (select relname from pg_class where oid = t.conrelid) not in ('tblrelations', 'nodes')
   order by 1`;

let rows;
try {
  const r = await fetch(`https://api.supabase.com/v1/projects/${ref}/database/query/read-only`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query: SQL }),
    signal: AbortSignal.timeout(30_000),
  });
  const t = await r.text();
  if (!r.ok) throw new Error(`${r.status} ${t.slice(0, 200)}`);
  rows = JSON.parse(t);
} catch (e) {
  console.log(`\n!!!!! GRAPH CHECK FAILED — live database not read (${e instanceof Error ? e.message : e})\n`);
  process.exitCode = 1;
}
if (rows) report(rows);

function report(rows) {
  const unlisted = rows.filter((r) => !r.wired && !(r.tbl in listed));
  const nowWired = rows.filter((r) => r.wired && r.tbl in listed);
  const gone = Object.keys(listed).filter((k) => !rows.some((r) => r.tbl === k));
  const wired = rows.filter((r) => r.wired).map((r) => r.tbl);
  console.log(`Graph check: ${rows.length} tables link records — ${wired.length} wired (${wired.join(', ')}), ${Object.keys(list.debt).length} on the debt list, ${Object.keys(list.columns).length} records with link columns listed.`);
  if (nowWired.length) console.log(`  Now wired, remove from graph-links.json: ${nowWired.map((r) => r.tbl).join(', ')}`);
  if (gone.length) console.log(`  Listed but not found live (renamed or dropped?), remove from graph-links.json: ${gone.join(', ')}`);
  if (!unlisted.length) return;
  process.exitCode = 1;
  console.log(`\n!!!!! GRAPH CHECK FAILED — ${unlisted.length} table(s) link records outside the graph and are not listed:\n` +
    unlisted.map((r) => `  - ${r.tbl} → ${r.refs}`).join('\n') +
    `\nWire each to tblrelations (a graph_sync_* trigger), or list it in scripts/checks/graph-links.json with its reason and Pem's OK.\n`);
}
