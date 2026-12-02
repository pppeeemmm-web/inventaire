/**
 * Shared pieces, push-blocking (part of `npm run principles:check`, so ship.ps1 and CI run it).
 * Pem 2026-11-29: « when you have a function like this … it should be the case everywhere … automatically, there's
 * no need to go and find something you forgot ». Principle 13 (one way to link).
 *
 * Rule C1 — text typed for a Journal-type record goes through THE text box (components/journal/LinkedTextField.tsx,
 *   `#` / `@` picker): no raw <textarea> in the Journal areas (SCOPE below).
 * Rule C2 — the picker is used only through that box: no import of components/journal/LinkPicker anywhere else.
 * Rule C3 — such text is shown through THE display (components/journal/LinkedText.tsx): no <EntryText> /
 *   <WorkRefText> anywhere else.
 * Rule C4 — a work's picture shows bigger on hover (desk) / hold (phone) (Pem 2026-11-29): a file that draws an
 *   <img> / <Image> from thumbUrl() / imageUrl() uses the shared preview (ImageLoupe, WorkLoupeThumb, WorkThumbLabel,
 *   WorkChip, WorkRef). The public site keeps its own lightbox and is not checked (Pem 29/11).
 * Rule C5 — <WorkThumb> carries `loupe` (or `loupe="hover"` where it is dragged / picked), unless the file wraps it in
 *   ImageLoupe itself.
 * Rule D1 — a date of a record (decade / year / month / day + « c. », CircaAndProvenance.md §3, Pem 2026-11-29) is shown
 *   and typed through THE shared pieces: a screen (.tsx under app/ or components/) that names a dated column
 *   (`born_precision`, `event_circa`, `acquired_precision`…) imports `@/lib/dated` (formatDated / formatAnnee) or
 *   `@/components/shared/DatedInput`.
 * Rule D2 — such a screen has no raw <input type="date" | "month">: its dates go through DatedInput.
 * Rule E1 — F6 « open on top, never away » (Pem 2026-12-02, OpenOnTopSlice1.scope.md F-6): a screen (.tsx under app/
 *   or components/) does not build its own way to a work or a person — no `/atelier/inventory?work=`,
 *   `/atelier/contacts?contact=` or `location.assign('/atelier?work=` anywhere in its code (helpers included): it uses
 *   the shared pieces (WorkRef / WorkChip, `useOpenOnTop()` + `onTopClick`), which open the card on top.
 *
 * Exceptions are written, with their reason, in scripts/shared-pieces-allow.json ({ rule: { file: reason } }).
 * A file listed that no longer breaks the rule is reported so the list shrinks.
 */
import { promises as fs } from 'node:fs'
import path from 'node:path'

const root = process.cwd()
const allowPath = path.join(root, 'scripts', 'shared-pieces-allow.json')

/** Where typed text belongs to a Journal-type record (entries, voice notes, photos, ideas, moments, captures). */
const SCOPE = [
  'components/journal/',
  'components/atelier/journal/',
  'components/hub/',
  'components/shared/',
  'components/atelier/concepts/',
  'components/atelier/capture/',
  'components/atelier/MomentSheet.tsx',
]
const HOME = {
  C1: 'components/journal/LinkedTextField.tsx',
  C2: 'components/journal/LinkedTextField.tsx',
  C3: 'components/journal/LinkedText.tsx',
}
const OWN = new Set([
  'components/journal/LinkPicker.tsx',
  'components/atelier/journal/EntryText.tsx',
  'components/atelier/journal/WorkRefText.tsx',
  ...Object.values(HOME),
])

async function walk(dir) {
  const out = []
  let entries
  try {
    entries = await fs.readdir(path.join(root, dir), { withFileTypes: true })
  } catch {
    return out
  }
  for (const e of entries) {
    const rel = `${dir}/${e.name}`
    if (e.isDirectory()) {
      if (e.name === 'node_modules' || e.name === '.next') continue
      out.push(...(await walk(rel)))
    } else if (/\.(ts|tsx)$/.test(e.name) && !/\.d\.ts$/.test(e.name)) out.push(rel)
  }
  return out
}

const stripComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' ')).replace(/(^|[^:])\/\/[^\n]*/g, '$1')
const inScope = (f) => SCOPE.some((s) => (s.endsWith('/') ? f.startsWith(s) : f === s))

