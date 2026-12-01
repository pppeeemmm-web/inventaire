'use client'

import { useState, useEffect, useCallback, useTransition } from 'react'
import { useI18n } from '@/lib/i18n/context'
import {
  deleteAuditLogEntries,
  fetchAuditAdmin,
  fetchSystemLogs,
  type AuditLogEntry,
} from '@/app/atelier/(portal)/audit/actions'
import { PendingQueue } from '@/components/atelier/PendingQueue'
import { PendingWorkSessions } from '@/components/atelier/PendingWorkSessions'
import { FilLog } from '@/components/atelier/FilLog'
import { WorkRulesPanel } from '@/components/atelier/WorkRulesPanel'
import { WorksBin } from './WorksBin'
import { LoadingShell } from '@/components/shared/LoadingShell'
import { toast } from '@/lib/ui/toast'
import { foregroundSettled } from '@/lib/atelier/foreground-gate'
import { useMediaQuery } from '@/lib/useMediaQuery'
import { PhoneListRow } from '@/components/shared/phone/PhoneListRow'
import { PhoneSheet } from '@/components/shared/phone/PhoneSheet'

type AuditView = 'ledger' | 'pending' | 'fil' | 'rules' | 'bin'

/** Ledger · Pending · Retirés du Fil (R1 step 6: Audit is the system ledger, discards included) · Rules · Bin. */
function AuditSubtabs({ view, setView }: { view: AuditView; setView: (v: AuditView) => void }) {
  const { t } = useI18n()
  const tabs = [
    { id: 'ledger', label: t('audit_view_ledger') },
    { id: 'pending', label: t('audit_view_pending') },
    { id: 'fil', label: t('fil_log_title') },
    // Work rule checks (reference/work-rules batch 2), read only, admin only (the action refuses others).
    { id: 'rules', label: t('wr_tab') },
    // The works bin (Oeuvres.deleted_at): restore or delete permanently, admin only (the action refuses others).
    { id: 'bin', label: t('bin_tab') },
  ] as const
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
      {tabs.map((tab) => (
        <button
          key={tab.id}
          onClick={() => setView(tab.id)}
          className="btn ghost sm"
          style={{
            fontSize: 9,
            letterSpacing: 1,
            ...(view === tab.id ? { border: '1px solid var(--bd)', background: 'var(--bg1)' } : { opacity: 0.5 }),
          }}
          data-testid={`audit-subtab-${tab.id}`}
        >
          {tab.label}
        </button>
      ))}
    </div>
  )
}

