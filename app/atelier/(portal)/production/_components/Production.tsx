'use client'

// Production — action-based task board for works.
// One column per work_action_type. A work appears in every column
// where it has a pending (done=false) work_action.
// Works that are Catalogué or sold/lost/destroyed are excluded.

import { formatAnnee } from '@/lib/dated'
import { useMemo, useState, useEffect, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import Image from 'next/image'
import { useI18n } from '@/lib/i18n/context'
import { toast } from '@/lib/ui/toast'
import { useMediaQuery } from '@/lib/useMediaQuery'
import { PhoneListToolbar } from '@/components/shared/phone/PhoneListToolbar'
import type { DictKey } from '@/lib/i18n/dictionary'
import { createClient } from '@/lib/supabase/client'
import { getWorkActionTypes, invalidateWorkActionTypesCache } from '@/lib/work-action-type-cache'
import { workActionTypeDisplayLabel } from '@/lib/work-action-type-label'
import { imageUrl, thumbUrl, statusOf } from '@/lib/data'
import { isInProduction } from '@/lib/production-scope'
import { addBoardTask, completeBoardTask, moveBoardTask, type BoardResult } from '@/app/atelier/works/production-board-actions'
import { addActionType, deleteActionType } from '@/app/atelier/works/production-type-actions'
import { gateErrorKey } from '@/lib/work-save-error'
import { useConfirmStep } from '@/hooks/useConfirmStep'
import { ReportLinkButton } from '@/components/atelier/ReportLinkButton'
import { MissingThumb, WorkThumb } from '@/components/atelier/WorkThumb'
import { ImageLoupe } from '@/components/atelier/ImageLoupe'
import { WorkCaption } from '@/components/atelier/WorkChip'
import { WorkThumbLabel } from '@/components/atelier/WorkThumbLabel'
import { untitledLine } from '@/lib/work-preview-cache'
import type { Oeuvre } from '@/lib/types/database'
import { fetchEntrustedOut, type EntrustedOutWork } from '@/app/atelier/(portal)/sales/orders-actions'

// ── Types ────────────────────────────────────────────────────

/** Refusals from production-board-actions.ts; database gates fall back to gateErrorKey. */
const BOARD_OWN_ERRORS: Record<string, DictKey> = {
  catalogue_requires_photo: 'prod_err_catalogue_requires_photo',
  photo_requires_catalogue: 'prod_err_photo_requires_catalogue',
}
function boardErrorKey(code: string): DictKey | null {
  return BOARD_OWN_ERRORS[code] ?? gateErrorKey(code)
}

interface ActionType {
  id:         number
  label:      string
  color:      string
  sort_order: number
  field_key:  string | null  // Oeuvres field to set true when action FIS ticked done
}

interface WorkAction {
  id:             number
  oeuvre_id:      number
  action_type_id: number
  done:           boolean
  note:           string | null
}

interface FieldIssue {
  id:                  number
  created_at:          string
  action:              string
  details:             string | null
  type:                string | null
  status:              string | null
  priority:            string | null
  severity:            string | null
  oeuvre_id:           number | null
  work_action_type_id: number | null
  photo_r2_key:        string | null
}




// ── Component ────────────────────────────────────────────────

interface Props {
  oeuvres:        Oeuvre[]
  tM:             Record<number, string>
  statusLabelMap: Record<number, string>
  onOpen:         (o: Oeuvre) => void
  /** When the catalogue has more rows than loaded, UI clarifies subset scope. */
  oeuvresPaging?: { totalCount: number; nextCursor: number | null; pageSize: number }
}

export function Production({ oeuvres, tM, statusLabelMap, onOpen }: Props) {
  const { t } = useI18n()
  const router = useRouter()
  const [search,      setSearch]      = useState('')
  // Phone (Pem 2026-11-29: « one column at a time on the phone »): the stage shown; null = the first holding works.
  const [phoneCol,    setPhoneCol]    = useState<number | null>(null)
  const [actionTypes, setActionTypes] = useState<ActionType[]>([])
  const [actions,     setActions]     = useState<WorkAction[]>([])
  const [fieldIssues, setFieldIssues] = useState<FieldIssue[]>([])
  /** Works « Confié » and out at a craftsperson's (R7, read only): strip above the board + card badge. */
  const [entrusted, setEntrusted] = useState<EntrustedOutWork[]>([])
  const [localOeuvres, setLocalOeuvres] = useState<Oeuvre[]>(oeuvres)
  const { confirmStep, confirmDialog } = useConfirmStep()
  const [loading,     setLoading]     = useState(true)
  const [editingTypes, setEditingTypes] = useState(false)

  // Sync with props when they change
  useEffect(() => {
    setLocalOeuvres(oeuvres)
  }, [oeuvres])

  const sb = createClient()

  const loadData = useCallback(async () => {
    const [types, { data: acts }, { data: issues }] = await Promise.all([
      getWorkActionTypes(sb),
      // Open = not done and not paused (paused = the work is in Archive, archive_shelf.sql).
      sb.from('work_action').select('*').eq('done', false).is('paused_at', null),
      sb
        .from('studio_task')
        .select('id,created_at,action,details,type,status,priority,severity,oeuvre_id,work_action_type_id,photo_r2_key')
        .eq('kind', 'field')
        .neq('status', 'completed')
        .neq('status', 'dismissed')
        .order('created_at', { ascending: false })
        .limit(12),
    ])
    setActionTypes(types as ActionType[])
    if (acts) setActions(acts)
    setFieldIssues((issues ?? []) as FieldIssue[])
    setLoading(false)
  }, [sb])

  // Separate from loadData: the board must not wait for (or fail with) the orders read.
  useEffect(() => {
    let live = true
    fetchEntrustedOut().then((rows) => { if (live) setEntrusted(rows) }).catch(() => { /* board works without it */ })
    return () => { live = false }
  }, [])
  const entrustedById = useMemo(() => new Map(entrusted.map((e) => [e.oeuvre_id, e])), [entrusted])

  useEffect(() => { loadData() }, [loadData])

  // Map: actionTypeId → Set<oeuvreId> with pending action
  const actionMap = useMemo(() => {
    const m = new Map<number, Set<number>>()
    for (const a of actions) {
      if (!m.has(a.action_type_id)) m.set(a.action_type_id, new Set())
      m.get(a.action_type_id)!.add(a.oeuvre_id)
    }
    return m
  }, [actions])

  // Active works — not catalogued OR has pending actions, not sold/lost/destroyed
  const active = useMemo(() => {
    const sq = search.trim().toLowerCase()
    
    // Set of all oeuvreIds that have at least one pending action
    const worksWithActions = new Set<number>()
    for (const a of actions) worksWithActions.add(a.oeuvre_id)

    return localOeuvres.filter((o) => {
      if (!isInProduction(o, worksWithActions)) return false
      if (sq) {
        const bag = `${o.Titre ?? ''} #${o.OeuvreID} ${o.Technique != null ? (tM[o.Technique] ?? '') : ''}`.toLowerCase()
        if (!bag.includes(sq)) return false
      }
      return true
    })
  }, [localOeuvres, tM, search, actions])

  const oeuvresById = useMemo(
    () => new Map(localOeuvres.map((o) => [o.OeuvreID, o])),
    [localOeuvres],
  )

  // Every move goes through the server (production-board-actions.ts): a refused save is shown and the
  // board redraws from what the database kept — status, tasks and history follow the stage there.
  function applyBoardResult(oeuvreId: number, r: BoardResult): boolean {
    if ('error' in r) {
      const key = boardErrorKey(r.error)
      alert(key ? t(key) : t('prod_tab_err_update').replace('{msg}', r.error))
      void loadData()
      return false
    }
    if (r.work) {
      const w = r.work
      setLocalOeuvres((prev) => prev.map((item) => (item.OeuvreID === oeuvreId
        ? {
            ...item,
            statusId: w.statusId,
            Catalogué: !!w.Catalogué,
            NeedsPhotograph: !!w.NeedsPhotograph,
            Encadree: w.Encadree,
            Montee: w.Montee,
            Exposable: w.Exposable,
          }
        : item)))
    }
    setActions((prev) => [...prev.filter((a) => a.oeuvre_id !== oeuvreId), ...r.openTasks])
    router.refresh()
    return true
  }

  async function markDone(oeuvreId: number, actionTypeId: number) {
    // Photo validated on a studio work → Disponible + public (reference/work-rules §5, decided 2026-11-17): ask first.
    const w = oeuvresById.get(oeuvreId)
    if (actionTypeId === 6 && (w?.statusId === 1 || w?.statusId === 2) && w?.Catalogué) {
      const ok = await confirmStep({
        title: t('wr_photo_go_title'),
        body: t('wr_photo_go_body'),
        confirmLabel: t('wr_photo_go_ok'),
        cancelLabel: t('wr_photo_go_cancel'),
      })
      if (!ok) return
    }
    applyBoardResult(oeuvreId, await completeBoardTask(oeuvreId, actionTypeId))
  }

  async function addAction(oeuvreId: number, actionTypeId: number) {
    applyBoardResult(oeuvreId, await addBoardTask(oeuvreId, actionTypeId))
  }

  // Drag a card back to an earlier column (desktop, owner 2026-11-12): the open to-do of the source
  // column goes (not ticked) and one opens on the target. Onto Catalogue = back to the Atelier stage.
  // Forward onto Photography stays on ✓ only.
  const [drag, setDrag] = useState<{ oid: number; from: number } | null>(null)
  async function moveAction(oeuvreId: number, fromType: number, toType: number) {
    if (fromType === toType) return
    if (toType === 6) {
      toast.info(t('prod_drag_forward_tick'))
      return
    }
    applyBoardResult(oeuvreId, await moveBoardTask(oeuvreId, fromType, toType))
  }

  const productionCount = localOeuvres.filter(o => statusOf(o, statusLabelMap) === 'en_production').length
  const availableCount = localOeuvres.filter(o => statusOf(o, statusLabelMap) === 'available').length
  const archivePemCount = localOeuvres.filter(o => statusOf(o, statusLabelMap) === 'artist_archive').length
  const soldCount       = localOeuvres.filter(o => statusOf(o, statusLabelMap) === 'sold').length
  const othersCount     = localOeuvres.length - (productionCount + availableCount + archivePemCount + soldCount)

  const narrow = useMediaQuery('(max-width: 767px)')
  /** Columns whose « + » search is open: an empty column widens back while it is used. */
  const [addOpenCols, setAddOpenCols] = useState<Set<number>>(() => new Set())

  const boardColumns = useMemo(() => actionTypes.map((at) => {
      const ids   = actionMap.get(at.id) ?? new Set<number>()
      // Cascade (owner 2026-11-12): Cataloguer → Photographier → Disponible. A work sits in
      // ONE of these two stages: not catalogued = Catalogue only, whatever its photo flag
      // or task; Photography once catalogued. Handling columns (frame, mount, ship…) can
      // stack — that work is past production stages.
      const isPhotoColumn = at.id === 6 // 'Photographier'
      const isCatalogueColumn = at.id === 9 // 'Cataloguer'
      const works = active.filter((o) => {
        if (isCatalogueColumn) return ids.has(o.OeuvreID) || !o.Catalogué
        if (isPhotoColumn) return !!o.Catalogué && (ids.has(o.OeuvreID) || !!o.NeedsPhotograph)
        return ids.has(o.OeuvreID)
      })
      return { at, works }
    }), [actionTypes, actionMap, active])
  const stageCounts = useMemo(() => new Map(boardColumns.map((c) => [c.at.id, c.works.length])), [boardColumns])
  const phoneShownId = phoneCol != null && boardColumns.some((c) => c.at.id === phoneCol)
    ? phoneCol
    : (boardColumns.find((c) => c.works.length > 0) ?? boardColumns[0])?.at.id ?? null

  if (loading) {
    return <div className="t-mono-sm" style={{ padding: 40, color: 'var(--tx3)' }}>{t('loading')}</div>
  }

  const statParts = [
    t('prod_tab_stat_wip').replace('{n}', String(active.length)),
    t('prod_tab_stat_available').replace('{n}', String(availableCount)),
    t('prod_tab_stat_archive_pem').replace('{n}', String(archivePemCount)),
  ]
  if (soldCount > 0) statParts.push(t('prod_tab_stat_sold').replace('{n}', String(soldCount)))
  if (othersCount > 0) {
    statParts.push(
      othersCount === 1
        ? t('prod_tab_stat_other_one').replace('{n}', String(othersCount))
        : t('prod_tab_stat_others').replace('{n}', String(othersCount)),
    )
  }
  const statLine = statParts.join(' · ')


  return (
    <div style={{ padding: narrow ? '12px 16px 0' : '16px 28px 0', height: '100%', display: 'flex', flexDirection: 'column', overflowX: 'hidden', overflowY: 'auto', width: '100%', flex: 1 }}>
      {confirmDialog}

      {/* Header — Ring A.3: stack on narrow (field terminal) */}
      <div
        style={{
          display: 'flex',
          flexDirection: narrow ? 'column' : 'row',
          alignItems: narrow ? 'stretch' : 'center',
          gap: narrow ? 10 : 12,
          marginBottom: 14,
          flexShrink: 0,
        }}
      >
        <div>
          <div className="t-label">{t('production')}</div>
          {narrow ? (
            <ul
              className="t-mono-sm"
              style={{
                margin: '8px 0 0',
                padding: 0,
                listStyle: 'none',
                display: 'flex',
                flexDirection: 'column',
                gap: 6,
                color: 'var(--tx3)',
                fontSize: 11,
                lineHeight: 1.35,
              }}
            >
              {statParts.map((part, i) => (
                <li key={`prod-stat-${i}`}>{part}</li>
              ))}
            </ul>
          ) : (
            <div className="t-mono-sm" style={{ color: 'var(--tx3)', marginTop: 3 }}>
              {statLine}
            </div>
          )}
        </div>
        {narrow ? null : (
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('prod_tab_filter_ph')}
            style={{
              marginLeft: 'auto',
              padding: '8px 14px',
              fontSize: 13,
              background: 'var(--bg1)',
              border: '1px solid var(--bd)',
              color: 'var(--tx)',
              width: 220,
              minWidth: 0,
              boxSizing: 'border-box',
            }}
          />
        )}
        <button
          type="button"
          onClick={() => setEditingTypes((v) => !v)}
          style={{
            padding: '8px 12px',
            fontSize: 12,
            cursor: 'pointer',
            color: editingTypes ? 'var(--ac)' : 'var(--tx3)',
            background: editingTypes ? 'var(--bg2)' : 'transparent',
            border: '1px solid var(--bd)',
            minHeight: 44,
            alignSelf: narrow ? 'stretch' : undefined,
          }}
          title={t('prod_tab_manage_columns_title')}
        >
          ⚙ {t('prod_tab_columns_btn')}
        </button>
        {/* Access-style: the report lives in Studio → Rapports, seeded with this board's works. */}
        <ReportLinkButton source="production" style={{ alignSelf: narrow ? 'stretch' : undefined }} />
      </div>

      {narrow ? <PhoneListToolbar query={search} onQuery={setSearch} placeholder={t('prod_tab_filter_ph')} chips={null} testId="prod-phone-toolbar" /> : null}

      <MaterialOverview
        fieldIssues={fieldIssues}
        actionTypes={actionTypes}
        oeuvresById={oeuvresById}
        onOpen={onOpen}
      />

      {entrusted.length > 0 && <EntrustedStrip rows={entrusted} oeuvresById={oeuvresById} onOpen={onOpen} narrow={narrow} />}


      {/* Action type manager */}
      {editingTypes && (
        <ActionTypeManager
          actionTypes={actionTypes}
          onRefresh={loadData}
          onClose={() => setEditingTypes(false)}
        />
      )}

      {narrow ? (
        <ProductionStagePills
          stages={actionTypes.map((at) => ({ id: at.id, label: workActionTypeDisplayLabel(at.id, at.label, t), color: at.color }))}
          counts={stageCounts}
          selected={phoneShownId}
          onSelect={setPhoneCol}
        />
      ) : null}

      {/* Kanban — fills the remaining height, but never collapses: on a short viewport the
          page scrolls instead (the header, overview and pivot above take their height first). */}
      <div style={{
        flex: 1,
        overflowX: 'auto',
        overflowY: 'hidden',
        minHeight: 'min(520px, 70vh)',
        background: 'var(--bd)', // Grid lines
        display: 'flex',
      }}>
        <div style={{
          display: 'flex',
          gap: 1,
          height: '100%',
          flex: 1,
          alignItems: 'stretch',
          minWidth: 0,
        }}>
          {(() => {
            const columns = boardColumns
            // Desktop (LayoutFixes.notes.md 2026-11-18): an empty column folds to a 44 px strip (still a drop
            // target, « + » still there) and the columns holding works share the room — equal columns left
            // 36 px for a card title at 1280.
            const anyWorks = columns.some((c) => c.works.length > 0)
            // Phone: one stage at a time, full width (the desk keeps the whole board side by side).
            const shown = narrow ? columns.filter((c) => c.at.id === phoneShownId) : columns
            return shown.map(({ at, works }) => {
            const folded = !narrow && anyWorks && works.length === 0 && !addOpenCols.has(at.id)
            return (
              <div
                key={at.id}
                style={{
                  flex: narrow ? '1 1 auto' : folded ? '0 0 auto' : '1 1 0',
                  display: 'flex',
                  flexDirection: 'column',
                  minWidth: narrow ? 0 : folded ? 44 : 140,
                  width: narrow ? '100%' : folded ? 44 : undefined,
                  height: '100%',
                }}
              >
                <ActionColumn
                  actionType={at}
                  works={works}
                  folded={folded}
                  onAddToggle={(open) => setAddOpenCols((prev) => {
                    const next = new Set(prev)
                    if (open) next.add(at.id)
                    else next.delete(at.id)
                    return next
                  })}
                  active={active}
                  tM={tM}
                  oeuvresById={oeuvresById}
                  entrustedById={entrustedById}
                  onMarkDone={(oid) => markDone(oid, at.id)}
                  onAddAction={(oid) => addAction(oid, at.id)}
                  onOpen={onOpen}
                  dragEnabled={!narrow}
                  dragging={drag}
                  onDragStartWork={(oid) => setDrag({ oid, from: at.id })}
                  onDragEndWork={() => setDrag(null)}
                  onDropWork={() => {
                    if (drag) void moveAction(drag.oid, drag.from, at.id)
                    setDrag(null)
                  }}
                />
              </div>
            )
            })
          })()}
        </div>
      </div>
    </div>
  )
}

