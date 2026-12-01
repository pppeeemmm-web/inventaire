'use server'

// Studio equipment (docs/archive/design/2026-11-28/Equipment.md steps 3–4): the studio tree with what sits where, the
// one Stock door (`save_stock_item`, equipment.sql), places added to the tree.
// Every export checks the team first (principle 4); writes go through the door or the RLS-guarded place table.
import type { SupabaseClient } from '@supabase/supabase-js'
import { createClient } from '@/lib/supabase/server'
import { logError } from '@/lib/error-reporter'
import crypto, { randomUUID } from 'crypto'
import { normalizeImageToAvifPair, validateWorkImageBuffer } from '@/lib/image-upload'
import { r2PutObject, r2SoftDeleteObject } from '@/lib/r2-s3-object'

/** Error codes the view turns into copy (`eq_err_*`); raw database text is logged, never shown. */
type Err = { error: 'auth' | 'forbidden' | 'bad_field' | 'not_found' | 'db' }
// equipment.sql columns are not in the generated types until `gen:types` runs.
type Loose = SupabaseClient<any, any, any>

const STUDIO_KINDS = ['studio', 'zone', 'furniture', 'container'] as const
export type StudioKind = (typeof STUDIO_KINDS)[number]
export type EquipmentCondition = 'bon' | 'a_reparer' | 'hors_service' | 'prete'

export type StudioPlace = {
  id: number; name: string; kind: StudioKind; parent_id: number | null; code: string | null
  /** In-use dates (active_studios.sql, live 2026-11-29). « Active » is read from today (lib/places/active-studio.ts). */
  valid_from?: string | null; valid_to?: string | null
}
export type EquipmentItem = {
  id: number; name: string; category: string | null; quantity: number; unit: string; place_id: number | null
  condition: EquipmentCondition | null; acquired_on: string | null; acquired_precision: string | null; acquired_circa?: boolean; notes: string | null
  /** R2 key of the item's photo (`stock/S_…avif`; thumb under `thumbs/`); read through `thumbUrl` / `imageUrl`. */
  photo_key: string | null
  updated_at: string
}

async function guardTeam(): Promise<{ sb: Loose } | Err> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'auth' }
  const { data: isTeam } = await supabase.rpc('is_team')
  if (!isTeam) return { error: 'forbidden' }
  return { sb: supabase as unknown as Loose }
}

function dbError(where: string, e: unknown): Err {
  void logError(`equipment: ${where}`, e)
  return { error: 'db' }
}

/**
 * The studio tree only: places whose chain of parents reaches a `studio` place. A contact's floor is also a
 * `zone` (save_contact_places) but hangs under an address, so it is left out.
 */
async function studioTree(sb: Loose): Promise<StudioPlace[] | Err> {
  const read = (cols: string) => sb.from('place').select(cols).in('kind', STUDIO_KINDS).is('archived_at', null).order('name')
  let { data, error } = await read('id, name, kind, parent_id, code, valid_from, valid_to')
  // The date pair comes with active_studios.sql (live); a copy without it still reads the tree.
  if (error?.code === '42703') ({ data, error } = await read('id, name, kind, parent_id, code'))
  if (error) return dbError('place list', error)
  const all = (data ?? []) as unknown as StudioPlace[]
  const byId = new Map(all.map((p) => [p.id, p]))
  const inStudio = (p: StudioPlace): boolean => {
    for (let n: StudioPlace | undefined = p, hops = 0; n && hops < 20; n = n.parent_id != null ? byId.get(n.parent_id) : undefined, hops++) {
      if (n.kind === 'studio') return true
    }
    return false
  }
  return all.filter(inStudio)
}

/** The studio tree and every Stock line that is placed or filed under « Équipement » (equipment is a few hundred lines at most). */
export async function listEquipment(): Promise<{ places: StudioPlace[]; items: EquipmentItem[]; isAdmin: boolean } | Err> {
  const g = await guardTeam()
  if ('error' in g) return g
  const [places, i, admin] = await Promise.all([
    studioTree(g.sb),
    g.sb.from('stock_item')
      .select('id, name, category, quantity, unit, place_id, condition, acquired_on, acquired_precision, acquired_circa, notes, photo_key, updated_at')
      .or('place_id.not.is.null,category.eq.Équipement').order('name').limit(1000),
    // Pem alone sets a studio's dates (ActiveStudios.md): the view shows « Dates » to the admin only.
    g.sb.rpc('is_admin'),
  ])
  if ('error' in places) return places
  if (i.error) return dbError('stock list', i.error)
  return { places, items: (i.data ?? []) as EquipmentItem[], isAdmin: admin.data === true }
}

