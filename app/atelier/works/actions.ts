'use server'

// Server Actions for work creation and editing.
// Called from WorkForm (client component) via useTransition.

import { revalidatePath } from 'next/cache'
import { calendarDayInParisFromIso } from '@/lib/session-calendar-day'
import { createClient, createServiceClient } from '@/lib/supabase/server'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/lib/types/supabase.generated'
import { PEM_CONTACT_ID, seqFromFilename, STATUS_ID_ARCHIVE_ARTISTE, STATUS_IDS_PUBLIC } from '@/lib/data'
import {
  makeImageStorageFilename,
  normalizeImageToAvifPair,
  validateWorkImageBuffer,
} from '@/lib/image-upload'
import { insertPendingChange } from '@/lib/pending-changes-insert'
import { pendingInsertToSaveError, WORK_BASE_EDITED_AT_FIELD, WORK_CHANGED_ERROR, WORK_CONTACT_GONE_ERROR, WORK_IN_BIN_ERROR, isContactGoneDbError, workFieldsChangedError } from '@/lib/work-save-error'
import {
  CARD_SHOWN_FORM_FIELD,
  formDataForPendingEdit,
  parseCardShownForm,
  parsePendingLoadedBase,
  pendingPayloadFromFormData,
  planPendingEdit,
  PENDING_LOADED_BASE_FIELD,
  type PendingChangeKind,
} from '@/lib/work-pending-keys'
import { loadWorkPlanState, PLAN_READ_FIELD, PLAN_READ_LISTS_FIELD, planReadGuard, planReadGuardJson, planReadLists, planReadListsJson } from '@/lib/work-plan-state'
import { historiqueToStore } from '@/lib/historique-merge'
import { provenanceTimestamp, provenanceUserId } from '@/lib/oeuvre-provenance'
import { allocateOeuvreId, creationOrigin, insertOeuvreRow } from '@/lib/work-create-core'
import type { WorkImage, Oeuvre } from '@/lib/types/database'
import crypto from 'crypto'
import { logError } from '@/lib/error-reporter/server'
import { extractPalette, type PaletteSwatch } from '@/lib/image-palette'
import { r2GetObjectBuffer } from '@/lib/r2-s3-object-get'
import { logSystemEvent } from '@/lib/utils/logging'
import { r2S3Hostname } from '@/lib/r2-s3-host'
import { markStorageObject, recordStorageObject } from '@/lib/storage-object-ledger'
import { formatAnnee, parseDated } from '@/lib/dated'

/** Returns null if caller is admin, else error string. Use for hard-destructive ops. */
async function requireAdmin(supabase: SupabaseClient): Promise<string | null> {
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return 'Non authentifié'
  const { data: isAdmin } = await supabase.rpc('is_admin')
  return isAdmin ? null : 'Action réservée à l’administrateur'
}

const GRAPH_JUNCTION_MIGRATION_HINT =
  'Exécuter supabase/sql/graph_foundation/05c_graph_sync_safe_insert.sql dans l’éditeur SQL Supabase (ou `pwsh scripts/apply-graph-05c.ps1` avec SUPABASE_DB_URL).'

function junctionRpcErrorMessage(err: { message?: string; code?: string }): string {
  const msg = err.message ?? ''
  if (
    err.code === '42883' ||
    /replace_oeuvre_(themes|work_groups)/i.test(msg) && /does not exist|Could not find/i.test(msg)
  ) {
    return GRAPH_JUNCTION_MIGRATION_HINT
  }
  if (/ON CONFLICT/i.test(msg)) {
    return `${msg} — ${GRAPH_JUNCTION_MIGRATION_HINT}`
  }
  return msg
}

async function replaceOeuvreThemes(
  svc: SupabaseClient,
  oeuvreId: number,
  themeIds: number[],
): Promise<{ ok: true } | { error: string }> {
  const { error } = await svc.rpc('replace_oeuvre_themes', {
    p_oeuvre_id: oeuvreId,
    p_theme_ids: themeIds,
  })
  if (error) {
    await logError('replace_oeuvre_themes failed', error, { source: 'works.replaceOeuvreThemes', metadata: { oeuvreId } })
    return { error: junctionRpcErrorMessage(error) }
  }
  return { ok: true }
}

async function replaceOeuvreWorkGroups(
  svc: SupabaseClient,
  oeuvreId: number,
  groupIds: string[],
): Promise<{ ok: true } | { error: string }> {
  const { error } = await svc.rpc('replace_oeuvre_work_groups', {
    p_oeuvre_id: oeuvreId,
    p_group_ids: groupIds,
  })
  if (error) {
    await logError('replace_oeuvre_work_groups failed', error, { source: 'works.replaceOeuvreWorkGroups', metadata: { oeuvreId } })
    return { error: junctionRpcErrorMessage(error) }
  }
  return { ok: true }
}

/**
 * A planned save's theme / group list as a change (TODO §1, the lists are written apart from the work row):
 * remove what the plan read and the form dropped, add what the form has and the plan did not read. Row by row,
 * so the graph-edge triggers of each junction table run (as the batch edit does); every step can be repeated.
 */
async function applyJunctionDiff(
  svc: SupabaseClient,
  table: 'oeuvre_theme' | 'working_group_work',
  col: 'theme_id' | 'group_id',
  oid: number,
  read: Array<number | string>,
  next: Array<number | string>,
): Promise<{ ok: true } | { error: string }> {
  const key = (v: number | string) => String(v)
  const was = new Set(read.map(key))
  const now = new Set(next.map(key))
  const drop = [...was].filter((v) => !now.has(v))
  const add = [...now].filter((v) => !was.has(v))
  const val = (v: string) => (col === 'theme_id' ? Number(v) : v)
  if (drop.length) {
    const { error } = await svc.from(table).delete().eq('oeuvre_id', oid).in(col, drop.map(val))
    if (error) {
      await logError(`${table} diff (remove) failed`, error, { source: 'works.applyJunctionDiff', metadata: { oid } })
      return { error: junctionRpcErrorMessage(error) }
    }
  }
  if (add.length) {
    const rows = add.map((v) => ({ oeuvre_id: oid, [col]: val(v) }))
    const { error } = await svc.from(table).upsert(rows as never, { onConflict: `oeuvre_id,${col}`, ignoreDuplicates: true })
    if (error) {
      await logError(`${table} diff (add) failed`, error, { source: 'works.applyJunctionDiff', metadata: { oid } })
      return { error: junctionRpcErrorMessage(error) }
    }
  }
  return { ok: true }
}

// Cataloguer / Photographier tasks follow the stage in the database (work_state_rules.sql,
// docs/reference/work-rules.md rules 6–7): no screen syncs them any more.

/** `saved`: the row as stored after the DB triggers ran — lets the list patch one row, no reload. */
/** `unchanged`: a card save with nothing left to write (no row touched). `kept`: card fields (form keys) changed
 *  elsewhere since the card opened and left as stored — the card reloads them. */
export type SaveResult   = { error: string; editedAt?: string } | { ok: true; newId?: number; noteFailed?: boolean; pending?: boolean; saved?: Partial<Oeuvre>; editedAt?: string; unchanged?: boolean; kept?: string[]; storedThemes?: number[]; storedGroups?: string[] }
export type DeleteResult =
  | { error: string; deletedIds?: number[] }
  | { ok: true; deletedIds?: number[] }
export type ImageResult  = { error: string } | { ok: true; image: WorkImage } | { ok: true; pending: true }
export type ImageReplaceResult =
  | { error: string }
  | { ok: true; image: WorkImage & { palette: PaletteSwatch[] | null }; isCover: boolean; cacheKey: string }

/** Minimal snapshot for undo after save (status + pipeline booleans + junctions). */
export type WorkRevertSnapshot = {
  statusId: number | null
  catalogued: boolean
  needsPhotograph: boolean
  themeIds: number[]
  groupIds: string[]
}

/** Remove every tblImage row for these works and best-effort R2 objects (original + AVIF thumb). */
async function deleteAllImagesForOeuvres(
  supabase: SupabaseClient,
  oeuvreIds: number[],
): Promise<DeleteResult> {
  if (oeuvreIds.length === 0) return { ok: true }
  const { data: rows, error: selErr } = await supabase
    .from('tblImage')
    .select('txtImageNameLink')
    .in('OeuvreID', oeuvreIds)
  if (selErr) return { error: selErr.message }
  const { error: delErr } = await supabase.from('tblImage').delete().in('OeuvreID', oeuvreIds)
  if (delErr) return { error: delErr.message }
  for (const r of rows ?? []) {
    const filename = r.txtImageNameLink as string | null
    if (!filename) continue
    const thumbName = `thumbs/${filename.replace(/\.[^.]+$/, '')}.avif`
    try {
      await r2SoftDelete(filename)
    } catch (e) {
      console.warn('[works/actions] r2SoftDelete original', filename, e)
    }
    try {
      await r2SoftDelete(thumbName)
    } catch (e) {
      console.warn('[works/actions] r2SoftDelete thumb', thumbName, e)
    }
  }
  return { ok: true }
}

