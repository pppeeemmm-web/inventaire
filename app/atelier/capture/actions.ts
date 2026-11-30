'use server'

import crypto from 'crypto'
import sharp from 'sharp'
import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { validateWorkImageBuffer } from '@/lib/image-upload'
import { logSystemEvent } from '@/lib/utils/logging'
import { calendarDayInParisFromIso } from '@/lib/session-calendar-day'
import { recordStorageObject } from '@/lib/storage-object-ledger'
import { vaultR2SoftDelete } from '@/lib/vault-r2-put'
import { newScanFolder, scanPageKeyIn, SCAN_MAX_PAGES } from '@/lib/vault/scan-pages'
import {
  S3Client,
  PutObjectCommand,
} from '@aws-sdk/client-s3'

const VAULT_BUCKET = process.env.R2_VAULT_BUCKET ?? 'vault'
/** The scan door's cap: the same number as the database check on `document.page_count` (scan_page_count.sql). */
const MAX_SHOTS = SCAN_MAX_PAGES
const MAX_BYTES = 12 * 1024 * 1024

async function guardTeam() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'auth' as const, supabase: null, user: null }
  const { data: isTeam } = await supabase.rpc('is_team')
  if (!isTeam) return { error: 'forbidden' as const, supabase: null, user: null }
  return { error: null, supabase, user }
}

async function vaultR2Upload(
  key: string,
  body: Buffer,
  contentType: string,
  uploadedBy?: string | null,
  pages?: number,
  /** A scan page: the document it belongs to (its id is made here, before the row), and which page. */
  scan?: { docId: string; page: number },
): Promise<void> {
  const accountId = process.env.R2_ACCOUNT_ID ?? ''
  const s3 = new S3Client({
    region: 'auto',
    endpoint: `https://${accountId}.eu.r2.cloudflarestorage.com`,
    credentials: {
      accessKeyId: process.env.R2_ACCESS_KEY_ID ?? '',
      secretAccessKey: process.env.R2_SECRET_ACCESS_KEY ?? '',
    },
  })
  await s3.send(new PutObjectCommand({ Bucket: VAULT_BUCKET, Key: key, Body: body, ContentType: contentType }))
  await recordStorageObject({
    bucket: VAULT_BUCKET,
    objectKey: key,
    sizeBytes: body.length,
    contentType,
    source: 'capture_doc',
    classification: 'linked',
    linkedRefs: scan
      ? [{ table: 'document', column: 'storage_path', row_id: scan.docId, label: 'scan_page' }]
      : [{ table: 'document', column: 'storage_path' }],
    uploadedBy,
    metadata: scan ? { pages: pages ?? 0, page: scan.page } : { pages: pages ?? 0 },
  })
}

/**
 * Every page put so far goes back to the Vault's recycle bin (a failure after the first upload: a page, the row, the
 * team entry). Never silent: each failure is logged; the caller already answers the error.
 */
async function takeBackPages(keys: string[]) {
  for (const key of keys) {
    try {
      await vaultR2SoftDelete(key)
    } catch (e) {
      console.error('[capture doc] page not taken back', key, e instanceof Error ? e.message : e)
    }
  }
}

