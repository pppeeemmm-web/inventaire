// « Compléter » pass (Pem « OK » 2026-11-28; replaces the planned « measuring pass », folds in the year pass): the works
// missing one field — `?field=year|dims|tech|support|title` — one at a time, on the phone. The set is the Overview
// health line's own (`whereGap`, lib/atelier/health-gaps.ts), so « n restantes » and the card say the same number,
// both asked of the database (principle 7). One page of 20 (principle 5); « Je ne sais pas » rides in `?skip=` so the
// next page moves on. Order: year = the Therapeia / Paréidolie selection, then the drawings by technique, then the
// rest (the year pass's order); dimensions = the most recent works first (2026, 2025, 2024 — week-1 report §2);
// the others = newest work first. Saves go through saveWork (the work card's door). Admin only, like the year pass.

import { createClient } from '@/lib/supabase/server'
import { whereGap, isCompleteField, type CompleteField } from '@/lib/atelier/health-gaps'
import { CompletePassClient, type CompleteWork } from '@/components/atelier/complete/CompletePassClient'

export const dynamic = 'force-dynamic'

/** The selection's works still without a year (2026-11-27 proposal, Pem chooses). */
const SELECTION = [1493, 1846, 1870, 1862, 1416, 1844, 1840, 1492, 1501, 1308, 1868]
/** Drawing techniques, the dossiers' strongest card (report §2.1). The year mode lists them by technique id, then work id. */
const DRAWING = ['Crayons', 'Encre noire', 'Graphite', 'Pastel', 'Pierre noire', 'Feutre', 'Scratchboard', 'Marker', 'Sanguine', 'Encre couleur', 'Lavis brun', 'Fusain liquide']
const PAGE = 20

type Row = {
  OeuvreID: number; Titre: string | null; Hauteur: string | null; Largeur: string | null; Profondeur: string | null
  txtImageNameLink: string | null; Technique: number | null; Support: number | null; Année: string | null
  annee_precision: string | null; annee_circa: boolean | null
}