/** Permanent delete (R2 + DB). Admin only. Use after trash TTL or explicit purge. */
export async function purgeWorkPermanently(oid: number): Promise<DeleteResult> {
  const supabase = await createClient()
  const adminErr = await requireAdmin(supabase)
  if (adminErr) return { error: adminErr }
  const svc = createServiceClient()
  // Rows whose foreign key blocks the `Oeuvres` delete (RESTRICT / NO ACTION): check them all FIRST, so
  // a refused purge erases nothing (no stripped work with its themes, links and photos gone). Service
  // client after the admin gate, so RLS cannot undercount. Token read by `purgeBlockedMessage`.
  const holders = await Promise.all(
    (['work_order_work', 'shipment_work', 'journal_entry_link', 'insurance_claim'] as const).map(async (table) => {
      const { count, error } = await svc.from(table).select('oeuvre_id', { count: 'exact', head: true }).eq('oeuvre_id', oid)
      return { table, count: count ?? 0, error }
    }),
  )
  const holdErr = holders.find((h) => h.error)
  if (holdErr?.error) return { error: holdErr.error.message }
  const held = holders.filter((h) => h.count > 0)
  if (held.length) return { error: `purge_blocked:${held.map((h) => `${h.table}=${h.count}`).join(',')}` }
  const { error: relErr } = await supabase.from('tblrelations').delete().or(`source_id.eq.${oid},target_id.eq.${oid}`)
  if (relErr) return { error: relErr.message }
  const { error: themeErr } = await svc.from('oeuvre_theme').delete().eq('oeuvre_id', oid)
  if (themeErr) return { error: themeErr.message }
  const imgDel = await deleteAllImagesForOeuvres(supabase, [oid])
  if ('error' in imgDel) return imgDel
  const { error } = await supabase.from('Oeuvres').delete().eq('OeuvreID', oid)
  if (error) return { error: error.message }
  revalidatePath('/atelier')
  return { ok: true }
}

/** Soft-delete: set `deleted_at` (requires column — see `supabase/sql/oeuvres_deleted_at.sql`). */
export async function deleteWork(oid: number): Promise<DeleteResult> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'Non authentifié' }
  const ts = new Date().toISOString()
  const { data, error } = await supabase
    .from('Oeuvres')
    .update({ deleted_at: ts })
    .eq('OeuvreID', oid)
    .is('deleted_at', null)
    .select('OeuvreID')
  if (error) return { error: error.message }
  if (!data?.length) {
    return { error: 'work_delete_no_rows' }
  }
  revalidatePath('/atelier')
  revalidatePath('/hub')
  revalidatePath('/works')
  return { ok: true, deletedIds: [oid] }
}

export async function deleteSelectedWorks(ids: number[]): Promise<DeleteResult> {
  if (ids.length === 0) return { ok: true, deletedIds: [] }
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'Non authentifié' }
  const ts = new Date().toISOString()
  const { data, error } = await supabase
    .from('Oeuvres')
    .update({ deleted_at: ts })
    .in('OeuvreID', ids)
    .is('deleted_at', null)
    .select('OeuvreID')
  if (error) return { error: error.message }
  const deletedIds = (data ?? []).map((r) => r.OeuvreID as number)
  if (deletedIds.length === 0) {
    return { error: 'work_delete_no_rows' }
  }
  if (deletedIds.length < ids.length) {
    return { error: 'work_delete_partial', deletedIds }
  }
  revalidatePath('/atelier')
  revalidatePath('/hub')
  revalidatePath('/works')
  return { ok: true, deletedIds }
}

export async function restoreSoftDeletedWorks(ids: number[]): Promise<DeleteResult> {
  if (ids.length === 0) return { ok: true }
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'Non authentifié' }
  const { error } = await supabase
    .from('Oeuvres')
    .update({ deleted_at: null })
    .in('OeuvreID', ids)
  if (error) return { error: error.message }
  revalidatePath('/atelier')
  revalidatePath('/hub')
  revalidatePath('/works')
  return { ok: true }
}

// ── Save (create or update) ───────────────────────────────────────────────