// ── Action column ─────────────────────────────────────────────

function ActionColumn({
  actionType, works, active, tM, entrustedById, onMarkDone, onAddAction, onOpen,
  dragEnabled = false, dragging = null, onDragStartWork, onDragEndWork, onDropWork,
  folded = false, onAddToggle,
}: {
  actionType:  ActionType
  works:       Oeuvre[]
  /** Empty column on the desktop board: a 44 px strip (label written upwards, count, « + »). */
  folded?:     boolean
  onAddToggle?: (open: boolean) => void
  active:      Oeuvre[]
  tM:          Record<number, string>
  oeuvresById: Map<number, Oeuvre>
  entrustedById: Map<number, EntrustedOutWork>
  onMarkDone:  (oid: number) => void
  onAddAction: (oid: number) => void
  onOpen:      (o: Oeuvre) => void
  dragEnabled?: boolean
  dragging?: { oid: number; from: number } | null
  onDragStartWork?: (oid: number) => void
  onDragEndWork?: () => void
  onDropWork?: () => void
}) {
  const { t } = useI18n()
  const [showAdd, setShowAddState] = useState(false)
  const setShowAdd = (open: boolean) => { setShowAddState(open); onAddToggle?.(open) }
  const [over, setOver] = useState(false)
  const isTarget = !!dragging && dragging.from !== actionType.id
  const [addQ,    setAddQ]    = useState('')

  const columnTitle = workActionTypeDisplayLabel(actionType.id, actionType.label, t)

  const sortedWorks = useMemo(() => {
    return [...works].sort((a, b) => {
      const aDl = a.DateLivraison
      const bDl = b.DateLivraison
      const aCom = a.IsCommission
      const bCom = b.IsCommission

      // 1. Commissions with imminent deadlines first
      if (aCom && bCom) {
        if (aDl && bDl) return aDl.localeCompare(bDl)
        if (aDl) return -1
        if (bDl) return 1
        return 0
      }
      if (aCom) return -1
      if (bCom) return 1

      // 2. Others by ID (descending)
      return b.OeuvreID - a.OeuvreID
    })
  }, [works])

  const suggestions = useMemo(() => {
    if (!addQ.trim()) return []
    const sq = addQ.toLowerCase()
    return active.filter(o =>
      !works.find(w => w.OeuvreID === o.OeuvreID) &&
      (`${o.Titre ?? ''} #${o.OeuvreID}`).toLowerCase().includes(sq)
    ).slice(0, 8)
  }, [active, works, addQ])

  return (
    <div
      style={{
        background: over && isTarget ? 'var(--bg2)' : 'var(--bg1)',
        outline: isTarget ? `2px ${over ? 'solid' : 'dashed'} ${over ? actionType.color : 'var(--bd2)'}` : 'none',
        outlineOffset: -2,
        display: 'flex', flexDirection: 'column', minHeight: 0, width: '100%', flex: 1,
      }}
      data-testid={`production-column-${actionType.id}`}
      onDragOver={dragEnabled && isTarget ? (e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; if (!over) setOver(true) } : undefined}
      onDragLeave={dragEnabled ? (e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false) } : undefined}
      onDrop={dragEnabled && isTarget ? (e) => { e.preventDefault(); setOver(false); onDropWork?.() } : undefined}
    >
      {folded ? (
        <div
          title={`${columnTitle} · ${works.length}`}
          style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8, background: 'var(--bg2)', borderTop: `3px solid ${actionType.color}`, paddingTop: 2, minHeight: 0 }}
        >
          <button
            type="button"
            onClick={() => { setShowAdd(true); setAddQ('') }}
            title={t('prod_tab_add_work_title')}
            aria-label={t('prod_tab_add_work_title')}
            style={{ width: 44, height: 44, fontSize: 14, color: 'var(--tx3)', background: 'transparent', border: 'none', cursor: 'pointer', lineHeight: 1 }}
          >+</button>
          <span className="t-mono-sm" style={{ color: 'var(--tx3)' }}>{works.length}</span>
          <span
            className="t-eyebrow"
            style={{ color: actionType.color, fontSize: 12, fontWeight: 700, writingMode: 'vertical-rl', whiteSpace: 'nowrap', overflow: 'hidden', minHeight: 0 }}
          >{columnTitle}</span>
        </div>
      ) : (<>
      {/* Header */}
      <div style={{
        padding: '12px 10px 10px', borderBottom: '1px solid var(--bd)', flexShrink: 0,
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        background: 'var(--bg2)',
        borderTop: `3px solid ${actionType.color}`,
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 7, minWidth: 0 }}>
          <span
            className="t-eyebrow"
            title={columnTitle}
            style={{
              color: actionType.color, fontSize: 13, fontWeight: 700,
              overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
            }}
          >{columnTitle}</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <span className="t-mono-sm" style={{ color: 'var(--tx3)' }}>{works.length}</span>
          <button
            onClick={() => { setShowAdd(!showAdd); setAddQ('') }}
            style={{ fontSize: 14, color: 'var(--tx3)', background: 'transparent', border: 'none', cursor: 'pointer', lineHeight: 1, padding: '0 2px' }}
            title={t('prod_tab_add_work_title')}
          >+</button>
        </div>
      </div>

      {/* Add work search suggestions */}
      {showAdd && (
        <div style={{ padding: '6px 8px', borderBottom: '1px solid var(--bd)', flexShrink: 0, background: 'var(--bg1)' }}>
          <input
            autoFocus
            value={addQ}
            onChange={(e) => setAddQ(e.target.value)}
            placeholder={t('prod_tab_add_work_ph')}
            style={{
              width: '100%', padding: '6px 10px', fontSize: 13,
              background: 'var(--bg0)', border: '1px solid var(--bd)',
              color: 'var(--tx)',
            }}
          />
          {suggestions.map((o) => (
            <div
              key={o.OeuvreID}
              onClick={() => { onAddAction(o.OeuvreID); setShowAdd(false); setAddQ('') }}
              style={{
                padding: '8px 12px', fontSize: 13, cursor: 'pointer',
                color: 'var(--tx)', borderBottom: '1px solid var(--bd)',
                display: 'flex', alignItems: 'center', gap: 8,
              }}
              onMouseEnter={(e) => (e.currentTarget.style.background = 'var(--bg2)')}
              onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
            >
              <WorkThumbLabel id={o.OeuvreID} title={o.Titre} image={o.txtImageNameLink} px={24} idStyle={{ fontSize: 11, color: 'var(--tx3)' }} />
            </div>
          ))}
          {addQ.trim() && suggestions.length === 0 && (
            <div className="t-mono-sm" style={{ padding: '5px 7px', color: 'var(--tx3)' }}>{t('prod_tab_no_results')}</div>
          )}
        </div>
      )}

      {/* Cards — a wide column lays them side by side (176 px minimum each) instead of stretching them. */}
      <div style={{ flex: 1, overflowY: 'auto', padding: '8px 7px', display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(176px, 1fr))', alignContent: 'start', gap: 6 }}>
        {sortedWorks.map((o) => (
          <WorkCard
            key={o.OeuvreID}
            o={o}
            tM={tM}
            entrusted={entrustedById.get(o.OeuvreID)}
            onMarkDone={() => onMarkDone(o.OeuvreID)}
            onOpen={onOpen}
            draggable={dragEnabled}
            onDragStart={() => onDragStartWork?.(o.OeuvreID)}
            onDragEnd={() => { setOver(false); onDragEndWork?.() }}
          />
        ))}
        {works.length === 0 && (
          <div className="t-mono-sm" style={{ color: 'var(--tx3)', padding: '12px 4px', textAlign: 'center' }}>—</div>
        )}
      </div>
      </>)}
    </div>
  )
}

