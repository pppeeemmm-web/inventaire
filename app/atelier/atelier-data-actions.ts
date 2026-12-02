'use server'

import type { SupabaseClient } from '@supabase/supabase-js'
import { createClient } from '@/lib/supabase/server'
import { nonBusinessOnlyContactIds } from '@/lib/contacts/non-business-read'
import type { Database } from '@/lib/types/supabase.generated'
import { ADDRESS_LINE_COLS, type ContactAddress } from '@/components/atelier/contact-editor-types'
import { EVENT_KINDS } from '@/lib/events/event-model'
import type { AtelierOverviewBootstrap, TeamPortalClientProps } from '@/components/atelier/team-portal-types'
import {
  computePipelinePulseItems,
  type PulseEtape,
  type PulseProcess,
} from '@/lib/pipeline-deadlines'
import { buildPipelineCalendarEvents } from '@/lib/pipeline-calendar'
import { fetchSalesIncome } from '@/lib/sales/income'
import { STUDIO_PLACE_COLS, STUDIO_PLACE_KINDS, type StudioPlace } from '@/lib/places/work-where'
import type {
  ConceptBurningRow,
  SuiviEtapePulseRow,
  SuiviProcessPulseRow,
  SuiviReminderListRow,
} from '@/lib/types/database'
import {
  deriveAtelierJunctionState,
  fetchOeuvrePublicFlagsForIds,
  fetchOeuvreThemeLinksForOeuvreIds,
  fetchWorkingGroupWorkLinksForOeuvreIds,
  type AtelierJunctionDerived,
} from '@/lib/atelier/atelier-junction-bootstrap'

function buildPulseProcesses(
  procs: SuiviProcessPulseRow[],
  etapes: SuiviEtapePulseRow[],
): PulseProcess[] {
  const etapeMap: Record<string, PulseEtape[]> = {}
  for (const e of etapes) {
    if (!etapeMap[e.process_id]) etapeMap[e.process_id] = []
    etapeMap[e.process_id].push({
      id: e.id,
      nom: e.nom,
      statut: e.statut,
      date_echeance: e.date_echeance,
      overdue_override: e.overdue_override ?? false,
    })
  }
  return procs.map((p) => ({
    id: p.id,
    nom: p.nom,
    type: p.type,
    statut: p.statut,
    date_fin: p.date_fin,
    deadline_time: p.deadline_time,
    etapes: etapeMap[p.id] ?? [],
  }))
}