export function Audit() {
  const { t, lang } = useI18n()
  const [view, setView] = useState<AuditView>('ledger')
  const [logs, setLogs] = useState<AuditLogEntry[]>([])
  const [filter, setFilter] = useState('ALL')
  const [busy, setBusy] = useState(true)
  const [isAdmin, setIsAdmin] = useState(false)
  const [checkedIds, setCheckedIds] = useState<Set<number>>(() => new Set())
  const [deletePending, startDeleteTransition] = useTransition()
  const phone = useMediaQuery('(max-width: 767px)')
  const [openId, setOpenId] = useState<number | null>(null)

  const locale = lang === 'fr' ? 'fr-FR' : 'en-GB'

  const reloadLedger = useCallback(async () => {
    setBusy(true)
    try {
      const [data, admin] = await Promise.all([fetchSystemLogs(200), fetchAuditAdmin()])
      setLogs(data)
      setIsAdmin(admin)
      setBusy(false)
    } finally {
      // Opened on Audit: the Atelier shell's background loads waited for this read (TODO 19).
      foregroundSettled()
    }
  }, [])

  useEffect(() => {
    if (view !== 'ledger') return
    void reloadLedger()
  }, [view, reloadLedger])

  useEffect(() => {
    setCheckedIds(new Set())
  }, [filter])

  if (view === 'pending' || view === 'fil' || view === 'rules' || view === 'bin') {
    return (
      <div data-testid="audit-tab-root" style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
        <div style={{ padding: '12px 28px', borderBottom: '1px solid var(--bd)' }}>
          <AuditSubtabs view={view} setView={setView} />
        </div>
        <div style={{ flex: 1, overflow: 'auto', display: 'flex', flexDirection: 'column' }}>
          {view === 'fil' ? (
            <FilLog />
          ) : view === 'rules' ? (
            <WorkRulesPanel />
          ) : view === 'bin' ? (
            <WorksBin />
          ) : (
            <>
              <PendingQueue />
              <PendingWorkSessions />
            </>
          )}
        </div>
      </div>
    )
  }

  const filtered = logs.filter(l => filter === 'ALL' || l.event_type === filter)
  const filteredIds = filtered.map((l) => l.id)
  const allFilteredSelected =
    filteredIds.length > 0 && filteredIds.every((id) => checkedIds.has(id))

  const eventTypes = ['ALL', ...new Set(logs.map(l => l.event_type).filter(Boolean))]

  function getBadgeColor(type: string) {
    switch (type) {
      case 'VISIBILITY_GATE': return 'var(--ac)'
      case 'GATE_BYPASS': return 'var(--rust)'
      case 'PAYMENT_GRAIN': return 'var(--green)'
      case 'STATUS_CHANGE': return 'var(--tx2)'
      default: return 'var(--tx3)'
    }
  }

  function toggleRow(id: number) {
    setCheckedIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  function toggleSelectAllFiltered() {
    if (allFilteredSelected) {
      setCheckedIds((prev) => {
        const next = new Set(prev)
        for (const id of filteredIds) next.delete(id)
        return next
      })
      return
    }
    setCheckedIds((prev) => {
      const next = new Set(prev)
      for (const id of filteredIds) next.add(id)
      return next
    })
  }

  function deleteChecked() {
    if (!isAdmin || checkedIds.size === 0) return
    const ids = Array.from(checkedIds)
    const confirmText = t('audit_delete_selected_confirm').replace('{n}', String(ids.length))
    if (!window.confirm(confirmText)) return
    startDeleteTransition(async () => {
      const res = await deleteAuditLogEntries(ids)
      if ('error' in res) {
        toast.error(res.error)
        return
      }
      const n = res.deletedCount
      if (n === 0) {
        toast.error(t('audit_delete_failed'))
        return
      }
      toast.success(t('audit_bulk_deleted_toast').replace('{n}', String(n)))
      setCheckedIds(new Set())
      await reloadLedger()
    })
  }

  if (busy) return <LoadingShell title={t('shell_loading')} />

  return (
    <div data-testid="audit-tab-root" style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      {/* Header / Filter Bar */}
      <div style={{ padding: phone ? '12px 16px' : '12px 28px', borderBottom: '1px solid var(--bd)', display: 'flex', alignItems: 'center', gap: 20, flexWrap: 'wrap' }}>
        <AuditSubtabs view={view} setView={setView} />
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {eventTypes.map((evt) => (
            <button
              key={evt}
              onClick={() => setFilter(evt)}
              className="btn ghost sm"
              style={{
                fontSize: 9, letterSpacing: 1,
                border: filter === evt ? '1px solid var(--bd)' : '1px solid transparent',
                opacity: filter === evt ? 1 : 0.5,
                background: filter === evt ? 'var(--bg1)' : 'transparent'
              }}
            >
              {evt.replace('_', ' ')}
            </button>
          ))}
        </div>
        {isAdmin && filtered.length > 0 ? (
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginLeft: 'auto' }}>
            <button
              type="button"
              className="btn ghost sm"
              data-testid="audit-select-all"
              disabled={deletePending}
              onClick={toggleSelectAllFiltered}
              style={{ fontSize: 9, letterSpacing: 1 }}
            >
              {t('audit_select_all')}
            </button>
            {checkedIds.size > 0 ? (
              <>
                <button
                  type="button"
                  className="btn ghost sm"
                  disabled={deletePending}
                  onClick={() => setCheckedIds(new Set())}
                  style={{ fontSize: 9, letterSpacing: 1 }}
                >
                  {t('audit_clear_selection')}
                </button>
                <button
                  type="button"
                  className="btn sm"
                  data-testid="audit-delete-selected"
                  disabled={deletePending}
                  onClick={deleteChecked}
                  style={{ background: 'var(--rust)', borderColor: 'var(--rust)', fontSize: 9, letterSpacing: 1 }}
                >
                  {t('audit_delete_selected').replace('{n}', String(checkedIds.size))}
                </button>
              </>
            ) : null}
          </div>
        ) : null}
      </div>

      {/* Ledger Table */}
      <div style={{ flex: 1, overflow: 'auto' }}>
        {phone ? (
          <ul style={{ margin: 0, padding: '0 16px' }} data-testid="audit-phone-list">
            {filtered.map((l) => (
              <PhoneListRow
                key={l.id}
                title={l.action}
                sub={`${l.user_email?.split('@')[0] || t('audit_actor_system')} · ${l.table_name || '—'}`}
                value={l.event_type.replace('_', ' ')}
                alert={l.event_type === 'GATE_BYPASS'}
                onClick={() => setOpenId(l.id)}
              />
            ))}
          </ul>
        ) : (
        <table className="tbl" style={{ width: '100%' }}>
          <thead>
            <tr>
              {isAdmin ? <th style={{ width: 36 }} aria-label={t('audit_select_all')} /> : null}
              <th style={{ width: 160 }}>Timestamp</th>
              <th style={{ width: 140 }}>Event</th>
              <th style={{ width: 120 }}>User</th>
              <th style={{ width: 100 }}>Table</th>
              <th>Details</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map(l => (
              <tr key={l.id} style={{ fontSize: 11 }}>
                {isAdmin ? (
                  <td>
                    <input
                      type="checkbox"
                      data-testid={`audit-row-checkbox-${l.id}`}
                      checked={checkedIds.has(l.id)}
                      disabled={deletePending}
                      onChange={() => toggleRow(l.id)}
                      aria-label={t('audit_row_select_aria').replace('{id}', String(l.id))}
                      style={{ width: 16, height: 16, minWidth: 16, minHeight: 16 }}
                    />
                  </td>
                ) : null}
                <td className="t-mono-sm" style={{ opacity: 0.6 }}>
                  {new Date(l.created_at).toLocaleString(locale, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                </td>
                <td>
                  <span style={{ 
                    fontSize: 8, fontWeight: 700, padding: '2px 6px', 
                    background: `${getBadgeColor(l.event_type)}15`, 
                    color: getBadgeColor(l.event_type),
                    border: `1px solid ${getBadgeColor(l.event_type)}33`,
                    borderRadius: 2, letterSpacing: 0.5
                  }}>
                    {l.event_type}
                  </span>
                </td>
                <td style={{ color: 'var(--tx2)' }}>{l.user_email?.split('@')[0] || t('audit_actor_system')}</td>
                <td style={{ opacity: 0.6, fontSize: 10 }}>{l.table_name || '—'}</td>
                <td>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                    <div style={{ color: 'var(--tx)' }}>{l.action}</div>
                    {l.metadata && (
                      <div style={{ fontSize: 9, color: 'var(--tx3)', fontStyle: 'italic' }}>
                        {typeof l.metadata === 'string' ? l.metadata : JSON.stringify(l.metadata)}
                      </div>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        )}
      </div>
      {phone && openId !== null ? (() => {
        const l = logs.find((x) => x.id === openId)
        if (!l) return null
        const meta = l.metadata ? (typeof l.metadata === 'string' ? l.metadata : JSON.stringify(l.metadata)) : '—'
        const lines: [string, string][] = [
          [t('audit_sheet_when'), new Date(l.created_at).toLocaleString(locale, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })],
          [t('audit_sheet_event'), l.event_type],
          [t('audit_sheet_user'), l.user_email?.split('@')[0] || t('audit_actor_system')],
          [t('audit_sheet_table'), l.table_name || '—'],
          [t('audit_sheet_details'), `${l.action}\n${meta}`],
        ]
        return (
          <PhoneSheet title={l.action} onClose={() => setOpenId(null)}>
            {lines.map(([k, v]) => (
              <div key={k} style={{ display: 'flex', flexDirection: 'column', gap: 2, padding: '10px 0', borderBottom: '1px solid var(--bd)' }}>
                <span style={{ color: 'var(--tx3)', fontSize: 12 }}>{k}</span>
                <span style={{ fontSize: 14, overflowWrap: 'anywhere', whiteSpace: 'pre-wrap' }}>{v}</span>
              </div>
            ))}
            {isAdmin ? (
              <label style={{ display: 'flex', alignItems: 'center', gap: 12, minHeight: 44 }}>
                <input
                  type="checkbox"
                  data-testid={`audit-row-checkbox-${l.id}`}
                  checked={checkedIds.has(l.id)}
                  disabled={deletePending}
                  onChange={() => toggleRow(l.id)}
                  aria-label={t('audit_row_select_aria').replace('{id}', String(l.id))}
                  style={{ width: 22, height: 22 }}
                />
                <span>{t('audit_row_select_aria').replace('{id}', String(l.id))}</span>
              </label>
            ) : null}
          </PhoneSheet>
        )
      })() : null}
    </div>
  )
}