export async function saveWork(formData: FormData): Promise<SaveResult> {
  const supabase = await createClient()
  const svc = createServiceClient()

  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'Non authentifié' }

  // ── Parse scalar fields ──────────────────────────────────────────────
  const oeuvreIdRaw  = (formData.get('oeuvre_id') as string | null)?.trim()
  const isNew        = !oeuvreIdRaw

  // ── Editor approval gate (Phase B) ───────────────────────────────────
  // Non-admin: new works + edits → pending_changes; admin applies on Audit.
  // `__skip_review` + optional `__pending_author_id` are set when the admin replays a queue row.
  // They are honoured only for an admin: a team member's form carrying them still goes to review
  // (stress test S1, 2026-11-18), and every write below — service client included — is admin-only.
  const { data: isAdmin } = await supabase.rpc('is_admin')
  const pendingAuthorId = isAdmin
    ? (formData.get('__pending_author_id') as string | null)?.trim() || null
    : null
  if (!isAdmin) {
    const payload = pendingPayloadFromFormData(formData)
    payload.themes = (formData.getAll('themes') as string[])
      .map((s) => s.trim())
      .filter(Boolean)
      .join(',')
    payload.groups = (formData.getAll('groups') as string[])
      .map((s) => s.trim())
      .filter(Boolean)
      .join(',')

    const changeKind: PendingChangeKind = isNew ? 'create' : 'edit'
    let baseline: Record<string, unknown> | null = null
    let oeuvreIdForRow: number | null = null

    if (!isNew) {
      const oid = Number(oeuvreIdRaw)
      if (!Number.isFinite(oid)) return { error: 'ID invalide' }
      oeuvreIdForRow = oid
      const { data: row } = await supabase
        .from('Oeuvres')
        .select('*')
        .eq('OeuvreID', oid)
        .maybeSingle()
      const base = (row as Record<string, unknown> | null) ?? {}
      const [{ data: themeLinks }, { data: groupLinks }] = await Promise.all([
        supabase.from('oeuvre_theme').select('theme_id').eq('oeuvre_id', oid),
        supabase.from('working_group_work').select('group_id').eq('oeuvre_id', oid),
      ])
      // The work as the card OPENED it (`__base_json`, drawer + offline queue), else as it is now:
      // a field changed between opening and saving must not read as part of the proposal.
      const loaded = parsePendingLoadedBase(formData.get(PENDING_LOADED_BASE_FIELD))
      baseline = {
        ...base,
        themes: (themeLinks ?? []).map((r) => String(r.theme_id)).join(','),
        groups: (groupLinks ?? []).map((r) => r.group_id).join(','),
        ...(loaded ?? {}),
        ...(loaded ? { __base_from: 'card_open' } : {}),
      }
    }

    const { error: pErr } = await insertPendingChange(supabase, {
      oeuvre_id: oeuvreIdForRow,
      change_kind: changeKind,
      payload,
      baseline,
      author_id: user.id,
      author_email: user.email ?? null,
    })
    if (pErr) return { error: pendingInsertToSaveError(pErr) }
    revalidatePath('/atelier/audit')
    return { ok: true, pending: true }
  }

  // Admin save from the work card, field by field (TODO §1 stale save; same plan as approving a proposal). The card
  // sends the work as it had it (`__base_json`). A field only changed elsewhere since (an order step, a batch edit,
  // the production board…) keeps its stored value; a field changed here and there is refused by name, nothing
  // written; the rest is written. The rebuilt form passes through this same door once (`__card_plan`), its write
  // guarded by the stamp read here. No base (restored draft, older queued save): the whole-work stamp check below.
  if (!isNew && formData.get('__card_plan') !== '1') {
    const loaded = parsePendingLoadedBase(formData.get(PENDING_LOADED_BASE_FIELD))
    // The planned write is guarded by what this plan read (planReadGuard): a change landing in between makes it
    // write nothing; the plan then runs once more on the fresh row (kept / refused by name as usual).
    for (let attempt = 0; loaded && attempt < 2; attempt++) {
      const oid = Number(oeuvreIdRaw)
      if (!Number.isInteger(oid) || oid <= 0) return { error: 'ID invalide' }
      const work = await loadWorkPlanState(supabase, oid)
      if ('error' in work) return { error: work.error }
      if (work.binned) return { error: WORK_IN_BIN_ERROR }
      const payload = pendingPayloadFromFormData(formData)
      // An emptied list is a change too (pendingPayloadFromFormData leaves an empty one out).
      payload.themes = (formData.getAll('themes') as string[]).map((x) => x.trim()).filter(Boolean).join(',')
      payload.groups = (formData.getAll('groups') as string[]).map((x) => x.trim()).filter(Boolean).join(',')
      if (formData.has('historique_base')) payload.historique_base = String(formData.get('historique_base') ?? '')
      const shown = parseCardShownForm(formData.get(CARD_SHOWN_FORM_FIELD))
      const plan = planPendingEdit(payload, { ...work.state, ...loaded }, work.state, shown)
      if (plan.conflicts.length > 0) return { error: workFieldsChangedError(plan.conflicts) }
      const stamp = (work.state.edited_at as string | null | undefined) ?? null
      // A theme / group list kept as stored: hand back the stored ids, so the card and the lists show those.
      const ids = (v: unknown) => String(v ?? '').split(',').map((x) => x.trim()).filter(Boolean)
      const storedLists = {
        ...(plan.kept.includes('themes') ? { storedThemes: ids(work.state.themes).map(Number) } : {}),
        ...(plan.kept.includes('groups') ? { storedGroups: ids(work.state.groups) } : {}),
      }
      if (plan.apply.length === 0) {
        // Nothing to write; the stored row goes back so the card can show what was kept.
        const { themes: _themes, groups: _groups, ...row } = work.state
        return { ok: true, unchanged: true, kept: plan.kept, ...storedLists, saved: row as Partial<Oeuvre>, ...(stamp ? { editedAt: stamp } : {}) }
      }
      const planned = formDataForPendingEdit(oid, payload, work.state, plan.apply)
      planned.set('__card_plan', '1')
      planned.set(WORK_BASE_EDITED_AT_FIELD, stamp ?? '')
      planned.set(PLAN_READ_FIELD, planReadGuardJson(work.state))
      planned.set(PLAN_READ_LISTS_FIELD, planReadListsJson(work.state))
      const res = await saveWork(planned)
      if ('error' in res && res.error === WORK_CHANGED_ERROR && attempt === 0) continue
      return 'error' in res ? res : { ...res, kept: plan.kept, ...storedLists }
    }
  }

  const actorId = provenanceUserId(user.id, pendingAuthorId)
  const editedAt = provenanceTimestamp()

  const titre        = (formData.get('titre')   as string | null)?.trim() || null
  const année        = (formData.get('annee')   as string | null)?.trim() || null
  const techniqueId  = numOrNull(formData.get('technique'))
  const supportId    = numOrNull(formData.get('support'))
  const formatId     = numOrNull(formData.get('format'))
  const hauteur      = (formData.get('hauteur')     as string | null)?.trim() || null
  const largeur      = (formData.get('largeur')     as string | null)?.trim() || null
  const profondeur   = (formData.get('profondeur')  as string | null)?.trim() || null
  const prix         = numOrNull(formData.get('prix'))
  const discount     = numOrNull(formData.get('discount'))
  const prixFinal    = numOrNull(formData.get('prix_final'))
  const statusId     = numOrNull(formData.get('status_id'))
  const contactId    = numOrNull(formData.get('contact_id'))
  /** New work only: the note typed at creation, saved as its first note line (the old remarks field is retired). */
  const firstNote         = (formData.get('commentaires')       as string | null)?.trim() || null
  const historique        = (formData.get('historique')         as string | null)?.trim() || null
  let localisationId      = numOrNull(formData.get('localisation_id'))
  /** Which of the location contact's addresses holds the work (null = unspecified). */
  const placeId = numOrNull(formData.get('place_id'))
  /** Buyer (reserved / sold / gift); owner and custodian are contact_id / localisation_id. */
  const acheteurId = numOrNull(formData.get('acheteur_id'))
  const tvaRate      = numOrNull(formData.get('tva_rate'))

  let exposable      = formData.get('exposable')     === '1'
  if (statusId === STATUS_ID_ARCHIVE_ARTISTE) exposable = false
  // R3 rule: an archive work with no custodian is held by the artist (admin may set another).
  if (statusId === STATUS_ID_ARCHIVE_ARTISTE && localisationId == null) localisationId = PEM_CONTACT_ID
  const broadcastReady = formData.get('broadcast_ready') === '1'
  const broadcastCaptionSeedRaw = (formData.get('broadcast_caption_seed') as string | null)?.trim() ?? ''
  const broadcastCaptionSeed = broadcastCaptionSeedRaw ? broadcastCaptionSeedRaw.slice(0, 2000) : null
  const montee       = formData.get('montee')      === '1'
  const encadree     = formData.get('encadree')      === '1'
  const catalogued   = formData.get('catalogued')    === '1'
  const isCommission   = formData.get('is_commission') === '1'
  const dateLivraison  = (formData.get('date_livraison') as string | null)?.trim() || null
  const returnDate     = (formData.get('return_date') as string | null)?.trim() || null
  const needsPhotograph = formData.get('needs_photograph') === '1'
  const anonymityLevel = numOrNull(formData.get('anonymity_level')) ?? 0
  const adminOverrideAnonymity = formData.get('admin_override_anonymity') === '1'
  const isPaid         = formData.get('is_paid') === '1'
  const presentationId = numOrNull(formData.get('presentation_id'))

  const themeIds: number[] = (formData.getAll('themes') as string[])
    .map(Number)
    .filter((n) => n > 0)

  // ── Date fallback system ──
  // If year is just YYYY, convert to YYYY-01-01. If YYYY-MM, convert to YYYY-MM-01.
  // « c. » and decades (CircaAndProvenance.md §6): the box sends the stored date + annee_precision + annee_circa;
  // older senders may still send typed text (« c. 1999 », « années 1990 »), read through the shared parser.
  let annéeFinal = année
  let anneePrecision: 'decade' | null = null
  let anneeCirca: boolean | undefined = formData.has('annee_circa') ? formData.get('annee_circa') === '1' : undefined
  if (année && /^\d{4}$/.test(année)) {
    annéeFinal = `${année}-01-01`
  } else if (année && /^\d{4}-\d{2}$/.test(année)) {
    annéeFinal = `${année}-01`
  } else if (année && !/^\d{4}-\d{2}-\d{2}/.test(année)) {
    const typed = parseDated(année)
    if (typed && typed !== 'invalid' && typed.on) {
      annéeFinal = typed.on
      if (typed.precision === 'decade') anneePrecision = 'decade'
      if (typed.circa) anneeCirca = true
    }
  }
  if (formData.get('annee_precision') === 'decade' && annéeFinal) {
    anneePrecision = 'decade'
    annéeFinal = `${Math.floor(Number(annéeFinal.slice(0, 4)) / 10) * 10}-01-01`
  }
  if (!annéeFinal) anneeCirca = false
  const anneeCols: Record<string, unknown> = { annee_precision: anneePrecision }
  if (anneeCirca !== undefined) anneeCols.annee_circa = anneeCirca

  // ── Image upload ─────────────────────────────────────────────────────
  const imageFile     = formData.get('image') as File | null
  const imageExisting = (formData.get('image_existing') as string | null)?.trim() || null
  let imageName       = imageExisting

  // ── Photography Gates ─────────────────────────────────────────────────────
  // Gate 1 — Catalogué: must have at least one image in tblImage.
  //   Images are managed via tblImage independently; query DB rather than form field.
  if (catalogued && !imageFile?.size) {
    let hasImage = false
    if (!isNew && oeuvreIdRaw) {
      const { count } = await supabase
        .from('tblImage')
        .select('ImageID', { count: 'exact', head: true })
        .eq('OeuvreID', parseInt(oeuvreIdRaw))
      hasImage = (count ?? 0) > 0
    }
    if (!hasImage) {
      return { error: 'Une œuvre ne peut pas être cataloguée sans photographie.' }
    }
  }

  // Gate 2 — Disponible (statusId 2): NeedsPhotograph must be unchecked.
  //   The artist/admin validates photo quality by unchecking NeedsPhotograph.
  if (statusId === 2 && needsPhotograph) {
    return { error: 'Décochez "Photo requise" pour confirmer la validation photo avant de passer en Disponible.' }
  }

  // ── Branch: new vs edit ───────────────────────────────────────────────

  if (isNew) {
    // Compute next OeuvreID (no sequence in DB)
    const oidRes = await allocateOeuvreId(supabase)
    if (typeof oidRes !== 'number') return oidRes
    const oid = oidRes

    // Upload image if provided. Uses prepare/put directly (not the uploadImage wrapper) so the
    // raw-bytes sha256 is available for commitWorkImage below.
    let imageSha256: string | null = null
    if (imageFile && imageFile.size > 0) {
      const prepared = await prepareWorkImageUpload(imageFile)
      if ('error' in prepared) return { error: prepared.error }
      const filename = makeImageStorageFilename(oid, 1, prepared.sourceBuf, 'avif')
      try {
        await putPreparedWorkImage(prepared, filename, oid, 1, user.id)
      } catch (e) {
        return { error: String(e) }
      }
      imageName = filename
      imageSha256 = prepared.sourceSha256
    }

    // Origin (owner 2026-11-23): a work created without being marked old is new, production starts
    // today (studio day, Paris). Stated 'new' / 'found' wins. A typed year earlier than the current
    // Paris year means an old work: nothing recorded.
    const originRaw = (formData.get('production_origin') as string | null)?.trim()
    const typedYear = annéeFinal && /^\d{4}/.test(annéeFinal) ? Number(annéeFinal.slice(0, 4)) : null
    const parisYear = Number(calendarDayInParisFromIso(new Date().toISOString()).slice(0, 4))
    const productionOrigin = creationOrigin(originRaw, typedYear, parisYear)

    // Provenance seeding. An old work entered now opens with the found line (FoundWorkFlow.md, Pem 2026-11-27) —
    // the same words the database writes when an existing work becomes « retrouvée » (oeuvre_history).
    const dateStr = new Date().toISOString().split('T')[0].replace(/-/g, '/')
    // The year as known, like oeuvre_history writes it (circa_dates.sql): « (c. 1999) », « (années 1990) ».
    const foundYearText = typedYear ? formatAnnee(annéeFinal, anneePrecision, anneeCirca ?? false, 'fr-FR') : ''
    const originEntry = productionOrigin === 'found'
      ? `[${dateStr}] Retrouvée — œuvre oubliée, jamais cataloguée${foundYearText ? ` (${foundYearText})` : ''}`
      : `[${dateStr}] Atelier`
    const historiqueAppend = formData.get('historique_append') as string | null
    const initialHistorique = historiqueAppend
      ? `${originEntry}\n${historiqueAppend}`
      : originEntry

    // INSERT
    const insertRes = await insertOeuvreRow(supabase, oid, {
      Titre:        titre,
      Année:        annéeFinal,
      ...anneeCols,
      Technique:    techniqueId,
      Support:      supportId,
      Format:       formatId,
      Hauteur:      hauteur,
      Largeur:      largeur,
      Profondeur:   profondeur,
      Prix:         prix,
      Discount:     discount,
      PrixFinal:    prixFinal,
      statusId:     statusId,
      ContactID:    contactId,
      Historique:        initialHistorique,
      LocalisationID:    localisationId,
      place_id: placeId,
      AcheteurID:        acheteurId,
      Exposable:         exposable,
      Montee:            montee,
      Encadree:          encadree,
      Catalogué:         catalogued,
      IsCommission:      isCommission,
      DateLivraison:     dateLivraison,
      NeedsPhotograph:   needsPhotograph,
      broadcast_ready:   broadcastReady,
      broadcast_caption_seed: broadcastCaptionSeed,
      anonymity_level:   anonymityLevel,
      admin_override_anonymity: adminOverrideAnonymity,
      tva_rate:          tvaRate,
      is_paid:           isPaid,
      PresentationID:  presentationId,
      txtImageNameLink:  imageName,
      production_origin: productionOrigin,
      production_started_on: productionOrigin === 'new' ? calendarDayInParisFromIso(new Date().toISOString()) : null,
    }, { actorId, editedAt, note: firstNote })

    // A contact named on the card (owner, location…) deleted meanwhile: say it in words (WORK_CONTACT_GONE_ERROR).
    if ('error' in insertRes) return { error: isContactGoneDbError({ code: insertRes.code, message: insertRes.error }) ? WORK_CONTACT_GONE_ERROR : insertRes.error }

    // Commit the cover image through the shared image-commit pipeline (tblImage insert +
    // cover/pipeline side effects + capture_meta/sha256 + logging — parity with addWorkImage).
    if (imageName) {
      const commitRes = await commitWorkImage(supabase, oid, imageName, {
        captureMeta: { source: 'work_form' },
        sha256: imageSha256,
      })
      if ('error' in commitRes) return { error: commitRes.error }
    }

    const themeRes = await replaceOeuvreThemes(svc, oid, themeIds)
    if ('error' in themeRes) return { error: themeRes.error }

    revalidatePath('/atelier')
    revalidatePath(`/atelier/works/${oid}/edit`)
    return { ok: true, newId: oid, ...(insertRes.noteError ? { noteFailed: true } : {}) }

  } else {
    const oid = parseInt(oeuvreIdRaw!, 10)
    if (isNaN(oid)) return { error: 'ID invalide' }

    // Two tabs / two people on one card (stress test round 3, Pem « go for it »): the card sends the `edited_at` it
    // opened with; a save since then (another tab, another person) refuses this one before anything is written —
    // the card posts every field as it loaded them, so it would silently put back what the other save changed.
    // No stamp sent (approval replay, older callers): no check, as before.
    const baseEditedAt = formData.has(WORK_BASE_EDITED_AT_FIELD)
      ? String(formData.get(WORK_BASE_EDITED_AT_FIELD) ?? '')
      : null
    if (baseEditedAt !== null) {
      const sameQ = supabase.from('Oeuvres').select('OeuvreID').eq('OeuvreID', oid).is('deleted_at', null)
      const { data: same, error: sameErr } = await (baseEditedAt ? sameQ.eq('edited_at', baseEditedAt) : sameQ.is('edited_at', null)).maybeSingle()
      if (sameErr) return { error: sameErr.message }
      if (!same) {
        // Put in the bin since the card opened: say so, not « saved elsewhere ».
        const { data: binned } = await supabase.from('Oeuvres').select('OeuvreID').eq('OeuvreID', oid).not('deleted_at', 'is', null).maybeSingle()
        return { error: binned ? WORK_IN_BIN_ERROR : WORK_CHANGED_ERROR }
      }
    }

    // Fetch current record to compare statusId + ContactID for history
    type CurrentOeuvre = {
      statusId: number | null
      ContactID: number | null
      LocalisationID: number | null
      Prix: number | null
      PrixFinal: number | null
      Historique: string | null
      Catalogué: boolean | null
      NeedsPhotograph: boolean | null
      is_public: boolean | null
      anonymity_level: string | null
      admin_override_anonymity: boolean | null
      fate: string | null
      production_origin: string | null
      production_started_on: string | null
      production_completed_on: string | null
    }

    const { data: current } = await supabase
      .from('Oeuvres')
      .select('statusId, ContactID, LocalisationID, Prix, PrixFinal, txtImageNameLink, Historique, "Catalogué", "NeedsPhotograph", is_public, anonymity_level, admin_override_anonymity, fate, production_origin, production_started_on, production_completed_on')
      .eq('OeuvreID', oid)
      .single<CurrentOeuvre>()

    // Destroyed / lost: the status belongs to the open constat (condition_report_fate.sql). The
    // card's locked stage row still posts a stage, so keep the stored status — no false
    // « statut 9 → En production » history line, no status-change event.
    const sid = current?.fate ? current.statusId : statusId

    // User-edited text. The status / owner / custodian lines are written by the database on the
    // same update (oeuvre_history, docs/reference/work-rules.md rule 14), so no screen can forget them.
    // The card sends the text it loaded (`historique_base`): a line the database added after the
    // card opened is kept, and an untouched Historique is not written at all (batch 2).
    const historiqueBase = formData.has('historique_base')
      ? String(formData.get('historique_base') ?? '')
      : null
    const finalHistorique = historiqueToStore(historique, historiqueBase, current?.Historique)

    // Upload new image if provided via form (separate from ImageManager flow)
    let formUploadedNewImage = false
    if (imageFile && imageFile.size > 0) {
      const seq      = seqFromFilename(imageExisting)
      const uploadResult = await uploadImage(supabase, imageFile, oid, seq, user.id)
      if ('error' in uploadResult) return { error: uploadResult.error }
      imageName = uploadResult.filename
      formUploadedNewImage = true
    }

    const paymentDone  = formData.get('payment_received') === '1'
    const isAnonymous  = formData.get('is_anonymous') === '1'

    // is_public is managed by DB trigger sync_is_public_from_status() — not set manually.
    const willBePublic =
      sid != null && STATUS_IDS_PUBLIC.includes(sid)

    // Build update payload.
    const updatePayload: Record<string, unknown> = {
      Titre:        titre,
      Année:        annéeFinal,
      ...anneeCols,
      Technique:    techniqueId,
      Support:      supportId,
      Format:       formatId,
      Hauteur:      hauteur,
      Largeur:      largeur,
      Profondeur:   profondeur,
      Prix:         prix,
      Discount:     discount,
      PrixFinal:    prixFinal,
      statusId:     sid,
      ContactID:    contactId,
      LocalisationID:    localisationId,
      place_id: placeId,
      AcheteurID:        acheteurId,
      Exposable:         exposable,
      Montee:            montee,
      Encadree:          encadree,
      Catalogué:         catalogued,
      IsCommission:      isCommission,
      DateLivraison:     dateLivraison,
      ReturnDate:        returnDate,
      NeedsPhotograph:   needsPhotograph,
      anonymity_level:   anonymityLevel,
      admin_override_anonymity: adminOverrideAnonymity,
      tva_rate:          tvaRate,
      is_paid:           isPaid,
      PresentationID:    presentationId,
      broadcast_ready:   broadcastReady,
      broadcast_caption_seed: broadcastCaptionSeed,
      edited_by:         actorId,
      edited_at:         editedAt,
    }

    // A FormData key the caller never sent means "not edited here", not "clear it".
    // Without this, every WorkForm save wiped the columns that form has no input for
    // (checkboxes read as false when absent, text/number keys as null).
    // Keep in sync with the form fields in WorkForm.tsx / work-drawer/DrawerContent.tsx.
    const OPTIONAL_UPDATE_COLUMNS: Record<string, string> = {
      DateLivraison:            'date_livraison',      // drawer only (Objet › Logistique)
      ReturnDate:               'return_date',         // drawer only (Objet › Logistique)
      Montee:                   'montee',              // drawer only
      Encadree:                 'encadree',            // drawer only
      IsCommission:             'is_commission',       // drawer only
      admin_override_anonymity: 'admin_override_anonymity', // drawer only
      PresentationID:           'presentation_id',     // drawer only
      place_id:                 'place_id',             // the address picker (Places phase B)
      AcheteurID:               'acheteur_id',         // drawer only
    }
    for (const [column, formKey] of Object.entries(OPTIONAL_UPDATE_COLUMNS)) {
      if (!formData.has(formKey)) delete updatePayload[column]
    }

    if (finalHistorique !== undefined) updatePayload.Historique = finalHistorique

    // A year earlier than the recorded start means an old work (owner 2026-11-23): the automatic « new » start is cleared.
    const savedYear = annéeFinal && /^\d{4}/.test(annéeFinal) ? Number(annéeFinal.slice(0, 4)) : null
    const startedYear = current?.production_started_on && /^\d{4}/.test(current.production_started_on)
      ? Number(current.production_started_on.slice(0, 4))
      : null
    if (
      savedYear !== null && startedYear !== null && savedYear < startedYear &&
      current?.production_origin === 'new' && !current.production_completed_on
    ) {
      updatePayload.production_origin = null
      updatePayload.production_started_on = null
      updatePayload.production_started_precision = null
      updatePayload.production_started_circa = false
    }

    if (formUploadedNewImage) {
      updatePayload.txtImageNameLink = imageName
    }

    let updateQ = supabase
      .from('Oeuvres')
      .update(updatePayload)
      .eq('OeuvreID', oid)
      .is('deleted_at', null)
    // Same stamp on the write itself: a save landing between the check above and here still loses nothing.
    if (baseEditedAt !== null) updateQ = baseEditedAt ? updateQ.eq('edited_at', baseEditedAt) : updateQ.is('edited_at', null)
    // Planned write (card save, approval): every column written still holds the value the plan read.
    const readGuard = planReadGuard(formData.get(PLAN_READ_FIELD), Object.keys(updatePayload))
    for (const [col, v] of readGuard ?? []) updateQ = v === null ? updateQ.is(col, null) : updateQ.eq(col, v)
    const { data: savedRow, error: updateErr } = await updateQ
      .select(OEUVRES_KEYSET_SELECT)
      .maybeSingle()

    if (updateErr) return { error: isContactGoneDbError(updateErr) ? WORK_CONTACT_GONE_ERROR : updateErr.message }
    if ((baseEditedAt !== null || readGuard) && !savedRow) return { error: WORK_CHANGED_ERROR }

    // ── Log Significant Event: Image Upload (form) ──
    if (formUploadedNewImage) {
      await logSystemEvent({
        eventType: 'VAULT_UPLOAD',
        tableName: 'Oeuvres',
        rowId: oid,
        newValue: imageName,
        metadata: { titre, source: 'work_form' },
      })
    }

    // ── Log Significant Event: Visibility Release ──
    if (willBePublic && (!current || !current.is_public)) {
      await logSystemEvent({
        eventType: 'VISIBILITY_GATE',
        tableName: 'Oeuvres',
        rowId: oid,
        newValue: 'PUBLIC',
        metadata: { titre, statusId: sid }
      })
    }

    // Status change event: written by the database (oeuvre_status_event, rule 14).

    // ── Log Significant Event: Location Move ──
    if (current && localisationId !== current.LocalisationID) {
      await logSystemEvent({
        eventType: 'LOCATION_MOVE',
        tableName: 'Oeuvres',
        rowId: oid,
        oldValue: current.LocalisationID,
        newValue: localisationId,
        metadata: { titre },
      })
    }

    // ── Log Significant Event: Price Change ──
    if (current && (prixFinal !== current.PrixFinal || prix !== current.Prix)) {
      await logSystemEvent({
        eventType: 'PRICE_CHANGE',
        tableName: 'Oeuvres',
        rowId: oid,
        oldValue: { Prix: current.Prix, PrixFinal: current.PrixFinal },
        newValue: { Prix: prix, PrixFinal: prixFinal },
        metadata: { titre },
      })
    }

    // ── Log Significant Event: Admin Anonymity Override ──
    if (adminOverrideAnonymity && !current?.admin_override_anonymity) {
      await logSystemEvent({
        eventType: 'GATE_BYPASS',
        tableName: 'Oeuvres',
        rowId: oid,
        newValue: true,
        metadata: { titre, anonymity_level: anonymityLevel },
      })
    }

    // An approval replay (admin only) leaves a list the proposal did not change as it stands
    // (`formDataForPendingEdit`, lib/work-pending-keys.ts).
    // A planned save (card, approval) sends the lists its plan read: it then writes only what it changed (added /
    // removed), so a theme or group changed elsewhere in the split second since the plan is kept, not replaced.
    const readLists = planReadLists(formData.get(PLAN_READ_LISTS_FIELD))
    if (readLists && !(isAdmin && formData.get('__keep_themes') === '1')) {
      const themeRes = await applyJunctionDiff(svc, 'oeuvre_theme', 'theme_id', oid, readLists.themes.map(Number), themeIds)
      if ('error' in themeRes) return { error: themeRes.error, editedAt }
    } else if (!(isAdmin && formData.get('__keep_themes') === '1')) {
      const themeRes = await replaceOeuvreThemes(svc, oid, themeIds)
      // The row is already written: hand back its new stamp so the card's next save is not refused.
      if ('error' in themeRes) return { error: themeRes.error, editedAt }
    }

    if (readLists && !(isAdmin && formData.get('__keep_groups') === '1')) {
      const groupIds = (formData.getAll('groups') as string[]).filter(Boolean)
      const groupRes = await applyJunctionDiff(svc, 'working_group_work', 'group_id', oid, readLists.groups, groupIds)
      if ('error' in groupRes) return { error: groupRes.error, editedAt }
    } else if (!(isAdmin && formData.get('__keep_groups') === '1')) {
      const groupIds = (formData.getAll('groups') as string[]).filter(Boolean)
      const groupRes = await replaceOeuvreWorkGroups(svc, oid, groupIds)
      if ('error' in groupRes) return { error: groupRes.error, editedAt }
    }

    revalidatePath('/atelier')
    revalidatePath('/hub')
    revalidatePath('/works')
    // The stamp this save wrote: the card sends it as its new base, so its own next save is not refused.
    return { ok: true, saved: (savedRow ?? undefined) as Partial<Oeuvre> | undefined, editedAt }
  }
}

