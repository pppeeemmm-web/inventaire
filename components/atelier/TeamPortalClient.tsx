'use client'

// TeamPortalClient — fully interactive shell for the /atelier team portal.
// Receives pre-fetched reference data from app/atelier/page.tsx.
// Manages global state: active tab, work drawer, selection, working groups.
// Heavy tab panels load on demand (next/dynamic). SystemTab + ContactsTab eager-loaded to avoid dev ChunkLoadError on those chunks.

import { formatAnnee } from '@/lib/dated'
import { afterForeground, holdBackground } from '@/lib/atelier/foreground-gate'
import { bumpTabUse } from '@/app/atelier/tab-use-actions'
import { fetchWorkRowOpen, hasOpenRead, openReadOr, primeAtelierShellOpen } from '@/lib/atelier/open-reads'
import { shellOpenKey } from '@/lib/atelier/open-read-keys'
import { useState, useMemo, useCallback, useEffect, useLayoutEffect, useRef } from 'react'
import { createClient } from '@/lib/supabase/client'
import { WhatsNewDialog, WhatsNewVersionButton } from '@/components/atelier/WhatsNew'
import { AccountActions } from '@/components/shared/AccountActions'
import { CommandPalette } from './CommandPalette'
import { useUnsavedActionGuard } from '@/hooks/useUnsavedActionGuard'
import { useEscapeClose } from '@/hooks/useEscapeClose'
import dynamic from 'next/dynamic'
// « ? » help panel: its chapters' text loads only when it opens.
const HelpPanel = dynamic(() => import('./HelpPanel').then((m) => m.HelpPanel), { ssr: false })
import { useRouter, usePathname, useSearchParams } from 'next/navigation'
import { useI18n } from '@/lib/i18n/context'
import { WorkThumb } from './WorkThumb'
import type { Oeuvre, SuiviReminderListRow } from '@/lib/types/database'
import type { TeamPortalClientProps, AtelierOverviewBootstrap } from '@/components/atelier/team-portal-types'
import { formatInventoryDims } from '@/lib/data'
import { daysUntil } from '@/lib/pipeline-deadlines'
import { atelierTabHref, isSegmentedAtelierTab } from '@/lib/atelier/tab-routes'
import type { SegmentedAtelierTab } from '@/lib/atelier/tab-routes'
import { routeTabFromPathname } from '@/lib/atelier/route-tab-from-pathname'
import type { Lang } from '@/lib/i18n/dictionary'
import { useAtelierNarrow } from '@/lib/atelier/use-atelier-narrow'
import { useMediaQuery } from '@/lib/useMediaQuery'
import { BottomStack, BottomStackLayer } from '@/components/shared/BottomStack'
import { PhoneInputBar } from '@/components/shared/PhoneInputBar'
import { PhoneHomeChip, PhoneMenuButton } from '@/components/shared/PhoneMenu'
import { SegmentRoutePanel } from '@/components/atelier/team-portal-segment-panel'
import { OeuvresSubsetBanner } from '@/components/atelier/OeuvresSubsetBanner'
import { AtelierCatalogueTotalBadge } from '@/components/atelier/AtelierCatalogueTotalBadge'
import { WorkDrawer, type WorkDrawerGuardHandle } from '@/components/atelier/WorkDrawer'
import { CurationDock }        from '@/components/atelier/CurationDock'
import { fetchContactConflicts } from '@/app/atelier/(portal)/contacts/conflicts-actions'
import { loadOeuvreLongText } from '@/app/atelier/works/actions'
import { listWorkNoteTexts } from '@/app/atelier/fil/note-lines-actions'
import { fetchOeuvresKeysetPage, fetchOeuvresInitialKeysetPage, fetchOeuvreById, fetchOeuvresRest } from '@/app/atelier/works/actions'
import { tabNeedsCatalogueChunkOnColdStart, tabNeedsWholeCatalogue } from '@/lib/atelier/atelier-catalogue-tabs'
import { revalidateRemindersTag } from '@/app/atelier/reminders-actions'
import { countTeamActivitySince } from '@/app/atelier/team-activity-actions'
import { getSidebarCounts, type SidebarCounts } from '@/app/atelier/sidebar-counts-actions'
import { aiDeskBadgeCount } from '@/app/atelier/(portal)/ai/actions'
import { kaizenUnseenCounts } from '@/app/atelier/(portal)/kaizen/actions'
import { StudioPlacesProvider } from '@/lib/places/studio-places-context'
import { OpenOnTopProvider } from '@/components/atelier/on-top/OpenOnTopProvider'
import type { StudioPlace } from '@/lib/places/work-where'
import { fetchAtelierShellPostPaint, fetchAtelierJunctionHydrationForOeuvreIds, fetchThemesAndGroups } from '@/app/atelier/atelier-data-actions'
import type { AtelierJunctionDerived } from '@/lib/atelier/atelier-junction-bootstrap'
import {
  applyOeuvreJunctionLinks,
  mergeAtelierJunctionDerived,
  reconcileAtelierJunctionRefresh,
} from '@/lib/atelier/atelier-junction-bootstrap'
import { subscribeJunctionSaved } from '@/lib/atelier/junction-refresh-bus'
import { emitCatalogueListsChanged, subscribeCatalogueListsChanged } from '@/lib/atelier/catalogue-lists-bus'
import { subscribeWorksRestored } from '@/lib/atelier/works-restored-bus'
import type { ContactAddress } from '@/components/atelier/contact-editor-types'
import { contactListLabel, pickableContacts } from '@/lib/contacts/contact-display'
import { createWorkingGroupWithOeuvres } from '@/app/atelier/selection/actions'
import { PemThemeToggle } from '@/components/PemThemeToggle'
import { Skeleton } from '@/components/ui/Skeleton'
import { toast, dismissToast } from '@/lib/ui/toast'
import { consumeUndo, isUndoKeyBlockedTarget, peekUndo } from '@/lib/ui/undo'
import { VoiceNoteSheet } from '@/components/shared/VoiceNoteSheet'
import { useWhatsNewDots } from '@/lib/whats-new-dots'
import { WhatsNewSpotNotice } from '@/components/atelier/WhatsNewSpotNotice'
import { ReviewButton } from '@/components/atelier/review/ReviewWindow'

const TEAM_ACTIVITY_SEEN_KEY = 'pem_team_activity_seen_at'
/** Tab hop → menu badges refresh after this delay, so the new tab's own read is not queued behind them (TODO 19). */
const BADGE_HOP_DELAY_MS = 1500

/** This device's "last seen" cursor for a badge; starts now on first visit. */
function readSeenAt(key: string): string {
  let v = localStorage.getItem(key)
  if (!v) {
    v = new Date().toISOString()
    localStorage.setItem(key, v)
  }
  return v
}

