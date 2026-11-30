// Who can read what — BLOCKS a push (owner 2026-11-30, after a reminders rule let any login read studio_task and an
// old `profiles` rule let anyone read it). READ ONLY, through the Supabase Management API read-only endpoint, same
// token as live-checks.mjs. Exceptions live in scripts/checks/access-allow.json, each with its reason (Pem's OK).
//
// 1. Open read rules: a select rule (any role) whose test is `true` or only « signed in » (auth.uid() is not null).
// 2. Visitor reads: a select rule that applies to visitors (anon / public) on a table visitors hold SELECT on, whose
//    test is not « team / admin only » or « my own row ».
// 3. Visitor columns on Oeuvres: exactly the agreed list.
// 4. Views that run as their owner (no security_invoker) readable by visitors or signed-in accounts: they skip RLS.
//
// Usage: node scripts/checks/access-checks.mjs  — exit 1 on any break or if it cannot run (ship.ps1 stops the push).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const stop = (why) => { console.log(`\n!!!!! ACCESS CHECKS FAILED — ${why}\n`); process.exit(1); };

const envFile = process.env.PEM_ENV_FILE ?? path.join(root, '.env.local');
if (!fs.existsSync(envFile)) stop(`no ${envFile}: who-can-read-what was not checked`);
const env = fs.readFileSync(envFile, 'utf8');
const val = (k) => (new RegExp(`^${k}\\s*=\\s*(.*)$`, 'm').exec(env)?.[1] ?? '').trim().replace(/^["']|["']$/g, '');
const token = val('SUPABASE_ACCESS_TOKEN');
const ref = /^https:\/\/([a-z0-9]+)\.supabase\.co/.exec(val('NEXT_PUBLIC_SUPABASE_URL'))?.[1];
if (!token || !ref) stop('SUPABASE_ACCESS_TOKEN or NEXT_PUBLIC_SUPABASE_URL missing in .env.local');
const allow = JSON.parse(fs.readFileSync(path.join(root, 'scripts/checks/access-allow.json'), 'utf8'));

async function q(sql) {
  const r = await fetch(`https://api.supabase.com/v1/projects/${ref}/database/query/read-only`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query: sql }),
    signal: AbortSignal.timeout(30_000),
  });
  const t = await r.text();
  if (!r.ok) throw new Error(`${r.status} ${t.slice(0, 200)}`);
  return JSON.parse(t);
}

const LOGIN_ONLY = String.raw`^\(*\s*(\(\s*select auth\.uid\(\) as uid\)|auth\.uid\(\))\s*is not null\s*\)*$`;
// « team / admin only » or « my own row »: tests a visitor can never pass.
const CLOSED = String.raw`^\(*\s*(\(\s*select\s+)?(is_team|is_admin)\(\)( as (is_team|is_admin))?\)?\s*\)*$|auth\.uid\(\) as uid\)\s*=|=\s*\(\s*select auth\.uid\(\)|auth\.uid\(\)\s*=`;

const SQL = {
  openRead: `
    select c.relname || '.' || p.polname as key, pg_get_expr(p.polqual, p.polrelid) as test
      from pg_policy p join pg_class c on c.oid = p.polrelid
     where c.relnamespace = 'public'::regnamespace and p.polcmd in ('r', '*')
       and (pg_get_expr(p.polqual, p.polrelid) = 'true' or pg_get_expr(p.polqual, p.polrelid) ~* '${LOGIN_ONLY}')`,
  anonRead: `
    select c.relname || '.' || p.polname as key, pg_get_expr(p.polqual, p.polrelid) as test
      from pg_policy p join pg_class c on c.oid = p.polrelid
     where c.relnamespace = 'public'::regnamespace and p.polcmd in ('r', '*')
       and (p.polroles = '{0}' or 'anon'::regrole::oid = any (p.polroles))
       and has_any_column_privilege('anon', c.oid, 'SELECT')
       and not coalesce(pg_get_expr(p.polqual, p.polrelid), '') ~* '${CLOSED}'
       and not coalesce(pg_get_expr(p.polqual, p.polrelid), '') ~* '${LOGIN_ONLY}'`,
  anonColumns: `
    select a.attname as col from pg_attribute a
     where a.attrelid = 'public."Oeuvres"'::regclass and a.attnum > 0 and not a.attisdropped
       and has_column_privilege('anon', a.attrelid, a.attnum, 'SELECT')`,
  definerViews: `
    select c.relname as key from pg_class c
     where c.relnamespace = 'public'::regnamespace and c.relkind in ('v', 'm')
       and not coalesce(c.reloptions::text, '') ~* 'security_invoker=(true|on)'
       and (has_table_privilege('anon', c.oid, 'SELECT') or has_table_privilege('authenticated', c.oid, 'SELECT'))`,
};

let res;
try {
  const entries = await Promise.all(Object.entries(SQL).map(async ([k, s]) => [k, await q(s)]));
  res = Object.fromEntries(entries);
} catch (e) {
  stop(`a query could not run (${String(e.message).split('\n')[0]})`);
}

const breaks = [];
for (const r of res.openRead) if (!allow.openRead?.[r.key]) breaks.push(`open read rule ${r.key}: ${r.test}`);
for (const r of res.anonRead) if (!allow.anonRead?.[r.key]) breaks.push(`visitors can read ${r.key}: ${r.test}`);
const agreed = new Set(allow.anonColumns?.Oeuvres ?? []);
for (const r of res.anonColumns) if (!agreed.has(r.col)) breaks.push(`visitors can read Oeuvres.${r.col} (not in the agreed list)`);
for (const r of res.definerViews) if (!allow.definerViews?.[r.key]) breaks.push(`view ${r.key} runs as its owner (no security_invoker) and is readable`);

// Allowed entries that no longer match anything: say so, so the list shrinks.
const seen = new Set([...res.openRead.map((r) => r.key), ...res.anonRead.map((r) => r.key)]);
const stale = [...Object.keys(allow.openRead ?? {}), ...Object.keys(allow.anonRead ?? {})].filter((k) => !seen.has(k));

for (const b of breaks) console.log(`BREAK ${b}`);
for (const s of stale) console.log(`note: access-allow.json lists « ${s} », which no longer matches — remove it`);
if (breaks.length) stop(`${breaks.length} break(s) — fix the rule, or add a reasoned exception to access-allow.json with Pem's OK`);
console.log(`Access checks: who-can-read-what holds (${res.openRead.length} open rules and ${res.anonRead.length} visitor rules, all listed with a reason; Oeuvres visitor columns as agreed; no owner-run views)`);
