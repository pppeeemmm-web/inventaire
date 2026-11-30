'use server'

import crypto from 'crypto'
import sharp from 'sharp'
import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { validateWorkImageBuffer } from '@/lib/image-upload'
import { logSystemEvent } from '@/lib/utils/logging'
import { calendarDayInParisFromIso } from '@/lib/session-calendar-day'
import { recordStorageObject } from '@/lib/storage-object-ledger'
import {
  S3Client,
  PutObjectCommand,
} from '@aws-sdk/client-s3'

const VAULT_BUCKET = process.env.R2_VAULT_BUCKET ?? 'vault'
const MAX_SHOTS = 24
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
    linkedRefs: [{ table: 'document', column: 'storage_path' }],
    uploadedBy,
    metadata: { pages: pages ?? 0 },
  })
}

type ScanPage = { jpeg: Buffer; landscape: boolean }

/** One A4 page per picture; a picture wider than tall gets a landscape page, so its text is never laid on its side. */
async function buildScanPdf(pages: ScanPage[]): Promise<Buffer> {
  const PDFDocument = (await import('pdfkit')).default
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 36, autoFirstPage: false })
    const chunks: Buffer[] = []
    doc.on('data', (c: Buffer) => chunks.push(c))
    doc.on('end', () => resolve(Buffer.concat(chunks)))
    doc.on('error', reject)
    for (const page of pages) {
      doc.addPage({ size: 'A4', margin: 36, layout: page.landscape ? 'landscape' : 'portrait' })
      doc.image(page.jpeg, 36, 36, { fit: page.landscape ? [770, 523] : [523, 770], align: 'center', valign: 'center' })
    }
    doc.end()
  })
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

  const jpegPages: ScanPage[] = []
  for (const file of files.slice(0, MAX_SHOTS)) {
    if (file.size > MAX_BYTES) return { error: 'file_too_large' }
    const buf = Buffer.from(await file.arrayBuffer())
    const validated = await validateWorkImageBuffer(buf)
    if ('error' in validated) return { error: validated.error }
    // `.rotate()` with no angle applies the photo's own orientation (EXIF) before it is dropped: without it a
    // picture taken with the phone upright came out on its side.
    const { data, info } = await sharp(buf).rotate().jpeg({ quality: 88 }).toBuffer({ resolveWithObject: true })
    jpegPages.push({ jpeg: data, landscape: info.width > info.height })
  }

  let pdfBuf: Buffer
  try {
    pdfBuf = await buildScanPdf(jpegPages)
  } catch (e) {
    return { error: String(e) }
  }

  const dateStr = new Date().toISOString().slice(0, 10)
  const safeTitle = title.replace(/[^a-zA-Z0-9]/g, '_').slice(0, 40)
  const path = `${dateStr}_scan_${safeTitle}_${crypto.randomBytes(4).toString('hex')}.pdf`

  try {
    await vaultR2Upload(path, pdfBuf, 'application/pdf', g.user?.id ?? null, files.length)
  } catch (e) {
    return { error: String(e) }
  }

  const { data: docRow, error: docErr } = await g.supabase.from('document').insert({
    name: title,
    kind: 'scan',
    storage_path: path,
    file_size: pdfBuf.length,
    mime_type: 'application/pdf',
    notes: `Field capture · ${files.length} page(s)`,
  }).select('id').single()
  if (docErr || !docRow) return { error: docErr?.message ?? 'document' }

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
      return { error: `journal_${entryErr.message}` }
    }
  }

  // The scan is an input (Pem 2026-11-29): its text is read on the studio PC. Queue it for the PC agent
  // (scripts/ai-agent/scan.mjs; ai_job kind 'scan', supabase/sql/ai_job_scan.sql). The scan is saved either way:
  // a refused queue line is reported, never hidden.
  const { error: jobErr } = await g.supabase.from('ai_job').insert({ kind: 'scan', target_id: String(docRow.id), payload: { key: path } })
  if (jobErr) console.error('[capture doc] scan not queued for the PC', jobErr.message)

  await logSystemEvent({
    eventType: 'VAULT_UPLOAD',
    tableName: 'document',
    newValue: path,
    metadata: { source: 'capture_doc', pages: files.length },
  })

  revalidatePath('/atelier')
  revalidatePath('/atelier/capture')
  // Back to the day (the phone's home, or the desk Journal), not to the Vault: a scan is an input, the Vault only keeps
  // its file.
  return { ok: true, href: back, queued: !jobErr }
}