async function saveWorkGroups(
  supabase: SupabaseClient,
  oid: number,
  gids: string[],
): Promise<{ ok: true } | { error: string }> {
  return replaceOeuvreWorkGroups(supabase, oid, gids)
}

/** Restore status + pipeline flags + theme/group junctions to a prior snapshot. */
export async function revertWorkSnapshot(
  oeuvreId: number,
  snapshot: WorkRevertSnapshot,
): Promise<SaveResult> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'Non authentifié' }
  // Team only before the service client (stress test S2, 2026-11-18).
  const { data: isTeam } = await supabase.rpc('is_team')
  if (!isTeam) return { error: 'Accès refusé' }
  const svc = createServiceClient()

  const { error: uErr } = await supabase
    .from('Oeuvres')
    .update({
      statusId: snapshot.statusId,
      Catalogué: snapshot.catalogued,
      NeedsPhotograph: snapshot.needsPhotograph,
    })
    .eq('OeuvreID', oeuvreId)
    .is('deleted_at', null)
  if (uErr) return { error: uErr.message }

  const themeRes = await replaceOeuvreThemes(svc, oeuvreId, snapshot.themeIds)
  if ('error' in themeRes) return { error: themeRes.error }

  const groupRes = await saveWorkGroups(svc, oeuvreId, snapshot.groupIds)
  if ('error' in groupRes) return { error: groupRes.error }

  revalidatePath('/atelier')
  revalidatePath('/hub')
  revalidatePath('/works')
  revalidatePath(`/atelier/works/${oeuvreId}/edit`)
  return { ok: true }
}

