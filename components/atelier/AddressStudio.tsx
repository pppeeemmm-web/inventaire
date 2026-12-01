'use client'

// « En faire un atelier » on a saved address (docs/archive/design/2026-11-29/ActiveStudios.md). Admin only — the parent shows
// it to the admin, the door refuses anyone else. One studio per address: when one exists, its name and a link to it.
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useI18n } from '@/lib/i18n/context'
import type { DictKey } from '@/lib/i18n/dictionary'
import { toast } from '@/lib/ui/toast'
import { PhoneSheet } from '@/components/shared/phone/PhoneSheet'
import { placeLabelUrl } from '@/lib/atelier/place-label-url'
import { makeStudio, studioOfAddress } from '@/app/atelier/(portal)/stock/studio-actions'
import { refreshPeriodSource } from '@/lib/atelier/use-period-source'

const field = { width: '100%', minHeight: 44, fontSize: 16, padding: '8px 10px', border: '1px solid var(--bd)', borderRadius: 8, background: 'var(--bg0)', color: 'var(--tx)' } as const

type Draft = { name: string; code: string; from: string; until: string; period: boolean; periodTouched: boolean; periodName: string; periodNameTouched: boolean }

export function AddressStudio({ addressId, town }: { addressId: number; town: string | null }) {
  const { t } = useI18n()
  const [studio, setStudio] = useState<{ id: number; name: string } | null | undefined>(undefined)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let live = true
    void studioOfAddress(addressId).then((r) => { if (live) setStudio('error' in r ? undefined : r.studio) })
    return () => { live = false }
  }, [addressId])

  const where = town?.trim() || ''
  const periodDefault = (from: string) => t('as_period_default').replace('{town}', where).replace('{year}', from.slice(0, 4)).replace(/\s+/g, ' ').trim()
  const open = () => setDraft({
    name: where ? t('as_name_default').replace('{town}', where) : t('as_name_fallback'),
    code: '', from: '', until: '', period: false, periodTouched: false, periodName: '', periodNameTouched: false,
  })
  const setFrom = (from: string) => {
    if (!draft) return
    setDraft({
      ...draft, from,
      // A start date ticks « Commencer une période ici » until Pem unticks it himself.
      period: draft.periodTouched ? draft.period : !!from,
      periodName: draft.periodNameTouched ? draft.periodName : (from ? periodDefault(from) : ''),
    })
  }
  const badRange = !!draft?.from && !!draft?.until && draft.until < draft.from
  const needsStart = !!draft?.period && !draft.from

  const create = async () => {
    if (!draft || badRange || needsStart || (draft.period && !draft.periodName.trim())) return
    setBusy(true)
    const r = await makeStudio({
      addressId, name: draft.name, code: draft.code || null, from: draft.from || null, until: draft.until || null,
      periodName: draft.period ? draft.periodName : null,
    })
    setBusy(false)
    if ('error' in r) {
      toast.error(t('as_error').replace('{e}', t(`as_err_${r.error}` as DictKey).replace('{name}', r.detail ?? '')))
      return
    }
    toast.success(r.period ? t('as_created_period') : t('as_created'))
    // The new studio and its period reach the drawer, phone record, filters and reports without a reload.
    void refreshPeriodSource()
    setStudio({ id: r.studio.id, name: r.studio.name })
    setDraft(null)
  }

  if (studio === undefined) return null
  return (
    <div style={{ marginTop: 10, display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }} data-testid="address-studio" data-address-id={addressId}>
      {studio ? (
        <>
          <span className="t-mono-sm" style={{ color: 'var(--tx2, var(--tx))' }}>{t('as_exists').replace('{name}', studio.name)}</span>
          <Link href={placeLabelUrl(studio.id)} className="btn ghost sm" style={{ minHeight: 44, display: 'inline-flex', alignItems: 'center' }}>{t('as_open_equipment')}</Link>
        </>
      ) : (
        <button type="button" className="btn ghost sm" data-testid="address-make-studio" style={{ minHeight: 44 }} onClick={open}>{t('as_make')}</button>
      )}
      {draft ? (
        <PhoneSheet
          title={t('as_make_title')}
          onClose={() => setDraft(null)}
          testId="address-studio-sheet"
          footer={<button type="button" className="btn primary" data-testid="address-studio-create" disabled={busy || !draft.name.trim() || badRange || needsStart || (draft.period && !draft.periodName.trim())} onClick={() => void create()} style={{ width: '100%', minHeight: 48 }}>{t('as_create')}</button>}
        >
          <p className="t-mono-sm" style={{ color: 'var(--tx3)', margin: '0 0 10px' }}>{t('as_make_hint')}</p>
          <label className="t-eyebrow" style={{ color: 'var(--tx3)', display: 'block' }}>{t('as_name')}</label>
          <input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} style={field} data-testid="address-studio-name" />
          <label className="t-eyebrow" style={{ color: 'var(--tx3)', display: 'block', marginTop: 10 }}>{t('as_code')}</label>
          <input value={draft.code} autoCapitalize="characters" autoCorrect="off" spellCheck={false} onChange={(e) => setDraft({ ...draft, code: e.target.value })} style={{ ...field, fontFamily: 'ui-monospace, Menlo, monospace', fontWeight: 700, textTransform: 'uppercase' }} />
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 10 }}>
            <label style={{ flex: '1 1 140px', minWidth: 0 }}>
              <span className="t-eyebrow" style={{ color: 'var(--tx3)', display: 'block' }}>{t('as_from')}</span>
              <input type="date" value={draft.from} onChange={(e) => setFrom(e.target.value)} style={field} data-testid="address-studio-from" />
            </label>
            <label style={{ flex: '1 1 140px', minWidth: 0 }}>
              <span className="t-eyebrow" style={{ color: 'var(--tx3)', display: 'block' }}>{t('as_until')}</span>
              <input type="date" value={draft.until} onChange={(e) => setDraft({ ...draft, until: e.target.value })} style={field} data-testid="address-studio-until" />
            </label>
          </div>
          <p className="t-mono-sm" style={{ color: badRange ? 'var(--rust)' : 'var(--tx3)', margin: '6px 0 0' }}>{badRange ? t('as_err_bad_range') : t('as_dates_hint')}</p>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, minHeight: 44, marginTop: 8, fontSize: 15 }}>
            <input type="checkbox" checked={draft.period} data-testid="address-studio-period" onChange={(e) => setDraft({ ...draft, period: e.target.checked, periodTouched: true, periodName: draft.periodName || (draft.from ? periodDefault(draft.from) : '') })} style={{ width: 22, height: 22, flexShrink: 0 }} />
            {t('as_period')}
          </label>
          {draft.period ? (
            <>
              <p className="t-mono-sm" style={{ color: 'var(--tx3)', margin: '0 0 6px' }}>{t('as_period_hint')}</p>
              <label className="t-eyebrow" style={{ color: 'var(--tx3)', display: 'block' }}>{t('as_period_name')}</label>
              <input value={draft.periodName} onChange={(e) => setDraft({ ...draft, periodName: e.target.value, periodNameTouched: true })} style={field} data-testid="address-studio-period-name" />
              {needsStart ? <p className="t-mono-sm" style={{ color: 'var(--rust)', margin: '6px 0 0' }}>{t('as_period_needs_start')}</p> : null}
            </>
          ) : null}
        </PhoneSheet>
      ) : null}
    </div>
  )
}