function TabPanelFallback() {
  const { t } = useI18n()
  return (
    <div className="pem-fadeIn" style={{ flex: 1, minHeight: 240, padding: 40, display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div className="row between" style={{ opacity: 0.75 }}>
        <span className="t-mono-sm">{t('loading')}</span>
        <Skeleton w={64} h={10} radius={2} />
      </div>
      <Skeleton w="100%" h={12} radius={2} />
      <Skeleton w="92%" h={12} radius={2} />
      <Skeleton w="88%" h={12} radius={2} />
      <div style={{ height: 18 }} />
      <Skeleton w="100%" h={120} radius={4} />
    </div>
  )
}

// ── Types ────────────────────────────────────────────────────────────

type Tab = SegmentedAtelierTab

/** Desktop top bar + narrow drawer row — same handlers, drawer uses 44px tap targets. Ring A.1: on the phone this row hides new work (`hideNewWork`); for admins the input bar's Œuvre does it (tap = new work, hold = reprise / session — PhoneBarTapHold.md). */
function AtelierHeaderChrome({
  variant,
  lang,
  setLang,
  onPaletteOpen,
  onNewWork,
  onReports,
  onHelp,
  pendingReviewCount = 0,
  onPendingReview,
  hideNewWork,
}: {
  variant: 'desktop' | 'drawer'
  lang: Lang
  setLang: (l: Lang) => void
  onPaletteOpen: () => void
  onNewWork: () => void
  onReports: () => void
  /** « ? »: the Aide chapter for this screen, in a panel over it. */
  onHelp?: () => void
  /** Admin: changes waiting in Audit. The header shows a "To review" button while > 0. */
  pendingReviewCount?: number
  onPendingReview?: () => void
  /** Narrow: + New work is on the bottom field bar, not in the drawer chrome. */
  hideNewWork?: boolean
}) {
  const { t } = useI18n()
  const compact = variant === 'drawer'
  const actionStyle = compact
    ? { minHeight: 44, minWidth: 44, boxSizing: 'border-box' as const, fontSize: 11, letterSpacing: 1 }
    : { fontSize: 11, letterSpacing: 1 }

  return (
    <div
      className="row gap-sm"
      style={{ flexShrink: 0, flexWrap: 'wrap', alignItems: 'center', justifyContent: 'flex-end', ...(compact ? { width: '100%', minWidth: 0 } : {}) }}
    >
      <div
        role="toolbar"
        aria-label={t('quickActions')}
        className="row gap-xs"
        style={{ flexWrap: 'wrap', justifyContent: 'flex-end' }}
      >
        <button
          type="button"
          className="btn ghost sm"
          title={t('atelier_quick_search_shortcut')}
          aria-label={t('aria_command_palette')}
          onClick={onPaletteOpen}
          style={actionStyle}
        >
          {t('search')}
        </button>
        {!hideNewWork ? (
          <button
            type="button"
            className="btn ghost sm"
            onClick={onNewWork}
            title={t('newWork')}
            aria-label={t('newWork')}
            style={actionStyle}
          >
            {`+ ${t('newWork')}`}
          </button>
        ) : null}
        <button
          type="button"
          className="btn ghost sm"
          onClick={onReports}
          title={t('tab_reports')}
          aria-label={t('tab_reports')}
          style={actionStyle}
        >
          {t('tab_reports')}
        </button>
        {/* The version (Kaizen #45): opens What's new. */}
        <WhatsNewVersionButton style={{ ...actionStyle, fontSize: 11, letterSpacing: 0.5 }} />
        {onHelp ? (
          <button
            type="button"
            className="btn ghost sm"
            onClick={onHelp}
            title={`${t('aide_help_button')} (?)`}
            aria-label={t('aide_help_button')}
            data-testid="atelier-header-help"
            style={{ ...actionStyle, minWidth: 32, fontSize: 13 }}
          >
            ?
          </button>
        ) : null}
        {/* Review window (ReviewTool.md): desk first; the phone sheet is a later step. */}
        {!compact ? <ReviewButton style={actionStyle} /> : null}
        {/* Audit items waiting (owner 2026-11-03: "be better informed on the desktop"). */}
        {onPendingReview && pendingReviewCount > 0 ? (
          <button
            type="button"
            className="btn sm"
            onClick={onPendingReview}
            data-testid="atelier-header-pending-review"
            title={t('atelier_pending_review_title')}
            style={{ ...actionStyle, borderColor: 'var(--rust)', color: 'var(--rust)' }}
          >
            {t('atelier_pending_review_fmt').replace('{n}', String(pendingReviewCount))}
          </button>
        ) : null}
      </div>
      <div style={{ display: 'flex', border: '1px solid var(--bd)', fontSize: 10, letterSpacing: 1, alignItems: 'stretch' }}>
        {compact ? (
          <div style={{ display: 'flex', alignItems: 'center', minHeight: 44, boxSizing: 'border-box' }}>
            <PemThemeToggle showLabels={false} padding="10px 12px" />
          </div>
        ) : (
          <PemThemeToggle showLabels />
        )}
        {(['fr', 'en'] as const).map((l) => (
          <button
            key={l}
            type="button"
            onClick={() => setLang(l)}
            style={{
              padding: compact ? '10px 14px' : '4px 10px',
              minHeight: compact ? 44 : undefined,
              minWidth: compact ? 44 : undefined,
              boxSizing: 'border-box',
              background: lang === l ? 'var(--ac)' : 'transparent',
              color: lang === l ? 'var(--bg0)' : 'var(--tx3)',
              fontWeight: lang === l ? 600 : 400,
              border: 'none',
              borderRight: l === 'fr' ? '1px solid var(--bd)' : 'none',
              cursor: 'pointer',
              fontFamily: 'inherit',
            }}
          >
            {l.toUpperCase()}
          </button>
        ))}
      </div>
      <AccountActions compact={compact} style={compact ? { width: '100%', justifyContent: 'flex-end' } : undefined} />
    </div>
  )
}

export type { TeamPortalClientProps }

const DEFAULT_OVERVIEW_BOOTSTRAP: AtelierOverviewBootstrap = {
  expenseTotalTtc: 0,
  salesIncomeTtc: 0,
  upcomingPulse: [],
  overviewCalendarEvents: [],
  overviewEventSpans: [],
  burningConcepts: [],
  backlog: { pendingApprovals: 0, openFieldTasks: 0, openLedger: 0, sessionsToApply: 0 },
}

function junctionFromServerInitial(init: Partial<AtelierJunctionDerived>): AtelierJunctionDerived {
  return {
    themePublicStats: { ...init.themePublicStats },
    themePrivateWorks: { ...init.themePrivateWorks },
    themeWorkCount: { ...init.themeWorkCount },
    groupWorkCount: { ...init.groupWorkCount },
    groupPrivateWorks: { ...init.groupPrivateWorks },
    oeuvreThemeIdsByOeuvre: { ...init.oeuvreThemeIdsByOeuvre },
    oeuvreGroupIdsByOeuvre: { ...init.oeuvreGroupIdsByOeuvre },
    themeToGroups: { ...init.themeToGroups },
    groupToThemes: { ...init.groupToThemes },
  }
}

// ── Component ────────────────────────────────────────────────────────

export function TeamPortalClient({
  initialPendingReviewCount = 0,
  initialReminderUnread = 0,
  initialReminders = [],
  initialOverviewBootstrap = DEFAULT_OVERVIEW_BOOTSTRAP,
  oeuvresPaging,
  atelierShellNonce = 0,
  initialIsAdmin = false,
  oeuvres: oeuvresChunk,
  techniques: techniquesInitial,
  supports: supportsInitial,
  formats: formatsInitial,
  themes: themesInitial,
  contacts: contactsInitial,
  initialGroups,
  presentations: presentationsInitial,
  themeWorkCount: initialThemeWorkCount = {},
  groupWorkCount: initialGroupWorkCount = {},
  themePublicStats: initialThemePublicStats = {},
  themePrivateWorks: initialThemePrivateWorks = {},
  groupPrivateWorks: initialGroupPrivateWorks = {},
  themeToGroups: initialThemeToGroups = {},
  groupToThemes: initialGroupToThemes = {},
  oeuvreThemeIdsByOeuvre: initialOeuvreThemeIdsByOeuvre = {},
  oeuvreGroupIdsByOeuvre: initialOeuvreGroupIdsByOeuvre = {},
  routeTab,
  shellPersistsAcrossTabs = false,
}: TeamPortalClientProps) {
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const routeTabFromUrl = routeTabFromPathname(pathname)
  const effectiveRouteTab = shellPersistsAcrossTabs
    ? (routeTabFromUrl ?? routeTab)
    : routeTab
  // Opened on the Journal: its own read goes first, the shell's background loads wait for it
  // (`lib/atelier/foreground-gate.ts`, Pem 2026-11-14: "very long to load" on the phone).
  // Audit and Logistics too (TODO 19: slow first open) — each signals after its first read.
  useState(() => {
    if (effectiveRouteTab === 'journal' || effectiveRouteTab === 'audit' || effectiveRouteTab === 'logistics') holdBackground()
    return null
  })
  // One read for the frame's open-time loads (TODO 18): lookups, Journal + Kaizen badges, contact
  // conflicts, and the Overview's reads when the page opens on Overview. Layout effect = before the
  // effects below, which take their slice (each falls back to its own action).
  const shellOpenNonceRef = useRef(atelierShellNonce)
  useLayoutEffect(() => {
    primeAtelierShellOpen(readSeenAt(TEAM_ACTIVITY_SEEN_KEY), effectiveRouteTab === 'overview')
    // Once per page open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const junctionHydratedIdsRef = useRef<Set<number>>(new Set())
  const [junction, setJunction] = useState<AtelierJunctionDerived>(() =>
    junctionFromServerInitial({
      themePublicStats: initialThemePublicStats,
      themePrivateWorks: initialThemePrivateWorks,
      themeWorkCount: initialThemeWorkCount,
      groupWorkCount: initialGroupWorkCount,
      groupPrivateWorks: initialGroupPrivateWorks,
      oeuvreThemeIdsByOeuvre: initialOeuvreThemeIdsByOeuvre,
      oeuvreGroupIdsByOeuvre: initialOeuvreGroupIdsByOeuvre,
      themeToGroups: initialThemeToGroups,
      groupToThemes: initialGroupToThemes,
    }),
  )

  const [contacts, setContacts] = useState(contactsInitial)
  const [techniques, setTechniques] = useState(techniquesInitial)
  const [supports, setSupports] = useState(supportsInitial)
  const [formats, setFormats] = useState(formatsInitial)
  const [themes, setThemes] = useState(themesInitial)
  const [statuses, setStatuses] = useState<{ id: number; label: string }[]>([])
  const [presentations, setPresentations] = useState(presentationsInitial)
  const [studioPlaces, setStudioPlaces] = useState<StudioPlace[]>([])
  const [groups, setGroups] = useState<{ id: string; name: string }[]>(() =>
    [...initialGroups].sort((a, b) => a.name.localeCompare(b.name, 'fr')),
  )
  const [curationAddresses, setCurationAddresses] = useState<ContactAddress[]>([])

  const postPaintLoadedRef = useRef(false)
  const catalogueHydratingRef = useRef(false)

  useEffect(() => {
    if (shellPersistsAcrossTabs && postPaintLoadedRef.current) return
    let cancelled = false
    void (async () => {
      await afterForeground()
      if (cancelled) return
      const p = atelierShellNonce === shellOpenNonceRef.current
        ? await openReadOr(shellOpenKey.postPaint, () => fetchAtelierShellPostPaint())
        : await fetchAtelierShellPostPaint()
      if (cancelled) return
      setContacts(p.contacts)
      setCurationAddresses(p.addresses)
      setTechniques(p.techniques)
      setSupports(p.supports)
      setFormats(p.formats)
      setThemes(p.themes)
      setStatuses(p.statuses)
      setPresentations(p.presentations)
      setStudioPlaces(p.studioPlaces)
      setGroups(
        [...p.groups.map((g) => ({ id: g.id, name: g.name }))].sort((a, b) => a.name.localeCompare(b.name, 'fr')),
      )
      postPaintLoadedRef.current = true
    })()
    return () => {
      cancelled = true
    }
  }, [atelierShellNonce, shellPersistsAcrossTabs])

  const statusLabelMap = useMemo(() => {
    const m: Record<number, string> = {}
    for (const s of statuses) m[s.id] = s.label
    return m
  }, [statuses])

  const { t, lang, setLang } = useI18n()
  const router = useRouter()

  const [pendingReviewCount, setPendingReviewCount] = useState(initialPendingReviewCount)
  useEffect(() => {
    setPendingReviewCount(initialPendingReviewCount)
  }, [initialPendingReviewCount])

  const onRemindersMutated = useCallback(async () => {
    await revalidateRemindersTag()
    router.refresh()
  }, [router])

  const [oeuvres, setOeuvres] = useState<Oeuvre[]>(oeuvresChunk)
  /** Contacts tab merge / delete: works pointing at the contact follow, as the DB does (merge moves owner / custodian /
   *  buyer to the kept contact, delete clears them) — else their names read « — » until reload. */
  const remapWorkContacts = useCallback((map: (id: number) => number | null) => {
    setOeuvres((prev) => prev.map((o) => {
      const r = o as Oeuvre & { ContactID?: number | null; LocalisationID?: number | null; AcheteurID?: number | null }
      const c = r.ContactID != null ? map(r.ContactID) : r.ContactID
      const l = r.LocalisationID != null ? map(r.LocalisationID) : r.LocalisationID
      const a = r.AcheteurID != null ? map(r.AcheteurID) : r.AcheteurID
      return c === r.ContactID && l === r.LocalisationID && a === r.AcheteurID ? o : ({ ...o, ContactID: c, LocalisationID: l, AcheteurID: a } as Oeuvre)
    }))
  }, [])
  /** Contacts tab merge / delete: the address list follows too (merge moves the rows to the kept contact, delete drops
   *  them) — Inventory, the work overlay, Curation dock and Compare read it. Edits arrive per card via onAddressesChange. */
  const onContactsMerged = useCallback((fromId: number, intoId: number) => {
    remapWorkContacts((id) => (id === fromId ? intoId : id))
    setCurationAddresses((prev) => {
      if (!prev.some((a) => a.contact_id === fromId)) return prev
      // Same rule as the server (merge_contacts): a link to a place the kept contact already has is dropped, so
      // pickers never list that place twice before the Contacts refresh lands.
      const keptPlaces = new Set(prev.filter((a) => a.contact_id === intoId).map((a) => a.place_id).filter((x) => x != null))
      return prev
        .filter((a) => a.contact_id !== fromId || a.place_id == null || !keptPlaces.has(a.place_id))
        .map((a) => (a.contact_id === fromId ? { ...a, contact_id: intoId } : a))
    })
  }, [remapWorkContacts])
  /** Contacts tab address edits: it reports the cards whose rows changed (it holds only the cards it opened). */
  const patchCurationAddresses = useCallback((contactIds: number[], rows: ContactAddress[]) => {
    const drop = new Set(contactIds)
    setCurationAddresses((prev) => [...prev.filter((a) => !drop.has(a.contact_id)), ...rows])
  }, [])
  const onContactsDeleted = useCallback((ids: number[]) => {
    remapWorkContacts((id) => (ids.includes(id) ? null : id))
    setCurationAddresses((prev) =>
      prev.some((a) => ids.includes(a.contact_id)) ? prev.filter((a) => !ids.includes(a.contact_id)) : prev,
    )
  }, [remapWorkContacts])
  const [oeuvresNextCursor, setOeuvresNextCursor] = useState<number | null>(oeuvresPaging?.nextCursor ?? null)
  const [oeuvresMoreLoading, setOeuvresMoreLoading] = useState(false)
  const removedOeuvreIdsRef = useRef<Set<number>>(new Set())

  const removeOeuvresFromCatalogue = useCallback((oeuvreIds: number[]) => {
    if (oeuvreIds.length === 0) return
    for (const id of oeuvreIds) removedOeuvreIdsRef.current.add(id)
    setOeuvres((prev) => prev.filter((o) => !oeuvreIds.includes(o.OeuvreID)))
    setInspected((prev) => (prev && oeuvreIds.includes(prev.OeuvreID) ? null : prev))
    setSelection((prev) => {
      const next = new Set(prev)
      for (const id of oeuvreIds) next.delete(id)
      return next
    })
  }, [])

  useEffect(() => {
    setOeuvres((prev) => {
      if (!shellPersistsAcrossTabs) return oeuvresChunk
      const byId = new Map<number, Oeuvre>()
      for (const o of prev) {
        if (!removedOeuvreIdsRef.current.has(o.OeuvreID)) byId.set(o.OeuvreID, o)
      }
      for (const o of oeuvresChunk) byId.set(o.OeuvreID, o)
      return [...byId.values()].sort((a, b) => b.OeuvreID - a.OeuvreID)
    })
    setOeuvresNextCursor((prev) =>
      shellPersistsAcrossTabs && prev != null ? prev : (oeuvresPaging?.nextCursor ?? null),
    )
    if (!shellPersistsAcrossTabs) {
      setJunction(
        junctionFromServerInitial({
          themePublicStats: initialThemePublicStats,
          themePrivateWorks: initialThemePrivateWorks,
          themeWorkCount: initialThemeWorkCount,
          groupWorkCount: initialGroupWorkCount,
          groupPrivateWorks: initialGroupPrivateWorks,
          oeuvreThemeIdsByOeuvre: initialOeuvreThemeIdsByOeuvre,
          oeuvreGroupIdsByOeuvre: initialOeuvreGroupIdsByOeuvre,
          themeToGroups: initialThemeToGroups,
          groupToThemes: initialGroupToThemes,
        }),
      )
      const seed = new Set<number>()
      for (const o of oeuvresChunk) {
        const th = initialOeuvreThemeIdsByOeuvre[o.OeuvreID]
        const gr = initialOeuvreGroupIdsByOeuvre[o.OeuvreID]
        if ((th?.length ?? 0) > 0 || (gr?.length ?? 0) > 0) seed.add(o.OeuvreID)
      }
      junctionHydratedIdsRef.current = seed
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- initials follow `oeuvresChunk` from RSC; avoid `{}` identity churn
  }, [oeuvresChunk, oeuvresPaging, shellPersistsAcrossTabs])

  // Deferred catalogue: hydrate first chunk when user opens a tab that needs œuvres.
  useEffect(() => {
    if (!shellPersistsAcrossTabs) return
    const tab = effectiveRouteTab
    if (!tab || !tabNeedsCatalogueChunkOnColdStart(tab)) return
    if (!oeuvresPaging?.catalogueDeferred) return
    if (oeuvres.length > 0 || oeuvresPaging.totalCount === 0) return
    if (catalogueHydratingRef.current) return

    catalogueHydratingRef.current = true
    let cancelled = false
    void (async () => {
      try {
        const lim = oeuvresPaging.pageSize || 50
        await afterForeground()
        if (cancelled) return
        const { rows, nextCursor, hasMore } = await fetchOeuvresInitialKeysetPage(lim)
        if (cancelled) return
        setOeuvres(rows)
        setOeuvresNextCursor(hasMore ? nextCursor : null)
      } catch (e) {
        console.error('[atelier catalogue hydrate]', e)
      } finally {
        catalogueHydratingRef.current = false
      }
    })()
    return () => {
      cancelled = true
    }
  }, [shellPersistsAcrossTabs, effectiveRouteTab, oeuvres.length, oeuvresPaging])

  useEffect(() => {
    const pending = oeuvres
      .map((o) => o.OeuvreID)
      .filter((id) => !junctionHydratedIdsRef.current.has(id))
    if (pending.length === 0) return
    let cancelled = false
    void (async () => {
      await afterForeground()
      if (cancelled) return
      const res = await fetchAtelierJunctionHydrationForOeuvreIds(pending)
      if (cancelled) return
      if (!res.ok) {
        console.error('[atelier junction hydrate]', res.error)
        return
      }
      for (const id of pending) junctionHydratedIdsRef.current.add(id)
      setJunction((prev) => mergeAtelierJunctionDerived(prev, res.data))
    })()
    return () => {
      cancelled = true
    }
  }, [oeuvres])

  const applyJunctionSaved = useCallback(
    (oeuvreId: number, themeIds: number[], groupIds: string[]) => {
      const isPublic = !!oeuvres.find((w) => w.OeuvreID === oeuvreId)?.is_public
      setJunction((prev) => applyOeuvreJunctionLinks(prev, oeuvreId, themeIds, groupIds, isPublic))
      void (async () => {
        const res = await fetchAtelierJunctionHydrationForOeuvreIds([oeuvreId])
        if (!res.ok) {
          console.error('[atelier junction refresh]', res.error)
          return
        }
        setJunction((prev) =>
          reconcileAtelierJunctionRefresh(prev, res.data, [oeuvreId], { [oeuvreId]: isPublic }),
        )
      })()
    },
    [oeuvres],
  )

  useEffect(() => {
    return subscribeJunctionSaved(({ oeuvreId, themeIds, groupIds }) => {
      applyJunctionSaved(oeuvreId, themeIds, groupIds)
    })
  }, [applyJunctionSaved])

  useEffect(
    () =>
      subscribeCatalogueListsChanged(({ oeuvreIds }) => {
        void (async () => {
          const lists = await fetchThemesAndGroups()
          if (lists.ok) {
            setThemes(lists.themes)
            setGroups(
              [...lists.groups.map((g) => ({ id: g.id, name: g.name }))].sort((a, b) =>
                a.name.localeCompare(b.name, 'fr'),
              ),
            )
          } else console.error('[catalogue lists refresh]', lists.error)
          const ids = [...new Set((oeuvreIds ?? []).filter((n) => Number.isInteger(n) && n > 0))]
          if (ids.length) {
            const res = await fetchAtelierJunctionHydrationForOeuvreIds(ids)
            if (!res.ok) return void console.error('[catalogue lists junction]', res.error)
            const pub = Object.fromEntries(
              ids.map((id) => [id, !!oeuvres.find((w) => w.OeuvreID === id)?.is_public]),
            )
            setJunction((prev) => reconcileAtelierJunctionRefresh(prev, res.data, ids, pub))
          }
        })()
      }),
    [oeuvres],
  )

  const onJunctionSaved = applyJunctionSaved

  // Audit « Corbeille » → Restaurer: read the works back into the loaded catalogue (a restored work
  // older than the first chunk would otherwise stay missing until a reload). Nothing loaded yet (the
  // shell opened on Audit, catalogue deferred): leave it — inserting one work would stop the first-chunk
  // hydrate and the background load, which bring the restored work back on their own.
  useEffect(() => {
    return subscribeWorksRestored((ids) => {
      for (const id of ids) removedOeuvreIdsRef.current.delete(id)
      void Promise.all(ids.map((id) => fetchOeuvreById(id))).then((rows) => {
        const back = rows.filter((r): r is Oeuvre => r != null)
        if (back.length === 0) return
        setOeuvres((prev) => {
          if (prev.length === 0) return prev
          const byId = new Map(prev.map((o) => [o.OeuvreID, o]))
          for (const o of back) byId.set(o.OeuvreID, o)
          return [...byId.values()].sort((a, b) => b.OeuvreID - a.OeuvreID)
        })
      })
    })
  }, [])

  const loadMoreOeuvres = useCallback(async () => {
    if (oeuvresNextCursor == null || oeuvresPaging == null) return
    setOeuvresMoreLoading(true)
    try {
      const { rows, nextCursor, hasMore } = await fetchOeuvresKeysetPage(
        oeuvresNextCursor,
        oeuvresPaging.pageSize,
      )
      setOeuvres((prev) => {
        const seen = new Set(prev.map((o) => o.OeuvreID))
        const add = rows.filter((o) => !seen.has(o.OeuvreID))
        return [...prev, ...add]
      })
      setOeuvresNextCursor(hasMore ? nextCursor : null)
    } catch (e) {
      console.error('loadMoreOeuvres', e)
      toast.error(t('error'))
    } finally {
      setOeuvresMoreLoading(false)
    }
  }, [oeuvresNextCursor, oeuvresPaging, t])

  // The rest of the catalogue loads in the background — once a tab that reads the whole catalogue is
  // open (effect below, after `tab`). A hop away does not stop it; leaving the Atelier does.
  const catalogueRestLoadingRef = useRef(false)
  const portalUnmountedRef = useRef(false)
  useEffect(() => {
    portalUnmountedRef.current = false
    return () => { portalUnmountedRef.current = true }
  }, [])

  const oeuvresCataloguePartial =
    oeuvresPaging != null && oeuvres.length < oeuvresPaging.totalCount

  const [inspected,  setInspected]  = useState<Oeuvre | null>(null)
  const workDrawerGuardRef = useRef<WorkDrawerGuardHandle>(null)
  const deepLinkFetchRef = useRef<number | null>(null)
  const inventoryDrawerGuardRef = useRef<WorkDrawerGuardHandle>(null)
  const notesGuardRef = useRef<WorkDrawerGuardHandle>(null)
  const [drawerDirty, setDrawerDirty] = useState(false)
  const [inventoryPanelDirty, setInventoryPanelDirty] = useState(false)
  const pendingNavRef = useRef<(() => void) | null>(null)

  const patchOeuvreInCatalogue = useCallback((oeuvreId: number, patch: Partial<Oeuvre>) => {
    setOeuvres((prev) => prev.map((row) => (row.OeuvreID === oeuvreId ? { ...row, ...patch } : row)))
    setInspected((prev) => (prev?.OeuvreID === oeuvreId ? { ...prev, ...patch } : prev))
  }, [])

  useEffect(() => {
    if (!inspected || drawerDirty || inventoryPanelDirty) return
    const fresh = oeuvres.find((x) => x.OeuvreID === inspected.OeuvreID)
    if (fresh && fresh !== inspected) setInspected(fresh)
  }, [oeuvres, inspected, drawerDirty, inventoryPanelDirty])

  const runPendingNav = useCallback(() => {
    const fn = pendingNavRef.current
    pendingNavRef.current = null
    fn?.()
  }, [])

  const getAnyDrawerDirty = useCallback(() => {
    return !!(
      workDrawerGuardRef.current?.isDirty() ||
      inventoryDrawerGuardRef.current?.isDirty() ||
      notesGuardRef.current?.isDirty()
    )
  }, [])

  const performDrawerSave = useCallback(async () => {
    if (workDrawerGuardRef.current?.isDirty()) {
      const ok = await workDrawerGuardRef.current.performSave()
      if (!ok) return false
    }
    if (inventoryDrawerGuardRef.current?.isDirty()) {
      const ok = await inventoryDrawerGuardRef.current.performSave()
      if (!ok) return false
    }
    if (notesGuardRef.current?.isDirty()) {
      const ok = await notesGuardRef.current.performSave()
      if (!ok) return false
    }
    return true
  }, [])

  const { attemptAction: attemptNavigateWithDrawerGuard, unsavedDialog: drawerLeaveDialog } = useUnsavedActionGuard({
    isDirty: drawerDirty || inventoryPanelDirty,
    getIsDirty: getAnyDrawerDirty,
    onProceed: runPendingNav,
    performSave: performDrawerSave,
  })

  useEffect(() => {
    if (!inspected) setDrawerDirty(false)
    if (inspected) setVoiceNoteSheetOpen(false)
  }, [inspected])

  useEffect(() => {
    if (!drawerDirty && !inventoryPanelDirty) return
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      e.returnValue = ''
    }
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => window.removeEventListener('beforeunload', onBeforeUnload)
  }, [drawerDirty, inventoryPanelDirty])

  const stripWorkFromUrl = useCallback(() => {
    const p = new URLSearchParams(window.location.search)
    if (!p.has('work')) return
    p.delete('work')
    const qs = p.toString()
    window.history.replaceState({}, '', qs ? `${window.location.pathname}?${qs}` : window.location.pathname)
  }, [])

  /** Open work `oid` in the overlay card; fetched directly when outside the loaded keyset subset. */
  const openWorkOverlay = useCallback((oid: number) => {
    const openRow = (row: Oeuvre) => {
      const open = () => {
        setInspected(row)
        stripWorkFromUrl()
        deepLinkFetchRef.current = null
      }
      const g = workDrawerGuardRef.current
      if (g) g.runGuarded(open)
      else open()
    }
    const found = oeuvres.find((x) => x.OeuvreID === oid)
    if (found) {
      openRow(found)
      return
    }
    // Deep-link target outside the loaded keyset subset: fetch it directly
    // instead of silently dropping the link (journal → work links).
    if (deepLinkFetchRef.current === oid) return
    deepLinkFetchRef.current = oid
    void fetchWorkRowOpen(oid).then((row) => {
      if (row) openRow(row)
      else {
        stripWorkFromUrl()
        deepLinkFetchRef.current = null
        toast.error(t('work_link_not_found'))
      }
    })
  }, [oeuvres, stripWorkFromUrl, t])

  /** ?work= on the desktop Inventory: its side panel shows the work (one card, not panel + overlay — TODO 18). */
  const [inventoryFocusRequest, setInventoryFocusRequest] = useState<number | null>(null)
  const onInventoryFocusRequestDone = useCallback((handled: boolean) => {
    const oid = inventoryFocusRequest
    setInventoryFocusRequest(null)
    if (!handled && oid != null) openWorkOverlay(oid)
  }, [inventoryFocusRequest, openWorkOverlay])

  /**
   * F6 (A2): the ONE way to open a work in the portal — the `?work=` deep link below and every on-top link
   * (`OpenOnTopProvider`). Desk Inventory: its side panel shows it (it can decline → overlay); elsewhere the
   * overlay card. The work whose card is already open: nothing happens (A6c).
   */
  const inspectedIdRef = useRef<number | null>(null)
  inspectedIdRef.current = inspected?.OeuvreID ?? null
  /** Set where `activeTab` is computed, further down. */
  const activeTabRef = useRef<string | null>(null)
  const openWorkAnywhere = useCallback((oid: number) => {
    if (inspectedIdRef.current === oid) {
      stripWorkFromUrl()
      return
    }
    if (activeTabRef.current === 'inventory' && !window.matchMedia('(max-width: 767px)').matches) {
      stripWorkFromUrl()
      setInventoryFocusRequest(oid)
      return
    }
    openWorkOverlay(oid)
  }, [openWorkOverlay, stripWorkFromUrl])

  useLayoutEffect(() => {
    if (typeof window === 'undefined') return
    // The portal lives in the (portal) layout, so an in-portal navigation (e.g.
    // journal → /atelier?work=N) does NOT remount it — `searchParams` is in the
    // deps solely to re-run this effect then. The real URL stays the source of
    // truth: strip uses history.replaceState, which searchParams never sees.
    void searchParams
    const params = new URLSearchParams(window.location.search)
    const wid = params.get('work')
    if (!wid) return
    const oid = parseInt(wid, 10)
    if (Number.isNaN(oid)) return
    openWorkAnywhere(oid)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [oeuvres, searchParams])

  const openInspected = useCallback((next: Oeuvre | null) => {
    if (next && inspected && next.OeuvreID === inspected.OeuvreID) {
      if (next !== inspected) setInspected(next)
      return
    }
    if (!inspected) {
      setInspected(next)
      return
    }
    workDrawerGuardRef.current?.runGuarded(() => setInspected(next))
  }, [inspected])

  const onOpen = openInspected

  // ── Global state ───────────────────────────────────────────────

  // Always start with 'overview' on server and client — prevents hydration mismatch.
  // Restore last tab from localStorage after first paint.
  const [tab,            setTab]          = useState<Tab>('overview')
  const [reminderCount,  setReminderCount] = useState(initialReminderUnread)
  const [teamActivityCount, setTeamActivityCount] = useState(0)
  const [kaizenUnseen, setKaizenUnseen] = useState({ creation: 0, ops: 0, appOpen: 0 })
  // Work under way (Pem 2026-11-18): orders, production, pipeline, events, shipments — refreshed on tab change.
  const [underway, setUnderway] = useState<SidebarCounts>({ orders: 0, production: 0, pipeline: 0, events: 0, logistics: 0 })
  // Bureau IA (admin): what waits for the PC's AI — voice notes, index, queued jobs, cards to check (Pem 2026-11-19).
  const [aiWaiting, setAiWaiting] = useState(0)

  // Journal badge: team activity by OTHER users since this device's last Journal
  // visit (per-device cursor in localStorage). Kaizen badges: entries others added
  // since I last opened each Kaizen entry (per user, `kaizen_seen`), refreshed on tab change.
  useEffect(() => {
    let cancelled = false
    const since = readSeenAt(TEAM_ACTIVITY_SEEN_KEY)
    void afterForeground().then(() => openReadOr(shellOpenKey.teamActivity(since), () => countTeamActivitySince(since))).then((r) => {
      if (cancelled || 'error' in r) return
      setTeamActivityCount(r.journal)
    }).catch(() => { /* badges stay 0 */ })
    return () => { cancelled = true }
  }, [])

  useEffect(() => {
    if (tab === 'journal') {
      localStorage.setItem(TEAM_ACTIVITY_SEEN_KEY, new Date().toISOString())
      setTeamActivityCount(0)
    }
    // Opening a Kaizen entry marks it seen (Kaizen.tsx calls markKaizenSeen); the other one refreshes.
    if (tab === 'kaizen') setKaizenUnseen((prev) => (prev.creation === 0 ? prev : { ...prev, creation: 0 }))
    if (tab === 'kaizen-ops') setKaizenUnseen((prev) => (prev.ops === 0 ? prev : { ...prev, ops: 0 }))
    let cancelled = false
    const refresh = () => {
      void afterForeground().then(() => openReadOr(shellOpenKey.kaizen, () => kaizenUnseenCounts())).then((r) => {
        if (cancelled || 'error' in r) return
        setKaizenUnseen({
          creation: tab === 'kaizen' ? 0 : r.creation,
          ops: tab === 'kaizen-ops' ? 0 : r.ops,
          appOpen: r.appOpen,
        })
      }).catch(() => { /* badges stay as they were */ })
      void afterForeground().then(() => openReadOr(shellOpenKey.sidebar, () => getSidebarCounts())).then((r) => {
        if (!cancelled && !('error' in r)) setUnderway(r)
      }).catch(() => { /* badges stay as they were */ })
      // initialIsAdmin: the isAdmin state is declared further down; the server re-checks anyway.
      if (initialIsAdmin) {
        void afterForeground().then(() => aiDeskBadgeCount()).then((n) => {
          if (!cancelled) setAiWaiting(n)
        }).catch(() => { /* badge stays as it was */ })
      }
    }
    // Page open: both counts come with the frame's read. A tab hop (TODO 19): Server Actions run one
    // at a time, so the badges wait a moment and the new tab's own read goes first; quick hops refresh once.
    const timer = window.setTimeout(refresh, hasOpenRead(shellOpenKey.sidebar) ? 0 : BADGE_HOP_DELAY_MS)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [tab, initialIsAdmin])

  // The rest of the catalogue (~1 MB) only where a tab reads it whole: Inventory, Reports, Themes,
  // Production… — not on Overview (server counts, newest works from the first chunk), Stock, or the tabs
  // without works (TODO 18, Pem « OK » 2026-11-18; ⌘K searches the server meanwhile). Once per page.
  const wholeCatalogueTab = tabNeedsWholeCatalogue(effectiveRouteTab ?? tab)
  useEffect(() => {
    if (!wholeCatalogueTab || oeuvresPaging == null) return
    // An empty list = the first chunk is still coming (shell opened on a tab without works); this runs again when it lands.
    if (oeuvres.length === 0 || oeuvres.length >= oeuvresPaging.totalCount) return
    if (oeuvresNextCursor == null || catalogueRestLoadingRef.current) return
    catalogueRestLoadingRef.current = true
    const toastId = toast.info(t('catalogue_loading'), { ttlMs: 120_000 })
    let cursor: number | null = oeuvresNextCursor
    void (async () => {
      await afterForeground()
      while (cursor != null && !portalUnmountedRef.current) {
        try {
          // The whole rest in one call (TODO 19): one round trip instead of one per 500 works.
          const { rows, nextCursor, hasMore } = await fetchOeuvresRest(cursor)
          if (portalUnmountedRef.current) break
          setOeuvres((prev) => {
            const seen = new Set(prev.map((o) => o.OeuvreID))
            return [...prev, ...rows.filter((o) => !seen.has(o.OeuvreID))]
          })
          setOeuvresNextCursor(hasMore ? nextCursor : null)
          cursor = hasMore ? nextCursor : null
        } catch (e) {
          console.error('[atelier bg load]', e)
          break
        }
      }
      dismissToast(toastId)
      catalogueRestLoadingRef.current = false
    })()
  }, [wholeCatalogueTab, oeuvres.length, oeuvresNextCursor, oeuvresPaging, t])

  useLayoutEffect(() => {
    if (effectiveRouteTab) {
      setTab(effectiveRouteTab)
      localStorage.setItem('pem_team_tab', effectiveRouteTab)
      return
    }
    const params = new URLSearchParams(window.location.search)
    if (params.get('map')) {
      setTab('constellation')
      localStorage.setItem('pem_team_tab', 'constellation')
      return
    }
    const fromUrl = params.get('tab')
    if (fromUrl && isSegmentedAtelierTab(fromUrl)) {
      void router.replace(atelierTabHref(fromUrl))
      return
    }
    const savedTab = localStorage.getItem('pem_team_tab')
    if (savedTab && isSegmentedAtelierTab(savedTab)) {
      void router.replace(atelierTabHref(savedTab))
      return
    }
    // Narrow + no saved tab: field-tool first — use segmented inventory route.
    if (window.matchMedia('(max-width: 767px)').matches) {
      void router.replace('/atelier/inventory')
    }
  }, [effectiveRouteTab, router])

  useEffect(() => {
    setReminderCount(initialReminderUnread)
  }, [initialReminderUnread])

  const [selection,  setSelection]  = useState<Set<number>>(new Set())

  // B5: the selection survives a reload for the browser session. Save is declared before restore so the
  // first (empty) render never overwrites what is stored; restore runs after mount (no SSR mismatch).
  const selectionRestoredRef = useRef(false)
  useEffect(() => {
    if (!selectionRestoredRef.current) return
    // eslint-disable-next-line pem-i18n/no-silent-catch -- sessionStorage blocked (private mode): selection stays in memory
    try { sessionStorage.setItem('pem_selection_session', JSON.stringify([...selection])) } catch { /* private mode: memory only */ }
  }, [selection])
  useEffect(() => {
    try {
      const raw = sessionStorage.getItem('pem_selection_session')
      const ids = raw ? (JSON.parse(raw) as unknown) : null
      if (Array.isArray(ids) && ids.length > 0) setSelection(new Set(ids.filter((n): n is number => typeof n === 'number')))
      // eslint-disable-next-line pem-i18n/no-silent-catch -- unreadable session value: start empty, as before
    } catch { /* unreadable: start empty, as before */ }
    selectionRestoredRef.current = true
  }, [])

  useEffect(() => {
    (window as any).setSelection = setSelection
  }, [])

  const [showCompare, setShowCompare] = useState(false)
  const portalRootRef = useRef<HTMLDivElement>(null)
  const sidebarNavScrollRef = useRef<HTMLDivElement>(null)
  const atelierNarrow = useAtelierNarrow(portalRootRef)

  useLayoutEffect(() => {
    const root = sidebarNavScrollRef.current
    if (!root) return
    const active = root.querySelector<HTMLElement>('.pem-sidebar-tab--on')
    active?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [tab])

  const {
    themePublicStats,
    themePrivateWorks,
    themeWorkCount,
    groupWorkCount,
    groupPrivateWorks,
    oeuvreThemeIdsByOeuvre,
    oeuvreGroupIdsByOeuvre,
    themeToGroups,
    groupToThemes,
  } = junction

  const oeuvreThemeMap = useMemo(() => {
    const m = new Map<number, number[]>()
    for (const [k, arr] of Object.entries(oeuvreThemeIdsByOeuvre)) m.set(Number(k), arr)
    return m
  }, [oeuvreThemeIdsByOeuvre])

  const oeuvreGroupMap = useMemo(() => {
    const m = new Map<number, string[]>()
    for (const [k, arr] of Object.entries(oeuvreGroupIdsByOeuvre)) m.set(Number(k), arr)
    return m
  }, [oeuvreGroupIdsByOeuvre])

  const [conflicts,      setConflicts]      = useState<any[]>([])
  const [isAdmin,        setIsAdmin]        = useState(initialIsAdmin)
  // What's new where it happened (TODO 24): a dot on the tab that changed, for the team (admins made the change).
  const whatsNewDots = useWhatsNewDots(isAdmin ? 'admin' : 'team')

  // Keep the "To review" count fresh while the Atelier stays open on a desktop: on focus and
  // every 5 min (admin only; the count is computed once at load otherwise).
  useEffect(() => {
    if (!isAdmin) return
    let cancelled = false
    const refresh = () => {
      void createClient()
        .from('pending_changes')
        .select('id', { count: 'exact', head: true })
        .eq('status', 'pending')
        .then(({ count, error }: { count: number | null; error: { message: string } | null }) => {
          if (!cancelled && !error && count != null) setPendingReviewCount(count)
        })
    }
    const timer = window.setInterval(refresh, 5 * 60_000)
    window.addEventListener('focus', refresh)
    return () => {
      cancelled = true
      window.clearInterval(timer)
      window.removeEventListener('focus', refresh)
    }
  }, [isAdmin])
  const [paletteOpen,    setPaletteOpen]    = useState(false)
  const [helpOpen,       setHelpOpen]       = useState(false)

  useEffect(() => {
    setIsAdmin(initialIsAdmin)
  }, [initialIsAdmin])

  useEffect(() => {
    void afterForeground().then(() => openReadOr(shellOpenKey.conflicts, () => fetchContactConflicts())).then(setConflicts).catch((err) => console.error('Contact conflicts:', err))
  }, [])

  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    if (params.get('batch') === 'success') {
      toast.success(t('batchSuccess'))
      // Clean up URL without reload
      window.history.replaceState({}, '', window.location.pathname)
    }
  }, [t])

  useEffect(() => {
    const onPaletteKey = (e: KeyboardEvent) => {
      // ⌘K / Ctrl+K / `/` opens palette
      if (e.key === '/' && !e.ctrlKey && !e.metaKey && !(e.target instanceof HTMLInputElement) && !(e.target instanceof HTMLTextAreaElement)) {
        e.preventDefault(); setPaletteOpen(true)
      }
      if ((e.key === 'k' || e.key === 'K') && (e.ctrlKey || e.metaKey)) {
        e.preventDefault(); setPaletteOpen(p => !p)
      }
      // « ? » opens the help panel for this screen (not while typing).
      const el = e.target as HTMLElement | null
      if (e.key === '?' && !e.ctrlKey && !e.metaKey && !(el instanceof HTMLInputElement) && !(el instanceof HTMLTextAreaElement) && !(el instanceof HTMLSelectElement) && !el?.isContentEditable) {
        e.preventDefault(); setHelpOpen(true)
      }
    }
    window.addEventListener('keydown', onPaletteKey)
    return () => window.removeEventListener('keydown', onPaletteKey)
  }, [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!peekUndo()) return
      if (isUndoKeyBlockedTarget(e.target)) return
      if (e.shiftKey) return
      if (e.key !== 'z' && e.key !== 'Z') return
      if (!e.ctrlKey && !e.metaKey) return
      e.preventDefault()
      void (async () => {
        try {
          await consumeUndo()
        } catch {
          toast.error(t('undoFailed'))
        }
      })()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [t])

  function handleSetTab(next: Tab) {
    pendingNavRef.current = () => {
      const href = atelierTabHref(next)
      const currentPath = window.location.pathname
      const currentSearch = window.location.search
      const targetPath = href.split('?')[0]
      const needsNavigation =
        targetPath !== currentPath ||
        (href.includes('?') && href !== `${currentPath}${currentSearch}`)

      if (needsNavigation) {
        router.push(href)
        return
      }
      setTab(next)
      localStorage.setItem('pem_team_tab', next)
    }
    attemptNavigateWithDrawerGuard()
  }

  /** Phone menu sheet + « Aujourd'hui » chip (PhoneNav.notes.md): any href, through the unsaved-changes guard. */
  function phoneNavigate(href: string) {
    pendingNavRef.current = () => {
      if (href === `${window.location.pathname}${window.location.search}`) return
      router.push(href)
    }
    attemptNavigateWithDrawerGuard()
  }

  const [subsetChipExpanded, setSubsetChipExpanded] = useState(false)
  const [voiceNoteSheetOpen, setVoiceNoteSheetOpen] = useState(false)
  /** A Voice Memos file picked from the phone bar's 🎙️ stack: the voice sheet opens on it (as on the Hub). */
  const [voiceImportFile, setVoiceImportFile] = useState<File | null>(null)
  const [voiceNotesTick, setVoiceNotesTick] = useState(0)
  useEffect(() => {
    setSubsetChipExpanded(false)
  }, [tab])

  // ── Derived lookup maps ────────────────────────────────────────

  const sortedTechniques = useMemo(() => [...techniques].sort((a, b) => (a.Technique ?? '').localeCompare(b.Technique ?? '', 'fr')), [techniques])
  const sortedSupports   = useMemo(() => [...supports].sort((a, b) => (a.Support ?? '').localeCompare(b.Support ?? '', 'fr')), [supports])
  const sortedFormats    = useMemo(() => [...formats].sort((a, b) => (a.Format ?? '').localeCompare(b.Format ?? '', 'fr')), [formats])
  const sortedThemes     = useMemo(() => [...themes].sort((a, b) => (a.name ?? '').localeCompare(b.name ?? '', 'fr')), [themes])

  const tM = useMemo(
    () => Object.fromEntries(techniques.map((x) => [x.TechniqueID, x.Technique ?? ''])),
    [techniques],
  )
  const sM = useMemo(
    () => Object.fromEntries(supports.map((x) => [x.SupportID, x.Support ?? ''])),
    [supports],
  )
  const cM = useMemo(
    () => Object.fromEntries(contacts.map((c) => {
      // Dense work columns (Inventory, reports, fiscal, logistics): the institution when there is one (« Pem »,
      // « Galerie X » as before), else `DUPONT Marie` — person + institution truncated every row to « MOULIN Pierr… ».
      const label = contactListLabel(c, { institution: 'prefer', fallback: String(c.ContactID) })
      return [c.ContactID, label]
    })),
    [contacts],
  )
  // locMap: ContactID → "Ville, Pays" — used to resolve work location
  const locMap = useMemo(
    () => Object.fromEntries(
      contacts
        .filter((c) => c.Ville || c.Pays)
        .map((c) => {
          const loc = [c.Ville, c.Pays].filter(Boolean).join(', ')
          return [c.ContactID, loc]
        })
    ),
    [contacts],
  )
  const pM = useMemo(
    () => Object.fromEntries(presentations.map((p) => [p.PresentationID, p.Nom ?? ''])),
    [presentations],
  )
  const thM = useMemo(
    () => Object.fromEntries(themes.map((t) => [t.id, t.name])),
    [themes],
  )
  const groupNameMap = useMemo(
    () => Object.fromEntries(groups.map((g) => [g.id, g.name])),
    [groups],
  )

  const compareIdsSorted = useMemo(
    () => Array.from(selection).sort((a, b) => a - b),
    [selection],
  )

  const oeuvresCatalogueCount =
    oeuvresPaging != null ? oeuvresPaging.totalCount : oeuvres.length

  const TABS_RAW: [Tab, string, number?][] = useMemo(
    () => [
      ['overview',      t('overview')],
      ['inventory',     t('inventory'), oeuvresCatalogueCount],
      ['reports',       t('tab_reports')],
      ['constellation', t('constellation')],
      ['chronologie',   t('chrono_tab')],
      ['production',    t('production'), underway.production > 0 ? underway.production : undefined],
      ['logistics',     t('logistics'), underway.logistics > 0 ? underway.logistics : undefined],
      ['sales',         t('nav_tab_orders'), underway.orders > 0 ? underway.orders : undefined],
      ['exhibitions',   t('exhibitions'), underway.events > 0 ? underway.events : undefined],
      ['vault',         t('vault')],
      ['library',       t('bk_tab')],
      // « Privé » contacts are not counted for the team: the badge matches the list they can browse.
      ['contacts',      t('contacts'), pickableContacts(contacts, { isAdmin }).length],
      ['pipeline',      t('pipeline'), underway.pipeline > 0 ? underway.pipeline : undefined],
      ['map',           t('map')],
      ['fiscal',        t('fiscal')],
      ['concepts',      t('concepts')],
      ['themes',        t('themes')],
      ['slideshows',    t('ss_tab')],
      ['site',          t('portfolio_subtab_website')],
      ['portfolio',     t('portfolio_subtab_portfolio')],
      ['analytics',     t('portfolio_subtab_analytics')],
      ['broadcast',     t('tab_broadcast')],
      ['stock',         t('tab_stock')],
      ['notes',         t('tab_notes')],
      ['journal',       t('tab_journal'), teamActivityCount > 0 ? teamActivityCount : undefined],
      // Open ⚑ App reports (Pem 2026-11-29: « numbers beside the section if you have tasks pending »), not « new by others ».
      ['kaizen-ops',    t('kaizen_group_ops'), kaizenUnseen.appOpen > 0 ? kaizenUnseen.appOpen : undefined],
      ['system',        t('tab_system')],
      ['aide',          t('aide_tab')],
      ['ai',            t('ai_tab'), isAdmin && aiWaiting > 0 ? aiWaiting : undefined],
      [
        'audit',
        t('tab_audit'),
        isAdmin && pendingReviewCount > 0 ? pendingReviewCount : undefined,
      ],
    ],
    [t, oeuvresCatalogueCount, contacts, isAdmin, pendingReviewCount, teamActivityCount, kaizenUnseen, underway, aiWaiting],
  )

  const activeTabLabel = TABS_RAW.find((x) => x[0] === tab)?.[1] ?? ''

  // ── Save working group (Supabase) ──────────────────────────────

  const handleSaveGroup = useCallback(async (name: string, ids: number[]): Promise<string | null> => {
    const res = await createWorkingGroupWithOeuvres(name, ids)
    if ('error' in res) return null
    setGroups((prev) => [{ id: res.groupId, name: name.trim() || name }, ...prev])
    // Sorted list and the works' chips follow through the shared refresh.
    emitCatalogueListsChanged({ oeuvreIds: ids })
    router.refresh()
    return res.groupId
  }, [router])

  // ── Environment Check ──────────────────────────────────────────
  const isConfigured = !!(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY)
  
  // Usage count per tab (MasterPlan §5.7, supabase/sql/tab_use.sql): once per tab opened. Sent after the
  // tab's own reads (afterForeground + 2 s: Server Actions run one at a time), never awaited by the screen;
  // a failed bump is only logged. A tab left within 2 s is not counted; the ref is set when the bump goes.
  const openTab = effectiveRouteTab ?? tab
  const lastBumpedTabRef = useRef<string | null>(null)
  useEffect(() => {
    if (lastBumpedTabRef.current === openTab) return
    const timer = window.setTimeout(() => {
      lastBumpedTabRef.current = openTab
      void afterForeground()
        .then(() => bumpTabUse(openTab))
        .then((r) => { if ('error' in r) console.warn('[tab use]', r.error) })
        .catch((e: unknown) => console.warn('[tab use]', e))
    }, 2000)
    return () => window.clearTimeout(timer)
  }, [openTab])

  if (!isConfigured) {
    return (
      <div style={{ height: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--bg0)', color: 'var(--tx)', textAlign: 'center', padding: 40 }}>
        <div>
          <h2 style={{ color: 'var(--rust)', marginBottom: 20 }}>{t('config_error_title')}</h2>
          <p style={{ opacity: 0.7, maxWidth: 400, margin: '0 auto', fontSize: 14 }}>
            {t('config_error_body')}
          </p>
        </div>
      </div>
    )
  }

  // ── Tab definitions (GROUPS) ───────────────────────────────────

  /** 6 rooms, desktop sidebar. The phone has no sidebar: ☰ opens the menu sheet (PhoneMenuSheet: 9 tiles,
   *  « Tout le reste », « Actions »; PhoneNav.notes.md option A, 2026-11-18). */
  // System lives inside Kaizen (Opérations & Stratégie → Système) since 2026-11-02.
  // Diffusion (broadcast) is about what goes public — Public room, still admin-only.
  const publicTabs: Tab[] = isAdmin ? ['site', 'portfolio', 'analytics', 'broadcast'] : ['site', 'portfolio', 'analytics']
  // Kaizen: top of the sidebar. Audit (admin only) heads it — reviews are improvement work too
  // (owner 2026-11-12); the Admin group is gone.
  // « Création » left Kaizen for Idées (R1, Pem 2026-11-18): Kaizen = Audit + Bureau IA (admin, 2026-11-18) + Opérations & Stratégie + Aide (guides, 2026-11-18).
  const kaizenGroup = { label: t('tab_kaizen'), tabs: (isAdmin ? ['audit', 'ai', 'kaizen-ops', 'aide'] : ['kaizen-ops', 'aide']) as Tab[] }
  // Desktop (Pem 2026-11-14): Kaizen → Catalogue (Inventaire at the top) → Terrain → Studio → Commercial → Public.
  // Notes are in the Journal (R1 step 7): /atelier/notes redirects there.
  const GROUPS: { label: string; tabs: Tab[] }[] = [
    kaizenGroup,
    { label: t('nav_group_catalogue'), tabs: ['inventory', 'reports', 'themes', 'constellation', 'chronologie', 'slideshows'] },
    { label: t('nav_group_field'), tabs: ['production', 'journal'] },
    { label: t('nav_group_studio'), tabs: ['overview', 'pipeline', 'exhibitions', 'concepts', 'stock'] },
    { label: t('nav_group_business'), tabs: ['sales', 'contacts', 'map', 'logistics', 'fiscal', 'vault', 'library'] },
    { label: t('nav_group_public_tab'), tabs: publicTabs },
  ]

  const activeTab = effectiveRouteTab ?? tab
  activeTabRef.current = activeTab
  const showDock = selection.size > 0 && activeTab !== 'constellation'

  /** Partial-catalogue strip — Inventaire only; total count stays in header. */
  const showSubsetBanner =
    activeTab === 'inventory' && oeuvresCataloguePartial && oeuvresPaging != null

  const showMobileActionBar = atelierNarrow && !inspected

  function openFieldReminders() {
    handleSetTab('overview')
    requestAnimationFrame(() => {
      document.getElementById('atelier-field-reminders')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    })
  }

  function openNewSaleOrder() {
    try {
      sessionStorage.setItem('pem_sales_open_new_order', '1')
    } catch {
      /* ignore storage availability */
    }
    handleSetTab('sales')
  }

  return (
    <StudioPlacesProvider places={studioPlaces}>
    {/* F6: a work or a person opened from anywhere in the portal comes on top (OpenOnTopProvider). */}
    <OpenOnTopProvider openWork={openWorkAnywhere}>
      {drawerLeaveDialog}
      {/* "www.thepemworkshop.com 3.0" (owner 2026-11-03); Kaizen shows the same list in place. */}
      <WhatsNewDialog isAdmin={isAdmin} suppressed={activeTab === 'kaizen' || activeTab === 'kaizen-ops'} />
      {helpOpen ? <HelpPanel pathname={pathname ?? ''} isAdmin={isAdmin} onClose={() => setHelpOpen(false)} onNavigate={phoneNavigate} /> : null}
      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        tabs={TABS_RAW.map(([id, label]) => ({ id, label }))}
        oeuvres={oeuvres}
        catalogueComplete={!oeuvresCataloguePartial}
        contacts={contacts}
        onGoTab={(t) => { handleSetTab(t as Tab); setPaletteOpen(false) }}
        // A work outside the loaded list (number / server / meaning hit) is fetched, not dropped (TODO 18).
        onGoWork={(id) => { openWorkOverlay(id); setPaletteOpen(false) }}
        onCaptureSession={
          isAdmin ? () => void router.push('/atelier/session/new') : undefined
        }
        onScanQr={() => void router.push('/atelier/scan')}
        onFieldNote={() => { setVoiceImportFile(null); setVoiceNoteSheetOpen(true) }}
        onReminders={openFieldReminders}
        onNewWork={() => router.push('/atelier/works/new')}
        onNewSale={openNewSaleOrder}
        onStockTake={() => router.push('/atelier/stock?view=count')}
        onPendingApprovals={isAdmin ? () => handleSetTab('audit') : undefined}
        onExportXlsx={() => { handleSetTab('reports') }}
      />
    <div
      ref={portalRootRef}
      className="atelier-portal-root"
      style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, display: 'flex', flexDirection: 'column', background: 'var(--bg0)', overflow: 'hidden' }}
    >
      
      <div style={{
        flexShrink: 0,
        borderBottom: '1px solid var(--bd)',
        background: 'var(--bg1)',
        padding: atelierNarrow ? '10px max(12px, env(safe-area-inset-right)) 10px max(12px, env(safe-area-inset-left))' : '12px 28px',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 8,
        minWidth: 0,
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0, flex: 1 }}>
          {/* Phone (PhoneNav.notes.md, option A): ☰ opens the one menu sheet, over the page. */}
          {atelierNarrow ? <PhoneMenuButton onNavigate={phoneNavigate} style={{ margin: '-6px 0' }} /> : null}
          {!atelierNarrow && (
            <>
              <button
                type="button"
                onClick={() => {
                  pendingNavRef.current = () => router.push('/hub')
                  attemptNavigateWithDrawerGuard()
                }}
                className="t-mono-sm"
                style={{ color: 'var(--tx3)', cursor: 'pointer', background: 'none', border: 'none', padding: 0, fontSize: 9, letterSpacing: 1.5, textTransform: 'uppercase', opacity: 0.7, flexShrink: 0 }}
              >
                Hub
              </button>
              <span style={{ color: 'var(--tx3)', fontSize: 10, opacity: 0.3, flexShrink: 0 }}>/</span>
              <div className="serif" style={{ fontSize: 24, letterSpacing: '-0.01em', color: 'var(--tx)', flexShrink: 0 }}>{t('atelier')}</div>
              <span style={{ color: 'var(--tx3)', fontSize: 10, opacity: 0.3 }}>/</span>
            </>
          )}
          <div
            className="t-eyebrow"
            style={{
              color: 'var(--ac)',
              fontSize: 10,
              // One line everywhere: on the phone a long title used to spill over the count (PhonePattern.md).
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
              minWidth: 0,
            }}
          >
            {activeTabLabel}
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: atelierNarrow ? 8 : 12, flexShrink: 0 }}>
          {/* The catalogue count belongs to the works tab on the phone; elsewhere it crowded the title. */}
          {oeuvresPaging && (!atelierNarrow || activeTab === 'inventory') ? (
            <AtelierCatalogueTotalBadge
              total={oeuvresPaging.totalCount}
              loaded={oeuvres.length}
              partial={oeuvresCataloguePartial}
              compact={atelierNarrow}
            />
          ) : null}
          {atelierNarrow ? (
            <PhoneHomeChip onNavigate={phoneNavigate} />
          ) : (
            <AtelierHeaderChrome
              variant="desktop"
              lang={lang}
              setLang={setLang}
              onPaletteOpen={() => setPaletteOpen(true)}
              onNewWork={() => void router.push('/atelier/works/new')}
              onReports={() => handleSetTab('reports')}
              onHelp={() => setHelpOpen(true)}
              pendingReviewCount={isAdmin ? pendingReviewCount : 0}
              onPendingReview={isAdmin ? () => handleSetTab('audit') : undefined}
            />
          )}
        </div>
      </div>

      {showSubsetBanner && oeuvresPaging && (
        <OeuvresSubsetBanner
          loaded={oeuvres.length}
          total={oeuvresPaging.totalCount}
          hasMore={oeuvresNextCursor != null}
          loading={oeuvresMoreLoading}
          expanded={subsetChipExpanded}
          onToggleExpanded={() => setSubsetChipExpanded((v) => !v)}
          onLoadMore={() => void loadMoreOeuvres()}
        />
      )}

      <div style={{ flex: 1, display: 'flex', minHeight: 0, minWidth: 0 }}>
        {/* Phone: no side drawer — ☰ opens the menu sheet (PhoneMenu, PhoneNav.notes.md option A). */}
        {!atelierNarrow ? (
        <div style={{ width: 200, flexShrink: 0, borderRight: '1px solid var(--bd)', overflow: 'visible', position: 'relative' }}>
          <div
            className="pem-atelier-sidebar"
            style={{ width: 200, height: '100%', overflow: 'hidden', display: 'flex', flexDirection: 'column', padding: 0, background: 'var(--bg1)' }}
          >
            <div ref={sidebarNavScrollRef} className="pem-atelier-sidebar-nav-scroll">
              <div data-testid="atelier-nav-groups" className="pem-atelier-sidebar-nav-inner">
                {GROUPS.filter((g) => g.tabs.length > 0).map((g) => (
                  <div key={g.label || g.tabs.join('-')} className="pem-atelier-sidebar-group">
                    {g.label ? <div className="t-eyebrow pem-atelier-sidebar-eyebrow">{g.label}</div> : null}
                    <div className="pem-atelier-sidebar-tabs">
                      {g.tabs.map((k) => {
                        const item = TABS_RAW.find(x => x[0] === k)
                        if (!item) return null
                        const [key, label, count] = item
                        const isActive = tab === key
                        const tabLayoutClass = 'pem-sidebar-tab--desktop'
                        return (
                          <button
                            key={key}
                            type="button"
                            onClick={() => handleSetTab(key)}
                            className={
                              isActive
                                ? `pem-sidebar-tab pem-sidebar-tab--on ${tabLayoutClass}`
                                : `pem-sidebar-tab ${tabLayoutClass}`
                            }
                            style={{
                              fontSize: 11,
                              textAlign: 'left',
                              border: 'none',
                              cursor: 'pointer',
                              width: '100%',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                            }}
                          >
                            <span style={{ fontWeight: isActive ? 600 : 400, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                              {label}
                              {whatsNewDots.has(key) ? (
                                <span data-testid={`whats-new-dot-${key}`} aria-label={t('wn_spot_dot')} style={{ width: 7, height: 7, borderRadius: '50%', background: 'var(--ac)', flex: 'none' }} />
                              ) : null}
                            </span>
                            {count !== undefined && (
                              <span style={{
                                fontSize: 9, opacity: 0.7, padding: '1px 4px',
                                border: '1px solid currentColor', borderRadius: 1,
                                background: isActive ? 'var(--ac)' : 'transparent',
                                color: isActive ? 'var(--bg1)' : 'inherit',
                              }}>{count}</span>
                            )}
                          </button>
                        )
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
        ) : null}

        {/* ── Content ────────────────────────────────────────────── */}
        <div
          style={{
            flex: 1,
            overflow: 'auto',
            minHeight: 0,
            minWidth: 0,
            display: 'flex',
            flexDirection: 'column',
            // Above the input bar + a live selection bar (--pem-bottom-chrome-h, measured in BottomStack.tsx).
            paddingBottom: showMobileActionBar
              ? 'calc(12px + var(--pem-bottom-chrome-h))'
              : undefined,
          }}
        >
        {whatsNewDots.get(tab)?.length ? (
          <div style={{ padding: '12px 16px 0' }}>
            <WhatsNewSpotNotice items={whatsNewDots.get(tab) ?? []} />
          </div>
        ) : null}

        {effectiveRouteTab ? (
          <SegmentRoutePanel
            tab={effectiveRouteTab}
            onContactsChange={setContacts}
            onContactsMerged={onContactsMerged}
            onContactsDeleted={onContactsDeleted}
            onAddressesChange={patchCurationAddresses}
            oeuvres={oeuvres}
            sortedTechniques={sortedTechniques}
            sortedSupports={sortedSupports}
            sortedFormats={sortedFormats}
            sortedThemes={sortedThemes}
            groups={groups}
            contacts={contacts}
            addresses={curationAddresses}
            presentations={presentations}
            tM={tM}
            sM={sM}
            cM={cM}
            pM={pM}
            locMap={locMap}
            statusLabelMap={statusLabelMap}
            selection={selection}
            setSelection={setSelection}
            onOpen={onOpen}
            oeuvreThemeIdsByOeuvre={oeuvreThemeIdsByOeuvre}
            oeuvreGroupIdsByOeuvre={oeuvreGroupIdsByOeuvre}
            oeuvresPaging={oeuvresPaging}
            onLoadMore={oeuvresNextCursor != null ? loadMoreOeuvres : undefined}
            isAdmin={isAdmin}
            themes={themes}
            themeWorkCount={themeWorkCount}
            groupWorkCount={groupWorkCount}
            themePrivateWorks={themePrivateWorks}
            groupPrivateWorks={groupPrivateWorks}
            themeToGroups={themeToGroups}
            groupToThemes={groupToThemes}
            voiceNotesTick={voiceNotesTick}
            initialReminders={initialReminders}
            onRemindersMutated={() => onRemindersMutated()}
            handleSaveGroup={handleSaveGroup}
            lang={lang}
            onGoTab={handleSetTab}
            initialOverviewBootstrap={initialOverviewBootstrap}
            reminderCount={reminderCount}
            conflicts={conflicts}
            oeuvresCataloguePartial={oeuvresCataloguePartial}
            themePublicStats={themePublicStats}
            thM={thM}
            oeuvreThemeMap={oeuvreThemeMap}
            onOpenContactFromMap={(id) => {
              handleSetTab('contacts')
              sessionStorage.setItem('pem_open_contact', String(id))
            }}
            onJunctionSaved={onJunctionSaved}
            onOeuvrePatched={patchOeuvreInCatalogue}
            onOeuvreRemoved={removeOeuvresFromCatalogue}
            inventoryDrawerGuardRef={inventoryDrawerGuardRef}
            notesGuardRef={notesGuardRef}
            onInventoryPanelDirtyChange={setInventoryPanelDirty}
            inventoryFocusRequest={inventoryFocusRequest}
            onInventoryFocusRequestDone={onInventoryFocusRequestDone}
          />
        ) : null}
      </div>

      {/* ── Work Drawer (always mounted so ref/guards work for ?work= deep links) ── */}
      <WorkDrawer
        ref={workDrawerGuardRef}
        addresses={curationAddresses}
        o={inspected}
        tM={tM} sM={sM} cM={cM} pM={pM}
        statusLabelMap={statusLabelMap}
        selection={selection}
        setSelection={setSelection}
        onClose={() => setInspected(null)}
        onDrawerDirtyChange={setDrawerDirty}
        isAdmin={isAdmin}
        thM={thM}
        oeuvreThemeMap={oeuvreThemeMap}
        oeuvreGroupMap={oeuvreGroupMap}
        groupNameMap={groupNameMap}
        techniques={techniques}
        supports={supports}
        formats={formats}
        themes={themes}
        contacts={contacts}
        groups={groups}
        presentations={presentations}
        onJunctionSaved={onJunctionSaved}
        onWorkSaved={patchOeuvreInCatalogue}
        onOeuvreRemoved={removeOeuvresFromCatalogue}
      />

      {/* ── Compare Modal ────────────────────────────────────────── */}
      {showCompare && (
        <CompareModal
          ids={compareIdsSorted}
          oeuvres={oeuvres}
          tM={tM} sM={sM}
          contacts={contacts}
          addresses={curationAddresses}
          statusLabelMap={statusLabelMap}
          onClose={() => setShowCompare(false)}
        />
      )}

      <BottomStack>
        <BottomStackLayer layer="curationDock" visible={showDock}>
          <CurationDock
            selection={selection}
            setSelection={setSelection}
            oeuvres={oeuvres}
            techniques={techniques}
            supports={supports}
            formats={formats}
            contacts={contacts}
            themes={themes}
            groups={groups}
            tM={tM}
            sM={sM}
            statusLabelMap={statusLabelMap}
            onGoConstellation={() => {
              sessionStorage.setItem('pem_curation_trigger', 'true')
              handleSetTab('constellation')
            }}
            addresses={curationAddresses}
            onSaveGroup={handleSaveGroup}
            onCompare={() => setShowCompare(true)}
            isAdmin={isAdmin}
            oeuvreThemeMap={oeuvreThemeMap}
          />
        </BottomStackLayer>

        <BottomStackLayer layer="voiceNote" visible={voiceNoteSheetOpen}>
        <VoiceNoteSheet
          // The sheet stays mounted here: a new key per import starts it fresh on the file (its first screen is read at mount).
          key={voiceImportFile ? `import-${voiceImportFile.name}-${voiceImportFile.lastModified}` : 'record'}
          open={voiceNoteSheetOpen}
          importFile={voiceImportFile}
          onClose={() => { setVoiceNoteSheetOpen(false); setVoiceImportFile(null) }}
          oeuvreOptions={oeuvres.map((o) => ({ OeuvreID: o.OeuvreID, Titre: o.Titre }))}
          onSaved={() => setVoiceNotesTick((n) => n + 1)}
        />
        </BottomStackLayer>

        <BottomStackLayer layer="mobileActionBar" visible={showMobileActionBar}>
          <PhoneInputBar
            onVoice={() => { setVoiceImportFile(null); setVoiceNoteSheetOpen(true) }}
            onImportAudio={(f) => { setVoiceImportFile(f); setVoiceNoteSheetOpen(true) }}
            workHref={isAdmin ? '/atelier/session/new' : atelierTabHref('journal')}
          />
        </BottomStackLayer>
      </BottomStack>

    </div>
  </div>
    </OpenOnTopProvider>
    </StudioPlacesProvider>
  )
}

// ── Compare Modal ──────────────────────────────────────────────────

function CompareModal({ ids, oeuvres, tM, sM, contacts, addresses, statusLabelMap, onClose }: {
  ids:             number[]
  oeuvres:         Oeuvre[]
  tM:              Record<number, string>
  sM:              Record<number, string>
  contacts:        any[]
  addresses:       ContactAddress[]
  statusLabelMap:  Record<number, string>
  onClose:         () => void
}) {
  const { t, lang } = useI18n()
  useEscapeClose(true, onClose)
  const works = oeuvres.filter(o => ids.includes(o.OeuvreID))

  const [longById, setLongById] = useState<
    Record<number, { notes: string | null; Historique: string | null }>
  >({})

  useEffect(() => {
    let cancelled = false
    setLongById({})
    ;(async () => {
      const next: Record<number, { notes: string | null; Historique: string | null }> = {}
      // Notes = each work's note lines, one read for all the compared works (the old remarks field is retired).
      const [notesRes] = await Promise.all([
        listWorkNoteTexts(ids),
        ...ids.map(async (id) => {
          const r = await loadOeuvreLongText(id)
          if (!('error' in r)) next[id] = { notes: null, Historique: r.Historique }
        }),
      ])
      if ('error' in notesRes && !cancelled) toast.error(t('error'))
      const texts = 'error' in notesRes ? {} : notesRes.texts
      for (const id of ids) next[id] = { notes: texts[id] ?? null, Historique: next[id]?.Historique ?? null }
      if (!cancelled) setLongById(next)
    })()
    return () => {
      cancelled = true
    }
  }, [ids])

  const contactName = (cid: any) => {
    if (!cid) return '—'
    const c = contacts.find(x => String(x.ContactID) === String(cid))
    if (!c) return `#${cid}`
    return contactListLabel(c, { institution: 'prefer', fallback: `#${cid}` })
  }

  const resolveLocation = (cid: any) => {
    if (!cid) return t('defaultStudioLocation')
    const c = contacts.find(x => String(x.ContactID) === String(cid))
    if (!c) return `#${cid}`
    
    const relevantAddrs = addresses.filter(a => String(a.contact_id) === String(cid))
    const geo = [c.Ville, c.Pays].filter(Boolean).join(', ')
    
    // If only one address (or none), the location (City/Country) is enough
    if (relevantAddrs.length <= 1) {
      // A « Privé » card has no city for the team: its name alone (« chez <name> »), never a bare dash.
      return geo || c.NomInstitution || contactListLabel(c, { institution: 'prefer', fallback: '' }) || '—'
    }
    
    // Multiple addresses: show address label + city
    // For now, since we don't have an AddressID in Oeuvre, we look at LocalisationDetail
    // or fallback to the contact name if we can't distinguish.
    const name = contactListLabel(c, { institution: 'prefer', fallback: '' })
    return geo ? `${name} (${geo})` : name
  }

  // Define ALL fields to compare
  const fields = [
    { l: 'ID',             k: (o: any) => `#${o.OeuvreID}` },
    { l: t('title'),       k: (o: any) => o.Titre || '—' },
    { l: t('year'),        k: (o: any) => formatAnnee(o.Année, o.annee_precision, o.annee_circa, lang === 'en' ? 'en-GB' : 'fr-FR') || '—' },
    { l: t('technique'),   k: (o: any) => o.Technique != null ? tM[o.Technique] : '—' },
    { l: t('support'),     k: (o: any) => o.Support != null ? sM[o.Support] : '—' },
    { l: 'Format',         k: (o: any) => o.Format || '—' },
    { l: 'Dimensions',     k: (o: any) => {
        const raw = formatInventoryDims(o.Hauteur, o.Largeur, o.Support != null ? sM[o.Support] : null, o.Profondeur)
        return raw === '—' ? '—' : `${raw} cm`
      } },
    { l: t('depth'),       k: (o: any) => o.Profondeur ? `${o.Profondeur} cm` : '—' },
    { l: t('status'),      k: (o: any) => (o.statusId != null ? statusLabelMap[o.statusId] : null) ?? '—' },
    { l: t('contact'),     k: (o: any) => contactName(o.ContactID) },
    { l: t('location'),    k: (o: any) => resolveLocation(o.LocalisationID) },
    { l: t('price'),       k: (o: any) => o.Prix ? `€ ${Number(o.Prix).toLocaleString('fr-FR')}` : '—' },
    { l: t('discount'),    k: (o: any) => o.Discount ? `€ ${Number(o.Discount).toLocaleString('fr-FR')}` : '—' },
    { l: 'Prix Final',     k: (o: any) => o.PrixFinal ? `€ ${Number(o.PrixFinal).toLocaleString('fr-FR')}` : '—' },
    { l: t('exhibitable'), k: (o: any) => o.Exposable ? '✓' : '—' },
    { l: 'Encadrée',       k: (o: any) => o.Encadree ? '✓' : '—' },
    { l: 'Montée',         k: (o: any) => o.Montee ? '✓' : '—' },
    { l: t('catalogued'),  k: (o: any) => o.Catalogué ? '✓' : '—' },
    { l: t('confidentiality'), k: (o: any) => {
        const level = o.anonymity_level ?? 0
        return level === 0 ? t('anon_lvl_0') : level === 1 ? t('anon_lvl_1') : t('anon_lvl_2')
      }},
    { l: 'Commission',     k: (o: any) => o.IsCommission ? '✓' : '—' },
    {
      l: t('notes'),
      k: (o: any) => longById[o.OeuvreID]?.notes ?? '—',
    },
    {
      l: t('history'),
      k: (o: any) => longById[o.OeuvreID]?.Historique ?? (o as Oeuvre).Historique ?? '—',
    },
  ]

  return (
    <div style={{
      position: 'fixed', inset: 0, zIndex: 1000,
      background: 'rgba(10,10,12,0.98)',
      display: 'flex', flexDirection: 'column', padding: '40px 60px',
      backdropFilter: 'blur(12px)',
    }} onClick={onClose}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24 }}>
        <div className="t-eyebrow" style={{ color: '#fff' }}>{t('compare')} — {ids.length} {t('works')}</div>
        <button type="button" onClick={onClose} aria-label={t('close')} style={{ background: 'transparent', border: 'none', color: '#fff', fontSize: 24, cursor: 'pointer', minHeight: 44, minWidth: 44 }}>×</button>
      </div>

      <div style={{
        flex: 1, overflow: 'auto', background: 'var(--bg1)', border: '1px solid var(--bd)',
        scrollbarWidth: 'thin', scrollbarColor: 'var(--ac) transparent',
      }} onClick={e => e.stopPropagation()}>
        <table style={{ borderCollapse: 'collapse', width: 'max-content', minWidth: '100%' }}>
          <thead>
            <tr>
              <th style={{
                position: 'sticky', left: 0, top: 0, zIndex: 20, background: 'var(--bg2)',
                padding: '16px 24px', textAlign: 'left', borderBottom: '2px solid var(--bd)',
                borderRight: '2px solid var(--bd)', color: 'var(--tx3)', fontSize: 9, letterSpacing: 1.5,
              }}>
                CHARACTERISTIC
              </th>
              {works.map(o => (
                <th key={o.OeuvreID} style={{
                  position: 'sticky', top: 0, zIndex: 15,
                  padding: '12px 20px', textAlign: 'left', borderBottom: '2px solid var(--bd)',
                  background: 'var(--bg1)', minWidth: 200, maxWidth: 280,
                }}>
                  <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
                    <div style={{ width: 44, height: 44, background: '#000', overflow: 'hidden', flexShrink: 0, border: '1px solid var(--bd)', position: 'relative' }}>
                      {o.txtImageNameLink ? (
                        <WorkThumb file={o.txtImageNameLink} size={128} alt="" loupe />
                      ) : (
                        <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--tx3)', fontSize: 8 }}>—</div>
                      )}
                    </div>
                    <div style={{ minWidth: 0 }}>
                      <div className="t-mono-sm" style={{ color: 'var(--ac)', fontSize: 9 }}>#{o.OeuvreID}</div>
                      <div style={{ fontSize: 11, color: 'var(--tx)', fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {o.Titre || '—'}
                      </div>
                    </div>
                  </div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {fields.map((f, i) => (
              <tr key={i} style={{ background: i % 2 === 0 ? 'transparent' : 'rgba(255,255,255,0.01)' }}>
                <td style={{
                  position: 'sticky', left: 0, zIndex: 5, background: 'var(--bg2)',
                  padding: '10px 24px', borderBottom: '1px solid var(--bd)',
                  borderRight: '2px solid var(--bd)', color: 'var(--tx3)', fontSize: 8,
                  textTransform: 'uppercase', letterSpacing: 1.2,
                }}>
                  {f.l}
                </td>
                {works.map(o => (
                  <td key={o.OeuvreID} style={{
                    padding: '10px 20px', borderBottom: '1px solid var(--bd)',
                    color: 'var(--tx2)', fontSize: 10, verticalAlign: 'top',
                    whiteSpace: (f.l === t('notes') || f.l === t('history')) ? 'pre-wrap' : 'nowrap',
                    maxWidth: 280,
                  }}>
                    {f.k(o)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
