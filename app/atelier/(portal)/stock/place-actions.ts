'use server'

// QR labels for studio places (docs/archive/design/2026-11-28/QrLabels.md): codes, the place a QR points at, the works
// stored at a place, the label sheet, the list export and the tidy-up session's scans (`place_works`, live
// 2026-11-28). Every export checks the team first (principle 4). Writes: `place.code` through the RLS-guarded table
// (as `addStudioPlace`), works' places only through the `place_works` door.
import { formatAnnee, formatDated } from '@/lib/dated'
import type { SupabaseClient } from '@supabase/supabase-js'
import { createClient } from '@/lib/supabase/server'
import { logError } from '@/lib/error-reporter'
import { placeLabelUrl } from '@/lib/atelier/place-label-url'
import { qrModules } from '@/lib/export/qr-modules'
import { clampLabelStart, labelPreset, labelSlot } from '@/lib/export/labels'

type Err = { error: 'auth' | 'forbidden' | 'bad_field' | 'not_found' | 'db' | 'code_taken' | 'bad_code' }
// place_works and the newer place columns are not in the generated types until `gen:types` runs.
type Loose = SupabaseClient<any, any, any>

const STUDIO_KINDS = ['studio', 'zone', 'furniture', 'container'] as const
type Kind = (typeof STUDIO_KINDS)[number]
type TreePlace = { id: number; name: string; kind: Kind; parent_id: number | null; code: string | null }

/** Same shape as the database check `place_code_shape` (live): capitals / digits in dash parts, a letter first. */
const CODE_RE = /^[A-Z][A-Z0-9]*(-[A-Z0-9]+)*$/

async function guardTeam(): Promise<{ sb: Loose } | Err> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'auth' }
  const { data: isTeam } = await supabase.rpc('is_team')
  if (!isTeam) return { error: 'forbidden' }
  return { sb: supabase as unknown as Loose }
}

function dbError(where: string, e: unknown): Err {
  void logError(`place labels: ${where}`, e)
  return { error: 'db' }
}

/** The live studio tree (places whose parents reach a `studio`), as `listEquipment` reads it. */
async function studioTree(sb: Loose): Promise<TreePlace[] | Err> {
  const { data, error } = await sb.from('place').select('id, name, kind, parent_id, code')
    .in('kind', STUDIO_KINDS).is('archived_at', null).order('name')
  if (error) return dbError('tree', error)
  const all = (data ?? []) as TreePlace[]
  const byId = new Map(all.map((p) => [p.id, p]))
  const inStudio = (p: TreePlace): boolean => {
    for (let n: TreePlace | undefined = p, hops = 0; n && hops < 20; n = n.parent_id != null ? byId.get(n.parent_id) : undefined, hops++) {
      if (n.kind === 'studio') return true
    }
    return false
  }
  return all.filter(inStudio)
}

/** A place and every place below it, in tree order (the place first). */
function withDescendants(tree: TreePlace[], id: number): TreePlace[] {
  const out: TreePlace[] = []
  const walk = (pid: number) => {
    const p = tree.find((x) => x.id === pid)
    if (!p || out.includes(p)) return
    out.push(p)
    for (const c of tree.filter((x) => x.parent_id === pid).sort((a, b) => (a.code ?? a.name).localeCompare(b.code ?? b.name, 'fr', { numeric: true }))) walk(c.id)
  }
  walk(id)
  return out
}

function pathOf(tree: TreePlace[], id: number): string[] {
  const byId = new Map(tree.map((p) => [p.id, p]))
  const names: string[] = []
  for (let p = byId.get(id), hops = 0; p && hops < 20; p = p.parent_id != null ? byId.get(p.parent_id) : undefined, hops++) names.unshift(p.name)
  return names
}

function cleanCode(raw: unknown): string | null | 'bad' {
  if (raw == null) return null
  const s = String(raw).trim().toUpperCase().replace(/\s+/g, '-')
  if (!s) return null
  return CODE_RE.test(s) && s.length <= 16 ? s : 'bad'
}