/** Expense + pipeline pulse + calendar events + burning concepts for Atelier overview (RSC bootstrap). */
export async function fetchAtelierOverviewBootstrap(
  fiscalYear: number,
  reminders: SuiviReminderListRow[],
  /** Reuse an RSC-scoped client to skip a second `createServerClient` in the same request. */
  client?: SupabaseClient<Database>,
): Promise<AtelierOverviewBootstrap> {
  const supabase = client ?? (await createClient())

  const [expRes, salesIncome, proRes, etRes, conceptRes, approvalsRes, fieldTasksRes, ledgerRes, sessionsRes] = await Promise.all([
    supabase.from('expense').select('montant_ttc').eq('fiscal_year', fiscalYear),
    fetchSalesIncome(supabase, fiscalYear),
    supabase
      .from('suivi_process')
      .select('id, nom, type, date_debut, date_fin, deadline_time, statut')
      .not('statut', 'in', '("perdu","annule","termine")'),
    supabase
      .from('suivi_etape')
      .select('id, process_id, nom, statut, date_echeance, overdue_override, position')
      .order('position'),
    supabase
      // Pem 2026-11-18: the tile showed only ideas marked Mûre (0 of 22), so it looked empty. Now the latest
      // live ideas, ripe ones first (sorted below).
      .from('concept')
      .select('id, titre, weight, maturity')
      .not('statut', 'eq', 'abandonne')
      .not('statut', 'eq', 'devenu_oeuvre')
      .order('created_at', { ascending: false })
      .limit(8),
    // ── "Needs you" open-item counts (head-only: no rows transferred) ──
    supabase
      .from('pending_changes')
      .select('id', { count: 'exact', head: true })
      .eq('status', 'pending'),
    supabase
      .from('studio_task')
      .select('id', { count: 'exact', head: true })
      .neq('kind', 'rappel') // « À faire » reminders live here too (kind 'rappel'): not counted as open tasks
      .in('status', ['active', 'requested', 'in-progress']),
    // Kaizen: entries waiting for the owner's sorting + open Opérations & Stratégie items
    // (Création ideas are not tasks, so they never count here).
    supabase
      .from('kaizen_item')
      .select('id', { count: 'exact', head: true })
      .is('done_at', null)
      .or('section.is.null,section.in.(website,business,app)'),
    supabase
      .from('work_session')
      .select('id', { count: 'exact', head: true })
      .eq('status', 'pending_review'),
  ])

  if (expRes.error) console.error('[atelier overview] expense:', expRes.error.message)
  if (salesIncome.error) console.error('[atelier overview] sales income:', salesIncome.error)
  if (proRes.error) console.error('[atelier overview] suivi_process:', proRes.error.message)
  if (etRes.error) console.error('[atelier overview] suivi_etape:', etRes.error.message)
  if (conceptRes.error) console.error('[atelier overview] concept:', conceptRes.error.message)
  if (approvalsRes.error) console.error('[atelier overview] pending_changes:', approvalsRes.error.message)
  if (fieldTasksRes.error) console.error('[atelier overview] studio_task:', fieldTasksRes.error.message)
  if (ledgerRes.error) console.error('[atelier overview] kaizen_item:', ledgerRes.error.message)
  if (sessionsRes.error) console.error('[atelier overview] work_session:', sessionsRes.error.message)

  const expenseRows = (expRes.data ?? []) as { montant_ttc: number | null }[]
  const expenseTotalTtc = expenseRows.reduce((s, e) => s + (e.montant_ttc ?? 0), 0)

  const procs = (proRes.data ?? []) as SuiviProcessPulseRow[]
  const etapes = (etRes.data ?? []) as SuiviEtapePulseRow[]
  const processes = buildPulseProcesses(procs, etapes)
  // Events that last more than a day: the Overview calendar marks every day they cover (Pem 2026-11-23).
  const eventTypes = new Set<string>(EVENT_KINDS)
  const overviewEventSpans = procs
    .filter((p) => eventTypes.has(p.type) && p.date_debut && p.date_fin && p.date_debut < p.date_fin)
    .map((p) => ({ processId: p.id, label: p.nom, type: p.type, start: p.date_debut as string, end: p.date_fin as string }))

  const reminderInputs = reminders.map((r) => ({
    id: r.id,
    message: r.message,
    remind_at: r.remind_at,
    process_id: r.process_id,
    lu: r.lu,
  }))

  return {
    expenseTotalTtc,
    salesIncomeTtc: salesIncome.total,
    upcomingPulse: computePipelinePulseItems(processes).slice(0, 8),
    overviewCalendarEvents: buildPipelineCalendarEvents(processes, reminderInputs),
    overviewEventSpans,
    burningConcepts: [...((conceptRes.data ?? []) as Array<ConceptBurningRow & { maturity?: string }>)].sort(
      (a, b) => Number(b.maturity === 'mure') - Number(a.maturity === 'mure'),
    ),
    // A failed count must not blank the console — fall back to 0 and log.
    backlog: {
      pendingApprovals: approvalsRes.count ?? 0,
      openFieldTasks: fieldTasksRes.count ?? 0,
      openLedger: ledgerRes.count ?? 0,
      sessionsToApply: sessionsRes.count ?? 0,
    },
  }
}

/**
 * Theme + working-group junction rows for the given œuvre IDs (post–first-paint;
 * RSC no longer scans full `oeuvre_theme` / `working_group_work` tables).
 */
export async function fetchAtelierJunctionHydrationForOeuvreIds(
  oeuvreIds: number[],
): Promise<{ ok: true; data: AtelierJunctionDerived } | { ok: false; error: string }> {
  const uniq = [...new Set(oeuvreIds)].filter((id) => Number.isFinite(id) && id > 0)
  if (uniq.length === 0) {
    return { ok: true, data: deriveAtelierJunctionState([], [], []) }
  }
  try {
    const supabase = await createClient()
    const {
      data: { user },
    } = await supabase.auth.getUser()
    if (!user) return { ok: false, error: 'unauthenticated' }

    const [flags, themeRows, groupRows] = await Promise.all([
      fetchOeuvrePublicFlagsForIds(supabase, uniq),
      fetchOeuvreThemeLinksForOeuvreIds(supabase, uniq),
      fetchWorkingGroupWorkLinksForOeuvreIds(supabase, uniq),
    ])
    const works = uniq.map((id) => ({
      OeuvreID: id,
      is_public: flags.get(id) ?? false,
    }))
    return { ok: true, data: deriveAtelierJunctionState(works, themeRows, groupRows) }
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) }
  }
}

export type AtelierContactBootstrapRow = TeamPortalClientProps['contacts'][number]

export type AtelierShellPostPaintPayload = {
  contacts: AtelierContactBootstrapRow[]
  addresses: ContactAddress[]
  techniques: TeamPortalClientProps['techniques']
  supports: TeamPortalClientProps['supports']
  formats: TeamPortalClientProps['formats']
  themes: TeamPortalClientProps['themes']
  statuses: { id: number; label: string }[]
  groups: { id: string; name: string; created_at: string }[]
  presentations: TeamPortalClientProps['presentations']
  studioPlaces: StudioPlace[]
}

/**
 * Deferred Atelier lookups (post–first-paint): contacts, addresses, and catalogue reference tables
 * in one server round-trip (`Promise.all` on a single Supabase client).
 */