export async function createLookup(table: string, name: string): Promise<{ id: number } | { error: string }> {
  const supabase = await createClient()
  const idField   = table === 'Technique' ? 'TechniqueID' : (table === 'Support' ? 'SupportID' : 'FormatID')
  const nameField = table === 'Technique' ? 'Technique' : (table === 'Support' ? 'Support' : 'Format')

  const { data: maxRow } = await supabase.from(table).select(idField).order(idField, { ascending: false }).limit(1).single()
  const nextId = (((maxRow as Record<string, unknown>)?.[idField] as number | null) ?? 0) + 1

  const { data, error } = await supabase.from(table).insert({ [idField]: nextId, [nameField]: name }).select().single()
  if (error) return { error: error.message }
  return { id: (data as Record<string, number>)[idField] }
}

// ── Helpers ───────────────────────────────────────────────────────────────

function numOrNull(v: FormDataEntryValue | null): number | null {
  if (v === null || v === '') return null
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}

// ── R2 upload helpers ─────────────────────────────────────────────────────────

function r2PutHeaders(
  buf: Buffer,
  filename: string,
  contentType: string,
): Record<string, string> {
  const account   = process.env.R2_ACCOUNT_ID ?? ''
  const accessKey = process.env.R2_ACCESS_KEY_ID!
  const secretKey = process.env.R2_SECRET_ACCESS_KEY!
  const bucket    = (process.env.R2_BUCKET ?? 'paintings').trim()
  const host       = r2S3Hostname(account)
  const pathname   = `/${bucket}/${filename.split('/').map(encodeURIComponent).join('/')}`

  const now       = new Date()
  const amzDate   = now.toISOString().replace(/[:-]|\.\d{3}/g, '').slice(0, 15) + 'Z'
  const dateStamp = amzDate.slice(0, 8)
  const bodyHash  = crypto.createHash('sha256').update(buf).digest('hex')

  const headers: Record<string, string> = {
    'host':                  host,
    'content-type':          contentType,
    'content-length':        String(buf.length),
    'x-amz-date':           amzDate,
    'x-amz-content-sha256': bodyHash,
  }

  const sortedKeys       = Object.keys(headers).sort()
  const canonicalHeaders = sortedKeys.map(k => `${k}:${headers[k]}\n`).join('')
  const signedHeaderStr  = sortedKeys.join(';')
  const canonicalRequest = ['PUT', pathname, '', canonicalHeaders, signedHeaderStr, bodyHash].join('\n')

  const region    = 'auto'
  const service   = 's3'
  const credScope = `${dateStamp}/${region}/${service}/aws4_request`
  const strToSign = ['AWS4-HMAC-SHA256', amzDate, credScope,
    crypto.createHash('sha256').update(canonicalRequest).digest('hex')].join('\n')

  const hmac = (key: Buffer | string, data: string) =>
    crypto.createHmac('sha256', key).update(data).digest()

  const sigKey = hmac(hmac(hmac(hmac('AWS4' + secretKey, dateStamp), region), service), 'aws4_request')
  const sig    = crypto.createHmac('sha256', sigKey).update(strToSign).digest('hex')

  headers['Authorization'] =
    `AWS4-HMAC-SHA256 Credential=${accessKey}/${credScope}, SignedHeaders=${signedHeaderStr}, Signature=${sig}`

  return headers
}

async function r2Put(
  buf: Buffer,
  filename: string,
  contentType: string,
  ledger?: {
    source?: string
    classification?: 'linked' | 'unidentified' | 'transient' | 'recycle' | 'backup' | 'ignored'
    linkedRefs?: Array<{ table: string; column: string; row_id?: string | number | null; label?: string | null }>
    uploadedBy?: string | null
    metadata?: Record<string, string | number | boolean | null>
  },
): Promise<void> {
  const account = process.env.R2_ACCOUNT_ID ?? ''
  const bucket  = (process.env.R2_BUCKET ?? 'paintings').trim()
  const host    = r2S3Hostname(account)
  const url     = `https://${host}/${bucket}/${filename.split('/').map(encodeURIComponent).join('/')}`
  const headers = r2PutHeaders(buf, filename, contentType)
  const res     = await fetch(url, {
    method: 'PUT',
    headers,
    body: new Uint8Array(buf),
  })
  if (!res.ok) {
    const body = await res.text()
    let msg = `R2 PUT ${res.status}: ${body}`
    if (res.status === 404 && body.includes('NoSuchBucket')) {
      msg += `\n— Check: R2_BUCKET="${bucket}" exists on this Cloudflare account.`
      msg += `\n— EU buckets: set R2_JURISDICTION=eu or paste dashboard S3 API into R2_S3_API_URL= (hostname must include ".eu.").`
      msg += `\n— R2_ACCOUNT_ID must match the id in that API URL. Current API host used: ${host}`
    }
    throw new Error(msg)
  }
  await recordStorageObject({
    bucket,
    objectKey: filename,
    sizeBytes: buf.length,
    contentType,
    source: ledger?.source,
    classification: ledger?.classification,
    linkedRefs: ledger?.linkedRefs,
    uploadedBy: ledger?.uploadedBy,
    metadata: ledger?.metadata,
  })
}

