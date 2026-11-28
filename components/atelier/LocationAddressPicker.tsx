'use client'

import type { Dispatch, SetStateAction } from 'react'
import { useI18n } from '@/lib/i18n/context'
import type { ContactAddress } from '@/components/atelier/contact-editor-types'

/**
 * Pin a work to ONE of its holding contact's addresses.
 *
 * `Oeuvres.LocalisationID` says WHICH contact holds the work; this says which of that
 * contact's places (`Oeuvres.place_id` ← `contact_place_lines.place_id`, Places phase B). The artist has "Principal" and "Atelier", a gallery
 * can have two sites — without this, every work at a contact is indistinguishable.
 *
 * With zero or one address there is no choice: it shows that address (the DB trigger
 * oeuvre_location_by_stage stores it) or "not specified", never a one-option select.
 */
export function LocationAddressPicker({
  addresses,
  value,
  onChange,
  current,
}: {
  addresses: ContactAddress[]
  value: string
  onChange: Dispatch<SetStateAction<string>>
  /** The work's place when it is not one of the addresses — a studio box (WorksInBoxes.md §7 Q2): shown as the
   *  current choice; picking an address moves the work out of the box. */
  current?: { value: string; text: string } | null
}) {
  const { t } = useI18n()
  const showCurrent = !!current && !addresses.some((a) => String(a.place_id) === current.value)
  if (addresses.length < 2 && !showCurrent) {
    const a = addresses[0]
    return (
      <span style={{ fontSize: 10, color: a ? 'var(--tx)' : 'var(--tx3)', flex: 1, minWidth: 0 }}>
        {a ? [a.label, a.ville].filter(Boolean).join(' — ') : t('custody_address_none')}
      </span>
    )
  }
  return (
    <select
      className="input"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      aria-label={t('wf_location_address_label')}
      style={{
        fontSize: 10,
        width: '100%',
        minWidth: 0,
        flex: 1,
        padding: '4px 6px',
        background: 'var(--bg0)',
        border: '1px solid var(--bd)',
        color: 'var(--tx)',
      }}
    >
      {showCurrent && current ? (
        <option value={current.value}>{t('wf_location_current').replace('{place}', current.text)}</option>
      ) : null}
      <option value="">{t('wf_location_address_any')}</option>
      {addresses.map((a) => (
        <option key={a.id} value={String(a.place_id)}>
          {[a.label, a.ville].filter(Boolean).join(' — ')}
        </option>
      ))}
    </select>
  )
}
