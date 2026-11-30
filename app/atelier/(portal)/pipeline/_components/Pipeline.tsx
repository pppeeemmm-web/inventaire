'use client'

// Pipeline — parallel process tracker: Gantt + deadline sidebar + reminder panel.

import { useState, useCallback, useMemo, useEffect } from 'react'
import { useSearchParams } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { stringifyError } from '@/lib/error'
import { toast } from '@/lib/ui/toast'
import { registerUndo } from '@/lib/ui/undo'
import { setProcessStatus } from '@/app/atelier/(portal)/pipeline/actions'
import {
  ATELIER_NARROW_MQ,
  TYPE_COLORS,
  type EtapeStatut,
  type Process,
  type ProcessStatut,
  type ProcessType,
  type Reminder,
} from '@/components/atelier/pipeline/pipeline-shared'
import { computePipelinePulseItems, daysUntil } from '@/lib/pipeline-deadlines'
import { buildPipelineCalendarEvents, normalizePipelineCalendarAnchor, type PipelineCalendarRange } from '@/lib/pipeline-calendar'
import { useMediaQuery } from '@/lib/useMediaQuery'
import { PipelineCalendarView } from '@/components/atelier/PipelineCalendarView'
import { PipelineGanttView } from '@/components/atelier/pipeline/PipelineGanttView'
import { PipelineGanttChart } from '@/components/atelier/pipeline/PipelineGanttChart'
import { PipelineProcessDrawer } from '@/components/atelier/pipeline/PipelineProcessDrawer'
import { PipelineProcessModal } from '@/components/atelier/pipeline/PipelineProcessModal'
import { PipelineDeadlineSidebar } from '@/components/atelier/pipeline/PipelineDeadlineSidebar'
import { PipelinePhone } from '@/components/atelier/pipeline/PipelinePhone'
import { PipelineRemindersPanel } from '@/components/atelier/pipeline/PipelineRemindersPanel'
import { PipelineToolbar } from '@/components/atelier/pipeline/PipelineToolbar'
import { usePipelineLoad } from '@/components/atelier/pipeline/usePipelineLoad'
import {
  markSuiviReminderRead,
} from '@/app/atelier/reminders-actions'
import type { Oeuvre } from '@/lib/types/database'
import { fromSuiviEtape } from '@/lib/pipeline/suivi-client'
import {
  dateLocaleTag,
  nextEtapeStatut,
  processToPulseProcess,
  urgencyColor,
  useSuiviLabels,
} from '@/components/atelier/pipeline/pipeline-suivi-labels'

interface Props {
  oeuvres:     Oeuvre[]
  contacts:    any[]
  groups:      { id: string; name: string }[]
  /** Server-loaded unread reminders; refreshed via `load` + `router.refresh`. */
  initialReminders: Reminder[]
  /** After marking reminders read / creating one — revalidates server count + RSC. */
  onRemindersMutated?: () => Promise<void>
}

