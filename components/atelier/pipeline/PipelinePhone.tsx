'use client'

// Suivi on the phone (docs/archive/design/2026-11-28/PhonePattern.md, last section): reminders on top, the dossiers ordered by
// their next open step, search + chips + « Filtres » sheet, a dossier opens as a sheet (steps, statut, links, edit).
// « … » → the month as a list. Every write is Pipeline's own (same calls as the desk drawer and Gantt).

import { useMemo, useState } from 'react'
import { PhoneListToolbar, PhoneChip } from '@/components/shared/phone/PhoneListToolbar'
import { PhoneSheet } from '@/components/shared/phone/PhoneSheet'
import { LinkedVoiceNotes } from '@/components/atelier/LinkedVoiceNotes'
import { ProcessOrders } from '@/components/atelier/pipeline/PipelineProcessDrawer'
import { ProcessPapers } from '@/components/atelier/pipeline/ProcessPapers'
import {
  ETAPE_STATUT_COLORS,
  TYPE_COLORS,
  type EtapeStatut,
  type Process,
  type ProcessStatut,
  type ProcessType,
  type Reminder,
} from '@/components/atelier/pipeline/pipeline-shared'
import { SORTED_PROCESS_TYPES, dateLocaleTag, processToPulseProcess, useSuiviLabels } from '@/components/atelier/pipeline/pipeline-suivi-labels'
import { daysUntil } from '@/lib/pipeline-deadlines'
import { buildPipelineCalendarEvents, groupPipelineCalendarEventsByDateKey } from '@/lib/pipeline-calendar'

const STATUTS: ProcessStatut[] = ['en_cours', 'gagne', 'termine', 'perdu', 'annule']
const CLOSED: ProcessStatut[] = ['termine', 'perdu', 'annule']
type StatutFilter = 'open' | 'all' | ProcessStatut
type Due = 'all' | 'late' | 'week' | 'month' | 'none'
/** Reminders folded to two (Pem: « collapsible »): the dossiers stay on the first screen. */
const REMINDERS_FOLDED = 2

type ContactLike = { ContactID: number; NomInstitution?: string | null; Nom?: string | null; Prénom?: string | null }

/** The dossier's next open step: earliest dated step not done (else the end date). `late` = overdue and not ignored. */
function nextStep(p: Process): { date: string | null; label: string | null; late: boolean } {
  const open = p.etapes.filter((e) => e.statut !== 'fait' && e.date_echeance).sort((a, b) => a.date_echeance!.localeCompare(b.date_echeance!))
  const e = open[0]
  if (e) return { date: e.date_echeance, label: e.nom, late: daysUntil(e.date_echeance!) < 0 && !e.overdue_override }
  if (p.date_fin) return { date: p.date_fin, label: null, late: daysUntil(p.date_fin) < 0 && !CLOSED.includes(p.statut) }
  return { date: null, label: null, late: false }
}

