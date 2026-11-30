import { createClient } from '@/lib/supabase/server'
import { headers } from 'next/headers'
import { fetchAtelierOverviewBootstrap } from '@/app/atelier/atelier-data-actions'
import { getUnreadReminderCountCached, listUnreadSuiviReminders } from '@/app/atelier/reminders-actions'
import { emptyAtelierJunctionDerived } from '@/lib/atelier/atelier-junction-bootstrap'
import { tabNeedsCatalogueChunkOnColdStart } from '@/lib/atelier/atelier-catalogue-tabs'
import { routeTabFromPathname } from '@/lib/atelier/route-tab-from-pathname'
import type { SegmentedAtelierTab } from '@/lib/atelier/tab-routes'
import type { Oeuvre, SuiviReminderListRow } from '@/lib/types/database'
import type { AtelierOverviewBootstrap, TeamPortalClientProps } from '@/components/atelier/team-portal-types'
import {
  ATELIER_CONTACTS_EMPTY,
  ATELIER_FORMATS_EMPTY,
  ATELIER_GROUPS_EMPTY,
  ATELIER_PRESENTATIONS_EMPTY,
  ATELIER_SUPPORTS_EMPTY,
  ATELIER_TECHNIQUES_EMPTY,
  ATELIER_THEMES_EMPTY,
} from '@/components/atelier/team-portal-types'

/** First œuvres chunk (keyset continuation via `fetchOeuvresKeysetPage`). */
const ATELIER_OEUVRE_PAGE = 50

const overviewDefault: AtelierOverviewBootstrap = {
  expenseTotalTtc: 0,
  salesIncomeTtc: 0,
  upcomingPulse: [],
  overviewCalendarEvents: [],
  overviewEventSpans: [],
  burningConcepts: [],
  backlog: { pendingApprovals: 0, openFieldTasks: 0, openLedger: 0, sessionsToApply: 0 },
}

export type AtelierShellLoaderProps = TeamPortalClientProps & {
  routeTab?: SegmentedAtelierTab
  /** When true, layout owns the shell; tab comes from URL; client keeps catalogue across hops. */
  shellPersistsAcrossTabs?: boolean
}