/** A zone, a piece of furniture or a box under a place of the studio tree. */
export async function addStudioPlace(name: string, kind: StudioKind, parentId: number, code?: string | null): Promise<{ ok: true; place: StudioPlace } | Err | { error: 'code_taken' | 'bad_code' }> {
  const g = await guardTeam()
  if ('error' in g) return g
  const clean = typeof name === 'string' ? name.trim().slice(0, 120) : ''
  if (!clean || !STUDIO_KINDS.includes(kind) || kind === 'studio') return { error: 'bad_field' }
  // The label code (QrLabels.md): the one shown in the sheet, same shape as the database check place_code_shape.
  const c = typeof code === 'string' && code.trim() ? code.trim().toUpperCase().replace(/\s+/g, '-') : null
  if (c != null && !(/^[A-Z][A-Z0-9]*(-[A-Z0-9]+)*$/.test(c) && c.length <= 16)) return { error: 'bad_code' }
  const tree = await studioTree(g.sb)
  if ('error' in tree) return tree
  if (!tree.some((p) => p.id === parentId)) return { error: 'not_found' }
  const { data, error } = await g.sb.from('place').insert({ name: clean, kind, parent_id: parentId, code: c })
    .select('id, name, kind, parent_id, code').single()
  if (error?.code === '23505') return { error: 'code_taken' }
  if (error?.code === '23514') return { error: 'bad_code' }
  if (error) return dbError('place insert', error)
  return { ok: true, place: data as StudioPlace }
}

export type SaveStockItemResult =
  | { ok: true; item: EquipmentItem; created?: boolean }
  | { unchanged: true; item: EquipmentItem }
  | { refused: string; detail?: string; item?: EquipmentItem }
  | Err

/** Comptage « Appliquer »: many counts in one request (one team check), each through the door; failed ids returned. */
export async function saveStockQuantities(rows: { id: number; quantity: number }[]): Promise<{ saved: number; failed: number[] } | Err> {
  const g = await guardTeam()
  if ('error' in g) return g
  let saved = 0
  const failed: number[] = []
  for (const row of (Array.isArray(rows) ? rows : []).slice(0, 2000)) {
    if (!Number.isInteger(row?.id) || !(Number.isFinite(row.quantity) && row.quantity >= 0)) { failed.push(Number(row?.id)); continue }
    const { data, error } = await g.sb.rpc('save_stock_item', { p: { id: row.id, fields: { quantity: row.quantity } } })
    const r = (data ?? {}) as { ok?: boolean; unchanged?: boolean }
    if (error) void logError('equipment: saveStockQuantities', error)
    if (!error && (r.ok || r.unchanged)) saved++
    else failed.push(row.id)
  }
  return { saved, failed }
}

/** The one Stock door (`save_stock_item`): create (no id) or update; `readUpdatedAt` refuses a stale save. */
export async function saveStockItem(input: {
  id?: number | null
  readUpdatedAt?: string | null
  fields: Partial<Omit<EquipmentItem, 'id' | 'updated_at'>> & { supplier_id?: number | null; min_stock?: number; cost_unit?: number | null; photo_key?: string | null }
}): Promise<SaveStockItemResult> {
  const g = await guardTeam()
  if ('error' in g) return g
  const f = input.fields ?? {}
  if ('name' in f && (typeof f.name !== 'string' || !f.name.trim() || f.name.trim().length > 120)) return { refused: 'bad_field', detail: 'name' }
  if ('quantity' in f && !(Number.isFinite(f.quantity) && Number(f.quantity) >= 0)) return { refused: 'bad_field', detail: 'quantity' }
  if ('min_stock' in f && !(Number.isFinite(f.min_stock) && Number(f.min_stock) >= 0)) return { refused: 'bad_field', detail: 'min_stock' }
  // A photo key is only ever one the photo door made for this item (or null): never another record's image.
  if ('photo_key' in f && f.photo_key != null && !(input.id && stockPhotoKeyOf(input.id, f.photo_key))) return { refused: 'bad_field', detail: 'photo_key' }
  const fields = 'name' in f ? { ...f, name: String(f.name).trim() } : f
  const { data, error } = await g.sb.rpc('save_stock_item', {
    p: { id: input.id ?? null, ...(input.readUpdatedAt ? { read_updated_at: input.readUpdatedAt } : {}), fields },
  })
  if (error) return dbError('save_stock_item', error)
  const r = (data ?? {}) as { ok?: boolean; unchanged?: boolean; refused?: string; detail?: string; created?: boolean; row?: EquipmentItem }
  if (r.refused) return { refused: r.refused, ...(r.detail ? { detail: r.detail } : {}), ...(r.row ? { item: r.row } : {}) }
  if (r.unchanged && r.row) return { unchanged: true, item: r.row }
  if (r.ok && r.row) return { ok: true, item: r.row, ...(r.created ? { created: true } : {}) }
  return dbError('save_stock_item: unexpected reply', data)
}