export function PipelinePhone({
  processes, reminders, contacts, openId, setOpenId, onNew, onEdit, onCycleEtape, onOverdueOverride, onSetStatut, onDismissReminder,
}: {
  processes: Process[]
  reminders: Reminder[]
  contacts: ContactLike[]
  openId: string | null
  setOpenId: (id: string | null) => void
  onNew: () => void
  onEdit: (p: Process) => void
  onCycleEtape: (id: string, current: EtapeStatut) => Promise<void>
  onOverdueOverride: (id: string, current: boolean) => Promise<void>
  onSetStatut: (id: string, current: ProcessStatut, next: ProcessStatut) => Promise<void>
  onDismissReminder: (id: string) => Promise<void>
}) {
  const { statutLabels, etapeLabels, typeLabel, t, lang } = useSuiviLabels()
  const loc = dateLocaleTag(lang)
  const [q, setQ] = useState('')
  const [statut, setStatut] = useState<StatutFilter>('open')
  const [type, setType] = useState<ProcessType | 'all'>('all')
  const [due, setDue] = useState<Due>('all')
  const [sheet, setSheet] = useState<'filters' | 'more' | 'calendar' | null>(null)
  const [allReminders, setAllReminders] = useState(false)
  const [month, setMonth] = useState(() => { const n = new Date(); return new Date(n.getFullYear(), n.getMonth(), 1) })

  const contactName = useMemo(() => {
    const m = new Map<number, string>()
    for (const c of contacts) m.set(c.ContactID, [c.NomInstitution, c.Prénom, c.Nom].filter(Boolean).join(' '))
    return m
  }, [contacts])

  const rows = useMemo(() => {
    const sq = q.trim().toLowerCase()
    const out = processes.filter((p) => {
      if (statut === 'open' ? CLOSED.includes(p.statut) : statut !== 'all' && p.statut !== statut) return false
      if (type !== 'all' && p.type !== type) return false
      if (sq) {
        const bag = [p.nom, p.localisation, p.scope, p.stakeholders, p.contact_id != null ? contactName.get(p.contact_id) : '', ...p.responsables.map((r) => r.nom)].join(' ').toLowerCase()
        if (!bag.includes(sq)) return false
      }
      if (due !== 'all') {
        const n = nextStep(p)
        if (due === 'none') return n.date == null
        if (n.date == null) return false
        const d = daysUntil(n.date)
        if (due === 'late') return n.late
        if (due === 'week') return d >= 0 && d <= 7
        const end = new Date(); end.setMonth(end.getMonth() + 1, 0)
        return d >= 0 && new Date(n.date) <= end
      }
      return true
    }).map((p) => ({ p, n: nextStep(p) }))
    return out.sort((a, b) => (a.n.date == null ? 1 : 0) - (b.n.date == null ? 1 : 0) || (a.n.date ?? '').localeCompare(b.n.date ?? '') || a.p.nom.localeCompare(b.p.nom))
  }, [processes, q, statut, type, due, contactName])

  const shownIds = useMemo(() => new Set(rows.map((r) => r.p.id)), [rows])
  const shownReminders = reminders.filter((r) => !r.process_id || shownIds.has(r.process_id))
  const open = openId ? processes.find((p) => p.id === openId) ?? null : null

  const dueLabels: Record<Exclude<Due, 'all'>, string> = {
    late: t('suivi_phone_due_late'), week: t('suivi_phone_due_week'), month: t('suivi_phone_due_month'), none: t('suivi_phone_due_none'),
  }
  const statutLabel = (s: StatutFilter) => (s === 'open' ? statutLabels.en_cours : s === 'all' ? t('pipeline_filter_all') : statutLabels[s])
  const active = (statut !== 'open' ? 1 : 0) + (type !== 'all' ? 1 : 0) + (due !== 'all' ? 1 : 0)
  const clear = () => { setQ(''); setStatut('open'); setType('all'); setDue('all') }
  const chips = active ? (
    <>
      {statut !== 'open' ? <PhoneChip label={statutLabel(statut)} active onClick={() => setStatut('open')} /> : null}
      {type !== 'all' ? <PhoneChip label={typeLabel(type)} active onClick={() => setType('all')} /> : null}
      {due !== 'all' ? <PhoneChip label={dueLabels[due]} active onClick={() => setDue('all')} /> : null}
    </>
  ) : (['late', 'week'] as const).map((d) => <PhoneChip key={d} label={dueLabels[d]} onClick={() => setDue(d)} />)

  const dayFmt = (s: string) => new Date(s).toLocaleDateString(loc, { day: 'numeric', month: 'short' })
  const square = { minWidth: 44, minHeight: 44 }
  const eyebrow = { color: 'var(--tx3)', margin: '14px 0 6px' } as const

  // Month as a list: same events as the desk calendar (deadlines + reminders) of the dossiers shown.
  const monthDays = useMemo(() => {
    if (sheet !== 'calendar') return []
    const ev = buildPipelineCalendarEvents(rows.map((r) => processToPulseProcess(r.p)), reminders, { allowedProcessIds: shownIds })
    const key = `${month.getFullYear()}-${String(month.getMonth() + 1).padStart(2, '0')}`
    return [...groupPipelineCalendarEventsByDateKey(ev.filter((e) => e.dateKey.startsWith(key))).entries()]
  }, [sheet, rows, reminders, shownIds, month])

  return (
    <div data-testid="pipeline-phone" style={{ flex: 1, minHeight: 0, overflowY: 'auto', overflowX: 'hidden', padding: '6px 12px max(20px, env(safe-area-inset-bottom, 0px))' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <div className="t-mono-sm" style={{ flex: 1, minWidth: 0, color: 'var(--tx3)' }}>{t('suivi_phone_count_fmt').replace('{n}', String(rows.length))}</div>
        <button type="button" className="btn ghost sm" aria-label={t('phone_more_actions')} data-testid="pipeline-phone-more-btn" onClick={() => setSheet('more')} style={square}>…</button>
        <button type="button" className="btn primary sm" aria-label={t('suivi_phone_new')} onClick={onNew} style={{ ...square, borderRadius: 22, fontSize: 20 }}>+</button>
      </div>

      <PhoneListToolbar query={q} onQuery={setQ} placeholder={t('suivi_phone_search_ph')} activeCount={active} onOpenFilters={() => setSheet('filters')} chips={chips} testId="pipeline-phone-toolbar" />

      {shownReminders.length > 0 ? (
        <section aria-label={t('suivi_phone_reminders')} style={{ display: 'flex', flexDirection: 'column', gap: 6, margin: '4px 0 8px' }}>
          {(allReminders ? shownReminders : shownReminders.slice(0, REMINDERS_FOLDED)).map((r) => (
            <div key={r.id} data-testid={`pipeline-phone-reminder-${r.id}`} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '4px 4px 4px 12px', borderRadius: 12, border: '1px solid var(--ac)', background: 'color-mix(in srgb, var(--ac) 12%, var(--bg1))' }}>
              <button type="button" onClick={() => r.process_id && setOpenId(r.process_id)} style={{ flex: 1, minWidth: 0, minHeight: 44, border: 0, background: 'none', color: 'var(--tx)', font: 'inherit', fontSize: 14, textAlign: 'left', padding: 0 }}>
                {r.message} <span style={{ color: daysUntil(r.remind_at) <= 0 ? 'var(--rust)' : 'var(--tx3)', fontSize: 12 }}>· {dayFmt(r.remind_at)}</span>
              </button>
              <button type="button" aria-label={t('suivi_phone_reminder_done')} onClick={() => void onDismissReminder(r.id)} style={{ ...square, border: 0, background: 'none', color: 'var(--tx3)', fontSize: 18 }}>✓</button>
            </div>
          ))}
          {shownReminders.length > REMINDERS_FOLDED ? (
            <button type="button" className="btn ghost sm" aria-expanded={allReminders} onClick={() => setAllReminders((v) => !v)} style={{ minHeight: 44, alignSelf: 'flex-start' }}>
              {allReminders ? t('suivi_phone_reminders_fewer') : t('suivi_phone_reminders_more_fmt').replace('{n}', String(shownReminders.length - REMINDERS_FOLDED))}
            </button>
          ) : null}
        </section>
      ) : null}

      {rows.length === 0 ? (
        <div style={{ padding: '24px 0', textAlign: 'center', color: 'var(--tx3)' }}>
          <p className="t-mono-sm" style={{ margin: '0 0 8px' }}>{t('pipeline_no_processes')}</p>
          {active || q ? <button type="button" className="btn ghost sm" onClick={clear} style={{ minHeight: 44 }}>{t('phone_filters_clear')}</button> : null}
        </div>
      ) : null}
      <ul style={{ margin: 0, padding: 0, listStyle: 'none' }}>
        {rows.map(({ p, n }) => (
          <li key={p.id}>
            <button type="button" data-testid={`pipeline-phone-row-${p.id}`} onClick={() => setOpenId(p.id)}
              style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 10, minHeight: 64, padding: '8px 4px 8px 10px', border: 0, borderBottom: '1px solid var(--bd)', borderLeft: `3px solid ${TYPE_COLORS[p.type] ?? 'var(--bd)'}`, background: 'none', color: 'var(--tx)', font: 'inherit', textAlign: 'left', cursor: 'pointer' }}>
              <span style={{ flex: 1, minWidth: 0 }}>
                <span style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.nom}</span>
                <span style={{ display: 'block', fontSize: 13, color: 'var(--tx3)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {[typeLabel(p.type), n.label ?? (n.date ? null : t('suivi_phone_next_none'))].filter(Boolean).join(' · ')}
                </span>
              </span>
              <span style={{ flexShrink: 0, fontSize: 13, textAlign: 'right', fontVariantNumeric: 'tabular-nums', color: n.late ? 'var(--rust)' : 'var(--tx3)', fontWeight: n.late ? 600 : 400 }}>
                {n.date ? dayFmt(n.date) : '—'}
              </span>
            </button>
          </li>
        ))}
      </ul>

      {sheet === 'filters' ? (
        <PhoneSheet title={t('phone_filters')} onClose={() => setSheet(null)} testId="pipeline-phone-filters"
          footer={<button type="button" className="btn primary" onClick={() => setSheet(null)} style={{ width: '100%', minHeight: 48 }}>{t('phone_filters_show_fmt').replace('{n}', t('suivi_phone_count_fmt').replace('{n}', String(rows.length)))}</button>}>
          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <button type="button" className="btn ghost sm" onClick={clear} disabled={!active && !q} style={{ minHeight: 44 }}>{t('phone_filters_clear')}</button>
          </div>
          <h3 className="t-eyebrow" style={eyebrow}>{t('suivi_phone_status')}</h3>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {(['open', 'all', ...STATUTS.filter((s) => s !== 'en_cours')] as StatutFilter[]).map((s) => <PhoneChip key={s} label={statutLabel(s)} active={statut === s} removable={false} onClick={() => setStatut(s)} />)}
          </div>
          <h3 className="t-eyebrow" style={eyebrow}>{t('suivi_phone_due')}</h3>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {(['late', 'week', 'month', 'none'] as const).map((d) => <PhoneChip key={d} label={dueLabels[d]} active={due === d} onClick={() => setDue(due === d ? 'all' : d)} />)}
          </div>
          <h3 className="t-eyebrow" style={eyebrow}>{t('suivi_phone_type')}</h3>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {SORTED_PROCESS_TYPES.map((ty) => <PhoneChip key={ty} label={typeLabel(ty)} active={type === ty} onClick={() => setType(type === ty ? 'all' : ty)} />)}
          </div>
        </PhoneSheet>
      ) : null}

      {sheet === 'more' ? (
        <PhoneSheet title={t('phone_more_actions')} onClose={() => setSheet(null)} testId="pipeline-phone-more">
          <button type="button" className="btn ghost" data-testid="pipeline-phone-calendar-btn" onClick={() => setSheet('calendar')} style={{ width: '100%', minHeight: 48, justifyContent: 'flex-start' }}>{t('suivi_phone_calendar')}</button>
        </PhoneSheet>
      ) : null}

      {sheet === 'calendar' ? (
        <PhoneSheet title={month.toLocaleDateString(loc, { month: 'long', year: 'numeric' })} onClose={() => setSheet(null)} testId="pipeline-phone-calendar">
          <div style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
            <button type="button" className="btn ghost sm" aria-label={t('suivi_phone_prev_month')} onClick={() => setMonth((m) => new Date(m.getFullYear(), m.getMonth() - 1, 1))} style={{ ...square, flex: 1, fontSize: 22 }}>‹</button>
            <button type="button" className="btn ghost sm" aria-label={t('suivi_phone_next_month')} onClick={() => setMonth((m) => new Date(m.getFullYear(), m.getMonth() + 1, 1))} style={{ ...square, flex: 1, fontSize: 22 }}>›</button>
          </div>
          {monthDays.length === 0 ? <p className="t-mono-sm" style={{ color: 'var(--tx3)' }}>{t('suivi_phone_month_empty')}</p> : null}
          {monthDays.map(([day, evs]) => (
            <section key={day}>
              <h3 className="t-eyebrow" style={eyebrow}>{new Date(`${day}T12:00:00`).toLocaleDateString(loc, { weekday: 'long', day: 'numeric' })}</h3>
              {evs.map((e) => (
                <button key={e.id} type="button" disabled={!e.processId} onClick={() => { if (e.processId) { setSheet(null); setOpenId(e.processId) } }}
                  style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 8, minHeight: 44, border: 0, borderBottom: '1px solid var(--bd)', borderLeft: `3px solid ${e.kind === 'reminder' ? 'var(--ac)' : TYPE_COLORS[e.processType as ProcessType] ?? 'var(--bd)'}`, padding: '0 8px', background: 'none', color: 'var(--tx)', font: 'inherit', fontSize: 14, textAlign: 'left' }}>
                  <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{e.label}</span>
                  {e.deadlineTime ? <span style={{ color: 'var(--tx3)', fontSize: 12 }}>{e.deadlineTime}</span> : null}
                </button>
              ))}
            </section>
          ))}
        </PhoneSheet>
      ) : null}

      {open ? (
        <PhoneSheet title={open.nom} onClose={() => setOpenId(null)} testId="pipeline-phone-dossier"
          footer={<button type="button" className="btn primary" onClick={() => onEdit(open)} style={{ width: '100%', minHeight: 48 }}>{t('edit')}</button>}>
          <div style={{ fontSize: 12, color: TYPE_COLORS[open.type] ?? 'var(--tx3)', textTransform: 'uppercase', letterSpacing: '0.08em' }}>{typeLabel(open.type)}</div>
          {open.scope ? <p style={{ margin: '8px 0 0', fontSize: 14, color: 'var(--tx2, var(--tx))' }}>{open.scope}</p> : null}
          {open.date_fin ? <p className="t-mono-sm" style={{ margin: '6px 0 0', color: 'var(--tx3)' }}>{t('pd_row_deadline')} · {dayFmt(open.date_fin)}{open.deadline_time ? ` · ${open.deadline_time}` : ''}</p> : null}
          {/* The desk drawer's facts, one quiet line each. */}
          {([
            [t('pd_row_location'), open.localisation],
            [t('pd_row_start'), open.date_debut ? dayFmt(open.date_debut) : null],
            [t('pd_row_stakeholders'), open.stakeholders],
            [t('pd_in_charge'), open.responsables?.map((r) => [r.nom, r.role].filter(Boolean).join(' · ')).join(', ') || null],
            [t('pd_assets_tags'), open.vault_tags?.join(', ') || null],
            [t('pd_asset_notes'), open.asset_notes],
          ] as [string, string | null][]).filter(([, v]) => v).map(([k, v]) => (
            <p key={k} className="t-mono-sm" style={{ margin: '6px 0 0', color: 'var(--tx3)', overflowWrap: 'anywhere' }}>{k} · <span style={{ color: 'var(--tx)' }}>{v}</span></p>
          ))}

          <h3 className="t-eyebrow" style={eyebrow}>{t('suivi_phone_status')}</h3>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {STATUTS.map((s) => <PhoneChip key={s} label={statutLabels[s]} active={open.statut === s} removable={false} onClick={() => { if (open.statut !== s) void onSetStatut(open.id, open.statut, s) }} />)}
          </div>

          {open.etapes.length > 0 ? (
            <>
              <h3 className="t-eyebrow" style={eyebrow}>{t('suivi_phone_steps')}</h3>
              {open.etapes.map((e) => {
                const days = e.date_echeance ? daysUntil(e.date_echeance) : null
                const fait = e.statut === 'fait'
                const late = days != null && days < 0 && !fait && !e.overdue_override
                const col = ETAPE_STATUT_COLORS[e.statut]
                return (
                  <div key={e.id} data-testid={`pipeline-phone-step-${e.id}`} style={{ display: 'flex', alignItems: 'center', gap: 8, minHeight: 52, borderBottom: '1px solid var(--bd)', opacity: fait ? 0.55 : 1 }}>
                    <button type="button" aria-label={t('pd_etape_cycle_hint').replace(/\{status\}/g, etapeLabels[e.statut])} onClick={() => void onCycleEtape(e.id, e.statut)}
                      style={{ ...square, display: 'grid', placeItems: 'center', border: 0, background: 'none', flexShrink: 0 }}>
                      <span style={{ width: 24, height: 24, border: `2px solid ${col}`, borderRadius: 6, background: fait ? col : 'transparent', color: fait ? '#111' : col, display: 'grid', placeItems: 'center', fontSize: 13 }}>
                        {fait ? '✓' : e.statut === 'bloque' ? '✕' : e.statut === 'en_cours' ? '…' : ''}
                      </span>
                    </button>
                    <span style={{ flex: 1, minWidth: 0 }}>
                      <span style={{ display: 'block', textDecoration: fait ? 'line-through' : 'none', overflowWrap: 'anywhere' }}>{e.nom}</span>
                      <span style={{ display: 'block', fontSize: 12, color: late ? 'var(--rust)' : 'var(--tx3)' }}>
                        {etapeLabels[e.statut]}{e.date_echeance ? ` · ${dayFmt(e.date_echeance)}` : ''}
                      </span>
                    </span>
                    {late || (e.overdue_override && !fait) ? (
                      <button type="button" className="btn ghost sm" title={t(late ? 'pd_ignore_overdue_title' : 'pd_restore_overdue_title')} onClick={() => void onOverdueOverride(e.id, e.overdue_override)} style={{ minHeight: 44, fontSize: 12, flexShrink: 0 }}>
                        {t(late ? 'pd_ignore_overdue_btn' : 'pd_overdue_ignored_btn')}
                      </button>
                    ) : null}
                  </div>
                )
              })}
            </>
          ) : null}

          {open.exhibition_process_id || open.url || open.vault_path ? <h3 className="t-eyebrow" style={eyebrow}>{t('suivi_phone_links')}</h3> : null}
          {open.exhibition_process_id ? (
            <a href={`/atelier/exhibitions?exhibition=${encodeURIComponent(open.exhibition_process_id)}`} className="btn ghost" style={{ display: 'flex', minHeight: 44, alignItems: 'center' }}>{t('pipeline_open_exhibition_project')}</a>
          ) : null}
          {open.url ? (
            <a href={open.url.startsWith('http') ? open.url : `https://${open.url}`} target="_blank" rel="noopener noreferrer" style={{ display: 'flex', minHeight: 44, alignItems: 'center', color: 'var(--ac)', overflowWrap: 'anywhere' }}>{open.url}</a>
          ) : null}
          {open.vault_path ? (
            <a href={open.vault_path.startsWith('http') ? open.vault_path : `https://${open.vault_path}`} target="_blank" rel="noopener noreferrer" style={{ display: 'flex', gap: 8, minHeight: 44, alignItems: 'center', color: 'var(--ac)', overflowWrap: 'anywhere' }}>
              <span aria-hidden="true">📁</span><span>{t('pd_vault_folder')}</span>
            </a>
          ) : null}
          <ProcessOrders process={open} />
          <ProcessPapers processId={open.id} statut={open.statut} />
          {open.notes ? <p style={{ fontSize: 14, whiteSpace: 'pre-wrap', margin: '14px 0 0', color: 'var(--tx2, var(--tx))' }}>{open.notes}</p> : null}
          <LinkedVoiceNotes field="process_id" value={open.id} />
        </PhoneSheet>
      ) : null}
    </div>
  )
}
