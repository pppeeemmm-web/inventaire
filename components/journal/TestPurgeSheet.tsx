'use client'

// « Supprimer les tests » (docs/archive/design/2026-11-29/TestStamp.md step 4): admin only, from the Journal menu (desk ⋯,
// phone ☰). Lists what the database's dry run says would go (day, first line, what it carries) and the kept ones;
// « Annuler » first, « Oui, supprimer les n » at the far right (the shared ConfirmRow). After: toast, the stream reads
// its days again.

import { useEffect, useState, useTransition } from 'react'
import { useI18n } from '@/lib/i18n/context'
import { toast } from '@/lib/ui/toast'
import { PemModalOverlay } from '@/components/shared/PemModalOverlay'
import { ConfirmRow } from '@/components/journal/ConfirmRow'
import { purgeJournalTests, readJournalTests, type JournalTestList } from '@/app/atelier/(portal)/journal/test-purge-actions'
import { JOURNAL_DAYS_CHANGED_EVENT } from '@/lib/journal/entry-saved-event'

/** Why the purge keeps a stamped note (journal_purge_tests `kept[].reason`); an unknown reason reads « gardée ». */
const KEPT_REASON: Record<string, 'ts_purge_kept_laboratoire' | 'ts_purge_kept_linked' | 'ts_purge_kept_document_filed' | 'ts_purge_kept_corrected'> = {
  laboratoire: 'ts_purge_kept_laboratoire',
  linked: 'ts_purge_kept_linked',
  document_filed: 'ts_purge_kept_document_filed',
  corrected: 'ts_purge_kept_corrected',
}

export function TestPurgeSheet({ onClose }: { onClose: () => void }) {
  const { t, lang } = useI18n()
  const [list, setList] = useState<JournalTestList | null>(null)
  const [failed, setFailed] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  useEffect(() => {
    let live = true
    void readJournalTests()
      .then((r) => {
        if (!live) return
        if ('error' in r) setFailed(r.error)
        else setList(r)
      })
      .catch((e: unknown) => live && setFailed(e instanceof Error ? e.message : String(e)))
    return () => {
      live = false
    }
  }, [])

  const dayText = (d: string) =>
    new Date(`${d}T12:00:00Z`).toLocaleDateString(lang === 'fr' ? 'fr-FR' : 'en-GB', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })

  const purgeErrorText = (code: string) =>
    code === 'changed' ? t('ts_purge_err_changed') : code === 'admin_only' ? t('ts_purge_err_admin') : code === 'auth' ? t('ts_purge_err_auth') : t('ts_purge_failed').replace('{msg}', code)

  const purge = () => {
    if (!list?.count) return
    const n = list.count
    startTransition(async () => {
      const res = await purgeJournalTests(n)
      if ('error' in res) {
        toast.error(purgeErrorText(res.error))
        return
      }
      toast.success(t('ts_purge_done').replace('{n}', String(res.deleted)))
      if (res.filesFailed) toast.error(t('ts_purge_files_failed').replace('{n}', String(res.filesFailed)))
      window.dispatchEvent(new CustomEvent(JOURNAL_DAYS_CHANGED_EVENT))
      onClose()
    })
  }

  const carries = (e: JournalTestList['entries'][number]) =>
    [
      e.correction ? t('ts_purge_correction') : null,
      e.voice ? t('ts_purge_voice') : null,
      e.photo ? t('ts_purge_photo') : null,
      e.document ? t('ts_purge_document') : null,
      e.links ? t('ts_purge_links').replace('{n}', String(e.links)) : null,
    ].filter(Boolean).join(' · ')

  return (
    <PemModalOverlay
      onClose={() => {
        if (!pending) onClose()
      }}
      panelStyle={{
        alignSelf: 'flex-end', width: '100%', maxWidth: 560, maxHeight: 'min(88dvh, 720px)', overflowY: 'auto', borderRadius: '16px 16px 0 0', border: 0,
        background: 'var(--bg0)', padding: '12px 16px', paddingBottom: 'max(16px, env(safe-area-inset-bottom, 0px))', boxSizing: 'border-box',
      }}
    >
      <div data-testid="test-purge-sheet" style={{ display: 'grid', gap: 10, minWidth: 0 }}>
        <h2 style={{ fontSize: 16, margin: 0 }}>{t('ts_purge_title')}</h2>
        {failed ? (
          <p style={{ margin: 0, color: 'var(--rust)', fontSize: 13 }}>{purgeErrorText(failed)}</p>
        ) : !list ? (
          <p style={{ margin: 0, color: 'var(--tx3)', fontSize: 13 }}>{t('ts_purge_loading')}</p>
        ) : (
          <>
            {list.count ? <p style={{ margin: 0, fontSize: 13, lineHeight: 1.45, color: 'var(--tx2)' }}>{t('ts_purge_intro')}</p> : <p style={{ margin: 0, fontSize: 13 }}>{t('ts_purge_none')}</p>}
            {list.entries.length ? (
              <ul data-testid="test-purge-list" style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 6 }}>
                {list.entries.map((e) => (
                  <li key={e.id} data-testid={`test-purge-item-${e.id}`} style={{ border: '1px dashed var(--bd2)', borderRadius: 8, padding: '8px 10px', minWidth: 0 }}>
                    <div style={{ fontSize: 11, color: 'var(--tx3)' }}>{dayText(e.day)}{carries(e) ? ` · ${carries(e)}` : ''}</div>
                    <div style={{ fontSize: 14, overflowWrap: 'anywhere' }}>{e.first_line || '—'}</div>
                  </li>
                ))}
              </ul>
            ) : null}
            {list.kept.length ? (
              <div data-testid="test-purge-kept" style={{ display: 'grid', gap: 4 }}>
                <p style={{ margin: 0, fontSize: 12, color: 'var(--tx3)' }}>{t('ts_purge_kept_intro')}</p>
                <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 6 }}>
                  {list.kept.map((k) => (
                    <li key={k.id} data-testid={`test-purge-kept-${k.id}`} style={{ border: '1px solid var(--bd)', borderRadius: 8, padding: '8px 10px', minWidth: 0 }}>
                      <div style={{ fontSize: 11, color: 'var(--tx3)' }}>
                        {k.day ? dayText(k.day) : t('ts_purge_entry').replace('{id}', String(k.id))} · {t(KEPT_REASON[k.reason] ?? 'ts_purge_kept')}
                      </div>
                      <div style={{ fontSize: 14, overflowWrap: 'anywhere' }}>{k.first_line || '—'}</div>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
            {list.count ? (
              <ConfirmRow text={t('ts_purge_title')} yes={t('ts_purge_yes').replace('{n}', String(list.count))} pending={pending} onNo={onClose} onYes={purge} />
            ) : (
              <button type="button" className="btn ghost" onClick={onClose} style={{ minHeight: 44 }}>
                {t('ts_purge_cancel')}
              </button>
            )}
          </>
        )}
        {failed ? (
          <button type="button" className="btn ghost" onClick={onClose} style={{ minHeight: 44 }}>
            {t('ts_purge_cancel')}
          </button>
        ) : null}
      </div>
    </PemModalOverlay>
  )
}