// ── « Dire » → the studio PC's Ollama (ai_job_equipment.sql; Pem « GO Ollama » 2026-11-28) ─────────────────────
// The spoken list goes to the queue; the PC agent names the lines (scripts/ai-agent/equipment.mjs); the team ticks
// them (each through save_stock_item) and closes the proposal through decide_equipment_job. Nothing leaves the PC.

export type PcLine = { name: string; quantity: number }
export type PcProposal = { id: number; placeId: number | null; text: string; status: 'waiting' | 'running' | 'done' | 'failed'; lines: PcLine[] }
type PcErr = { error: Err['error'] | 'empty' | 'already' | 'unchanged' }

export async function sendWalkToPc(input: { walkId: string; text: string; placeId: number | null; lang: 'fr' | 'en' }): Promise<{ ok: true } | PcErr> {
  const g = await guardTeam()
  if ('error' in g) return g
  const text = String(input.text ?? '').trim().slice(0, 4000)
  if (!text || !/^[\w-]{8,64}$/.test(input.walkId)) return { error: 'empty' }
  const placeId = Number.isInteger(input.placeId) ? input.placeId : null
  const { error } = await g.sb.from('ai_job').insert({
    kind: 'equipment', target_id: input.walkId, payload: { text, place_id: placeId, lang: input.lang === 'en' ? 'en' : 'fr' },
  })
  if (error?.code === '23505') return { error: 'already' }
  if (error) return dbError('sendWalkToPc', error)
  return { ok: true }
}

/** Open proposals (not yet ticked or ignored), newest first; a failed one stays listed so its words are never lost. */
export async function listPcProposals(): Promise<{ rows: PcProposal[] } | Err> {
  const g = await guardTeam()
  if ('error' in g) return g
  const { data, error } = await g.sb
    .from('ai_job')
    .select('id, status, payload, result')
    .eq('kind', 'equipment')
    .in('status', ['waiting', 'running', 'done', 'failed'])
    .is('decision', null)
    .order('created_at', { ascending: false })
    .limit(20)
  if (error) return dbError('listPcProposals', error)
  const rows = (data ?? []).map((r: { id: number; status: PcProposal['status']; payload: { text?: string; place_id?: number | null } | null; result: { lines?: PcLine[] } | null }) => ({
    id: r.id,
    status: r.status,
    placeId: r.payload?.place_id ?? null,
    text: r.payload?.text ?? '',
    lines: Array.isArray(r.result?.lines) ? r.result.lines.filter((l) => typeof l?.name === 'string' && l.name.trim()) : [],
  }))
  return { rows }
}

export async function closePcProposal(id: number, decision: 'accepted' | 'rejected'): Promise<{ ok: true } | PcErr> {
  const g = await guardTeam()
  if ('error' in g) return g
  const { data, error } = await g.sb.rpc('decide_equipment_job', { p_id: id, p_decision: decision })
  if (error) return dbError('closePcProposal', error)
  return data === true ? { ok: true } : { error: 'unchanged' }
}

// ── A photo per item (Equipment.md: « Its photo — stock_item.photo_key, same pipeline as other photos ») ──────────────

const MAX_PHOTO_BYTES = 12 * 1024 * 1024

/**
 * Sets (or replaces) one Stock item's photo: normalised to AVIF (2100 px + thumb) under `stock/S_{id}_{rand8}_{hash8}`,
 * then written through the one Stock door (save_stock_item, stale-checked on `readUpdatedAt`). A refused save takes
 * the upload back; a replaced photo goes to the R2 recycle bin (kept 90 days), never deleted outright.
 */