/** Server-side R2 copy via S3 CopyObject (no bytes flow through this server). */
async function r2Copy(srcKey: string, dstKey: string): Promise<void> {
  const account   = process.env.R2_ACCOUNT_ID ?? ''
  const accessKey = process.env.R2_ACCESS_KEY_ID!
  const secretKey = process.env.R2_SECRET_ACCESS_KEY!
  const bucket    = (process.env.R2_BUCKET ?? 'paintings').trim()
  const host      = r2S3Hostname(account)
  const encodedPath = `/${bucket}/${dstKey.split('/').map(encodeURIComponent).join('/')}`
  const copySource  = `/${bucket}/${srcKey.split('/').map(encodeURIComponent).join('/')}`

  const now       = new Date()
  const amzDate   = now.toISOString().replace(/[:-]|\.\d{3}/g, '').slice(0, 15) + 'Z'
  const dateStamp = amzDate.slice(0, 8)
  const bodyHash  = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'

  const headers: Record<string, string> = {
    'host':                  host,
    'x-amz-copy-source':     copySource,
    'x-amz-date':            amzDate,
    'x-amz-content-sha256':  bodyHash,
  }
  const sortedKeys       = Object.keys(headers).sort()
  const canonicalHeaders = sortedKeys.map(k => `${k}:${headers[k]}\n`).join('')
  const signedHeaderStr  = sortedKeys.join(';')
  const canonicalRequest = ['PUT', encodedPath, '', canonicalHeaders, signedHeaderStr, bodyHash].join('\n')

  const region   = 'auto'
  const service  = 's3'
  const credScope = `${dateStamp}/${region}/${service}/aws4_request`
  const strToSign = ['AWS4-HMAC-SHA256', amzDate, credScope,
    crypto.createHash('sha256').update(canonicalRequest).digest('hex')].join('\n')

  const hmac = (key: Buffer | string, data: string) => crypto.createHmac('sha256', key).update(data).digest()
  const sigKey = hmac(hmac(hmac(hmac('AWS4' + secretKey, dateStamp), region), service), 'aws4_request')
  const sig    = crypto.createHmac('sha256', sigKey).update(strToSign).digest('hex')

  headers['Authorization'] =
    `AWS4-HMAC-SHA256 Credential=${accessKey}/${credScope}, SignedHeaders=${signedHeaderStr}, Signature=${sig}`

  const res = await fetch(`https://${host}${encodedPath}`, { method: 'PUT', headers })
  if (!res.ok) throw new Error(`R2 COPY ${res.status}: ${await res.text()}`)
}

/**
 * Phase D safety net: copy R2 object into `recycle/<YYYY-MM-DD>/<key>` before deleting.
 * Lifecycle rule on R2 bucket auto-purges `recycle/*` after 90 days. Reversible window
 * for accidental deletes — admin can copy back from recycle if needed.
 * Falls back to direct delete if the copy fails (e.g. object already missing) so the
 * primary delete path stays best-effort.
 */
async function r2SoftDelete(filename: string): Promise<void> {
  const day = new Date().toISOString().slice(0, 10) // YYYY-MM-DD
  const dst = `recycle/${day}/${filename}`
  const bucket = (process.env.R2_BUCKET ?? 'paintings').trim()
  let copiedToRecycle = false
  try {
    await r2Copy(filename, dst)
    copiedToRecycle = true
    await recordStorageObject({
      bucket,
      objectKey: dst,
      source: 'r2_soft_delete',
      classification: 'recycle',
      status: 'present',
      linkedRefs: [{ table: 'storage_object_ledger', column: 'object_key', row_id: filename, label: 'source' }],
      metadata: { original_key: filename },
    })
  } catch (e) {
    console.warn('[r2SoftDelete] copy failed, falling through to delete:', (e as Error).message)
  }
  await r2Delete(filename)
  await markStorageObject({
    bucket,
    objectKey: filename,
    status: copiedToRecycle ? 'recycled' : 'deleted',
    metadata: copiedToRecycle ? { recycle_key: dst } : { recycle_failed: true },
  })
}

async function r2Delete(filename: string): Promise<void> {
  const account   = process.env.R2_ACCOUNT_ID ?? ''
  const accessKey = process.env.R2_ACCESS_KEY_ID!
  const secretKey = process.env.R2_SECRET_ACCESS_KEY!
  const bucket      = (process.env.R2_BUCKET ?? 'paintings').trim()
  const host        = r2S3Hostname(account)
  const encodedPath = `/${bucket}/${filename.split('/').map(encodeURIComponent).join('/')}`

  const now       = new Date()
  const amzDate   = now.toISOString().replace(/[:-]|\.\d{3}/g, '').slice(0, 15) + 'Z'
  const dateStamp = amzDate.slice(0, 8)
  const bodyHash  = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855' // empty body

  const headers: Record<string, string> = {
    'host':                  host,
    'x-amz-date':           amzDate,
    'x-amz-content-sha256': bodyHash,
  }
  const sortedKeys       = Object.keys(headers).sort()
  const canonicalHeaders = sortedKeys.map(k => `${k}:${headers[k]}\n`).join('')
  const signedHeaderStr  = sortedKeys.join(';')
  const canonicalRequest = ['DELETE', encodedPath, '', canonicalHeaders, signedHeaderStr, bodyHash].join('\n')

  const region    = 'auto'
  const service   = 's3'
  const credScope = `${dateStamp}/${region}/${service}/aws4_request`
  const strToSign = ['AWS4-HMAC-SHA256', amzDate, credScope,
    crypto.createHash('sha256').update(canonicalRequest).digest('hex')].join('\n')

  const hmac = (key: Buffer | string, data: string) =>
    crypto.createHmac('sha256', key).update(data).digest()
  const sigKey = hmac(hmac(hmac(hmac('AWS4' + secretKey, dateStamp), region), service), 'aws4_request')
  const sig    = crypto.createHmac('sha256', sigKey).update(strToSign).digest('hex')

  headers['Authorization'] =
    `AWS4-HMAC-SHA256 Credential=${accessKey}/${credScope}, SignedHeaders=${signedHeaderStr}, Signature=${sig}`

  const url = `https://${host}${encodedPath}`
  const res = await fetch(url, { method: 'DELETE', headers })
  if (!res.ok && res.status !== 404) throw new Error(`R2 DELETE ${res.status}: ${await res.text()}`)
}

type PreparedWorkImageUpload = {
  sourceBuf: Buffer
  sourceSha256: string
  avifBuf: Buffer
  thumbBuf: Buffer
}

function thumbNameFor(filename: string): string {
  return `thumbs/${filename.replace(/\.[^.]+$/, '')}.avif`
}

/**
 * Normalize upload to 4000px long-side AVIF (q=50), strip EXIF except Artist/Copyright,
 * and build the 400px AVIF thumb. Filename hash uses raw input bytes (stable across encoders).
 */
async function prepareWorkImageUpload(file: File): Promise<PreparedWorkImageUpload | { error: string }> {
  try {
    const buf = Buffer.from(await file.arrayBuffer())
    const check = await validateWorkImageBuffer(buf)
    if ('error' in check) return { error: check.error }

    // Always normalise, same reasoning as putAvifPair in session/actions.ts.
    const { mainBuf: avifBuf, thumbBuf } = await normalizeImageToAvifPair(buf, { maxEdge: 4000 })

    return {
      sourceBuf: buf,
      sourceSha256: crypto.createHash('sha256').update(buf).digest('hex'),
      avifBuf,
      thumbBuf,
    }
  } catch (e) {
    return { error: String(e) }
  }
}

async function putPreparedWorkImage(
  prepared: PreparedWorkImageUpload,
  filename: string,
  oeuvreId: number,
  seq: number,
  uploadedBy?: string | null,
  source: 'work_image' | 'work_image_retouch' = 'work_image',
): Promise<void> {
  await r2Put(prepared.avifBuf, filename, 'image/avif', {
    source,
    classification: 'linked',
    linkedRefs: [{ table: 'Oeuvres', column: 'OeuvreID', row_id: oeuvreId }],
    uploadedBy,
    metadata: { seq },
  })

  const thumbName = thumbNameFor(filename)
  await r2Put(prepared.thumbBuf, thumbName, 'image/avif', {
    source: `${source}_thumb`,
    classification: 'linked',
    linkedRefs: [{ table: 'Oeuvres', column: 'OeuvreID', row_id: oeuvreId }],
    uploadedBy,
    metadata: { original_key: filename, seq },
  })
}

/**
 * Normalize upload and add it as a new R2 work image + thumb.
 */
async function uploadImage(
  _supabase: SupabaseClient,
  file: File,
  oeuvreId: number,
  seq: number,
  uploadedBy?: string | null,
): Promise<{ ok: true; filename: string } | { error: string }> {
  const prepared = await prepareWorkImageUpload(file)
  if ('error' in prepared) return prepared
  const filename = makeImageStorageFilename(oeuvreId, seq, prepared.sourceBuf, 'avif')
  try {
    await putPreparedWorkImage(prepared, filename, oeuvreId, seq, uploadedBy)
    return { ok: true, filename }
  } catch (e) {
    return { error: String(e) }
  }
}

// ── Image management (tblImage) ───────────────────────────────────────────

// Helper: elect the last image (highest SeqNo) as cover after a delete or reorder.
// Only tblImage.is_cover is written — the tblimage_cover_sync trigger mirrors it onto
// Oeuvres.txtImageNameLink, which is never written directly.
async function syncCover(supabase: SupabaseClient, oeuvreId: number): Promise<{ error: string } | { ok: true }> {
  const { data, error: selErr } = await supabase
    .from('tblImage')
    .select('ImageID, is_cover')
    .eq('OeuvreID', oeuvreId)
    .order('SeqNo', { ascending: false })
    .limit(1)
    .maybeSingle()
  if (selErr) return { error: `syncCover read: ${selErr.message}` }
  // No images left, or the last one already holds the flag — the trigger has done the rest.
  if (!data || data.is_cover) return { ok: true }
  const { error: updErr } = await supabase
    .from('tblImage')
    .update({ is_cover: true })
    .eq('ImageID', data.ImageID)
    .eq('OeuvreID', oeuvreId)
  if (updErr) return { error: `syncCover write: ${updErr.message}` }
  return { ok: true }
}

/**
 * Insert the tblImage row for an already-uploaded R2 image + cover/pipeline side effects.
 * SeqNo and ImageID are recomputed here (fresh at commit time) so a pending row sitting in
 * the queue can't collide with images that landed on the work in the meantime. The R2
 * filename keeps whatever seq it was uploaded with even if the final SeqNo differs (cosmetic).
 */
