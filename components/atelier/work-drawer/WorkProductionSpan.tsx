'use client'

import { useEffect, useState } from 'react'
import { useI18n } from '@/lib/i18n/context'
import { toast } from '@/lib/ui/toast'
import { setProductionDate, setProductionOrigin } from '@/app/atelier/works/production-actions'
import DatedInput from '@/components/shared/DatedInput'
import { asPrecision, formatDated, EMPTY_DATED, type Dated } from '@/lib/dated'

/** What the origin door returns (app/atelier/works/production-actions.ts › setProductionOrigin). */
type SavedOrigin = Extract<Awaited<ReturnType<typeof setProductionOrigin>>, { ok: true }>['saved']

type PDate = Dated

/** Stored → the box's value; a null precision is a full day (as the trigger writes it). */
function toPartial(on: string | null | undefined, precision: string | null | undefined, circa?: boolean | null): PDate {
  const day = on?.slice(0, 10) || null
  return { on: day, precision: day ? asPrecision(precision) ?? 'day' : null, circa: !!circa && !!day }
}
const sameDate = (a: PDate, b: PDate) => a.on === b.on && (a.on ? a.precision === b.precision && a.circa === b.circa : true)

/** 'YYYY-MM-DD' as a local calendar day (no UTC shift). */
function parseDay(day: string | null | undefined): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(day ?? '')
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null
}

function daysBetween(a: Date, b: Date): number {
  return Math.max(0, Math.round((b.getTime() - a.getTime()) / 86400000))
}

/**
 * Production span for a work. Ticking Catalogué or Archive artiste ends production (trigger,
 * supabase/sql/oeuvres_production_span.sql), un-ticking reopens it. Start and end can be set by hand
 * (admin; start owner 2026-11-03, end + year / month / day TODO 3–4 2026-11-14), each saved on its
 * own, outside the drawer's dirty baseline. Days are counted only when both ends are full days.
 */