/** Sets (or clears) a studio place's code. Refused: a code of another shape, a code a live place already has. */
export async function setPlaceCode(id: number, code: string | null): Promise<{ ok: true; code: string | null } | { unchanged: true } | Err> {
  const g = await guardTeam()
  if ('error' in g) return g
  if (!Number.isInteger(id)) return { error: 'not_found' }
  const c = cleanCode(code)
  if (c === 'bad') return { error: 'bad_code' }
  const tree = await studioTree(g.sb)
  if ('error' in tree) return tree
  const p = tree.find((x) => x.id === id)
  if (!p) return { error: 'not_found' }
  if ((p.code ?? null) === c) return { unchanged: true }
  const { data, error } = await g.sb.from('place').update({ code: c }).eq('id', id).select('id, code')
  if (error?.code === '23505') return { error: 'code_taken' }
  if (error?.code === '23514') return { error: 'bad_code' }
  if (error) return dbError('set code', error)
  if (!data?.length) return { error: 'not_found' }
  return { ok: true, code: c }
}

/**
 * What a QR or a typed code points at: digits → a place id, anything else → a live place code. An archived place
 * answers with its parent, so an old label still lands somewhere true (QrLabels.md §3.6).
 */
export async function resolvePlaceRef(ref: string): Promise<{ id: number; gone: string | null } | Err> {
  const g = await guardTeam()
  if ('error' in g) return g
  const s = String(ref ?? '').trim()
  let q = g.sb.from('place').select('id, name, parent_id, archived_at')
  if (/^\d{1,12}$/.test(s)) q = q.eq('id', Number(s))
  else {
    const c = cleanCode(s)
    if (c == null || c === 'bad') return { error: 'not_found' }
    q = q.ilike('code', c).is('archived_at', null)
  }
  const { data, error } = await q.limit(1).maybeSingle()
  if (error) return dbError('resolve', error)
  const row = data as { id: number; name: string; parent_id: number | null; archived_at: string | null } | null
  if (!row) return { error: 'not_found' }
  // Only a live place of the studio tree opens (an address id or a lost box lands on « introuvable »); an archived
  // box walks up to the first live place of the tree that held it.
  const tree = await studioTree(g.sb)
  if ('error' in tree) return tree
  const live = new Set(tree.map((p) => p.id))
  if (!row.archived_at) return live.has(row.id) ? { id: row.id, gone: null } : { error: 'not_found' }
  let up = row.parent_id
  for (let hops = 0; up != null && !live.has(up) && hops < 20; hops++) {
    const { data: par } = await g.sb.from('place').select('parent_id').eq('id', up).maybeSingle()
    up = (par as { parent_id: number | null } | null)?.parent_id ?? null
  }
  return up != null && live.has(up) ? { id: up, gone: row.name } : { error: 'not_found' }
}

export type PlaceWork = { id: number; title: string | null; year: string | null; image: string | null; placeId: number }

/** Works stored at a place (or anywhere below it): one page, newest numbers last, with the exact count. */
export async function listPlaceWorks(placeId: number, deep: boolean, offset = 0, limit = 24): Promise<{ rows: PlaceWork[]; total: number } | Err> {
  const g = await guardTeam()
  if ('error' in g) return g
  const tree = await studioTree(g.sb)
  if ('error' in tree) return tree
  if (!tree.some((p) => p.id === placeId)) return { error: 'not_found' }
  const ids = deep ? withDescendants(tree, placeId).map((p) => p.id) : [placeId]
  const from = Math.max(0, Math.floor(offset))
  const size = Math.min(Math.max(1, Math.floor(limit)), 200)
  const { data, error, count } = await g.sb.from('Oeuvres')
    .select('OeuvreID, Titre, "Année", annee_precision, annee_circa, txtImageNameLink, place_id', { count: 'exact' })
    .in('place_id', ids).is('deleted_at', null)
    // A work taken out of a box in scope sits at the studio: it shows once, under « Sorties » (listPlaceWorksOut).
    .or(`home_place_id.is.null,home_place_id.not.in.(${ids.join(',')})`)
    .order('OeuvreID').range(from, from + size - 1)
  if (error) return dbError('works', error)
  const rows = (data ?? []).map((o: { OeuvreID: number; Titre: string | null; Année: string | null; annee_precision: string | null; annee_circa: boolean | null; txtImageNameLink: string | null; place_id: number }) => ({
    id: o.OeuvreID, title: o.Titre, year: o.Année ? formatAnnee(o.Année, o.annee_precision, o.annee_circa, 'fr-FR') : null, image: o.txtImageNameLink, placeId: o.place_id,
  }))
  return { rows, total: count ?? rows.length }
}