/** Shared RSC loader for `/atelier` and segmented tab routes. */
export async function loadAtelierShellProps(
  opts?: { routeTab?: SegmentedAtelierTab; shellPersistsAcrossTabs?: boolean },
): Promise<AtelierShellLoaderProps> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  const overviewYear = new Date().getFullYear()

  const reminderPromise: Promise<readonly [number, SuiviReminderListRow[]]> =
    user?.id != null
      ? Promise.all([getUnreadReminderCountCached(user.id), listUnreadSuiviReminders(100)])
      : Promise.resolve([0, []] as const)

  const queryLabels = ['Oeuvres.count', 'Oeuvres'] as const

  const pathname = (await headers()).get('x-atelier-pathname') ?? ''
  const coldTab = opts?.routeTab ?? routeTabFromPathname(pathname)
  const loadCatalogueChunk =
    coldTab == null || tabNeedsCatalogueChunkOnColdStart(coldTab)

  const catalogPromise = loadCatalogueChunk
    ? Promise.all([
        supabase.from('Oeuvres').select('OeuvreID', { count: 'exact', head: true }).is('deleted_at', null),
        supabase
          .from('Oeuvres')
          .select('OeuvreID, Titre, Technique, Support, "Année", annee_precision, annee_circa, Format, Hauteur, Largeur, Profondeur, Exposable, broadcast_ready, broadcast_caption_seed, Prix, PrixFinal, Discount, statusId, "Catalogué", txtImageNameLink, ContactID, LocalisationID, LocalisationDetail, place_id, home_place_id, is_public, Encadree, Montee, IsCommission, PresentationID, ReturnDate, DateLivraison, AcheteurID, NeedsPhotograph, anonymity_level, admin_override_anonymity, production_started_on, production_completed_on, production_origin, production_started_precision, production_completed_precision, production_started_circa, production_completed_circa, fate, fate_on, fate_precision, fate_circa, tva_rate, is_paid, edited_at, edition_kind, edition_size, edition_ea, edition_hc, edition_pp, edition_bat')
          .is('deleted_at', null)
          .order('OeuvreID', { ascending: false })
          .limit(ATELIER_OEUVRE_PAGE),
      ])
    : Promise.all([
        supabase.from('Oeuvres').select('OeuvreID', { count: 'exact', head: true }).is('deleted_at', null),
        Promise.resolve({ data: [] as unknown[], error: null }),
      ])

  const [[initialReminderUnread, initialReminders], { data: isAdminOnLoad }, [oeCountRes, oeuvresRes]] =
    await Promise.all([reminderPromise, supabase.rpc('is_admin'), catalogPromise])

  const [initialOverviewBootstrap, pendingHead] = await Promise.all([
    user?.id != null
      ? fetchAtelierOverviewBootstrap(overviewYear, initialReminders, supabase)
      : Promise.resolve(overviewDefault),
    isAdminOnLoad
      ? supabase.from('pending_changes').select('id', { count: 'exact', head: true }).eq('status', 'pending')
      : Promise.resolve(null),
  ])
  const initialPendingReviewCount = pendingHead?.count ?? 0

  if (oeCountRes.error) console.error('[atelier loader] Oeuvres count:', oeCountRes.error.message)
  const oeuvreTotalCount = oeCountRes.count ?? 0

  const results = [oeuvresRes]
  results.forEach((r, i) => {
    if (r?.error) console.error(`[atelier loader] ${queryLabels[i + 1]}:`, r.error.message)
  })

  const oeuvres: Oeuvre[] = Array.isArray(results[0]?.data)
    ? results[0]!.data.flatMap((row) => (typeof row === 'object' && row != null ? [row as Oeuvre] : []))
    : []
  const oeuvresPaging =
    oeuvreTotalCount > 0
      ? {
          totalCount: oeuvreTotalCount,
          nextCursor: oeuvres.length > 0 && oeuvres.length < oeuvreTotalCount
            ? oeuvres[oeuvres.length - 1]!.OeuvreID
            : null,
          pageSize: loadCatalogueChunk ? ATELIER_OEUVRE_PAGE : 500,
          catalogueDeferred: !loadCatalogueChunk,
        }
      : undefined

  const junctionBootstrap = emptyAtelierJunctionDerived()

  return {
    routeTab: opts?.routeTab,
    shellPersistsAcrossTabs: opts?.shellPersistsAcrossTabs,
    initialPendingReviewCount,
    initialReminderUnread,
    initialReminders,
    initialOverviewBootstrap,
    atelierShellNonce: 0,
    initialIsAdmin: !!isAdminOnLoad,
    oeuvresPaging,
    oeuvres: oeuvres ?? [],
    techniques: ATELIER_TECHNIQUES_EMPTY,
    supports: ATELIER_SUPPORTS_EMPTY,
    formats: ATELIER_FORMATS_EMPTY,
    themes: ATELIER_THEMES_EMPTY,
    contacts: ATELIER_CONTACTS_EMPTY,
    initialGroups: ATELIER_GROUPS_EMPTY,
    presentations: ATELIER_PRESENTATIONS_EMPTY,
    themePublicStats: junctionBootstrap.themePublicStats,
    themePrivateWorks: junctionBootstrap.themePrivateWorks,
    themeWorkCount: junctionBootstrap.themeWorkCount,
    groupWorkCount: junctionBootstrap.groupWorkCount,
    groupPrivateWorks: junctionBootstrap.groupPrivateWorks,
    oeuvreThemeIdsByOeuvre: junctionBootstrap.oeuvreThemeIdsByOeuvre,
    oeuvreGroupIdsByOeuvre: junctionBootstrap.oeuvreGroupIdsByOeuvre,
    themeToGroups: junctionBootstrap.themeToGroups,
    groupToThemes: junctionBootstrap.groupToThemes,
  }
}