export default async function CompletePage({ searchParams }: { searchParams: Promise<{ field?: string; skip?: string }> }) {
  const { field: fieldRaw, skip: skipRaw } = await searchParams
  const field: CompleteField = isCompleteField(fieldRaw) ? fieldRaw : 'year'
  const skip = (skipRaw ?? '').split(',').map(Number).filter((n) => Number.isInteger(n) && n > 0).slice(0, 500)
  const supabase = await createClient()
  const { data: isAdmin } = await supabase.rpc('is_admin')
  if (isAdmin !== true) return <CompletePassClient field={field} works={[]} remaining={0} skipped={skip} techniques={[]} supports={[]} adminOnly />

  const cols = 'OeuvreID, Titre, Hauteur, Largeur, Profondeur, txtImageNameLink, Technique, Support, "Année", annee_precision, annee_circa'
  const base = () => {
    let q = whereGap(supabase.from('Oeuvres').select(cols).is('deleted_at', null), field)
    if (skip.length) q = q.not('OeuvreID', 'in', `(${skip.join(',')})`)
    return q
  }
  const [{ data: techs }, { data: sups }, { count }] = await Promise.all([
    supabase.from('Technique').select('TechniqueID, Technique'),
    supabase.from('Support').select('SupportID, Support'),
    whereGap(supabase.from('Oeuvres').select('OeuvreID', { count: 'exact', head: true }).is('deleted_at', null), field),
  ])
  const techName = new Map((techs ?? []).map((t) => [t.TechniqueID as number, (t.Technique as string | null) ?? '']))
  const supName = new Map((sups ?? []).map((s) => [s.SupportID as number, (s.Support as string | null) ?? '']))

  const rows: Row[] = []
  const take = async (q: ReturnType<typeof base>) => {
    if (rows.length >= PAGE) return
    const { data } = await q.limit(PAGE - rows.length)
    for (const r of (data ?? []) as unknown as Row[]) if (!rows.some((x) => x.OeuvreID === r.OeuvreID)) rows.push(r)
  }
  if (field === 'year') {
    const drawingIds = (techs ?? []).filter((t) => DRAWING.includes(String(t.Technique))).map((t) => t.TechniqueID as number)
    await take(base().in('OeuvreID', SELECTION))
    if (drawingIds.length) await take(base().in('Technique', drawingIds).order('Technique').order('OeuvreID'))
    await take(base().order('OeuvreID'))
  } else if (field === 'dims') {
    await take(base().order('Année', { ascending: false, nullsFirst: false }).order('OeuvreID', { ascending: false }))
  } else {
    await take(base().order('OeuvreID', { ascending: false }))
  }

  // The work's themes and groups go back with each save as they are (saveWork writes a whole record; an absent list
  // would read as « emptied »).
  const ids = rows.map((r) => r.OeuvreID)
  const [{ data: links }, { data: groupLinks }] = ids.length
    ? await Promise.all([
      supabase.from('oeuvre_theme').select('oeuvre_id, theme_id').in('oeuvre_id', ids),
      supabase.from('working_group_work').select('oeuvre_id, group_id').in('oeuvre_id', ids),
    ])
    : [{ data: [] as { oeuvre_id: number; theme_id: number }[] }, { data: [] as { oeuvre_id: number; group_id: string }[] }]
  const themeIds = [...new Set((links ?? []).map((l) => l.theme_id as number))]
  const { data: themes } = themeIds.length ? await supabase.from('theme').select('id, name').in('id', themeIds) : { data: [] as { id: number; name: string }[] }
  const themeName = new Map((themes ?? []).map((t) => [t.id as number, String(t.name ?? '')]))

  // Year mode hint: the years already known in the same themes (« la série : 2019–2024 »).
  const range = new Map<number, { min: number; max: number; n: number }>()
  if (field === 'year' && themeIds.length) {
    const { data: members } = await supabase.from('oeuvre_theme').select('oeuvre_id, theme_id').in('theme_id', themeIds).limit(5000)
    const memberIds = [...new Set((members ?? []).map((m) => m.oeuvre_id as number))]
    const yearOfWork = new Map<number, number>()
    for (let k = 0; k < memberIds.length; k += 500) {
      const { data: ys } = await supabase.from('Oeuvres').select('OeuvreID, "Année", annee_precision').in('OeuvreID', memberIds.slice(k, k + 500)).not('Année', 'is', null).is('deleted_at', null)
      for (const y of ys ?? []) {
        // A decade (« années 1990 ») is no year to suggest: only real years make a theme's range.
        if ((y as { annee_precision?: string | null }).annee_precision === 'decade') continue
        const n = Number(String((y as { Année: string | null }).Année ?? '').slice(0, 4))
        if (n) yearOfWork.set(y.OeuvreID as number, n)
      }
    }
    for (const m of members ?? []) {
      const y = yearOfWork.get(m.oeuvre_id as number)
      if (!y) continue
      const r = range.get(m.theme_id as number) ?? { min: y, max: y, n: 0 }
      range.set(m.theme_id as number, { min: Math.min(r.min, y), max: Math.max(r.max, y), n: r.n + 1 })
    }
  }

  const works: CompleteWork[] = rows.map((r) => {
    const own = (links ?? []).filter((l) => l.oeuvre_id === r.OeuvreID)
    return {
      id: r.OeuvreID,
      titre: r.Titre,
      image: r.txtImageNameLink,
      techniqueId: r.Technique,
      supportId: r.Support,
      technique: r.Technique != null ? techName.get(r.Technique) ?? '' : '',
      support: r.Support != null ? supName.get(r.Support) ?? '' : '',
      h: r.Hauteur, w: r.Largeur, d: r.Profondeur,
      annee: r.Année,
      anneePrecision: r.annee_precision,
      anneeCirca: !!r.annee_circa,
      inSelection: field === 'year' && SELECTION.includes(r.OeuvreID),
      themeIds: own.map((l) => l.theme_id as number),
      groupIds: (groupLinks ?? []).filter((g) => g.oeuvre_id === r.OeuvreID).map((g) => String(g.group_id)),
      themes: own
        .map((l) => ({ name: themeName.get(l.theme_id as number) ?? '', ...(range.get(l.theme_id as number) ?? { min: 0, max: 0, n: 0 }) }))
        .filter((x) => x.name),
    }
  })
  const byName = (a: { label: string }, b: { label: string }) => a.label.localeCompare(b.label, 'fr')

  // A new page of 20 (or another field) starts a fresh screen: position, count and « Précédente » belong to one page.
  return (
    <CompletePassClient
      key={`${field}:${works.map((w) => w.id).join(',')}`}
      field={field}
      works={works}
      remaining={count ?? 0}
      skipped={skip}
      techniques={(techs ?? []).map((t) => ({ id: t.TechniqueID as number, label: String(t.Technique ?? '') })).sort(byName)}
      supports={(sups ?? []).map((s) => ({ id: s.SupportID as number, label: String(s.Support ?? '') })).sort(byName)}
    />
  )
}