export function WorkProductionSpan({
  oeuvreId,
  startedOn,
  startedPrecision,
  startedCirca,
  completedOn,
  completedPrecision,
  completedCirca,
  origin,
  year,
  yearPrecision,
  yearCirca,
  inProduction,
  editable = false,
  canAnswerFound,
  onSaved,
}: {
  oeuvreId: number
  startedOn: string | null | undefined
  startedPrecision?: string | null
  startedCirca?: boolean | null
  completedOn: string | null | undefined
  completedPrecision?: string | null
  completedCirca?: boolean | null
  origin: 'new' | 'found' | null | undefined
  /** The work's « Année » (YYYY-MM-DD or YYYY…) with its precision and « c. »: prefills the found year. */
  year?: string | null
  yearPrecision?: string | null
  yearCirca?: boolean | null
  inProduction: boolean
  editable?: boolean
  /** False while the card has unsaved edits: the found answers change the stage and the year, so save the card first. */
  canAnswerFound?: () => boolean
  /** The new / found door's saved fields, for the open work's list (no page refresh). `resync`: the card reloads
   *  its fields from the saved row (the found answers changed fields the card holds: year, stage). */
  onSaved?: (saved: Partial<SavedOrigin>, opts?: { resync?: boolean }) => void
}) {
  const { t, lang } = useI18n()
  const locale = lang === 'en' ? 'en-GB' : 'fr-FR'
  const [start, setStart] = useState<PDate>(() => toPartial(startedOn, startedPrecision, startedCirca))
  const [end, setEnd] = useState<PDate>(() => toPartial(completedOn, completedPrecision, completedCirca))
  const [startDraft, setStartDraft] = useState<PDate>(() => toPartial(startedOn, startedPrecision, startedCirca))
  const [endDraft, setEndDraft] = useState<PDate>(() => toPartial(completedOn, completedPrecision, completedCirca))
  const [draftOk, setDraftOk] = useState({ start: true, end: true })
  const [busy, setBusy] = useState(false)
  const [org, setOrg] = useState(origin ?? null)
  useEffect(() => setOrg(origin ?? null), [oeuvreId, origin])
  // « Ancienne — retrouvée » on a work that was not (FoundWorkFlow.md): ask the year and « Terminée ? » first.
  const [askFound, setAskFound] = useState(false)
  // The found year: a year or a decade, « c. » allowed, through the shared box (CircaAndProvenance.md §6).
  const [foundYear, setFoundYear] = useState<Dated>(EMPTY_DATED)
  const [foundYearOk, setFoundYearOk] = useState(true)
  useEffect(() => {
    setAskFound(false)
    const m = /^(\d{4})/.exec(year ?? '')
    setFoundYear(m ? { on: `${m[1]}-01-01`, precision: asPrecision(yearPrecision) === 'decade' ? 'decade' : 'year', circa: !!yearCirca } : EMPTY_DATED)
    setFoundYearOk(true)
  }, [oeuvreId, year, yearPrecision, yearCirca])

  useEffect(() => {
    const s = toPartial(startedOn, startedPrecision, startedCirca)
    const e = toPartial(completedOn, completedPrecision, completedCirca)
    setStart(s)
    setEnd(e)
    setStartDraft(s)
    setEndDraft(e)
  }, [oeuvreId, startedOn, startedPrecision, startedCirca, completedOn, completedPrecision, completedCirca])

  const label = (d: PDate) => formatDated(d.on, d.precision, d.circa, locale, { monthStyle: 'short' })
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const startDay = start.precision === 'day' ? parseDay(start.on) : null
  const endDay = end.precision === 'day' ? parseDay(end.on) : null

  let text: string | null = null
  if (start.on && end.on) {
    text = startDay && endDay
      ? t('wf_production_span_fmt').replace('{start}', label(start)).replace('{end}', label(end)).replace('{days}', String(daysBetween(startDay, endDay)))
      : t('wf_production_span_nodays_fmt').replace('{start}', label(start)).replace('{end}', label(end))
  } else if (start.on) {
    text = startDay
      ? t('wf_production_open_fmt').replace('{start}', label(start)).replace('{days}', String(daysBetween(startDay, today)))
      : t('wf_production_open_nodays_fmt').replace('{start}', label(start))
  } else if (end.on) {
    text = t('wf_production_end_only_fmt').replace('{end}', label(end))
  } else if (inProduction) {
    text = t('wf_production_unknown_open')
  }
  if (!text && !editable && org !== 'found') return null

  async function saveOrigin(next: 'new' | 'found', finished?: boolean) {
    const answers = next === 'found' && finished != null
    if (answers) {
      if (canAnswerFound && !canAnswerFound()) return void toast.error(t('wf_found_save_card_first'))
      if (!foundYearOk) return void toast.error(t('wf_found_year_bad'))
    }
    setBusy(true)
    try {
      const res = await setProductionOrigin(oeuvreId, next, answers ? { finished: !!finished, year: foundYear.on ? foundYear : null } : undefined)
      if ('error' in res) return void toast.error(`${t('error_prefix')} ${res.error}`)
      setOrg(res.saved.production_origin)
      const s = toPartial(res.saved.production_started_on, res.saved.production_started_precision, res.saved.production_started_circa)
      setStart(s)
      setStartDraft(s)
      const e = toPartial(res.saved.production_completed_on, res.saved.production_completed_precision, res.saved.production_completed_circa)
      setEnd(e)
      setEndDraft(e)
      setAskFound(false)
      onSaved?.(res.saved, { resync: answers })
      toast.success(t('wf_origin_saved'))
      if ('needsPhoto' in res && res.needsPhoto) toast.info(t('wf_found_needs_photo'))
    } finally {
      setBusy(false)
    }
  }

  async function save(which: 'start' | 'end') {
    setBusy(true)
    try {
      const res = await setProductionDate(oeuvreId, which, which === 'start' ? startDraft : endDraft)
      if ('error' in res) {
        const msg =
          res.error === 'start_after_end' ? t('wf_production_start_after_end')
          : res.error === 'date' ? t('wf_production_start_invalid')
          : `${t('error_prefix')} ${res.error}`
        toast.error(msg)
        return
      }
      const saved = toPartial(res.on, res.precision, res.circa)
      // The end may have filled an empty « Année » (database rule): the card and the list row take the year now.
      const yearPatch = { Année: res.annee, annee_precision: res.annee_precision, annee_circa: res.annee_circa }
      onSaved?.(
        which === 'start'
          ? { ...yearPatch, production_started_on: res.on, production_started_precision: res.precision === 'day' ? null : res.precision, production_started_circa: res.circa }
          : { ...yearPatch, production_completed_on: res.on, production_completed_precision: res.precision === 'day' ? null : res.precision, production_completed_circa: res.circa },
        {
          resync:
            (year ?? null) !== (res.annee ?? null)
            || (yearPrecision ?? null) !== (res.annee_precision ?? null)
            || !!yearCirca !== !!res.annee_circa,
        },
      )
      if (which === 'start') {
        setStart(saved)
        setStartDraft(saved)
      } else {
        setEnd(saved)
        setEndDraft(saved)
      }
      toast.success(t(which === 'start' ? 'wf_production_start_saved' : 'wf_production_end_saved'))
    } finally {
      setBusy(false)
    }
  }

  const field = (which: 'start' | 'end') => {
    const draft = which === 'start' ? startDraft : endDraft
    const dirty = draftOk[which] && !sameDate(draft, which === 'start' ? start : end)
    return (
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
        <label className="t-mono-sm" style={{ fontSize: 10, color: 'var(--tx3)', display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
          <span style={{ minWidth: 110 }}>{t(which === 'start' ? 'wf_production_start_label' : 'wf_production_end_label')}</span>
          <DatedInput
            label={t(which === 'start' ? 'wf_production_start_label' : 'wf_production_end_label')}
            value={draft}
            disabled={busy}
            onChange={(d) => (which === 'start' ? setStartDraft : setEndDraft)(d)}
            onValidity={(ok) => setDraftOk((v) => ({ ...v, [which]: ok }))}
            onEnter={() => { if (dirty) void save(which) }}
            testId={which === 'start' ? 'work-production-start' : 'work-production-end'}
            inputStyle={{ fontSize: 12, width: 170, flex: '0 1 170px' }}
          />
        </label>
        {dirty ? (
          <button
            type="button"
            className="btn sm"
            disabled={busy}
            onClick={() => void save(which)}
            data-testid={which === 'start' ? 'work-production-start-save' : 'work-production-end-save'}
            style={{ minHeight: 44 }}
          >
            {t('wf_production_start_save')}
          </button>
        ) : null}
      </div>
    )
  }

  return (
    <div data-testid="work-production-span" style={{ marginTop: 4 }}>
      {text || org === 'found' ? (
        <div className="t-mono-sm" style={{ fontSize: 11, color: 'var(--tx2)' }}>
          <span style={{ color: 'var(--tx3)' }}>{t('wf_production_label')} · </span>
          {text}
          {org === 'found' ? <span style={{ color: 'var(--tx3)' }}>{text ? ' · ' : ''}{t('wf_production_origin_found')}</span> : null}
        </div>
      ) : null}
      {editable ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 6 }}>
          <div role="group" aria-label={t('session_origin_label')} style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)', gap: 8, maxWidth: 520 }}>
            {(['new', 'found'] as const).map((o) => (
              <button
                key={o}
                type="button"
                className="btn ghost sm"
                aria-pressed={org === o}
                disabled={busy}
                data-testid={`work-production-origin-${o}`}
                onClick={() => (org === o ? undefined : o === 'found' ? setAskFound(true) : void saveOrigin(o))}
                style={{ minHeight: 44, whiteSpace: 'normal', background: org === o ? 'var(--ac)' : undefined, color: org === o ? 'var(--bg0)' : undefined }}
              >
                {t(o === 'new' ? 'wf_origin_new' : 'wf_origin_found')}
              </button>
            ))}
          </div>
          {askFound && org !== 'found' ? (
            <div data-testid="work-production-found" style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)', gap: 8, maxWidth: 520 }}>
              <label className="t-mono-sm" style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 11, minWidth: 0 }}>
                {t('wf_found_year')}
                <DatedInput label={t('wf_found_year')} value={foundYear} disabled={busy} precisions={['decade', 'year']}
                  onChange={setFoundYear} onValidity={setFoundYearOk}
                  testId="work-production-found-year" inputStyle={{ minHeight: 44, fontSize: 16, padding: '6px 8px', width: '100%' }} />
              </label>
              <div role="group" aria-label={t('wf_found_finished')} className="t-mono-sm" style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 11, minWidth: 0 }}>
                {t('wf_found_finished')}
                <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)', gap: 4 }}>
                  {([true, false] as const).map((v) => (
                    <button key={String(v)} type="button" className="btn ghost sm" disabled={busy}
                      data-testid={`work-production-found-${v ? 'yes' : 'no'}`} onClick={() => void saveOrigin('found', v)} style={{ minHeight: 44 }}>
                      {t(v ? 'wf_found_yes' : 'wf_found_no')}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : null}
          <span className="t-mono-sm" style={{ fontSize: 10, color: 'var(--tx3)' }}>{t('wf_origin_saved_on_tap')}</span>
          {field('start')}
          {field('end')}
          <span className="t-mono-sm" style={{ fontSize: 10, color: 'var(--tx3)' }}>{t('wf_production_start_hint')}</span>
        </div>
      ) : null}
    </div>
  )
}
