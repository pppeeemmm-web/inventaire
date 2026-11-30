'use client'

// « Compléter » pass on the phone (Pem « OK » 2026-11-28; the year pass is its « Année » mode): one work at a time —
// its image, #n, title, what is known — then the missing value, « Je ne sais pas », or « ← Précédente » to correct the
// last one. Saves through saveWork, the work card's door: only the typed field is proposed (`__base_json` = the work
// as this screen read it); a field changed elsewhere meanwhile is refused by name, never overwritten; a non-admin
// save would become a proposal (the page itself is admin only). The page brings 20 at a time; at the end of a page it
// reads the next one.

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useI18n } from '@/lib/i18n/context'
import { imageUrl } from '@/lib/data'
import { formatAnnee } from '@/lib/dated'
import { saveWork, createLookup } from '@/app/atelier/works/actions'
import { LookupSelect } from '@/components/atelier/WorkRecordPhone'
import { workSaveErrorToastMessage } from '@/lib/work-save-error'
import { PENDING_LOADED_BASE_FIELD } from '@/lib/work-pending-keys'
import { COMPLETE_FIELDS, type CompleteField } from '@/lib/atelier/health-gaps'
import type { DictKey as AnyDictKey } from '@/lib/i18n/dictionary'

export type CompleteWork = {
  id: number
  titre: string | null
  image: string | null
  techniqueId: number | null
  supportId: number | null
  technique: string
  support: string
  h: string | null
  w: string | null
  d: string | null
  /** `Oeuvres."Année"` as stored (YYYY-01-01) or null. */
  annee: string | null
  /** The year's decade and « c. » (lib/dated.ts): shown with formatAnnee. */
  anneePrecision?: string | null
  anneeCirca?: boolean
  inSelection: boolean
  themeIds: number[]
  groupIds: string[]
  themes: Array<{ name: string; min: number; max: number; n: number }>
}

type Lookup = { id: number; label: string }
/** The form keys this pass writes (saveWork's names), as typed. */
type Vals = Partial<Record<'annee' | 'hauteur' | 'largeur' | 'profondeur' | 'technique' | 'support' | 'titre', string>>
type Done = { id: number; vals: Vals }

const FIELD_LABEL: Record<CompleteField, AnyDictKey> = {
  year: 'cp_field_year', dims: 'cp_field_dims', tech: 'cp_field_tech', support: 'cp_field_support', title: 'cp_field_title',
}

/** The values a work holds now for the fields this pass writes (what the inputs start from). */
function valsOf(w: CompleteWork): Vals {
  return {
    annee: w.annee ? w.annee.slice(0, 4) : '',
    hauteur: w.h ?? '', largeur: w.w ?? '', profondeur: w.d ?? '',
    technique: w.techniqueId != null ? String(w.techniqueId) : '',
    support: w.supportId != null ? String(w.supportId) : '',
    titre: w.titre ?? '',
  }
}

const keysOf = (f: CompleteField): (keyof Vals)[] =>
  f === 'year' ? ['annee'] : f === 'dims' ? ['hauteur', 'largeur', 'profondeur'] : f === 'tech' ? ['technique'] : f === 'support' ? ['support'] : ['titre']

