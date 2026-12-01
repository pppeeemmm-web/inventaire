// Scope sheet — the list of places a change touches, generated, never from memory (owner 2026-11-30: « How do we get
// the review to the point »). Run it BEFORE the build with every name whose meaning changes (column, table, function,
// status value, action, i18n key…); the sheet is reviewed and agreed before any code, the build covers every line,
// the final review ticks the lines. READ ONLY: git grep over tracked code + the live database through the Management
// API read-only endpoint (same token as live-checks.mjs).
// Every sheet opens with the four questions of docs/METHOD.md §4; size and ETA are written after the sheet, never before.
//
// Usage: npm run scope -- <name> [<name> …] [--out docs/design/<day>/<Name>.scope.md]
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

// SCOPE_ROOT: read another checkout (a worktree); PEM_ENV_FILE: its .env.local stays in the main checkout.
const root = process.env.SCOPE_ROOT ? path.resolve(process.env.SCOPE_ROOT) : path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const outAt = args.indexOf('--out');
const out = outAt >= 0 ? args[outAt + 1] : null;
const names = args.filter((a, i) => outAt < 0 || (i !== outAt && i !== outAt + 1));
if (!names.length) { console.log('Usage: npm run scope -- <name> [<name> …] [--out <file>]'); process.exit(1); }

// Where a place sits — the reader kinds the Flow trace names (CLAUDE.md).
const AREAS = [
  ['SQL files (doors, triggers, rules)', /^supabase\//],
  ['Public site', /^(app\/(works|c|collection|galerie|enquiry)\/|components\/public\/)/],
  ['Phone /hub', /^(app\/hub\/|components\/hub\/)/],
  ['PDFs, exports, reports', /(pdf|export|report|portfolio|archive)/i],
  ['Server doors and reads (actions, routes, lib)', /^(app\/.*(actions|route|data|page)\.tsx?$|lib\/)/],
  ['Screens (desk)', /^(app\/|components\/)/],
  ['Scripts, PC agent, cron', /^scripts\//],
  ['Tests', /^tests\//],
];
const areaOf = (f) => (AREAS.find(([, re]) => re.test(f)) ?? ['Other'])[0];

function codeHits(name) {
  let txt = '';
  try {
    txt = execFileSync('git', ['grep', '-n', '-F', '-e', name, '--', '.',
      ':!lib/types/supabase.generated.ts', ':!docs', ':!*.md', ':!*.html', ':!package-lock.json'],
    { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  } catch (e) { if (e.status !== 1) throw e; }
  return txt.split('\n').filter(Boolean).map((l) => {
    const [file, line, ...rest] = l.split(':');
    return { file, line: Number(line), text: rest.join(':').trim().slice(0, 140) };
  });
}

async function dbHits(name) {
  const envFile = process.env.PEM_ENV_FILE ?? path.join(root, '.env.local');
  if (!fs.existsSync(envFile)) return { error: 'no .env.local: live database not read' };
  const env = fs.readFileSync(envFile, 'utf8');
  const val = (k) => (new RegExp(`^${k}\\s*=\\s*(.*)$`, 'm').exec(env)?.[1] ?? '').trim().replace(/^["']|["']$/g, '');
  const ref = /^https:\/\/([a-z0-9]+)\.supabase\.co/.exec(val('NEXT_PUBLIC_SUPABASE_URL'))?.[1];
  const token = val('SUPABASE_ACCESS_TOKEN');
  if (!ref || !token) return { error: 'token or URL missing: live database not read' };
  const lit = `'%${name.replace(/'/g, "''").replace(/[%_\\]/g, (c) => `\\${c}`)}%'`;
  const sql = `
    select 'function' kind, p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')' place from pg_proc p
     where p.pronamespace = 'public'::regnamespace and (p.prosrc ilike ${lit} or p.proname ilike ${lit})
    union all select 'view', viewname from pg_views where schemaname = 'public' and definition ilike ${lit}
    union all select 'trigger', c.relname || '.' || t.tgname from pg_trigger t join pg_class c on c.oid = t.tgrelid
     where not t.tgisinternal and c.relnamespace = 'public'::regnamespace and pg_get_triggerdef(t.oid) ilike ${lit}
    union all select 'read / write rule', c.relname || '.' || p.polname from pg_policy p join pg_class c on c.oid = p.polrelid
     where coalesce(pg_get_expr(p.polqual, p.polrelid), '') || coalesce(pg_get_expr(p.polwithcheck, p.polrelid), '') ilike ${lit}
    union all select 'check', c.relname || '.' || k.conname from pg_constraint k join pg_class c on c.oid = k.conrelid
     where c.relnamespace = 'public'::regnamespace and pg_get_constraintdef(k.oid) ilike ${lit}
    union all select 'column', table_name || '.' || column_name from information_schema.columns
     where table_schema = 'public' and column_name ilike ${lit}
    order by 1, 2`;
  const r = await fetch(`https://api.supabase.com/v1/projects/${ref}/database/query/read-only`, {
    method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query: sql }), signal: AbortSignal.timeout(30_000),
  });
  const t = await r.text();
  if (!r.ok) return { error: `live database not read (${r.status})` };
  return { rows: JSON.parse(t) };
}

const lines = [`# Scope sheet — ${names.join(', ')}`, '',
  `_Generated by \`npm run scope\` on ${new Date().toISOString().slice(0, 10)}. Each line: what it does today → what it must do → its test. Agreed before code; the final review ticks every line. A place found later that is not here is a miss of this sheet: a follow-up line, never a new review round, unless it loses data, lets someone read what they should not, or breaks a screen._`, '',
  '**Which home?** … (principles, map of homes — or a new home, and why no existing one fits)',
  '**What does this add to the graph?** … (which nodes, which connections, facts or guesses — « nothing » is an allowed answer, said in words)',
  '**Who builds what?** … (lead / Sonnet / Haiku, per piece)',
  '**What does this retire?** … (screens, switches, tests, pages it replaces — removed in the same build, each deletion with Pem\'s OK)',
  ''];
let total = 0;
for (const name of names) {
  lines.push(`## \`${name}\``, '');
  const db = await dbHits(name);
  if (db.error) lines.push(`- ⚠ ${db.error}`);
  for (const r of db.rows ?? []) { lines.push(`- [ ] live ${r.kind} \`${r.place}\` — today: … → must: … → test: …`); total++; }
  const hits = codeHits(name);
  const byFile = new Map();
  for (const h of hits) byFile.set(h.file, [...(byFile.get(h.file) ?? []), h]);
  const byArea = new Map();
  for (const [file, hs] of byFile) byArea.set(areaOf(file), [...(byArea.get(areaOf(file)) ?? []), [file, hs]]);
  for (const [area] of AREAS.concat([['Other']])) {
    const files = byArea.get(area);
    if (!files) continue;
    lines.push('', `**${area}**`);
    for (const [file, hs] of files) {
      lines.push(`- [ ] \`${file}\` (${hs.map((h) => h.line).join(', ')}) — today: … → must: … → test: …`);
      total++;
    }
  }
  if (!hits.length && !(db.rows ?? []).length) lines.push('- nothing found: check the spelling (snake_case, camelCase, quoted « Année »…)');
  lines.push('');
}
lines.push(`_${total} places._`);
const text = lines.join('\n') + '\n';
if (out) { fs.mkdirSync(path.dirname(path.resolve(root, out)), { recursive: true }); fs.writeFileSync(path.resolve(root, out), text); console.log(`Scope sheet: ${out} (${total} places)`); }
else process.stdout.write(text);