export type PlaceWorkOut = { id: number; title: string | null; homeId: number; now: string | null }

/** Works taken out of this place (or of a place below it) with « Sortir »: `home_place_id` in scope (WorksInBoxes.md
 *  §3, « sorties »), one page with the exact count, each with where it is now (its place's name). */
export async function listPlaceWorksOut(placeId: number, deep: boolean, limit = 50): Promise<{ rows: PlaceWorkOut[]; total: number } | Err> {
  const g = await guardTeam()
  if ('error' in g) return g
  const tree = await studioTree(g.sb)
  if ('error' in tree) return tree
  if (!tree.some((p) => p.id === placeId)) return { error: 'not_found' }
  const ids = deep ? withDescendants(tree, placeId).map((p) => p.id) : [placeId]
  const size = Math.min(Math.max(1, Math.floor(limit)), 200)
  const { data, error, count } = await g.sb.from('Oeuvres')
    .select('OeuvreID, Titre, home_place_id, place_id', { count: 'exact' })
    .in('home_place_id', ids).is('deleted_at', null)
    .order('OeuvreID').range(0, size - 1)
  if (error) return dbError('works', error)
  const list = (data ?? []) as { OeuvreID: number; Titre: string | null; home_place_id: number; place_id: number | null }[]
  const nowIds = [...new Set(list.map((o) => o.place_id).filter((v): v is number => v != null))]
  const names = new Map<number, string>()
  if (nowIds.length) {
    const { data: ps, error: pErr } = await g.sb.from('place').select('id, name').in('id', nowIds)
    if (pErr) return dbError('places', pErr)
    for (const p of (ps ?? []) as { id: number; name: string }[]) names.set(p.id, p.name)
  }
  const rows = list.map((o) => ({ id: o.OeuvreID, title: o.Titre, homeId: o.home_place_id, now: o.place_id != null ? names.get(o.place_id) ?? null : null }))
  return { rows, total: count ?? rows.length }
}

// ── The label sheet (one sheet for all: Avery J8160 inkjet / L7160 laser, 3 × 7, QrLabels.md §8) ──────────────

const MM = 72 / 25.4

function fitLine(doc: { widthOfString: (t: string) => number }, s: string, width: number): string {
  if (doc.widthOfString(s) <= width) return s
  let t = s
  while (t.length > 1 && doc.widthOfString(`${t}…`) > width) t = t.slice(0, -1)
  return `${t}…`
}

/** Up to `max` lines of `s` within `width` points; the last one cut with « … » when the text goes on. */
function wrapLines(doc: { widthOfString: (t: string) => number }, s: string, width: number, max: number): string[] {
  const words = s.split(/\s+/).filter(Boolean)
  const out: string[] = []
  let line = ''
  for (let i = 0; i < words.length; i++) {
    const next = line ? `${line} ${words[i]}` : words[i]
    if (!line || doc.widthOfString(next) <= width) { line = next; continue }
    out.push(line)
    if (out.length === max - 1) { line = words.slice(i).join(' '); break }
    line = words[i]
  }
  if (line) out.push(line)
  return out.slice(0, max).map((l) => fitLine(doc, l, width))
}