export async function commitWorkImage(
  supabase: SupabaseClient,
  oeuvreId: number,
  filename: string,
  opts?: { captureMeta?: Record<string, unknown> | null; sha256?: string | null },
): Promise<ImageResult> {
  const adminErr = await requireAdmin(await createClient())
  if (adminErr) return { error: adminErr }

  const [seqRes, idRes] = await Promise.all([
    supabase
      .from('tblImage')
      .select('SeqNo')
      .eq('OeuvreID', oeuvreId)
      .order('SeqNo', { ascending: false })
      .limit(1)
      .maybeSingle(),
    supabase
      .from('tblImage')
      .select('ImageID')
      .order('ImageID', { ascending: false })
      .limit(1)
      .maybeSingle(),
  ])
  if (seqRes.error) return { error: `tblImage seq: ${seqRes.error.message}` }
  if (idRes.error)  return { error: `tblImage id: ${idRes.error.message}` }
  const seqNo   = ((seqRes.data?.SeqNo ?? 0) as number) + 1
  const imageId = ((idRes.data?.ImageID ?? 200) as number) + 1

  const insertRow: Record<string, unknown> = {
    ImageID: imageId,
    OeuvreID: oeuvreId,
    txtImageNameLink: filename,
    SeqNo: seqNo,
    DateAdded: new Date().toISOString(),
    // Newest image wins the cover. The tblimage_cover_sync trigger clears the previous
    // cover flag and writes Oeuvres.txtImageNameLink itself — never set that column here.
    is_cover: true,
  }
  if (opts?.captureMeta) insertRow.capture_meta = opts.captureMeta
  if (opts?.sha256) insertRow.sha256 = opts.sha256

  const { data: inserted, error: insertErr } = await supabase
    .from('tblImage')
    .insert(insertRow)
    .select()
    .single()

  if (insertErr || !inserted) return { error: insertErr?.message ?? 'Erreur insertion' }

  // Colour palette from the 400px thumb (already in R2). Never blocks the image itself.
  try {
    const thumb = await r2GetObjectBuffer(thumbNameFor(filename))
    if (thumb?.length) {
      const palette = await extractPalette(thumb)
      if (palette.length) {
        await supabase.from('tblImage').update({ palette }).eq('ImageID', imageId)
      }
    }
  } catch (e) {
    await logError('Image palette failed', e, { source: 'works.commitWorkImage', metadata: { oeuvreId, filename } })
  }

  // Cover already moved to this image via is_cover + the trigger — nothing to write on Oeuvres.
  // NeedsPhotograph is a manual quality gate (diffusion-grade photo validated by
  // the artist only): adding an image NEVER clears it or promotes the status. Its tasks follow
  // the stage in the database (work_state_rules.sql), so nothing to sync here.

  await logSystemEvent({
    eventType: 'VAULT_UPLOAD',
    tableName: 'Oeuvres',
    rowId: oeuvreId,
    newValue: inserted.txtImageNameLink,
    metadata: { source: 'image_manager' },
  })

  revalidatePath('/atelier')
  return { ok: true, image: inserted as WorkImage }
}

/** Soft-delete an image_add row's already-uploaded R2 objects (original + thumb) on rejection. Admin only. */
export async function discardPendingWorkImage(filename: string): Promise<void> {
  const adminErr = await requireAdmin(await createClient())
  if (adminErr) {
    console.warn('[works/actions] discardPendingWorkImage refused (non-admin)', filename)
    return
  }
  const thumbName = thumbNameFor(filename)
  try {
    await r2SoftDelete(filename)
  } catch (e) {
    console.warn('[works/actions] discardPendingWorkImage r2SoftDelete original', filename, e)
  }
  try {
    await r2SoftDelete(thumbName)
  } catch (e) {
    console.warn('[works/actions] discardPendingWorkImage r2SoftDelete thumb', thumbName, e)
  }
}

// Add a new image to a work. FormData: { oeuvre_id, image (File) }
// Admin: commits immediately. Non-admin: uploads to R2, then queues an `image_add` pending row.
export async function addWorkImage(formData: FormData): Promise<ImageResult> {
  const supabase  = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'Non authentifié' }

  const oeuvreId = parseInt(formData.get('oeuvre_id') as string, 10)
  const file     = formData.get('image') as File | null
  if (isNaN(oeuvreId) || !file || file.size === 0) return { error: 'Paramètres invalides' }

  // Seq only decides the R2 filename here; commitWorkImage recomputes SeqNo/ImageID at commit time.
  const { data: seqRow, error: seqErr } = await supabase
    .from('tblImage')
    .select('SeqNo')
    .eq('OeuvreID', oeuvreId)
    .order('SeqNo', { ascending: false })
    .limit(1)
    .maybeSingle()
  if (seqErr) return { error: `tblImage seq: ${seqErr.message}` }
  const seqNo = ((seqRow?.SeqNo ?? 0) as number) + 1

  const uploadResult = await uploadImage(supabase, file, oeuvreId, seqNo, user.id)
  if ('error' in uploadResult) return { error: uploadResult.error }
  const filename = uploadResult.filename

  let captureMeta: Record<string, unknown> | null = null
  const captureMetaRaw = formData.get('image_capture_meta')
  if (typeof captureMetaRaw === 'string' && captureMetaRaw.trim()) {
    try {
      const parsed: unknown = JSON.parse(captureMetaRaw)
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        captureMeta = parsed as Record<string, unknown>
      }
    } catch {
      /* ignore invalid JSON */
    }
  }
  const imageSha256 =
    typeof formData.get('image_sha256') === 'string'
      ? (formData.get('image_sha256') as string).trim().slice(0, 64) || null
      : null

  const { data: isAdmin } = await supabase.rpc('is_admin')
  if (!isAdmin) {
    const payload: Record<string, string> = { filename, source: 'image_manager' }
    if (captureMeta) payload.capture_meta = JSON.stringify(captureMeta)
    if (imageSha256) payload.sha256 = imageSha256
    const { error: pErr } = await insertPendingChange(supabase, {
      oeuvre_id: oeuvreId,
      change_kind: 'image_add',
      payload,
      baseline: null,
      author_id: user.id,
      author_email: user.email ?? null,
    })
    if (pErr) {
      // Uploader cleaning up their own just-uploaded objects — no admin gate needed.
      try {
        await r2SoftDelete(filename)
      } catch (e) {
        console.warn('[works/actions] addWorkImage pending cleanup original', filename, e)
      }
      try {
        await r2SoftDelete(thumbNameFor(filename))
      } catch (e) {
        console.warn('[works/actions] addWorkImage pending cleanup thumb', filename, e)
      }
      return { error: pendingInsertToSaveError(pErr) }
    }
    revalidatePath('/atelier/audit')
    return { ok: true, pending: true }
  }

  return commitWorkImage(supabase, oeuvreId, filename, { captureMeta, sha256: imageSha256 })
}

// Replace an existing image slot after external retouching.
// Keeps ImageID and SeqNo (order, cover). The retouched file gets a NEW key (content hash), because
// R2 / browsers cache a key forever: overwriting the same key kept showing the old picture (work 2167).
// The old pair stays at its key (Pem 2026-11-19): it is the backup, and links / pages still holding it keep working.
// tblImage.txtImageNameLink → new key; the cover trigger copies it to Oeuvres when this image is the cover.
// txtImageName keeps the previous name when empty: old file names carry the shoot date that
// « Photographiées ce jour » (/hub) matches on. Palette recomputed from the new thumb.
// The landing hero follows by hero_image_id (lib/seo/landing-hero-live.ts).
export async function replaceWorkImage(formData: FormData): Promise<ImageReplaceResult> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'Non authentifié' }

  const oeuvreId = parseInt(formData.get('oeuvre_id') as string, 10)
  const imageId = parseInt(formData.get('image_id') as string, 10)
  const file = formData.get('image') as File | null
  if (isNaN(oeuvreId) || isNaN(imageId) || !file || file.size === 0) {
    return { error: 'Paramètres invalides' }
  }

  const { data: img, error: imgErr } = await supabase
    .from('tblImage')
    .select('ImageID, OeuvreID, txtImageName, txtImageNameLink, SeqNo, DateAdded')
    .eq('ImageID', imageId)
    .eq('OeuvreID', oeuvreId)
    .maybeSingle()
  if (imgErr) return { error: `tblImage: ${imgErr.message}` }
  if (!img?.txtImageNameLink || img.SeqNo == null) return { error: 'Image introuvable pour cette œuvre.' }

  const prepared = await prepareWorkImageUpload(file)
  if ('error' in prepared) return prepared

  const previousFilename = img.txtImageNameLink
  const filename = makeImageStorageFilename(oeuvreId, img.SeqNo, prepared.sourceBuf, 'avif')

  try {
    await putPreparedWorkImage(prepared, filename, oeuvreId, img.SeqNo, user.id, 'work_image_retouch')
  } catch (e) {
    return { error: String(e) }
  }

  let palette: PaletteSwatch[] | null = null
  try {
    const p = await extractPalette(prepared.thumbBuf)
    if (p.length) palette = p
  } catch (e) {
    await logError('Image palette failed', e, { source: 'works.replaceWorkImage', metadata: { oeuvreId, filename } })
  }

  const updateRow: Record<string, unknown> = {
    txtImageNameLink: filename,
    DateAdded: new Date().toISOString(),
    sha256: prepared.sourceSha256,
  }
  if (!img.txtImageName) updateRow.txtImageName = previousFilename
  if (palette) updateRow.palette = palette

  const { data: updated, error: updateErr } = await supabase
    .from('tblImage')
    .update(updateRow)
    .eq('ImageID', imageId)
    .eq('OeuvreID', oeuvreId)
    .select('ImageID, OeuvreID, txtImageNameLink, SeqNo, DateAdded, is_cover, palette')
    .single()
  if (updateErr || !updated) return { error: updateErr?.message ?? 'Erreur mise à jour image' }

  // The old pair stays at its key (links keep working) but is logged as a backup of this image, so a later
  // clean-up (work purged, storage review) can find it — nothing else points at it any more.
  const bucket = (process.env.R2_BUCKET ?? 'paintings').trim()
  // Same bytes uploaded again → same key: the live file is not a backup.
  for (const [key, kind] of previousFilename === filename ? [] : [[previousFilename, 'original'], [thumbNameFor(previousFilename), 'thumb']] as const) {
    await recordStorageObject({
      bucket,
      objectKey: key,
      source: 'work_image_retouch_previous',
      classification: 'backup',
      status: 'present',
      linkedRefs: [{ table: 'tblImage', column: 'ImageID', row_id: imageId }],
      uploadedBy: user.id,
      metadata: { oeuvre_id: oeuvreId, kind, superseded_by: filename },
    })
  }

  await logSystemEvent({
    eventType: 'VAULT_UPLOAD',
    tableName: 'tblImage',
    rowId: imageId,
    newValue: filename,
    metadata: {
      source: 'image_retouch',
      oeuvreId,
      previousFilename,
      previousThumb: thumbNameFor(previousFilename),
    },
  })

  revalidatePath('/atelier')
  revalidatePath('/works')
  revalidatePath('/')
  const { is_cover, palette: savedPalette, ...row } = updated
  return {
    ok: true,
    image: { ...(row as WorkImage), palette: (savedPalette as PaletteSwatch[] | null) ?? null },
    isCover: is_cover === true,
    cacheKey: prepared.sourceSha256.slice(0, 12),
  }
}

