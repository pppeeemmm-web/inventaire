'use client'

import { useI18n } from '@/lib/i18n/context'

/** A red confirm row under a card (delete). */
export function ConfirmRow({ text, yes, onYes, onNo, pending }: { text: string; yes: string; onYes: () => void; onNo: () => void; pending: boolean }) {
  const { t } = useI18n()
  return (
    <div role="alertdialog" aria-label={yes} style={{ marginTop: 8, padding: 10, border: '1px solid var(--rust)', borderRadius: 8, display: 'grid', gap: 8 }}>
      <p style={{ margin: 0, fontSize: 13, lineHeight: 1.45 }}>{text}</p>
      {/* « Annuler » first, « Oui, supprimer » far right: a second tap where « Supprimer… » was lands on « Annuler »
          (29/11, entry 89 removed by a tap 8 px away). */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        <button type="button" className="btn ghost sm" disabled={pending} onClick={onNo} style={{ minHeight: 44 }}>
          {t('je_voice_delete_no')}
        </button>
        <button type="button" className="btn sm" disabled={pending} onClick={onYes} style={{ marginLeft: 'auto', minHeight: 44, color: 'var(--rust)', borderColor: 'var(--rust)' }}>
          {yes}
        </button>
      </div>
    </div>
  )
}