/** A4 PDF of place labels: code large, name, path, QR → `/atelier/p/<id>` on the live site. Base64. */
export async function buildPlaceLabels(placeId: number, withContents: boolean, start: number): Promise<{ ok: true; pdf: string; count: number; filename: string } | Err> {
  const g = await guardTeam()
  if ('error' in g) return g
  const tree = await studioTree(g.sb)
  if ('error' in tree) return tree
  if (!tree.some((p) => p.id === placeId)) return { error: 'not_found' }
  const list = withContents ? withDescendants(tree, placeId) : tree.filter((p) => p.id === placeId)
  const p = labelPreset('l7160')
  const first = clampLabelStart(start, p) - 1
  const PDFDocument = (await import('pdfkit')).default
  const pad = 3
  // QR 26 mm, right, centred: reads from ~25 cm; leaves ~29 mm for the code, the name and the path.
  const side = 26
  try {
    const pdf = await new Promise<string>((resolve, reject) => {
      const doc = new PDFDocument({ size: 'A4', margin: 0, autoFirstPage: true })
      const chunks: Buffer[] = []
      doc.on('data', (c: Buffer) => chunks.push(c))
      doc.on('end', () => resolve(Buffer.concat(chunks).toString('base64')))
      doc.on('error', reject)
      let sheet = 0
      list.forEach((pl, i) => {
        const s = labelSlot(first + i, p)
        while (sheet < s.sheet) { doc.addPage({ size: 'A4', margin: 0 }); sheet++ }
        const x = (s.x + pad) * MM
        let y = (s.y + pad) * MM
        const w = (p.w - pad * 3 - side) * MM
        if (pl.code) {
          doc.font('Courier-Bold').fontSize(pl.code.length > 8 ? 11 : 15).fillColor('#000000').text(fitLine(doc, pl.code, w), x, y, { lineBreak: false })
          y += (pl.code.length > 8 ? 11 : 15) * 1.25
        }
        doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#111111')
        for (const l of wrapLines(doc, pl.name, w, 2)) { doc.text(l, x, y, { lineBreak: false }); y += 8.5 * 1.25 }
        const path = pathOf(tree, pl.id).slice(0, -1).join(' › ')
        if (path) {
          y += 1
          doc.font('Helvetica').fontSize(6.5).fillColor('#444444')
          for (const l of wrapLines(doc, path, w, 2)) { doc.text(l, x, y, { lineBreak: false }); y += 6.5 * 1.3 }
        }
        const { n, dark } = qrModules(placeLabelUrl(pl.id))
        const u = (side * MM) / n
        const qx = (s.x + p.w - pad - side) * MM
        const qy = (s.y + (p.h - side) / 2) * MM
        for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (dark(r, c)) doc.rect(qx + c * u, qy + r * u, u, u)
        doc.fillColor('#000000').fill()
      })
      doc.end()
    })
    const top = tree.find((x) => x.id === placeId)
    return { ok: true, pdf, count: list.length, filename: `etiquettes_${(top?.code ?? `lieu-${placeId}`).toLowerCase()}.pdf` }
  // eslint-disable-next-line pem-i18n/no-silent-catch -- logged (logError) and answered as « db »
  } catch (e) {
    void logError('place labels: labels pdf', e)
    return { error: 'db' }
  }
}

// ── The list / report (QrLabels.md §15) ─────────────────────────────────────────────────────────────────────

export type ExportKind = 'all' | 'equipment' | 'material' | 'works'