export function CompletePassClient({ field, works, remaining, skipped, techniques, supports, adminOnly = false }: {
  field: CompleteField
  works: CompleteWork[]
  remaining: number
  skipped: number[]
  techniques: Lookup[]
  supports: Lookup[]
  adminOnly?: boolean
}) {
  const { t, lang } = useI18n()
  const router = useRouter()
  const [i, setI] = useState(0)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  const [done, setDone] = useState<Done[]>([])
  const [skips, setSkips] = useState<number[]>(skipped)
  const [tech, setTech] = useState(techniques)
  const [supp, setSupp] = useState(supports)
  /** Correcting the last saved work: its id and the values it now has (the base the save checks against). */
  const [fix, setFix] = useState<Done | null>(null)
  const work = fix ? works.find((w) => w.id === fix.id) ?? null : works[i] ?? null
  const startVals = (w: CompleteWork | null): Vals => (w ? { ...valsOf(w) } : {})
  const [vals, setVals] = useState<Vals>(() => startVals(works[0] ?? null))
  const set = (k: keyof Vals, v: string) => setVals((p) => ({ ...p, [k]: v }))
  const now = new Date().getFullYear()
  const href = (f: CompleteField, s: number[] = []) => `/atelier/complete?field=${f}${s.length ? `&skip=${s.join(',')}` : ''}`

  const label = (v: Vals): string => {
    if (field === 'year') return v.annee ?? ''
    if (field === 'dims') return `${[v.hauteur, v.largeur, v.profondeur].filter(Boolean).join(' × ')} cm`
    if (field === 'tech') return tech.find((x) => String(x.id) === v.technique)?.label ?? ''
    if (field === 'support') return supp.find((x) => String(x.id) === v.support)?.label ?? ''
    return v.titre ?? ''
  }
  /** One-tap answers: the years known in the work's themes, then the last values typed in this pass. */
  const hints = useMemo(() => {
    const out: Vals[] = []
    const seen = new Set<string>()
    const add = (v: Vals) => {
      const k = keysOf(field).map((x) => v[x] ?? '').join('|')
      if (k.replace(/\|/g, '') && !seen.has(k)) { seen.add(k); out.push(v) }
    }
    if (field === 'year') {
      const ys = new Set<number>()
      for (const th of work?.themes ?? []) if (th.n) { ys.add(th.min); ys.add(th.max) }
      for (const y of [...ys].filter((y) => y >= 1900 && y <= now).sort((a, b) => b - a)) add({ annee: String(y) })
    }
    if (field !== 'title') for (const d of [...done].reverse()) add(d.vals)
    return out.slice(0, 6)
  }, [work, done, now, field])

  const nextPage = (extraSkip: number[]) => {
    router.replace(href(field, [...skips, ...extraSkip]))
    router.refresh()
  }
  const advance = (extraSkip: number[] = []) => {
    setMsg(null)
    if (i + 1 >= works.length) { nextPage(extraSkip); return }
    setI(i + 1)
    setVals(startVals(works[i + 1]))
  }

  const complete = (v: Vals): boolean => {
    if (field === 'year') return /^\d{4}$/.test(v.annee ?? '')
    if (field === 'dims') return !!v.hauteur?.trim() && !!v.largeur?.trim()
    if (field === 'tech') return !!v.technique
    if (field === 'support') return !!v.support
    return !!v.titre?.trim()
  }

  const save = async (typed: Vals) => {
    if (!work || busy) return
    const v = { ...vals, ...typed }
    if (field === 'year') {
      const y = Number(v.annee)
      if (!Number.isInteger(y) || y < 1900 || y > now) { setMsg(t('cp_err_year').replace('{max}', String(now))); return }
    }
    if (!complete(v)) return
    // The base = the work as this screen read it (or as this pass last saved it, when correcting).
    const was = { ...valsOf(work), ...(fix?.vals ?? {}) }
    const nul = (x: string | undefined) => (x && x.trim() ? x.trim() : null)
    const base = {
      Titre: nul(was.titre), Année: was.annee ? `${was.annee}-01-01` : null,
      Technique: was.technique ? Number(was.technique) : null, Support: was.support ? Number(was.support) : null,
      Hauteur: nul(was.hauteur), Largeur: nul(was.largeur), Profondeur: nul(was.profondeur),
      themes: work.themeIds.join(','), groups: work.groupIds.join(','),
    }
    const fd = new FormData()
    fd.set('oeuvre_id', String(work.id))
    for (const k of keysOf(field)) fd.set(k, (v[k] ?? '').trim())
    for (const id of work.themeIds) fd.append('themes', String(id))
    for (const id of work.groupIds) fd.append('groups', id)
    fd.set(PENDING_LOADED_BASE_FIELD, JSON.stringify(base))
    setBusy(true)
    const r = await saveWork(fd).catch(() => ({ error: 'cp_err_network' }))
    setBusy(false)
    if ('error' in r) { setMsg(r.error === 'cp_err_network' ? t('cp_err_network') : workSaveErrorToastMessage(r.error, t)); return }
    const saved: Vals = Object.fromEntries(keysOf(field).map((k) => [k, (v[k] ?? '').trim()]))
    if (r.unchanged) { setMsg(t('cp_unchanged').replace('{n}', String(work.id))); if (!fix) advance([work.id]); return }
    if (fix) {
      setDone((d) => d.map((x) => (x.id === fix.id ? { id: fix.id, vals: saved } : x)))
      setFix(null)
      setVals(startVals(works[i] ?? null))
      setMsg(t(r.pending ? 'cp_pending' : 'cp_fixed').replace('{n}', String(work.id)).replace('{v}', label(saved)))
      return
    }
    setDone((d) => [...d, { id: work.id, vals: saved }])
    advance()
    if (r.pending) setMsg(t('cp_pending').replace('{n}', String(work.id)).replace('{v}', label(saved)))
  }
  const skip = () => {
    if (!work) return
    setSkips((s) => [...s, work.id])
    advance([work.id])
  }
  const back = () => {
    const last = done.at(-1)
    if (!last) return
    const w = works.find((x) => x.id === last.id)
    setFix(last)
    setVals({ ...(w ? valsOf(w) : {}), ...last.vals })
    setMsg(null)
  }
  const cancelFix = () => { setFix(null); setVals(startVals(works[i] ?? null)); setMsg(null) }

  async function addLookup(table: 'Technique' | 'Support', name: string) {
    const lbl = name.charAt(0).toUpperCase() + name.slice(1)
    const res = await createLookup(table, lbl)
    if ('error' in res) { setMsg(`${t('error_prefix')} ${res.error}`); return }
    const row = { id: res.id, label: lbl }
    if (table === 'Technique') { setTech((p) => [...p, row].sort((a, b) => a.label.localeCompare(b.label, 'fr'))); set('technique', String(res.id)) }
    else { setSupp((p) => [...p, row].sort((a, b) => a.label.localeCompare(b.label, 'fr'))); set('support', String(res.id)) }
  }

  if (adminOnly) return <main style={wrap}><p>{t('cp_admin_only')}</p></main>

  const left = Math.max(0, remaining - done.length)
  const size = work?.h || work?.w ? `${[work.h, work.w, work.d].filter(Boolean).join(' × ')} cm` : ''
  return (
    <main style={wrap} data-testid="complete-pass" data-field={field}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <Link href="/atelier/overview" aria-label={t('cp_back_overview')} className="btn ghost sm" style={{ minHeight: 44, minWidth: 44, display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>←</Link>
        <h1 style={{ fontSize: 18, margin: 0, flex: 1, minWidth: 0 }}>{t('cp_title')}</h1>
        <span className="t-mono-sm" data-testid="complete-pass-left" style={{ color: 'var(--tx3)' }}>{t('cp_left_fmt').replace('{n}', String(left))}</span>
      </div>
      <nav aria-label={t('cp_fields')} style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
        {COMPLETE_FIELDS.map((f) => (
          <Link key={f} href={href(f)} replace aria-current={f === field ? 'page' : undefined} className={`btn sm${f === field ? ' primary' : ' ghost'}`}
            style={{ minHeight: 44, display: 'inline-flex', alignItems: 'center' }}>{t(FIELD_LABEL[f])}</Link>
        ))}
      </nav>
      {done.length ? <p className="t-mono-sm" style={{ color: 'var(--sage)', margin: '6px 0 0' }}>{t('cp_done_fmt').replace('{n}', String(done.length))}</p> : null}

      {!work ? (
        <p style={{ color: 'var(--tx3)', marginTop: 24 }}>{t('cp_empty')}</p>
      ) : (
        <section style={{ marginTop: 12 }}>
          {work.image ? (
            // eslint-disable-next-line @next/next/no-img-element -- the work's R2 image, through imageUrl()
            <img src={imageUrl(work.image) ?? ''} alt="" style={{ display: 'block', width: '100%', maxHeight: '38dvh', objectFit: 'contain', background: 'var(--bg1)', borderRadius: 8 }} />
          ) : <div style={{ height: 120, border: '1px dashed var(--bd)', borderRadius: 8 }} />}
          <div style={{ marginTop: 8 }}>
            <a href={`/atelier/inventory?work=${work.id}`} style={{ fontSize: 16, color: 'var(--tx)', overflowWrap: 'anywhere' }}>#{work.id} {work.titre?.trim() || t('cp_untitled')}</a>
            {work.inSelection ? <span className="t-mono-sm" style={{ marginLeft: 8, color: 'var(--ac)' }}>{t('cp_in_selection')}</span> : null}
            <div className="t-mono-sm" style={{ color: 'var(--tx2)', marginTop: 2, overflowWrap: 'anywhere' }}>
              {[formatAnnee(work.annee, work.anneePrecision, work.anneeCirca, lang === 'en' ? 'en-GB' : 'fr-FR'), work.technique, work.support, size].filter(Boolean).join(' · ')}
            </div>
            {work.themes.map((th) => (
              <div key={th.name} className="t-mono-sm" style={{ color: 'var(--tx3)' }}>
                {th.name}{field === 'year' && th.n ? ` — ${th.min === th.max ? th.min : `${th.min}–${th.max}`} (${t('cp_dated_fmt').replace('{n}', String(th.n))})` : ''}
              </div>
            ))}
          </div>

          {fix ? <p className="t-mono-sm" style={{ color: 'var(--rust)', margin: '10px 0 0' }}>{t('cp_fixing_fmt').replace('{v}', label(fix.vals))}</p> : null}
          {hints.length ? (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 10 }}>
              {hints.map((h) => (
                <button key={label(h)} type="button" className="btn sm" disabled={busy} onClick={() => void save(h)} style={{ minHeight: 44, minWidth: 64, maxWidth: '100%', overflowWrap: 'anywhere' }}>{label(h)}</button>
              ))}
            </div>
          ) : null}

          <div style={{ marginTop: 10 }}>
            {field === 'year' ? (
              <input value={vals.annee ?? ''} onChange={(e) => set('annee', e.target.value.replace(/\D/g, '').slice(0, 4))} inputMode="numeric"
                placeholder={t('cp_year_ph')} aria-label={t('cp_year_ph')} data-testid="complete-pass-input" style={input} />
            ) : field === 'dims' ? (
              <>
                <span className="t-mono-sm" style={{ color: 'var(--tx3)' }}>{t('wr_field_dims')}</span>
                <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) minmax(0,1fr) minmax(0,0.8fr)', gap: 8, marginTop: 4 }}>
                  <input inputMode="decimal" aria-label={t('cp_dim_h')} placeholder={t('wr_dim_h')} value={vals.hauteur ?? ''} onChange={(e) => set('hauteur', e.target.value)} data-testid="complete-pass-input" style={input} />
                  <input inputMode="decimal" aria-label={t('cp_dim_w')} placeholder={t('wr_dim_w')} value={vals.largeur ?? ''} onChange={(e) => set('largeur', e.target.value)} style={input} />
                  <input inputMode="decimal" aria-label={t('cp_dim_d')} placeholder={t('wr_dim_d')} value={vals.profondeur ?? ''} onChange={(e) => set('profondeur', e.target.value)} style={input} />
                </div>
              </>
            ) : field === 'tech' ? (
              <LookupSelect value={vals.technique ?? ''} rows={tech} onChange={(v) => set('technique', v)} onAdd={(n) => addLookup('Technique', n)} label={t('wr_field_technique')} newLabel={t('wr_new_technique')} testId="complete-pass-input" />
            ) : field === 'support' ? (
              <LookupSelect value={vals.support ?? ''} rows={supp} onChange={(v) => set('support', v)} onAdd={(n) => addLookup('Support', n)} label={t('wr_field_support')} newLabel={t('wr_new_support')} testId="complete-pass-input" />
            ) : (
              <input value={vals.titre ?? ''} onChange={(e) => set('titre', e.target.value)} placeholder={t('wr_field_title')} aria-label={t('wr_field_title')}
                data-testid="complete-pass-input" autoCapitalize="sentences" style={input} />
            )}
          </div>
          <button type="button" className="btn primary" disabled={busy || !complete(vals)} onClick={() => void save({})} data-testid="complete-pass-save"
            style={{ width: '100%', minHeight: 48, marginTop: 10 }}>
            {busy ? '…' : t('cp_save')}
          </button>
          <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
            <button type="button" className="btn ghost" disabled={busy || !done.length || !!fix} onClick={back} style={{ flex: 1, minHeight: 44 }}>{t('cp_back')}</button>
            {fix ? (
              <button type="button" className="btn ghost" disabled={busy} onClick={cancelFix} style={{ flex: 1, minHeight: 44 }}>{t('cp_fix_cancel')}</button>
            ) : (
              <button type="button" className="btn ghost" disabled={busy} onClick={skip} data-testid="complete-pass-skip" style={{ flex: 1, minHeight: 44 }}>{t('cp_skip')}</button>
            )}
          </div>
          {msg ? <p role="status" className="t-mono-sm" style={{ marginTop: 10, color: 'var(--tx2)' }}>{msg}</p> : null}
        </section>
      )}
    </main>
  )
}

const wrap = { maxWidth: 560, margin: '0 auto', padding: 'max(12px, env(safe-area-inset-top, 0px)) 16px max(96px, env(safe-area-inset-bottom, 0px))', color: 'var(--tx)' } as const
const input = { width: '100%', minWidth: 0, minHeight: 48, fontSize: 18, padding: '0 12px', border: '1px solid var(--bd)', borderRadius: 8, background: 'var(--bg0)', color: 'var(--tx)', boxSizing: 'border-box' } as const