const found = { C1: {}, C2: {}, C3: {}, C4: {}, C5: {}, D1: {}, D2: {}, E1: {} }
/** E1: a hand-made way to a work / a person (each one leaves the screen instead of opening the card on top). */
const OPEN_AWAY = /\/atelier\/inventory\?work=|\/atelier\/contacts\?contact=|location\.assign\(\s*['"`]\/atelier\?work=/g
/** The shared pieces themselves and the card (its « open in a tab » keeps the real link). */
const E1_HOME = new Set([
  'components/atelier/WorkRef.tsx',
  'components/atelier/WorkChip.tsx',
  'components/atelier/PersonLinks.tsx',
  'components/atelier/on-top/OpenOnTopProvider.tsx',
  'components/atelier/on-top/OnTopCard.tsx',
  'components/atelier/WorkDrawer.tsx',
  'components/atelier/work-drawer/ContactQuickModal.tsx',
])
/** A dated column of a record (its precision or its « c. »): the screens that name one go through the shared date pieces. */
const DATED_COL = /\b(born|died|event|acquired|fate|date|doc_date|production_started|production_completed|annee|from|to)_(precision|circa)\b/
const DATED_PIECES = /from\s+['"]@\/(lib\/dated|components\/shared\/DatedInput)['"]/
const RAW_DATE_BOX = /<input\b[^>]*\btype=["'{]+(date|month)["'}]/g
const PREVIEW = /\b(ImageLoupe|WorkLoupeThumb|WorkThumbLabel|WorkChip|WorkRef)\b/
const NOT_C4 = ['components/public/', 'components/atelier/ImageLoupe.tsx', 'components/atelier/WorkThumb.tsx']
for (const dir of ['app', 'components', 'hooks', 'lib']) {
  for (const file of await walk(dir)) {
    if (OWN.has(file)) continue
    const src = stripComments(await fs.readFile(path.join(root, file), 'utf8'))
    const ta = (src.match(/<textarea\b/g) || []).length
    if (ta && inScope(file)) found.C1[file] = ta
    if (/from\s+['"]@\/components\/journal\/LinkPicker['"]/.test(src)) found.C2[file] = 1
    const disp = (src.match(/<(EntryText|WorkRefText)\b/g) || []).length
    if (disp) found.C3[file] = disp
    if (file.endsWith('.tsx') && !NOT_C4.some((p) => file.startsWith(p))) {
      if (/\b(thumbUrl|imageUrl)\(/.test(src) && /<(img|Image)\b/.test(src) && !PREVIEW.test(src)) found.C4[file] = 1
      const bare = (src.match(/<WorkThumb\b[^>]*>/g) || []).filter((tag) => !/\bloupe\b/.test(tag)).length
      if (bare && !/\bImageLoupe\b/.test(src)) found.C5[file] = bare
    }
    if (file.endsWith('.tsx') && (file.startsWith('app/') || file.startsWith('components/')) && !E1_HOME.has(file)) {
      const away = (src.match(OPEN_AWAY) || []).length
      if (away) found.E1[file] = away
    }
    if (file.endsWith('.tsx') && (file.startsWith('app/') || file.startsWith('components/')) && DATED_COL.test(src)) {
      if (!DATED_PIECES.test(src)) found.D1[file] = 1
      const raw = (src.match(RAW_DATE_BOX) || []).length
      if (raw) found.D2[file] = raw
    }
  }
}

let allow = { C1: {}, C2: {}, C3: {}, C4: {}, C5: {}, D1: {}, D2: {}, E1: {} }
try {
  allow = JSON.parse(await fs.readFile(allowPath, 'utf8'))
} catch {
  console.error('shared-pieces check — scripts/shared-pieces-allow.json missing or invalid')
  process.exit(1)
}

const what = {
  C1: `raw <textarea> in a Journal area — use LinkedTextField (${HOME.C1})`,
  C2: `LinkPicker imported directly — use LinkedTextField (${HOME.C2})`,
  C3: `<EntryText>/<WorkRefText> used directly — use LinkedText (${HOME.C3})`,
  C4: 'a work picture (thumbUrl / imageUrl) without the shared preview — wrap it in ImageLoupe, or use WorkLoupeThumb / WorkChip',
  C5: '<WorkThumb> without `loupe` — add loupe (or loupe="hover" where it is dragged or picked)',
  D1: 'a dated column (…_precision / …_circa) on a screen without the shared date pieces — print with formatDated / formatAnnee (lib/dated.ts), type with DatedInput',
  D2: 'a raw <input type="date" | "month"> on a screen that holds record dates — use DatedInput (components/shared/DatedInput.tsx)',
  E1: 'a hand-made link / jump to a work or a person (/atelier/inventory?work=, /atelier/contacts?contact=, location.assign) — use WorkRef / WorkChip or useOpenOnTop() + onTopClick (F6: open on top)',
}
const fails = []
const stale = []
for (const rule of ['C1', 'C2', 'C3', 'C4', 'C5', 'D1', 'D2', 'E1']) {
  const ok = allow[rule] || {}
  for (const [file, n] of Object.entries(found[rule])) if (!(file in ok)) fails.push(`${file}: ${n} — ${what[rule]}`)
  for (const file of Object.keys(ok)) if (!(file in found[rule])) stale.push(`${rule} ${file}`)
}
if (fails.length) {
  console.error('shared-pieces check FAILED\n' + fails.map((f) => '  ' + f).join('\n'))
  console.error('Use the shared piece, or write the place in scripts/shared-pieces-allow.json with its reason (Pem decides).')
  process.exit(1)
}
const count = (o) => Object.keys(o || {}).length
console.log(`shared-pieces check OK — exceptions written: C1 ${count(allow.C1)}, C2 ${count(allow.C2)}, C3 ${count(allow.C3)}, C4 ${count(allow.C4)}, C5 ${count(allow.C5)}, D1 ${count(allow.D1)}, D2 ${count(allow.D2)}, E1 ${count(allow.E1)}`)
if (stale.length) console.log('Exceptions no longer needed — remove them from scripts/shared-pieces-allow.json:\n' + stale.map((s) => '  ' + s).join('\n'))