const csvCell = (v: unknown) => {
  const s = v == null ? '' : String(v)
  return /[",;\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

/**
 * What a place holds (and, with `deep`, everything below it), as CSV (Excel, the insurer, the accountant) or a PDF
 * list (the sheet taped inside the lid). `labels` carries the screen's words (headers, kinds), so the file follows
 * the viewer's language.
 */
export async function exportPlaceList(input: {
  placeId: number; deep: boolean; kind: ExportKind; format: 'csv' | 'pdf'
  labels: { place: string; kind: string; name: string; qty: string; state: string; year: string; work: string; equipment: string; material: string; untitled: string; out?: string; conditions: Record<string, string> }
}): Promise<{ ok: true; content: string; mime: string; filename: string; base64: boolean } | Err> {
  const g = await guardTeam()
  if ('error' in g) return g
  const tree = await studioTree(g.sb)
  if ('error' in tree) return tree
  if (!tree.some((p) => p.id === input.placeId)) return { error: 'not_found' }
  const places = input.deep ? withDescendants(tree, input.placeId) : tree.filter((p) => p.id === input.placeId)
  const ids = places.map((p) => p.id)
  const L = input.labels
  type Row = { place: string; code: string; kind: string; name: string; qty: string; state: string; year: string }
  const rows: Row[] = []
  const where = (id: number) => { const p = tree.find((x) => x.id === id); return { place: pathOf(tree, id).join(' › '), code: p?.code ?? '' } }

  if (input.kind !== 'works') {
    const { data, error } = await g.sb.from('stock_item').select('name, category, quantity, unit, place_id, condition, acquired_on, acquired_precision, acquired_circa')
      .in('place_id', ids).order('name').limit(5000)
    if (error) return dbError('export stock', error)
    for (const s of (data ?? []) as { name: string; category: string | null; quantity: number; unit: string; place_id: number; condition: string | null; acquired_on: string | null; acquired_precision: string | null; acquired_circa: boolean | null }[]) {
      const isEq = s.category === 'Équipement'
      if (input.kind === 'equipment' && !isEq) continue
      if (input.kind === 'material' && isEq) continue
      rows.push({ ...where(s.place_id), kind: isEq ? L.equipment : (s.category || L.material), name: s.name,
        qty: `${s.quantity}${s.unit ? ` ${s.unit}` : ''}`, state: s.condition ? (L.conditions[s.condition] ?? s.condition) : '', year: s.acquired_on ? formatDated(s.acquired_on, s.acquired_precision === 'day' || !s.acquired_precision ? 'year' : s.acquired_precision, s.acquired_circa, 'fr-FR') : '' })
    }
  }
  if (input.kind === 'all' || input.kind === 'works') {
    // Works stored here, and works taken out of a place here (« Sorties », listed under the box they left with
    // « sorti de … » in the state column) — the same split as the screen (listPlaceWorks / listPlaceWorksOut).
    const inList = `(${ids.join(',')})`
    const { data, error } = await g.sb.from('Oeuvres').select('OeuvreID, Titre, "Année", annee_precision, annee_circa, place_id, home_place_id')
      .or(`place_id.in.${inList},home_place_id.in.${inList}`).is('deleted_at', null).order('OeuvreID').limit(5000)
    if (error) return dbError('export works', error)
    for (const o of (data ?? []) as { OeuvreID: number; Titre: string | null; Année: string | null; annee_precision: string | null; annee_circa: boolean | null; place_id: number | null; home_place_id: number | null }[]) {
      const out = o.home_place_id != null && ids.includes(o.home_place_id)
      const at = out ? o.home_place_id! : o.place_id!
      rows.push({ ...where(at), kind: L.work, name: `#${o.OeuvreID} ${o.Titre || L.untitled}`, qty: out ? '' : '1',
        state: out ? (L.out ?? '') : '', year: o.Année ? formatAnnee(o.Année, o.annee_precision, o.annee_circa, 'fr-FR') : '' })
    }
  }
  rows.sort((a, b) => a.place.localeCompare(b.place, 'fr') || a.kind.localeCompare(b.kind, 'fr') || a.name.localeCompare(b.name, 'fr', { numeric: true }))
  const top = tree.find((x) => x.id === input.placeId)
  const base = `liste_${(top?.code ?? `lieu-${input.placeId}`).toLowerCase()}`

  if (input.format === 'csv') {
    const head = [L.place, 'Code', L.kind, L.name, L.qty, L.state, L.year]
    const body = rows.map((r) => [r.place, r.code, r.kind, r.name, r.qty, r.state, r.year].map(csvCell).join(';'))
    // BOM so Excel reads the accents.
    return { ok: true, content: `﻿${[head.map(csvCell).join(';'), ...body].join('\n')}`, mime: 'text/csv;charset=utf-8', filename: `${base}.csv`, base64: false }
  }

  const PDFDocument = (await import('pdfkit')).default
  try {
    const pdf = await new Promise<string>((resolve, reject) => {
      const doc = new PDFDocument({ size: 'A4', margin: 40, autoFirstPage: true })
      const chunks: Buffer[] = []
      doc.on('data', (c: Buffer) => chunks.push(c))
      doc.on('end', () => resolve(Buffer.concat(chunks).toString('base64')))
      doc.on('error', reject)
      doc.font('Helvetica-Bold').fontSize(16).text(`${top?.code ? `${top.code} · ` : ''}${top?.name ?? ''}`)
      doc.font('Helvetica').fontSize(9).fillColor('#555555').text(pathOf(tree, input.placeId).join(' › '))
      doc.moveDown(0.6)
      let lastPlace = ''
      for (const r of rows) {
        if (doc.y > 780) doc.addPage()
        if (r.place !== lastPlace) {
          lastPlace = r.place
          doc.moveDown(0.4).font('Helvetica-Bold').fontSize(10).fillColor('#000000').text(`${r.code ? `${r.code} — ` : ''}${r.place}`)
        }
        const extra = [r.qty !== '1' ? r.qty : '', r.state, r.year].filter(Boolean).join(' · ')
        doc.font('Helvetica').fontSize(9).fillColor('#111111').text(`${r.kind} — ${r.name}${extra ? `  (${extra})` : ''}`, { indent: 10 })
      }
      if (!rows.length) doc.font('Helvetica').fontSize(10).text('—')
      doc.end()
    })
    return { ok: true, content: pdf, mime: 'application/pdf', filename: `${base}.pdf`, base64: true }
  // eslint-disable-next-line pem-i18n/no-silent-catch -- logged (logError) and answered as « db »
  } catch (e) {
    void logError('place labels: export pdf', e)
    return { error: 'db' }
  }
}

// ── The tidy-up session's scans (QrLabels.md §14; the door `place_works`) ───────────────────────────────────

export type ScanLine = { line: string; work_id: number; place_id: number | null; scanned_at: string }
export type ScanAnswer = {
  line: string; work_id: number
  outcome: 'moved' | 'already_there' | 'taken_out' | 'already_out' | 'refused'
  reason?: string; place_id?: number | null; was?: number | null; home_place_id?: number | null; moved_by?: string | null
}

/** Sends scans held on the phone. Each line gets its own answer; a line sent twice is applied once. */
export async function sendPlaceScans(lines: ScanLine[]): Promise<{ rows: ScanAnswer[]; names: Record<number, string> } | Err> {
  const g = await guardTeam()
  if ('error' in g) return g
  const rows = (Array.isArray(lines) ? lines : []).slice(0, 500).filter((l) => typeof l?.line === 'string' && Number.isInteger(l.work_id))
    .map((l) => ({ line: l.line.slice(0, 64), work_id: l.work_id, place_id: Number.isInteger(l.place_id) ? l.place_id : null, scanned_at: l.scanned_at }))
  if (!rows.length) return { rows: [], names: {} }
  const { data, error } = await g.sb.rpc('place_works', { p_rows: rows })
  if (error) return dbError('place_works', error)
  const r = (data ?? {}) as { rows?: ScanAnswer[]; refused?: string }
  if (r.refused === 'forbidden') return { error: 'forbidden' }
  if (!Array.isArray(r.rows)) return dbError('place_works: unexpected reply', data)
  // Names for the lines (« → MRS-1-3 », « était : Atelier »): codes first, else the place name.
  const ids = new Set<number>()
  for (const a of r.rows) for (const v of [a.place_id, a.was, a.home_place_id]) if (typeof v === 'number') ids.add(v)
  const names: Record<number, string> = {}
  if (ids.size) {
    const { data: ps } = await g.sb.from('place').select('id, name, code').in('id', [...ids])
    for (const p of (ps ?? []) as { id: number; name: string; code: string | null }[]) names[p.id] = p.code ?? p.name
  }
  return { rows: r.rows, names }
}

/** Code (or name) and path of one place, for the session header. */
export async function placeHeader(id: number): Promise<{ id: number; label: string; path: string } | Err> {
  const g = await guardTeam()
  if ('error' in g) return g
  const tree = await studioTree(g.sb)
  if ('error' in tree) return tree
  const p = tree.find((x) => x.id === id)
  if (!p) return { error: 'not_found' }
  return { id, label: p.code ? `${p.code} · ${p.name}` : p.name, path: pathOf(tree, id).join(' › ') }
}