export function Pipeline({ oeuvres, contacts, groups, initialReminders, onRemindersMutated }: Props) {
  const { typeLabel, t, lang } = useSuiviLabels()
  const dateLocTag = dateLocaleTag(lang)
  const atelierNarrow = useMediaQuery(ATELIER_NARROW_MQ)
  const { processes, setProcesses, reminders, setReminders, loading, load } = usePipelineLoad(initialReminders)
  const [typeFilter,  setTypeFilter]  = useState<ProcessType | 'all'>('all')
  const [showDone,    setShowDone]    = useState(false)
  const [mainView,    setMainView]    = useState<'gantt' | 'calendar'>('gantt')
  const [calendarRange, setCalendarRange] = useState<PipelineCalendarRange>('month')
  const [calendarAnchor, setCalendarAnchor] = useState(() => {
    const n = new Date()
    return new Date(n.getFullYear(), n.getMonth(), 1)
  })
  const [editing,     setEditing]     = useState<Process | 'new' | null>(null)
  const [inspectedId, setInspectedId] = useState<string | null>(null)

  // Derive the open drawer's process from live state — always fresh after optimistic updates
  const inspected = useMemo(
    () => inspectedId ? (processes.find(p => p.id === inspectedId) ?? null) : null,
    [inspectedId, processes]
  )

  // `/atelier/pipeline?process=<id>` (share triage, note links) opens that project's drawer once
  // it is loaded, then drops the param so closing the drawer does not reopen it.
  const searchParams = useSearchParams()
  const deepProcessId = searchParams.get('process')
  useEffect(() => {
    if (!deepProcessId || !processes.some((p) => p.id === deepProcessId)) return
    setInspectedId(deepProcessId)
    const q = new URLSearchParams(window.location.search)
    q.delete('process')
    const qs = q.toString()
    window.history.replaceState({}, '', qs ? `${window.location.pathname}?${qs}` : window.location.pathname)
  }, [deepProcessId, processes])

  const filtered = useMemo(() => processes.filter((p) => {
    if (!showDone && ['perdu','annule','termine'].includes(p.statut)) return false
    if (typeFilter !== 'all' && p.type !== typeFilter) return false
    return true
  }), [processes, typeFilter, showDone])

  const upcoming = useMemo(() => computePipelinePulseItems(processes), [processes])
  const calendarEvents = useMemo(() => {
    const pulseProcs = filtered.map(processToPulseProcess)
    const allowed = new Set(filtered.map((p) => p.id))
    return buildPipelineCalendarEvents(pulseProcs, reminders, { allowedProcessIds: allowed })
  }, [filtered, reminders])

  const resolveCalendarColor = useCallback(
    (processType: string) => {
      if (processType === 'reminder') return 'var(--ac)'
      const typ = processType as ProcessType
      return TYPE_COLORS[typ] ?? '#888888'
    },
    [],
  )

  const onCalendarRangeChange = useCallback((r: PipelineCalendarRange) => {
    setCalendarRange(r)
    setCalendarAnchor((a) => normalizePipelineCalendarAnchor(r, a))
  }, [])

  async function tickEtape(etapeId: string) {
    const { error } = await fromSuiviEtape(createClient()).update({ statut: 'fait' }).eq('id', etapeId)
    if (error) alert(`${t('error_prefix')} ${stringifyError(error)}`)
    await load()
  }
  async function cycleEtapeStatut(etapeId: string, current: EtapeStatut) {
    const next = nextEtapeStatut(current)
    const { error } = await fromSuiviEtape(createClient()).update({ statut: next }).eq('id', etapeId)
    if (error) {
      alert(`${t('error_prefix')} ${stringifyError(error)}`)
      return
    }
    // Optimistic patch — drawer re-renders immediately without a round-trip
    setProcesses(prev => prev.map(p => ({
      ...p,
      etapes: p.etapes.map(e => e.id === etapeId ? { ...e, statut: next } : e),
    })))
  }
  async function toggleOverdueOverride(etapeId: string, current: boolean) {
    const { error } = await fromSuiviEtape(createClient()).update({ overdue_override: !current }).eq('id', etapeId)
    if (error) {
      alert(`${t('error_prefix')} ${stringifyError(error)}`)
      return
    }
    setProcesses(prev => prev.map(p => ({
      ...p,
      etapes: p.etapes.map(e => e.id === etapeId ? { ...e, overdue_override: !current } : e),
    })))
  }
  async function cycleStatut(processId: string, current: ProcessStatut) {
    const order: ProcessStatut[] = ['en_cours', 'gagne', 'termine', 'perdu', 'annule']
    await setStatut(processId, current, order[(order.indexOf(current) + 1) % order.length])
  }
  /** The status door, then what the screen says: a paper move that failed after the status was saved is said. */
  async function writeStatut(processId: string, next: ProcessStatut): Promise<boolean> {
    try {
      const res = await setProcessStatus(processId, next)
      if ('error' in res) {
        toast.error(`${t('error_prefix')} ${res.error}`)
        return false
      }
      if (res.papersError) toast.error(`${t('ppr_papers_not_moved')} ${res.papersError}`)
      return true
    } catch (e) {
      toast.error(`${t('error_prefix')} ${stringifyError(e)}`)
      return false
    }
  }
  /** One statut write for the Gantt's cycle and the phone's choice, through the status door (its papers follow it in
   *  the Vault): closing a dossier that leaves the list offers an undo, which puts the papers back too. */
  async function setStatut(processId: string, current: ProcessStatut, next: ProcessStatut) {
    const ok = await writeStatut(processId, next)
    const error = !ok
    await load()
    // termine/perdu/annule drops the row from the chart while "show completed"
    // is off — the status pill vanishes with it, so a mis-tap was unrecoverable.
    // Offer an undo that restores the previous status.
    if (!error && !showDone && ['termine', 'perdu', 'annule'].includes(next)) {
      const undoStatus = async () => {
        if (await writeStatut(processId, current)) await load()
      }
      const tid = toast.success(t('pipeline_hidden_done_undo'), {
        ttlMs: 8000,
        action: { label: t('undo'), onClick: () => { void undoStatus() } },
      })
      registerUndo({
        ttlMs: 8000,
        linkedToastId: tid,
        undo: () => { void undoStatus() },
      })
    }
  }

  if (loading) return <div style={{ padding: 40 }} className="t-mono-sm">{t('pipeline_loading')}</div>

  const dismissReminder = async (rid: string) => {
    const res = await markSuiviReminderRead(rid)
    if (!res.ok) {
      toast.error(`${t('error_prefix')} ${res.error}`)
      return
    }
    setReminders((p) => p.filter((x) => x.id !== rid))
    await onRemindersMutated?.()
  }

  const editModal = editing ? (
    <PipelineProcessModal
      oeuvres={oeuvres}
      contacts={contacts}
      groups={groups}
      process={editing === 'new' ? null : editing}
      onClose={() => setEditing(null)}
      onRemindersMutated={onRemindersMutated}
      onSaved={async () => {
        setEditing(null)
        await load()
      }}
    />
  ) : null

  if (atelierNarrow) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', flex: 1, height: '100%', minHeight: 0, minWidth: 0 }}>
        <PipelinePhone
          processes={processes}
          reminders={reminders}
          contacts={contacts}
          openId={inspectedId}
          setOpenId={setInspectedId}
          onNew={() => setEditing('new')}
          onEdit={(p) => { setEditing(p); setInspectedId(null) }}
          onCycleEtape={cycleEtapeStatut}
          onOverdueOverride={toggleOverdueOverride}
          onSetStatut={setStatut}
          onDismissReminder={dismissReminder}
        />
        {editModal}
      </div>
    )
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'row', height: '100%', minHeight: 0 }}>

      {/* ── Main ────────────────────────────────────────────────── */}
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0, minWidth: 0, overflow: 'hidden' }}>

        <PipelineToolbar
          mainView={mainView}
          setMainView={setMainView}
          typeFilter={typeFilter}
          setTypeFilter={setTypeFilter}
          showDone={showDone}
          setShowDone={setShowDone}
          setEditing={setEditing}
          t={t as (key: string) => string}
          typeLabel={typeLabel}
        />

        {/* ── Content ────────────────────────────────────────────── */}
        <div style={{ flex: 1, overflow: 'auto', minHeight: 0, minWidth: 0, display: 'flex', flexDirection: 'column' }}>

        {editModal}

        {/* Gantt, calendar (desktop), or pulse list (mobile) */}
        <div style={{ flex: 1, overflow: 'auto', minHeight: 0, minWidth: 0 }}>
          {mainView === 'calendar' ? (
            <PipelineCalendarView
              events={calendarEvents}
              range={calendarRange}
              anchor={calendarAnchor}
              onAnchorChange={setCalendarAnchor}
              onRangeChange={onCalendarRangeChange}
              localeTag={dateLocTag}
              t={t as (k: string) => string}
              narrow={false}
              resolveTypeColor={resolveCalendarColor}
              onOpenProcess={(id) => setInspectedId(id)}
              onTickEtape={tickEtape}
              onDismissReminder={async (rid) => {
                const res = await markSuiviReminderRead(rid)
                if (!res.ok) {
                  toast.error(`${t('error_prefix')} ${res.error}`)
                  return
                }
                setReminders((p) => p.filter((x) => x.id !== rid))
                await onRemindersMutated?.()
              }}
            />
          ) : filtered.length === 0 ? (
            <div className="t-mono-sm" style={{ color: 'var(--tx3)', padding: '40px 28px', textAlign: 'center' }}>
              {t('pipeline_no_processes')}
            </div>
          ) : (
            <PipelineGanttView narrow={false}>
              <PipelineGanttChart
                processes={filtered}
                dateLocaleTag={dateLocTag}
                narrow={false}
                onSelect={(p) => setInspectedId(p.id)}
                onEdit={setEditing}
                onRefresh={load}
                onCycleStatut={cycleStatut}
              />
            </PipelineGanttView>
          )}
        </div>
      </div>
    </div>

      {/* ── Right sidebar ────────────────────────────────────────── */}
      <PipelineDeadlineSidebar narrow={false}>
        <div style={{ padding: '16px 16px 0' }}>
          <div className="t-eyebrow" style={{ marginBottom: 12 }}>{t('pipeline_upcoming_deadlines')}</div>
          {upcoming.length === 0
            ? <div className="t-mono-sm" style={{ color:'var(--tx3)' }}>{t('pipeline_no_upcoming_60')}</div>
            : <div style={{ display:'flex', flexDirection:'column', gap:8 }}>
                {upcoming.slice(0,20).map((item,i) => {
                  const days = daysUntil(item.date)
                  const col  = urgencyColor(days)
                  return (
                    <div
                      key={i}
                      role="button"
                      tabIndex={0}
                      aria-label={t('pipeline_sidebar_open_process_aria')}
                      onClick={() => setInspectedId(item.processId)}
                      onKeyDown={(ev) => {
                        if (ev.key === 'Enter' || ev.key === ' ') {
                          ev.preventDefault()
                          setInspectedId(item.processId)
                        }
                      }}
                      style={{ padding:'10px 14px', borderLeft:`3px solid ${TYPE_COLORS[item.type as ProcessType] ?? '#888'}`, background:'var(--bg0)', display:'flex', alignItems:'flex-start', gap:8, cursor:'pointer' }}
                    >
                      <div style={{ flex:1, minWidth:0 }}>
                        <div style={{ fontSize:13, color:'var(--tx)', fontWeight:500, lineHeight:1.3 }}>{item.label}</div>
                        <div style={{ fontSize:11, color:col, fontWeight:days<=7?700:400, marginTop:4 }}>
                          {days < 0
                            ? t('pipeline_sidebar_overdue_fmt').replace(/\{days\}/g, String(Math.abs(days)))
                            : days === 0
                              ? t('pipeline_sidebar_today')
                              : t('pipeline_sidebar_in_days_fmt').replace(/\{days\}/g, String(days))}
                          {' · '}{new Date(item.date).toLocaleDateString(dateLocTag,{day:'numeric',month:'short'})}
                          {item.deadline_time ? ` · ${item.deadline_time}` : ''}
                        </div>
                      </div>
                      {item.etapeId && (
                        <button
                          type="button"
                          onClick={async (ev) => {
                            ev.stopPropagation()
                            try {
                              await tickEtape(item.etapeId!)
                            } catch (err) {
                              alert(`${t('error_prefix')} ${stringifyError(err)}`)
                            }
                          }}
                          title={t('pipeline_etape_tick_title')}
                          style={{ flexShrink:0, minWidth:44, minHeight:44, width:44, height:44, border:'1px solid var(--bd)', background:'var(--bg1)', color:'var(--tx3)', cursor:'pointer', fontSize:13, display:'flex', alignItems:'center', justifyContent:'center', marginTop:1 }}
                        >✓</button>
                      )}
                    </div>
                  )
                })}
              </div>
          }
        </div>

        {reminders.length > 0 && (
          <PipelineRemindersPanel>
            <div className="t-eyebrow" style={{ marginBottom:12 }}>{t('pipeline_reminders_header')}</div>
            <div style={{ display:'flex', flexDirection:'column', gap:5 }}>
              {reminders.map((r) => {
                const days = daysUntil(r.remind_at)
                return (
                  <div key={r.id} style={{ padding:'10px 14px', background:'var(--bg0)', display:'flex', alignItems:'flex-start', gap:10 }}>
                    <div style={{ fontSize:12, color:urgencyColor(days), marginTop:1, flexShrink:0 }}>{days<=0?'●':'○'}</div>
                    <div style={{ flex:1 }}>
                      <div style={{ fontSize:13, color:'var(--tx)', lineHeight:1.3 }}>{r.message}</div>
                      <div style={{ fontSize:11, color:'var(--tx3)', marginTop:4 }}>
                        {new Date(r.remind_at).toLocaleDateString(dateLocTag,{day:'numeric',month:'short'})}
                      </div>
                    </div>
                    <button type="button" aria-label={t('delete')} style={{ fontSize:12, color:'var(--tx3)', flexShrink:0, minHeight: 44, minWidth: 44 }}
                      onClick={async() => {
                        try {
                          const res = await markSuiviReminderRead(r.id)
                          if (!res.ok) {
                            alert(`${t('error_prefix')} ${res.error}`)
                            return
                          }
                          setReminders(p => p.filter(x => x.id !== r.id))
                          await onRemindersMutated?.()
                        } catch (err) {
                          alert(`${t('error_prefix')} ${err instanceof Error ? err.message : String(err)}`)
                        }
                      }}>✕</button>
                  </div>
                )
              })}
            </div>
          </PipelineRemindersPanel>
        )}
      </PipelineDeadlineSidebar>

      {/* Modals */}
      {inspected !== null && (
        <PipelineProcessDrawer
          process={inspected}
          onClose={()=>setInspectedId(null)}
          onEdit={()=>{setEditing(inspected);setInspectedId(null)}}
          onRefresh={async()=>{await load()}}
          onCycleEtape={cycleEtapeStatut}
          onOverdueOverride={toggleOverdueOverride}
        />
      )}
    </div>
  )
}