export async function submitDocScanCapture(formData: FormData): Promise<{ ok: true; href: string; /** Queued for the PC to read its text. */ queued: boolean } | { error: string }> {
  const g = await guardTeam()
  if (g.error || !g.supabase) return { error: g.error ?? 'auth' }

  const title = ((formData.get('title') as string | null) ?? '').trim().slice(0, 200) || 'Field scan'
  // Where the screen goes after the save: the desk Journal for a desk scan (Kaizen, Pem 2026-11-30: « I don't see the
  // scan document possibility … desktop version »), the phone's day otherwise. Only these two addresses.
  const back = formData.get('back') === 'journal' ? '/atelier/journal' : '/hub'
  const files = formData.getAll('files').filter((v): v is File => v instanceof File && v.size > 0)
  if (files.length === 0) return { error: 'empty' }
  if (files.length > MAX_SHOTS) return { error: 'too_many' }

  // Each page one AVIF image (ScanAvif.scope.md decision 2; Pem: « I'd rather keep an image … AVIF takes way less
  // space »): upright (`.rotate()` with no angle applies the photo's own orientation before it is dropped), at most
  // 1 600 px long side (the screen already sends that; a raw photo from its fallback is brought down), quality 60. The
  // PDF is made only when someone asks for it (`scanPdf`, vault/actions.ts).
  const pages: Buffer[] = []
  for (const file of files.slice(0, MAX_SHOTS)) {
    if (file.size > MAX_BYTES) return { error: 'file_too_large' }
    const buf = Buffer.from(await file.arrayBuffer())
    const validated = await validateWorkImageBuffer(buf)
    if ('error' in validated) return { error: validated.error }
    try {
      pages.push(await sharp(buf).rotate().resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true }).avif({ quality: 60 }).toBuffer())
    } catch (e) {
      return { error: String(e) }
    }
  }

  // One folder per scan; its id is made here so each page's ledger row already names its document.
  const dateStr = new Date().toISOString().slice(0, 10)
  const folder = newScanFolder(title, dateStr, crypto.randomBytes(4).toString('hex'))
  const docId = crypto.randomUUID()
  const put: string[] = []
  for (let i = 0; i < pages.length; i++) {
    const key = scanPageKeyIn(folder, i + 1)
    try {
      await vaultR2Upload(key, pages[i], 'image/avif', g.user?.id ?? null, pages.length, { docId, page: i + 1 })
      put.push(key)
    } catch (e) {
      await takeBackPages(put)
      return { error: String(e) }
    }
  }
  const path = put[0]
  const size = pages.reduce((n, b) => n + b.length, 0)

  // `page_count` is not in this checkout's generated types until scan_page_count.sql is live (`npm run gen:types`).
  const { data: docRow, error: docErr } = await (g.supabase as unknown as { from: (t: string) => any }).from('document').insert({
    id: docId,
    name: title,
    kind: 'scan',
    storage_path: path,
    file_size: size,
    mime_type: 'image/avif',
    page_count: pages.length,
    notes: `Field capture · ${pages.length} page(s)`,
  }).select('id').single()
  if (docErr || !docRow) {
    await takeBackPages(put)
    return { error: docErr?.message ?? 'document' }
  }

  // A team member's scan is an input submitted to Pem (team_inputs.sql): one entry stands for it on its day, held by the
  // database (`review = 'pending'`) until Pem decides; the scan card follows that entry (lib/journal/scans.ts). Pem's own
  // scan stays as before (its card alone; « Mettre dans le Journal » adds its text).
  const { data: isAdmin } = await g.supabase.rpc('is_admin')
  if (isAdmin !== true && g.user) {
    const loose = g.supabase as unknown as { from: (t: string) => any }
    const { error: entryErr } = await loose.from('journal_entry').insert({
      kind: 'note',
      body: `📄 Scan : « ${title} »`,
      event_on: calendarDayInParisFromIso(new Date().toISOString()),
      event_precision: 'day',
      author_id: g.user.id,
      provenance: 'typed',
      verification: 'verified',
      document_id: docRow.id,
      ai_links_at: new Date().toISOString(),
    })
    // Without its entry the scan would reach the whole team unheld: the paper is taken back and the failure said.
    if (entryErr) {
      console.error('[capture doc] team scan entry not written', entryErr.message)
      const { error: delErr } = await g.supabase.from('document').delete().eq('id', docRow.id)
      if (delErr) console.error('[capture doc] team scan rollback failed', delErr.message)
      else await takeBackPages(put)
      return { error: `journal_${entryErr.message}` }
    }
  }

  // The scan is an input (Pem 2026-11-29): its text is read on the studio PC. Queue it for the PC agent
  // (scripts/ai-agent/scan.mjs; ai_job kind 'scan', supabase/sql/ai_job_scan.sql). The scan is saved either way:
  // a refused queue line is reported, never hidden.
  const { error: jobErr } = await g.supabase.from('ai_job').insert({ kind: 'scan', target_id: String(docRow.id), payload: { key: path, pages: pages.length } })
  if (jobErr) console.error('[capture doc] scan not queued for the PC', jobErr.message)

  await logSystemEvent({
    eventType: 'VAULT_UPLOAD',
    tableName: 'document',
    newValue: folder,
    metadata: { source: 'capture_doc', pages: pages.length },
  })

  revalidatePath('/atelier')
  revalidatePath('/atelier/capture')
  // Back to the day (the phone's home, or the desk Journal), not to the Vault: a scan is an input, the Vault only keeps
  // its file.
  return { ok: true, href: back, queued: !jobErr }
}