// ── Work card ─────────────────────────────────────────────────

function WorkCard({ o, tM, entrusted, onMarkDone, onOpen, draggable = false, onDragStart, onDragEnd }: {
  o:          Oeuvre
  tM:         Record<number, string>
  /** On a running « Confié » order: the work is at the craftsperson's. */
  entrusted?: EntrustedOutWork
  onMarkDone: () => void
  onOpen:     (o: Oeuvre) => void
  draggable?: boolean
  onDragStart?: () => void
  onDragEnd?: () => void
}) {
  const { t, lang } = useI18n()
  const techLabel  = o.Technique != null ? tM[o.Technique] : null
  const year       = formatAnnee(o.Année, o.annee_precision, o.annee_circa, lang === 'en' ? 'en-GB' : 'fr-FR') || null
  const isCommission = o.IsCommission
  const isFramed     = o.Encadree
  const deadline     = o.DateLivraison ? o.DateLivraison.slice(0, 10) : null
  const deadlinePast = deadline ? new Date(deadline) < new Date() : false

  return (
    <div style={{
      border: `1px solid ${isCommission ? 'var(--ac)' : 'var(--bd)'}`,
      padding: '6px 7px', background: 'var(--bg2)',
      display: 'flex', flexDirection: 'column', gap: 5,
      cursor: draggable ? 'grab' : undefined,
    }}
      draggable={draggable}
      onDragStart={draggable ? (e) => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', String(o.OeuvreID)); onDragStart?.() } : undefined}
      onDragEnd={draggable ? () => onDragEnd?.() : undefined}
      data-testid={`production-card-${o.OeuvreID}`}
      onMouseEnter={(e) => (e.currentTarget.style.background = 'var(--bg0)')}
      onMouseLeave={(e) => (e.currentTarget.style.background = 'var(--bg2)')}
    >
      <div style={{ display: 'flex', gap: 7, alignItems: 'flex-start' }}>
        {/* Thumbnail */}
        <div onClick={() => onOpen(o)} style={{
          width: 40, height: 40, flexShrink: 0, cursor: 'pointer',
          background: 'var(--bg0)', overflow: 'hidden',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          position: 'relative',
        }}>
          {o.txtImageNameLink
            ? (
              // R4: hover / hold the thumbnail → the picture large with its caption; a click still opens the drawer.
              <ImageLoupe file={o.txtImageNameLink} alt={o.Titre ?? `#${o.OeuvreID}`} caption={<WorkCaption id={o.OeuvreID} />} style={{ width: '100%', height: '100%' }}>
                <WorkThumb file={o.txtImageNameLink} alt={o.Titre ?? ''} />
              </ImageLoupe>
            )
            : <MissingThumb id={o.OeuvreID} onOpen={() => onOpen(o)} />}
        </div>

        {/* Meta beside the picture; the title gets the card's full width below (LayoutFixes.notes.md). */}
        <div style={{ flex: 1, minWidth: 0, cursor: 'pointer' }} onClick={() => onOpen(o)}>
          <div style={{ fontSize: 11, color: 'var(--tx3)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            #{o.OeuvreID}{year ? ` · ${year}` : ''}
          </div>
          {techLabel && <div title={techLabel} style={{ fontSize: 11, color: 'var(--tx3)', marginTop: 2, overflow: 'hidden', textOverflow: 'ellipsis', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical' }}>{techLabel}</div>}
        </div>

        {/* Actions */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 3, flexShrink: 0 }}>
          {/* Mark done */}
          <button
            onClick={(e) => { e.stopPropagation(); onMarkDone() }}
            title={t('prod_tab_mark_done_title')}
            style={{
              fontSize: 13, padding: '2px 6px', color: 'var(--tx3)',
              background: 'transparent', border: '1px solid transparent',
              cursor: 'pointer',
            }}
            onMouseEnter={(e) => { (e.currentTarget as HTMLElement).style.color = 'var(--sage)'; (e.currentTarget as HTMLElement).style.borderColor = 'var(--sage)' }}
            onMouseLeave={(e) => { (e.currentTarget as HTMLElement).style.color = 'var(--tx3)'; (e.currentTarget as HTMLElement).style.borderColor = 'transparent' }}
          >✓</button>
          {/* Edit */}
          <button
            // Opens the drawer here (it used to go to /atelier, i.e. Overview — owner 2026-11-12).
            onClick={(e) => { e.stopPropagation(); onOpen(o) }}
            title={t('edit')}
            style={{
              fontSize: 12, padding: '2px 6px', color: 'var(--tx3)',
              background: 'transparent', border: '1px solid transparent',
              cursor: 'pointer',
            }}
            onMouseEnter={(e) => { (e.currentTarget as HTMLElement).style.color = 'var(--ac)'; (e.currentTarget as HTMLElement).style.borderColor = 'var(--bd2)' }}
            onMouseLeave={(e) => { (e.currentTarget as HTMLElement).style.color = 'var(--tx3)'; (e.currentTarget as HTMLElement).style.borderColor = 'transparent' }}
          >✎</button>
        </div>
      </div>

      {/* Title: two lines, then the full text on hover. */}
      <div
        onClick={() => onOpen(o)}
        title={o.Titre?.trim() || undefined}
        data-testid="production-card-title"
        style={{
          fontSize: 13, color: 'var(--tx)', lineHeight: 1.35, cursor: 'pointer',
          overflow: 'hidden', textOverflow: 'ellipsis', overflowWrap: 'break-word',
          display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical',
        }}
      >
        {o.Titre?.trim() || <span style={{ color: 'var(--tx3)' }}>{untitledLine({ year: year ? String(year) : null, technique: techLabel ?? null }, t('wr_untitled'))}</span>}
      </div>

      {/* Badges */}
      {(isFramed || isCommission || entrusted) && (
        <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
          {isFramed && (
            <span style={{ fontSize: 10, letterSpacing: 0.5, color: 'var(--tx3)', border: '1px solid var(--bd)', padding: '2px 6px' }}>
              {t('prod_tab_badge_framed')}
            </span>
          )}
          {entrusted && (
            <a href={`/atelier/sales?order=${entrusted.order_id}`} data-testid={`production-entrusted-badge-${o.OeuvreID}`}
              title={t('prod_entrusted_open_order').replace('{ref}', entrusted.ref ?? '')}
              onClick={(e) => e.stopPropagation()}
              style={{ fontSize: 10, letterSpacing: 0.5, color: 'var(--cyan, var(--ac))', border: '1px solid currentColor', padding: '2px 6px', textDecoration: 'none', maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {t('prod_entrusted_badge').replace('{party}', entrusted.party)}
            </a>
          )}
          {isCommission && deadline && (
            <span style={{
              fontSize: 10, letterSpacing: 0.5, padding: '2px 6px',
              color: deadlinePast ? 'var(--rust)' : 'var(--ac)',
              border: `1px solid ${deadlinePast ? 'var(--rust)' : 'var(--ac)'}`,
            }}>
              {deadlinePast ? '⚠ ' : '⏱ '}
              {new Date(deadline).toLocaleDateString(lang === 'en' ? 'en-GB' : 'fr-FR', { day: 'numeric', month: 'short' })}
            </span>
          )}
          {isCommission && !deadline && (
            <span style={{ fontSize: 10, letterSpacing: 0.5, color: 'var(--rust)', border: '1px solid var(--rust)', padding: '2px 6px' }}>
              {t('prod_tab_commission_no_date')}
            </span>
          )}
        </div>
      )}
    </div>
  )
}

const FIELD_ISSUE_TYPE_KEYS: Partial<Record<string, DictKey>> = {
  suggestion: 'system_task_type_suggestion',
  improvement: 'system_task_type_improvement',
  maintenance: 'system_task_type_maintenance',
  backlog: 'system_task_type_backlog',
  bug: 'system_task_type_bug',
}

// ── Confié (R7): works out at a craftsperson's ───────────────
// Read only (Pem GO 2026-11-18): « chez <party> depuis <date> » + the order. Folded by default.

function EntrustedStrip({ rows, oeuvresById, onOpen, narrow }: {
  rows:        EntrustedOutWork[]
  oeuvresById: Map<number, Oeuvre>
  onOpen:      (o: Oeuvre) => void
  narrow:      boolean
}) {
  const { t, lang } = useI18n()
  const [open, setOpen] = useState(false)
  const locale = lang === 'en' ? 'en-GB' : 'fr-FR'
  const day = (iso: string) => new Date(iso.length === 10 ? `${iso}T12:00:00` : iso).toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' })

  return (
    <section
      aria-labelledby="entrusted-strip-heading"
      data-testid="production-entrusted"
      style={{ flexShrink: 0, margin: '0 0 12px', border: '1px solid var(--bd)', background: 'var(--bg0)' }}
    >
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        title={t('prod_entrusted_tt')}
        style={{
          width: '100%', minHeight: 44, padding: '0 12px', display: 'flex', alignItems: 'center', gap: 10,
          background: 'transparent', border: 'none', cursor: 'pointer', color: 'var(--tx)', fontFamily: 'inherit', textAlign: 'left',
        }}
      >
        <span aria-hidden style={{ color: 'var(--tx3)', fontSize: 11, width: 10 }}>{open ? '▾' : '▸'}</span>
        <span id="entrusted-strip-heading" className="t-label">{t('prod_entrusted_title')}</span>
        <span className="t-mono-sm" style={{ color: 'var(--tx3)', fontSize: 11 }}>{rows.length}</span>
      </button>
      {open && (
        <div style={{ padding: '0 12px 12px', display: 'grid', gridTemplateColumns: narrow ? '1fr' : 'repeat(auto-fill, minmax(260px, 1fr))', gap: 8 }}>
          {rows.map((r) => {
            const work = oeuvresById.get(r.oeuvre_id)
            const line = r.since
              ? t('prod_entrusted_line').replace('{party}', r.party).replace('{date}', day(r.since))
              : t('prod_entrusted_line_nodate').replace('{party}', r.party)
            return (
              <article
                key={`${r.order_id}-${r.oeuvre_id}`}
                data-testid={`production-entrusted-${r.oeuvre_id}`}
                style={{ border: '1px solid var(--bd)', background: 'var(--bg1)', padding: '6px 10px', display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}
              >
                <button
                  type="button"
                  disabled={!work}
                  onClick={() => { if (work) onOpen(work) }}
                  style={{ flex: 1, minWidth: 0, minHeight: 44, display: 'flex', alignItems: 'center', background: 'transparent', border: 'none', padding: 0, cursor: work ? 'pointer' : 'default', color: 'var(--tx)', textAlign: 'left', fontFamily: 'inherit', fontSize: 13 }}
                >
                  <WorkThumbLabel id={r.oeuvre_id} title={r.title} image={r.image} px={32} sub={line} />
                </button>
                <a
                  href={`/atelier/sales?order=${r.order_id}`}
                  title={t('prod_entrusted_open_order').replace('{ref}', r.ref ?? '')}
                  className="t-mono-sm"
                  style={{ flex: 'none', minHeight: 44, display: 'inline-flex', alignItems: 'center', padding: '0 6px', color: 'var(--ac)', fontSize: 12, textDecoration: 'none' }}
                >
                  {r.ref ?? '→'}
                </a>
              </article>
            )
          })}
        </div>
      )}
    </section>
  )
}

function issuePriorityColor(priority: string | null): string {
  if (priority === 'P1') return '#e05252'
  if (priority === 'P2') return '#d4843a'
  if (priority === 'P4') return 'var(--tx3)'
  return 'var(--ac)'
}

function MaterialOverview({
  fieldIssues,
  actionTypes,
  oeuvresById,
  onOpen,
}: {
  fieldIssues: FieldIssue[]
  actionTypes: ActionType[]
  oeuvresById: Map<number, Oeuvre>
  onOpen: (o: Oeuvre) => void
}) {
  const { t, lang } = useI18n()
  const linkedCount = fieldIssues.filter((issue) => issue.oeuvre_id && issue.work_action_type_id).length
  const highCount = fieldIssues.filter((issue) => issue.severity === 'high' || issue.severity === 'critical').length
  const unlinkedCount = fieldIssues.filter((issue) => !issue.oeuvre_id || !issue.work_action_type_id).length
  const locale = lang === 'en' ? 'en-GB' : 'fr-FR'

  return (
    <section
      aria-labelledby="material-overview-heading"
      style={{
        flexShrink: 0,
        margin: '0 0 12px',
        padding: 12,
        border: '1px solid var(--bd)',
        background: 'var(--bg0)',
        display: 'flex',
        flexDirection: 'column',
        gap: 10,
      }}
    >
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', gap: '6px 12px' }}>
        <div id="material-overview-heading" className="t-label">
          {t('material_overview_title')}
        </div>
        <div className="t-mono-sm" style={{ color: 'var(--tx3)', fontSize: 11 }}>
          {t('material_overview_stats')
            .replace('{open}', String(fieldIssues.length))
            .replace('{high}', String(highCount))
            .replace('{unlinked}', String(unlinkedCount))}
        </div>
      </div>
      <div className="t-mono-sm" style={{ color: 'var(--tx3)', fontSize: 11, lineHeight: 1.4 }}>
        {t('material_overview_subtitle')}
      </div>

      {fieldIssues.length === 0 ? (
        <div className="t-mono-sm" style={{ color: 'var(--tx3)', fontSize: 11 }}>
          {t('material_overview_empty')}
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 8 }}>
          {fieldIssues.slice(0, 6).map((issue) => {
            const work = issue.oeuvre_id ? oeuvresById.get(issue.oeuvre_id) : undefined
            const actionType = issue.work_action_type_id
              ? actionTypes.find((at) => at.id === issue.work_action_type_id)
              : undefined
            const typeKey = issue.type ? FIELD_ISSUE_TYPE_KEYS[issue.type] : undefined
            const photoSrc = issue.photo_r2_key ? thumbUrl(issue.photo_r2_key) ?? imageUrl(issue.photo_r2_key) : null
            // R4: the work shows as thumbnail (loupe) + `#id` title, never the number alone.
            const linkedLabel = issue.oeuvre_id
              ? (
                <span style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                  <WorkThumbLabel id={issue.oeuvre_id} title={work ? work.Titre : undefined} image={work ? work.txtImageNameLink : undefined} px={20}
                    idStyle={{ color: 'inherit' }}
                    sub={work && actionType ? workActionTypeDisplayLabel(actionType.id, actionType.label, t) : t('material_overview_choose_step')} />
                </span>
              )
              : t('material_overview_needs_triage')

            return (
              <article
                key={issue.id}
                style={{
                  border: '1px solid var(--bd)',
                  background: 'var(--bg1)',
                  padding: 10,
                  display: 'flex',
                  gap: 10,
                  minWidth: 0,
                }}
              >
                {photoSrc ? (
                  <Image
                    src={photoSrc}
                    alt=""
                    width={54}
                    height={54}
                    unoptimized
                    loading="lazy"
                    style={{ width: 54, height: 54, objectFit: 'cover', border: '1px solid var(--bd)', flexShrink: 0 }}
                  />
                ) : null}
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center', marginBottom: 5 }}>
                    <span className="t-mono-sm" style={{ color: issuePriorityColor(issue.priority), fontSize: 10 }}>
                      {issue.priority ?? 'P3'}
                    </span>
                    <span className="t-mono-sm" style={{ color: issue.severity === 'high' ? '#d4843a' : 'var(--tx3)', fontSize: 10 }}>
                      {issue.severity ?? 'low'}
                    </span>
                    {typeKey ? (
                      <span className="t-mono-sm" style={{ color: 'var(--tx3)', fontSize: 10 }}>
                        {t(typeKey)}
                      </span>
                    ) : null}
                    <span className="t-mono-sm" style={{ color: 'var(--tx3)', fontSize: 10 }}>
                      {new Date(issue.created_at).toLocaleDateString(locale, { day: 'numeric', month: 'short' })}
                    </span>
                  </div>
                  <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--tx)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {issue.action}
                  </div>
                  <div className="t-mono-sm" style={{ color: work && actionType ? 'var(--ac)' : 'var(--rust)', fontSize: 10, marginTop: 5, lineHeight: 1.35 }}>
                    {linkedLabel}
                  </div>
                  {work ? (
                    <button
                      type="button"
                      className="btn ghost sm"
                      onClick={() => onOpen(work)}
                      style={{ marginTop: 8, minHeight: 32, fontSize: 11 }}
                    >
                      {t('material_overview_open_work')}
                    </button>
                  ) : null}
                </div>
              </article>
            )
          })}
        </div>
      )}

      {linkedCount > 0 ? (
        <div className="t-mono-sm" style={{ color: 'var(--tx3)', fontSize: 10 }}>
          {t('material_overview_linked_count').replace('{n}', String(linkedCount))}
        </div>
      ) : null}
    </section>
  )
}

// ── Action type manager ───────────────────────────────────────

// Fields that can be written back on the Oeuvres table (automation dropdown)
const FIELD_OPTIONS: readonly { value: string; labelKey: DictKey | null }[] = [
  { value: '', labelKey: null },
  { value: 'Montee', labelKey: 'prod_tab_field_mounted' },
  { value: 'Encadree', labelKey: 'prod_tab_field_framed' },
  { value: 'Exposable', labelKey: 'prod_tab_field_exposable' },
  { value: 'Catalogué', labelKey: 'prod_tab_field_catalogued' },
]

function ActionTypeManager({ actionTypes, onRefresh, onClose }: {
  actionTypes: ActionType[]
  onRefresh:   () => void
  onClose:     () => void
}) {
  const { t } = useI18n()
  const [newLabel,    setNewLabel]    = useState('')
  const [newColor,    setNewColor]    = useState('#6e7a8a')
  const [newFieldKey, setNewFieldKey] = useState('')
  const [saving,      setSaving]      = useState(false)

  async function addType() {
    if (!newLabel.trim()) return
    setSaving(true)
    try {
      const res = await addActionType({ label: newLabel.trim(), color: newColor, fieldKey: newFieldKey || null })
      if ('error' in res) {
        alert(t('prod_tab_err_add_type').replace('{msg}', res.error === 'db' ? res.message : res.error))
      } else {
        setNewLabel('')
        setNewFieldKey('')
        invalidateWorkActionTypesCache()
        await onRefresh()
      }
    } finally {
      setSaving(false)
    }
  }

  async function deleteType(id: number) {
    if (!confirm(t('prod_tab_confirm_delete_column'))) return
    const res = await deleteActionType(id)
    if ('error' in res) {
      alert(res.error === 'in_use'
        ? t('prod_err_type_in_use').replace('{n}', String(res.count))
        : t('prod_tab_err_delete_type').replace('{msg}', res.error === 'db' ? res.message : res.error))
    } else {
      invalidateWorkActionTypesCache()
      onRefresh()
    }
  }

  return (
    <div style={{
      marginBottom: 12, padding: '12px 16px',
      background: 'var(--bg0)', border: '1px solid var(--bd)',
      flexShrink: 0,
    }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
        <div style={{ fontSize: 11, letterSpacing: 1.5, textTransform: 'uppercase', color: 'var(--tx3)' }}>
          {t('prod_tab_col_manager_title')}
        </div>
        <button onClick={onClose} style={{ padding: '6px 12px', fontSize: 12, cursor: 'pointer', background: 'transparent', border: '1px solid var(--bd)', color: 'var(--tx3)' }}>{t('close')}</button>
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 14 }}>
        {actionTypes.map((at) => (
          <div key={at.id} style={{
            display: 'flex', alignItems: 'center', gap: 6,
            padding: '4px 10px', border: '1px solid var(--bd)', background: 'var(--bg1)',
            borderRadius: 2,
          }}>
            <span style={{ width: 10, height: 10, borderRadius: '50%', background: at.color }} />
            <span style={{ fontSize: 13, color: 'var(--tx)', fontWeight: 500 }}>{workActionTypeDisplayLabel(at.id, at.label, t)}</span>
            {at.field_key && (
              <span title={t('prod_tab_auto_update_tt').replace('{field}', at.field_key)} style={{ fontSize: 11, color: 'var(--ac)', opacity: 0.8 }}>⚡</span>
            )}
            <button
              type="button"
              onClick={() => deleteType(at.id)}
              title={t('prod_tab_delete_column_title')}
              aria-label={t('prod_tab_delete_column_title')}
              style={{ fontSize: 14, color: 'var(--tx3)', background: 'none', border: 'none', cursor: 'pointer', padding: '0 4px', marginLeft: 8, minHeight: 44, minWidth: 44 }}
              onMouseEnter={(e) => (e.currentTarget.style.color = '#c06060')}
              onMouseLeave={(e) => (e.currentTarget.style.color = 'var(--tx3)')}
            >✕</button>
          </div>
        ))}
      </div>

      <div style={{ borderTop: '1px solid var(--bg1)', paddingTop: 12, display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <div style={{ fontSize: 11, color: 'var(--tx3)', textTransform: 'uppercase' }}>{t('label')}</div>
          <input
            value={newLabel}
            onChange={(e) => setNewLabel(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && addType()}
            placeholder={t('prod_tab_new_type_ph')}
            style={{ padding: '8px 12px', fontSize: 13, background: 'var(--bg1)', border: '1px solid var(--bd)', color: 'var(--tx)', width: 180 }}
          />
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <div style={{ fontSize: 11, color: 'var(--tx3)', textTransform: 'uppercase' }}>{t('prod_tab_color')}</div>
          <input type="color" value={newColor} onChange={(e) => setNewColor(e.target.value)}
            style={{ width: 32, height: 32, border: '1px solid var(--bd)', cursor: 'pointer', background: 'none', padding: 0 }} />
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <div style={{ fontSize: 11, color: 'var(--tx3)', textTransform: 'uppercase' }}>{t('prod_tab_automation')}</div>
          <select
            value={newFieldKey}
            onChange={(e) => setNewFieldKey(e.target.value)}
            style={{ padding: '8px 12px', fontSize: 13, background: 'var(--bg1)', border: '1px solid var(--bd)', color: 'var(--tx)', outline: 'none' }}
          >
            {FIELD_OPTIONS.map((f) => {
              const label =
                f.labelKey === null
                  ? t('prod_tab_automation_none')
                  : t('prod_tab_automation_done_fmt').replace('{field}', t(f.labelKey))
              return (
                <option key={f.value || '__none'} value={f.value}>
                  {label}
                </option>
              )
            })}
          </select>
        </div>

        <button
          onClick={addType} disabled={saving || !newLabel.trim()}
          style={{ 
            padding: '10px 20px', fontSize: 13, fontWeight: 600, cursor: 'pointer', 
            background: 'var(--ac)', color: 'var(--bg0)', border: 'none',
            marginTop: 18, alignSelf: 'flex-start'
          }}
        >{saving ? t('prod_tab_saving_btn') : t('prod_tab_add_column_btn')}</button>
      </div>
    </div>
  )
}

/** Phone Production (Pem 2026-11-29): the stages as a short row of pills (name + count); a tap shows that stage. */
function ProductionStagePills({ stages, counts, selected, onSelect }: {
  stages: Array<{ id: number; label: string; color: string }>
  counts: Map<number, number>
  selected: number | null
  onSelect: (id: number) => void
}) {
  return (
    <div role="tablist" data-testid="prod-stage-pills" style={{ display: 'flex', gap: 6, overflowX: 'auto', padding: '4px 0 10px', flex: 'none' }}>
      {stages.map((st) => {
        const on = st.id === selected
        return (
          <button
            key={st.id}
            type="button"
            role="tab"
            aria-selected={on}
            data-testid={`prod-stage-${st.id}`}
            onClick={() => onSelect(st.id)}
            style={{
              flex: 'none', minHeight: 44, padding: '0 12px', borderRadius: 22, cursor: 'pointer', whiteSpace: 'nowrap',
              border: `1px solid ${on ? st.color || 'var(--ac)' : 'var(--bd2)'}`,
              background: on ? 'var(--bg2)' : 'transparent', color: on ? 'var(--tx)' : 'var(--tx2)', fontSize: 14,
            }}
          >
            {st.label} <span style={{ opacity: 0.6 }}>{counts.get(st.id) ?? 0}</span>
          </button>
        )
      })}
    </div>
  )
}