export async function setStockItemPhoto(id: number, readUpdatedAt: string, formData: FormData): Promise<SaveStockItemResult | { error: 'empty' | 'too_large' | 'invalid_format' | 'upload' }> {
  const g = await guardTeam()
  if ('error' in g) return g
  if (!Number.isInteger(id) || id <= 0) return { error: 'not_found' }
  const file = formData.get('file')
  if (!(file instanceof File) || file.size === 0) return { error: 'empty' }
  if (file.size > MAX_PHOTO_BYTES) return { error: 'too_large' }
  const { data: cur } = await g.sb.from('stock_item').select('photo_key').eq('id', id).maybeSingle()
  if (!cur) return { error: 'not_found' }

  const raw = Buffer.from(await file.arrayBuffer())
  if ('error' in (await validateWorkImageBuffer(raw))) return { error: 'invalid_format' }
  const base = `S_${id}_${randomUUID().slice(0, 8)}_${crypto.createHash('sha256').update(raw).digest('hex').slice(0, 8)}`
  const key = `stock/${base}.avif`
  const thumb = `thumbs/stock/${base}.avif`
  let mainUp = false
  try {
    const { mainBuf, thumbBuf } = await normalizeImageToAvifPair(raw, { maxEdge: 2100 })
    const refs = [{ table: 'stock_item', column: 'photo_key', row_id: String(id) }]
    await r2PutObject(mainBuf, key, 'image/avif', { source: 'stock_photo', classification: 'linked', linkedRefs: refs, metadata: { role: 'main', stock_item_id: id } })
    mainUp = true
    await r2PutObject(thumbBuf, thumb, 'image/avif', { source: 'stock_photo_thumb', classification: 'linked', linkedRefs: refs, metadata: { role: 'thumb', original_key: key } })
  } catch (e) {
    void logError('equipment: photo upload', e)
    if (mainUp) await r2SoftDeleteObject(key).catch(() => {})
    return { error: 'upload' }
  }

  const saved = await saveStockItem({ id, readUpdatedAt, fields: { photo_key: key } })
  if (!('ok' in saved)) {
    await r2SoftDeleteObject(key).catch(() => {})
    await r2SoftDeleteObject(thumb).catch(() => {})
    return saved
  }
  // Only this item's own earlier photo goes to the recycle bin — never a key of another kind or record.
  const old = (cur as { photo_key: string | null }).photo_key
  if (old && old !== key && stockPhotoKeyOf(id, old)) {
    await r2SoftDeleteObject(old).catch(() => {})
    await r2SoftDeleteObject(`thumbs/${old}`).catch(() => {})
  }
  return saved
}

/** True when `key` is a photo key the photo door made for item `id` (`stock/S_{id}_{rand8}_{hash8}.avif`). */
function stockPhotoKeyOf(id: number, key: unknown): boolean {
  return typeof key === 'string' && new RegExp(`^stock/S_${id}_[0-9a-f]{8}_[0-9a-f]{8}\\.avif$`).test(key)
}

/**
 * Deletes one Stock item on the server (principle 2: no table write from a browser file; TODO §1 small fixes).
 * The row goes first (its papers and tasks keep themselves, their link set to null by the database; an item on a
 * supply order line is refused, `in_use`); then its own photo pair goes to the R2 recycle bin (kept 90 days; the
 * ledger marks it « recycled »). Nothing deleted → `not_found`, never « ok ».
 */
export async function deleteStockItem(id: number): Promise<{ ok: true } | { error: string }> {
  const g = await guardTeam()
  if ('error' in g) return g
  if (!Number.isInteger(id) || id <= 0) return { error: 'not_found' }
  const { data: gone, error } = await g.sb.from('stock_item').delete().eq('id', id).select('photo_key')
  if (error) return (error as { code?: string }).code === '23503' ? { error: 'in_use' } : dbError('deleteStockItem', error)
  const row = (gone as Array<{ photo_key: string | null }> | null)?.[0]
  if (!row) return { error: 'not_found' }
  if (row.photo_key && stockPhotoKeyOf(id, row.photo_key)) {
    await r2SoftDeleteObject(row.photo_key).catch((e) => void logError('equipment: photo recycle on delete', e))
    await r2SoftDeleteObject(`thumbs/${row.photo_key}`).catch((e) => void logError('equipment: thumb recycle on delete', e))
  }
  return { ok: true }
}