// Delete one image from a work. Admin only — image deletion is irreversible at R2 layer.
export async function deleteWorkImage(
  imageId: number,
  oeuvreId: number,
): Promise<DeleteResult> {
  const supabase = await createClient()
  const adminErr = await requireAdmin(supabase)
  if (adminErr) return { error: adminErr }

  // Get the path before deleting
  const { data: img } = await supabase
    .from('tblImage')
    .select('txtImageNameLink')
    .eq('ImageID', imageId)
    .single()

  const { error } = await supabase.from('tblImage').delete().eq('ImageID', imageId)
  if (error) return { error: error.message }

  // Remove original + thumbnail from R2
  if (img?.txtImageNameLink) {
    const filename = img.txtImageNameLink
    const thumbName = `thumbs/${filename.replace(/\.[^.]+$/, '')}.avif`
    // Fire-and-forget — don't block on R2 errors. Soft-delete moves to recycle/<date>/ first.
    try {
      await r2SoftDelete(filename)
    } catch (e) {
      console.warn('[works/actions] deleteWorkImage r2SoftDelete original', filename, e)
    }
    try {
      await r2SoftDelete(thumbName)
    } catch (e) {
      console.warn('[works/actions] deleteWorkImage r2SoftDelete thumb', thumbName, e)
    }
  }

  await syncCover(supabase, oeuvreId)
  revalidatePath('/atelier')
  return { ok: true }
}

// Reorder all images for a work by supplying the new ordered array of ImageIDs.
// SeqNo is reassigned 1, 2, 3… Last = cover.
export async function reorderWorkImages(
  oeuvreId: number,
  orderedIds: number[],
): Promise<DeleteResult> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'Non authentifié' }

  const { data: rows, error: selErr } = await supabase
    .from('tblImage')
    .select('ImageID')
    .eq('OeuvreID', oeuvreId)
  if (selErr) return { error: selErr.message }
  const allowed = new Set((rows ?? []).map((r: { ImageID: number }) => r.ImageID))
  if (orderedIds.length !== allowed.size) {
    return { error: 'Nombre d’images incorrect pour cette œuvre.' }
  }
  for (const id of orderedIds) {
    if (!allowed.has(id)) return { error: 'Image hors de cette œuvre.' }
  }

  const updates = orderedIds.map((id, i) =>
    supabase.from('tblImage').update({ SeqNo: i + 1 }).eq('ImageID', id).eq('OeuvreID', oeuvreId),
  )
  await Promise.all(updates)

  await syncCover(supabase, oeuvreId)
  revalidatePath('/atelier')
  return { ok: true }
}

export type WorkDrawerImageRow = Pick<
  Database['public']['Tables']['tblImage']['Row'],
  'ImageID' | 'txtImageNameLink' | 'SeqNo' | 'palette'
>

/** Drawer image rail — RLS `tblImage` read (same fields as legacy client fetch). */
export async function listWorkDrawerImages(oeuvreId: number): Promise<WorkDrawerImageRow[]> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return []

  const { data, error } = await supabase
    .from('tblImage')
    .select('ImageID, txtImageNameLink, SeqNo, palette')
    .eq('OeuvreID', oeuvreId)
    .order('SeqNo', { ascending: true })

  if (error) {
    await logError('listWorkDrawerImages failed', error, {
      source: 'listWorkDrawerImages',
      metadata: { oeuvreId },
    })
    return []
  }
  return (data ?? []) as WorkDrawerImageRow[]
}

/** Long text omitted from the bulk Atelier payload — fetch when comparing works or full edit. A work's remarks are its
 *  note lines (`listWorkNoteTexts`); the old remarks field is retired. */
export async function loadOeuvreLongText(
  oeuvreId: number,
): Promise<{ Historique: string | null } | { error: string }> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'Non authentifié' }
  const { data, error } = await supabase
    .from('Oeuvres')
    .select('Historique')
    .eq('OeuvreID', oeuvreId)
    .maybeSingle()
  if (error) return { error: error.message }
  return {
    Historique: data?.Historique ?? null,
  }
}

const OEUVRES_KEYSET_SELECT =
  'OeuvreID, Titre, Technique, Support, "Année", annee_precision, annee_circa, Format, Hauteur, Largeur, Profondeur, Exposable, broadcast_ready, broadcast_caption_seed, Prix, PrixFinal, Discount, statusId, "Catalogué", txtImageNameLink, ContactID, LocalisationID, LocalisationDetail, place_id, home_place_id, is_public, Encadree, Montee, IsCommission, PresentationID, ReturnDate, DateLivraison, AcheteurID, NeedsPhotograph, anonymity_level, admin_override_anonymity, production_started_on, production_completed_on, production_origin, production_started_precision, production_completed_precision, production_started_circa, production_completed_circa, fate, fate_on, fate_precision, fate_circa, tva_rate, is_paid, edited_at, edition_kind, edition_size, edition_ea, edition_hc, edition_pp, edition_bat'

/**
 * PostgREST infers a partial-row shape from OEUVRES_KEYSET_SELECT that is missing
 * Oeuvre.Dimensions and .ImageURL (both computed / not fetched here).
 * The cast is intentional — callers access images via imageUrl(), not raw .ImageURL.
 */
function asOeuvreRows(data: unknown): Oeuvre[] {
  return data as unknown as Oeuvre[]
}

export type OeuvresKeysetPageResult = {
  rows: Oeuvre[]
  nextCursor: number | null
  hasMore: boolean
}

/** Keyset page: `OeuvreID` descending; `beforeId` = smallest id already loaded (null = first page). */
export async function fetchOeuvresKeysetPage(beforeId: number | null, limit: number): Promise<OeuvresKeysetPageResult> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return { rows: [], nextCursor: null, hasMore: false }

  const lim = Math.min(Math.max(1, limit), 2000)
  let q = supabase
    .from('Oeuvres')
    .select(OEUVRES_KEYSET_SELECT)
    .is('deleted_at', null)
    .order('OeuvreID', { ascending: false })
  if (beforeId !== null) q = q.lt('OeuvreID', beforeId)
  const { data, error } = await q.limit(lim + 1)

  if (error) {
    await logError('fetchOeuvresKeysetPage failed', error, {
      source: 'fetchOeuvresKeysetPage',
      metadata: { beforeId, limit: lim },
    })
    return { rows: [], nextCursor: null, hasMore: false }
  }
  const raw = asOeuvreRows(data ?? [])
  const hasMore = raw.length > lim
  const rows = hasMore ? raw.slice(0, lim) : raw
  const nextCursor = hasMore && rows.length > 0 ? rows[rows.length - 1]!.OeuvreID : null
  return { rows, nextCursor, hasMore }
}

/**
 * The rest of the catalogue after the first chunk, in ONE Server Action (TODO 19, 2026-11-16). Next runs
 * client-called actions one at a time and each chunk needed the previous chunk's last id, so the client
 * loop of 500-row chunks took 22–27 s live. Here the keyset pages run server-side (900 rows: under
 * PostgREST's 1 000-row cap, so `hasMore` stays right), up to 5 pages; the client loops only past that.
 */
export async function fetchOeuvresRest(beforeId: number): Promise<OeuvresKeysetPageResult> {
  const rows: Oeuvre[] = []
  let cursor: number | null = beforeId
  for (let i = 0; i < 5 && cursor != null; i++) {
    const page: OeuvresKeysetPageResult = await fetchOeuvresKeysetPage(cursor, 900)
    rows.push(...page.rows)
    cursor = page.hasMore ? page.nextCursor : null
  }
  return { rows, nextCursor: cursor, hasMore: cursor != null }
}

/** First keyset page. Used for shell deferred catalogue chunk. */
export async function fetchOeuvresInitialKeysetPage(limit = 50): Promise<OeuvresKeysetPageResult> {
  return fetchOeuvresKeysetPage(null, limit)
}

/** Single work by id — deep links (?work=ID) whose target is outside the loaded keyset subset. */
export async function fetchOeuvreById(oeuvreId: number): Promise<Oeuvre | null> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user || !Number.isFinite(oeuvreId) || oeuvreId <= 0) return null

  const { data, error } = await supabase
    .from('Oeuvres')
    .select(OEUVRES_KEYSET_SELECT)
    .eq('OeuvreID', oeuvreId)
    .is('deleted_at', null)
    .maybeSingle()

  if (error) {
    await logError('fetchOeuvreById failed', error, { source: 'fetchOeuvreById', metadata: { oeuvreId } })
    return null
  }
  return data ? asOeuvreRows([data])[0]! : null
}