export async function fetchAtelierShellPostPaint(
  client?: SupabaseClient<Database>,
  /** `withAddresses: false` (phone work card, F6): skip the address list — the slow read (spike 02/12, ~1.5 s). */
  opts?: { withAddresses?: boolean },
): Promise<AtelierShellPostPaintPayload> {
  const supabase = client ?? (await createClient())
  const withAddresses = opts?.withAddresses !== false
  const queryLabels = [
    'Contact',
    'contact_place_lines',
    'Technique',
    'Support',
    'Format',
    'theme',
    'OeuvreStatus',
    'working_group',
    'tblPresentation',
    'place (studio tree)',
  ] as const
  // « Auteur »-only cards are flagged so business pickers can leave them out (lib/contacts/non-business-spheres.ts).
  const nonBusinessP = nonBusinessOnlyContactIds(supabase).catch(() => new Set<number>())
  const [
    contactRes,
    addrRes,
    techRes,
    supRes,
    fmtRes,
    themeRes,
    statusRes,
    grpRes,
    presRes,
    studioRes,
  ] = await Promise.all([
    // is_private: pickers hide « Privé » contacts from the team (pickableContacts); names still resolve from the full list.
    supabase.from('Contact').select('ContactID, NomInstitution, Nom, "Prénom", Role, Ville, Pays, is_private, is_team_member, archived_at').order('ContactID'),
    withAddresses
      ? supabase
          .from('contact_place_lines')
          .select(ADDRESS_LINE_COLS)
          .order('position')
      : Promise.resolve({ data: [] as ContactAddress[], error: null }),
    supabase.from('Technique').select('TechniqueID, Technique').order('TechniqueID'),
    supabase.from('Support').select('SupportID, Support').order('SupportID'),
    supabase.from('Format').select('FormatID, Format').order('FormatID'),
    supabase.from('theme').select('id, name').order('id'),
    supabase.from('OeuvreStatus').select('id, label').order('id'),
    supabase.from('working_group').select('id, name, created_at').order('created_at', { ascending: false }).limit(100),
    supabase.from('tblPresentation').select('PresentationID, Nom').order('PresentationID'),
    // The studio tree (studio › zone › furniture › box): « where is it » for a work stored in a box (lib/places/work-where.ts).
    supabase.from('place').select(STUDIO_PLACE_COLS).in('kind', [...STUDIO_PLACE_KINDS]).order('id'),
  ])
  const nonBusiness = await nonBusinessP
  ;[contactRes, addrRes, techRes, supRes, fmtRes, themeRes, statusRes, grpRes, presRes, studioRes].forEach((r, i) => {
    if (r?.error) console.error(`[atelier shell post-paint] ${queryLabels[i]}:`, r.error.message)
  })
  return {
    contacts: ((contactRes.data ?? []) as AtelierContactBootstrapRow[]).map((c) => (nonBusiness.has(c.ContactID) ? { ...c, non_business: true } : c)),
    addresses: (addrRes.data ?? []) as ContactAddress[],
    techniques: (techRes.data ?? []) as TeamPortalClientProps['techniques'],
    supports: (supRes.data ?? []) as TeamPortalClientProps['supports'],
    formats: (fmtRes.data ?? []) as TeamPortalClientProps['formats'],
    themes: (themeRes.data ?? []) as TeamPortalClientProps['themes'],
    statuses: (statusRes.data ?? []) as { id: number; label: string }[],
    groups: (grpRes.data ?? []) as { id: string; name: string; created_at: string }[],
    presentations: (presRes.data ?? []) as TeamPortalClientProps['presentations'],
    studioPlaces: (studioRes.data ?? []) as StudioPlace[],
  }
}

/** Themes + work groups only (same reads as the post-paint shell), for the cross-screen refresh after a change. */
export async function fetchThemesAndGroups(): Promise<
  | {
      ok: true
      themes: TeamPortalClientProps['themes']
      groups: { id: string; name: string; created_at: string }[]
    }
  | { ok: false; error: string }
> {
  const supabase = await createClient()
  const { data: isTeam } = await supabase.rpc('is_team')
  if (!isTeam) return { ok: false, error: 'forbidden' }
  const [themeRes, grpRes] = await Promise.all([
    supabase.from('theme').select('id, name').order('id'),
    supabase.from('working_group').select('id, name, created_at').order('created_at', { ascending: false }).limit(100),
  ])
  const err = themeRes.error ?? grpRes.error
  if (err) return { ok: false, error: err.message }
  return {
    ok: true,
    themes: (themeRes.data ?? []) as TeamPortalClientProps['themes'],
    groups: (grpRes.data ?? []) as { id: string; name: string; created_at: string }[],
  }
}

/** @deprecated Prefer `fetchAtelierShellPostPaint` when loading both slices. */
export async function fetchAtelierContacts(
  client?: SupabaseClient<Database>,
): Promise<AtelierContactBootstrapRow[]> {
  return (await fetchAtelierShellPostPaint(client)).contacts
}

/** @deprecated Prefer `fetchAtelierShellPostPaint` when loading both slices. */
export async function fetchAtelierContactAddresses(
  client?: SupabaseClient<Database>,
): Promise<ContactAddress[]> {
  return (await fetchAtelierShellPostPaint(client)).addresses
}
