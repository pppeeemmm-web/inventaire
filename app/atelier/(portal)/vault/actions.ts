'use server'

// Vault server actions — upload, delete, generate COA.
// Storage: Cloudflare R2 (private vault bucket) via S3-compatible API.
// COA uses pdfkit + qrcode (run: npm install pdfkit qrcode @types/pdfkit @types/qrcode)
// R2:  npm install @aws-sdk/client-s3 @aws-sdk/s3-request-presigner

import { asPrecision, formatAnnee } from '@/lib/dated'
import { createClient, createServiceClient } from '@/lib/supabase/server'
import { nanoid }       from 'nanoid'
import { createHash }   from 'crypto'
import {
  S3Client, PutObjectCommand, DeleteObjectCommand, HeadObjectCommand,
} from '@aws-sdk/client-s3'
import { getSignedUrl as awsGetSignedUrl } from '@aws-sdk/s3-request-presigner'
import { GetObjectCommand } from '@aws-sdk/client-s3'
import { markStorageObject, recordStorageObject } from '@/lib/storage-object-ledger'
import { fileProcessPapers, filesPapers, processOpen } from '@/lib/pipeline/process-papers'
import { STUDIO_CONTACT_ID } from '@/lib/events/event-model'
import { isPageScanKey, scanPageKeys, scanPdfKey } from '@/lib/vault/scan-pages'
import { buildScanPdf } from '@/lib/vault/scan-pdf'
import { logError } from '@/lib/error-reporter/server'
import {
  fromDocument,
  fromOeuvres,
  fromProfiles,
  fromSupport,
  fromTechnique,
  documentId,
  type DocumentRow,
} from '@/lib/vault/vault-client'
import {
  resolveVaultFolder,
  VAULT_ROUTED_FOLDERS,
} from '@/lib/vault/folder-routing'
/** « c. » and decades on a paper's date (CircaAndProvenance.md §6): the shared box posts doc_date_precision / doc_date_circa.
 *  A form without them (older senders) leaves both alone. */
function paperDated(formData: FormData, docDate: string | null): Record<string, unknown> {
  if (!formData.has('doc_date_precision') && !formData.has('doc_date_circa')) return docDate ? {} : { doc_date_precision: null, doc_date_circa: false }
  const p = asPrecision(String(formData.get('doc_date_precision') ?? ''))
  return {
    doc_date_precision: docDate && p && p !== 'day' ? p : null,
    doc_date_circa: !!docDate && formData.get('doc_date_circa') === '1',
  }
}


function asVaultDoc(row: DocumentRow): VaultDoc {
  return row
}

const BUCKET = process.env.R2_VAULT_BUCKET ?? 'vault'

// ── R2 S3 client (private vault bucket) ─────────────────────────────────────
function r2Client() {
  const accountId = process.env.R2_ACCOUNT_ID ?? ''
  return new S3Client({
    region: 'auto',
    endpoint: `https://${accountId}.eu.r2.cloudflarestorage.com`,
    credentials: {
      accessKeyId:     process.env.R2_ACCESS_KEY_ID     ?? '',
      secretAccessKey: process.env.R2_SECRET_ACCESS_KEY ?? '',
    },
  })
}

async function r2Upload(
  key: string,
  body: Buffer,
  contentType: string,
  ledger?: {
    source?: string
    classification?: 'linked' | 'unidentified' | 'transient' | 'recycle' | 'backup' | 'ignored'
    linkedRefs?: Array<{ table: string; column: string; row_id?: string | number | null; label?: string | null }>
    uploadedBy?: string | null
    metadata?: Record<string, string | number | boolean | null>
  },
) {
  const s3 = r2Client()
  await s3.send(new PutObjectCommand({
    Bucket:      BUCKET,
    Key:         key,
    Body:        body,
    ContentType: contentType,
  }))
  await recordStorageObject({
    bucket: BUCKET,
    objectKey: key,
    sizeBytes: body.length,
    contentType,
    source: ledger?.source,
    classification: ledger?.classification,
    linkedRefs: ledger?.linkedRefs,
    uploadedBy: ledger?.uploadedBy,
    metadata: ledger?.metadata,
  })
}

async function r2Delete(key: string) {
  const s3 = r2Client()
  await s3.send(new DeleteObjectCommand({ Bucket: BUCKET, Key: key }))
  await markStorageObject({
    bucket: BUCKET,
    objectKey: key,
    status: 'deleted',
    metadata: { source: 'vault_delete' },
  })
}

async function r2SignedUrl(key: string, expiresIn = 3600): Promise<string> {
  const s3  = r2Client()
  const cmd = new GetObjectCommand({ Bucket: BUCKET, Key: key })
  return awsGetSignedUrl(s3, cmd, { expiresIn })
}

export type VaultResult = { error: string } | { ok: true }
export type UploadResult = { error: string } | { ok: true; doc: VaultDoc }
export type CoaResult    = { error: string } | { ok: true; doc: VaultDoc }

export interface VaultDoc {
  id:           string
  kind:         string | null
  name:         string
  storage_path: string | null
  oeuvre_id:    number | null
  oeuvre_ids:   number[] | null
  contact_id:   number | null
  created_at:   string
  notes:        string | null
  file_size:    number | null
  mime_type:    string | null
  doc_date:     string | null
  /** null = day; month / year / decade (lib/dated.ts). */
  doc_date_precision?: string | null
  doc_date_circa?: boolean
  cert_id:      string | null
  cert_hash:    string | null
  process_id:   string | null
  folder:       string | null
  /** A page-scan's pages (scans/<…>/p01.avif … pNN.avif, scan_page_count.sql); null for every other paper. */
  page_count?:  number | null
  concept_id?:     string | null
  /** 'file' (R2) | 'link' (external_url) | 'local' (local_location, plain text). */
  source?:         string
  external_url?:   string | null
  local_location?: string | null
}

/** Direct browser → R2 uploads (files too large for a Server Action body). */
const MAX_VAULT_UPLOAD_BYTES = 50 * 1024 * 1024

// ── Auth guard helper ─────────────────────────────────────────────────────

async function guardTeam() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'Non authentifié' as const, supabase: null, user: null }
  const { data: isTeam } = await supabase.rpc('is_team')
  if (!isTeam) return { error: 'Accès refusé' as const, supabase: null, user: null }
  return { error: null, supabase, user }
}


// ── Book papers (Bibliothèque) ────────────────────────────────────────────
// A book is a Vault paper with `reading_status`; its one door is `save_reading` (app/atelier/(portal)/library). The Vault
// never edits, moves or deletes one (principle 2: one door per record) and the « Bibliothèque » folder stays put.
const BOOK_REFUSAL = 'Un livre se modifie depuis la Bibliothèque.'
const BOOK_FOLDER = 'Bibliothèque'

type Sb = NonNullable<Awaited<ReturnType<typeof guardTeam>>['supabase']>

/** True when any of these papers is a book (reading_status set). */
async function anyBook(supabase: Sb, ids: string[]): Promise<boolean> {
  if (!ids.length) return false
  const { data } = await fromDocument(supabase).select('id').in('id', ids.map(documentId)).not('reading_status', 'is', null).limit(1)
  return (data?.length ?? 0) > 0
}

/** True when this folder (or one inside it) is the Bibliothèque folder or holds a book. */
async function folderHoldsBook(supabase: Sb, path: string): Promise<boolean> {
  const p = path.trim()
  if (p === BOOK_FOLDER || p.startsWith(`${BOOK_FOLDER}/`)) return true
  const { data } = await fromDocument(supabase)
    .select('id')
    .or(`folder.eq.${p},folder.ilike.${p}/%`)
    .not('reading_status', 'is', null)
    .limit(1)
  return (data?.length ?? 0) > 0
}

/** Moving papers into the Bibliothèque folder is refused too (only the book door files a book there). */
const intoBookFolder = (target: string | null) => !!target && (target === BOOK_FOLDER || target.startsWith(`${BOOK_FOLDER}/`))

/**
 * R2 key for a vault file: `{date}_{type}_{desc}_{uploader}_{serial}_{original}` — one scheme
 * for the Server Action upload and the direct upload, so the Vault reads them the same way.
 */
async function buildVaultObjectKey(
  supabase: NonNullable<Awaited<ReturnType<typeof guardTeam>>['supabase']>,
  user: Awaited<ReturnType<typeof guardTeam>>['user'],
  input: { name: string | null; typeStr: string; docDate: string | null; fileName: string },
): Promise<string> {
  const { data: profile } = await fromProfiles(supabase).select('full_name').eq('id', user?.id ?? '').single()
  const uploader = (profile?.full_name || user?.email?.split('@')[0] || 'User').replace(/\s+/g, '_')
  const { count } = await fromDocument(supabase).select('*', { count: 'exact', head: true })
  // A random part (Kaizen #43 slice 2 review): the count only sees the papers this person reads, so two keys could meet;
  // a key that meets another paper's would overwrite its file. One paper per file is also a rule in the database.
  const serial = `${(count ?? 0) + 1}-${crypto.randomUUID().slice(0, 8)}`
  const dateStr   = input.docDate || new Date().toISOString().slice(0, 10)
  const cleanDesc = (input.name || '').replace(/[^a-zA-Z0-9]/g, '_').slice(0, 30)
  const cleanOrig = input.fileName.replace(/[^a-zA-Z0-9.-]/g, '_')
  // Flat (no « / »): a direct upload is finalized only on a flat key issued here (keyIssuedTo).
  return `${dateStr}_${input.typeStr}_${cleanDesc}_${uploader}_${serial}_${cleanOrig}`.replace(/[/\\]/g, '_')
}

// ── Upload document ───────────────────────────────────────────────────────

export async function uploadDocument(formData: FormData): Promise<UploadResult> {
  const { error: authErr, supabase, user } = await guardTeam()
  if (authErr || !supabase) return { error: authErr ?? 'Auth' }

  const file        = formData.get('file') as File | null
  const name        = (formData.get('name') as string | null)?.trim()      || null
  const kind        = (formData.get('kind') as string | null)?.trim()      || null
  const customKind  = (formData.get('custom_kind') as string | null)?.trim() || null
  const notes       = (formData.get('notes') as string | null)?.trim()     || null
  const doc_date    = (formData.get('doc_date') as string | null)?.trim()  || null
  const docDated    = paperDated(formData, doc_date)
  const folder      = (formData.get('folder') as string | null)?.trim()    || null
  const oeuvre_ids_str = (formData.get('oeuvre_ids') as string | null)    || ''
  
  const concept_id  = (formData.get('concept_id') as string | null)?.trim() || null

  if (!file || file.size === 0) return { error: 'Aucun fichier sélectionné' }

  const typeStr   = (kind === 'custom' ? customKind : kind) || 'autre'
  const finalPath = await buildVaultObjectKey(supabase, user, { name, typeStr, docDate: doc_date, fileName: file.name })
  const docName   = name || file.name

  const buf = Buffer.from(await file.arrayBuffer())
  try {
    await r2Upload(finalPath, buf, file.type, {
      source: 'vault_upload',
      classification: 'linked',
      linkedRefs: [{ table: 'document', column: 'storage_path' }],
      uploadedBy: user?.id ?? null,
      metadata: { document_name: docName, kind: typeStr },
    })
  } catch (e) {
    return { error: `Upload R2 : ${String(e)}` }
  }

  // 4. Handle multiple oeuvre IDs
  const ids = oeuvre_ids_str.split(',').filter(Boolean).map(Number)
  const primaryOeuvreId = ids.length > 0 ? ids[0] : null

  const routedFolder = folder
    || resolveVaultFolder({ kind: typeStr, notes, storage_path: finalPath, name: docName })

  const { data: doc, error: dbErr } = await fromDocument(supabase)
    .insert({
      name:         docName,
      kind:         typeStr,
      notes,
      doc_date:     doc_date || null,
      ...docDated,
      oeuvre_id:    primaryOeuvreId,
      oeuvre_ids:   ids, // Multi-link support
      storage_path: finalPath,
      file_size:    file.size,
      mime_type:    file.type,
      folder:       routedFolder,
      concept_id,
    })
    .select()
    .single()

  if (dbErr) {
    // A key another paper holds (unique index, stream_private_media.sql): its file is that paper's — never deleted here.
    if (dbErr.code !== '23505') await r2Delete(finalPath).catch(() => {})
    return { error: dbErr.code === '23505' ? 'key_taken' : dbErr.message }
  }

  return { ok: true, doc: asVaultDoc(doc) }
}

export async function updateDocument(id: string, formData: FormData): Promise<UploadResult> {
  const { error: authErr, supabase, user } = await guardTeam()
  if (authErr || !supabase) return { error: authErr ?? 'Auth' }
  if (await anyBook(supabase, [id])) return { error: BOOK_REFUSAL }

  const name        = (formData.get('name') as string | null)?.trim()      || null
  const kind        = (formData.get('kind') as string | null)?.trim()      || null
  const customKind  = (formData.get('custom_kind') as string | null)?.trim() || null
  const notes       = (formData.get('notes') as string | null)?.trim()     || null
  const doc_date    = (formData.get('doc_date') as string | null)?.trim()  || null
  const docDated    = paperDated(formData, doc_date)
  const folder      = (formData.get('folder') as string | null)?.trim()    || null
  const oeuvre_ids_str = (formData.get('oeuvre_ids') as string | null)    || ''

  const typeStr = (kind === 'custom' ? customKind : kind) || 'autre'
  const ids     = oeuvre_ids_str.split(',').filter(Boolean).map(Number)
  const primary = ids.length > 0 ? ids[0] : null

  const { data: existing } = await fromDocument(supabase)
    .select('storage_path, notes, name')
    .eq('id', documentId(id))
    .single()

  const folderField = formData.get('folder')
  const explicitFolder = folderField !== null ? (String(folderField).trim() || null) : undefined
  const autoFolder = resolveVaultFolder({
    kind: typeStr,
    notes,
    storage_path: existing?.storage_path ?? null,
    name: name ?? existing?.name ?? null,
  })
  const folderToSave = explicitFolder !== undefined ? explicitFolder : autoFolder

  const { data: doc, error: dbErr } = await fromDocument(supabase)
    .update({
      ...(name != null ? { name } : {}),
      kind:      typeStr,
      notes,
      doc_date:  doc_date || null,
      ...docDated,
      oeuvre_id: primary,
      oeuvre_ids: ids,
      ...(folderToSave !== undefined ? { folder: folderToSave } : {}),
    })
    .eq('id', documentId(id))
    .select()
    .single()

  if (dbErr) return { error: dbErr.message }
  return { ok: true, doc: asVaultDoc(doc) }
}

// ── Delete document ───────────────────────────────────────────────────────

export async function deleteDocument(id: string, storagePath: string | null): Promise<VaultResult> {
  const { error: authErr, supabase } = await guardTeam()
  if (authErr || !supabase) return { error: authErr ?? 'Auth' }
  // A book is deleted from its book page only: the Vault says so instead of a raw foreign-key error.
  if (await anyBook(supabase, [id])) return { error: BOOK_REFUSAL }

  // The row first, its files after (flow review 2026-11-30): a row the database keeps — a Journal entry still points at
  // it (`journal_entry.document_id`, ON DELETE RESTRICT), or the rules refuse — keeps its files too. A page-scan
  // (ScanAvif.scope.md) is read from its own row, never from what the screen sent: every page and its PDF go.
  const { data: gone, error } = await (supabase as unknown as { from: (t: string) => any })
    .from('document').delete().eq('id', documentId(id)).select('storage_path, page_count')
  if (error) return { error: error.message }
  if (!gone?.length) return { error: 'gone' }
  const stored = gone[0] as { storage_path: string | null; page_count: number | null }
  if (isPageScanKey(stored.storage_path)) {
    const keys = [...scanPageKeys(stored.storage_path, stored.page_count), scanPdfKey(stored.storage_path) as string]
    for (const key of keys) await r2Delete(key).catch(() => {})
  } else if (stored.storage_path) {
    // Only the row's own file — never a path the browser sent (it could name another paper's file, a locked one too).
    void storagePath
    await r2Delete(stored.storage_path).catch(() => {})
  }
  return { ok: true }
}

// ── Folder Management ─────────────────────────────────────────────────────

/**
 * Renames a folder by updating the 'folder' field of all documents sharing the prefix.
 * Supports nested renames (e.g., 'Archive/2023' -> 'Archive/2024').
 */
export async function renameFolder(oldPath: string, newPath: string): Promise<VaultResult> {
  const { error: authErr, supabase } = await guardTeam()
  if (authErr || !supabase) return { error: authErr ?? 'Auth' }
  if ((await folderHoldsBook(supabase, oldPath)) || intoBookFolder(newPath)) return { error: BOOK_REFUSAL }

  // 1. Fetch all docs in the old path (and its subfolders)
  const { data: docs, error: fetchErr } = await fromDocument(supabase)
    .select('id, folder')
    .or(`folder.eq.${oldPath},folder.ilike.${oldPath}/%`)

  if (fetchErr) return { error: fetchErr.message }
  if (!docs || docs.length === 0) return { ok: true }

  // 2. Prepare updates
  const updates = (docs ?? []).map((d) => {
    const folder = d.folder ?? ''
    let updatedFolder = newPath
    if (folder.startsWith(oldPath + '/')) {
      updatedFolder = newPath + folder.slice(oldPath.length)
    }
    return { id: d.id, folder: updatedFolder }
  })

  // 3. Batch update
  const results = await Promise.all(
    updates.map((u) => fromDocument(supabase).update({ folder: u.folder }).eq('id', u.id)),
  )
  const upErr = results.find((r) => r.error)?.error
  
  if (upErr) return { error: upErr.message }
  return { ok: true }
}

/**
 * Creates a permanent empty folder by inserting a hidden '.keep' document.
 * This ensures the folder exists in the ramification tree even without user files.
 */
export async function createFolder(path: string): Promise<VaultResult> {
  const { error: authErr, supabase } = await guardTeam()
  if (authErr || !supabase) return { error: authErr ?? 'Auth' }

  // Check if it already exists (virtually)
  const { data: existing } = await fromDocument(supabase)
    .select('id')
    .eq('folder', path)
    .eq('name', '.keep')
    .maybeSingle()

  if (existing) return { ok: true }

  const { error } = await fromDocument(supabase)
    .insert({
      name: '.keep',
      kind: 'system',
      folder: path,
      notes: 'Folder marker',
      mime_type: 'application/x-directory'
    })

  if (error) return { error: error.message }
  return { ok: true }
}

/**
 * Moves one or more documents to a new folder.
 */
export async function moveDocuments(docIds: string[], targetFolder: string | null): Promise<VaultResult> {
  const { error: authErr, supabase } = await guardTeam()
  if (authErr || !supabase) return { error: authErr ?? 'Auth' }

  if (!docIds.length) return { ok: true }
  if (intoBookFolder(targetFolder) || (await anyBook(supabase, docIds))) return { error: BOOK_REFUSAL }

  const { error } = await fromDocument(supabase)
    .update({ folder: targetFolder })
    .in('id', docIds.map(documentId))

  if (error) return { error: error.message }
  return { ok: true }
}

/**
 * Moves a folder (and all nested paths) under a new parent.
 * targetParentPath null = vault root.
 */
export async function moveFolder(sourcePath: string, targetParentPath: string | null): Promise<VaultResult> {
  const trimmed = sourcePath.trim()
  if (!trimmed) return { error: 'Chemin invalide' }

  const name = trimmed.split('/').pop()
  if (!name) return { error: 'Chemin invalide' }

  const parent = targetParentPath?.trim() || null
  if (parent && (parent === trimmed || parent.startsWith(`${trimmed}/`))) {
    return { error: 'Impossible de déplacer un dossier dans lui-même' }
  }

  const newPath = parent ? `${parent}/${name}` : name
  if (newPath === trimmed) return { ok: true }

  return renameFolder(trimmed, newPath)
}

/**
 * Deletes a folder subtree: all documents (and .keep markers) under the path.
 */
export async function deleteFolder(folderPath: string): Promise<VaultResult & { deleted?: number }> {
  const { error: authErr, supabase } = await guardTeam()
  if (authErr || !supabase) return { error: authErr ?? 'Auth' }

  const trimmed = folderPath.trim()
  if (!trimmed) return { error: 'Chemin invalide' }
  if (await folderHoldsBook(supabase, trimmed)) return { error: BOOK_REFUSAL }

  const { data: docs, error: fetchErr } = await fromDocument(supabase)
    .select('id, storage_path, name')
    .or(`folder.eq.${trimmed},folder.ilike.${trimmed}/%`)

  if (fetchErr) return { error: fetchErr.message }
  if (!docs?.length) return { ok: true, deleted: 0 }

  let deleted = 0
  for (const d of docs) {
    const res = await deleteDocument(d.id, d.storage_path)
    if ('error' in res) return { error: res.error }
    deleted++
  }
  return { ok: true, deleted }
}

/** Moves routed kinds into COA / Invoices / Consignment and ensures those folders exist. */
export async function reconcileVaultFolders(): Promise<VaultResult & { updated?: number }> {
  const { error: authErr, supabase } = await guardTeam()
  if (authErr || !supabase) return { error: authErr ?? 'Auth' }

  for (const f of VAULT_ROUTED_FOLDERS) {
    const ensured = await createFolder(f)
    if ('error' in ensured) return ensured
  }

  const { data: docs, error: fetchErr } = await fromDocument(supabase)
    .select('id, kind, folder, notes, storage_path, name, reading_status')

  if (fetchErr) return { error: fetchErr.message }
  if (!docs?.length) return { ok: true, updated: 0 }

  let updated = 0
  for (const d of docs) {
    const target = resolveVaultFolder(d)
    if (!target || d.folder === target) continue
    const { error } = await fromDocument(supabase)
      .update({ folder: target })
      .eq('id', d.id)
    if (error) return { error: error.message }
    updated++
  }

  return { ok: true, updated }
}

export async function renameDocument(id: string, newName: string): Promise<VaultResult> {
  const { error: authErr, supabase } = await guardTeam()
  if (authErr || !supabase) return { error: authErr ?? 'Auth' }
  if (await anyBook(supabase, [id])) return { error: BOOK_REFUSAL }

  const { error } = await fromDocument(supabase)
    .update({ name: newName })
    .eq('id', documentId(id))

  if (error) return { error: error.message }
  return { ok: true }
}


// ── Generate signed download URL ──────────────────────────────────────────

// ── Direct upload (browser → R2) for files over the Server Action body limit ─

/**
 * Step 1: presigned PUT for one vault file. The browser uploads the bytes straight to R2, so
 * the file never passes through a Vercel function (4.5 MB body cap). Needs a CORS rule on the
 * vault bucket allowing PUT from the app origin.
 */
export async function createVaultUploadUrl(input: {
  fileName: string
  contentType: string
  size: number
  name?: string | null
  kind?: string | null
  docDate?: string | null
}): Promise<{ error: string } | { ok: true; key: string; url: string }> {
  const { error: authErr, supabase, user } = await guardTeam()
  if (authErr || !supabase) return { error: authErr ?? 'Auth' }
  if (!input.fileName || !(input.size > 0)) return { error: 'Aucun fichier sélectionné' }
  if (input.size > MAX_VAULT_UPLOAD_BYTES) {
    return { error: `Fichier trop lourd (max ${MAX_VAULT_UPLOAD_BYTES / 1024 / 1024} Mo) — ajoutez plutôt un lien.` }
  }
  const typeStr = input.kind?.trim() || 'autre'
  const key = await buildVaultObjectKey(supabase, user, {
    name: input.name?.trim() || null, typeStr, docDate: input.docDate?.trim() || null, fileName: input.fileName,
  })
  const url = await awsGetSignedUrl(
    r2Client(),
    new PutObjectCommand({ Bucket: BUCKET, Key: key, ContentType: input.contentType || 'application/octet-stream' }),
    { expiresIn: 900 },
  )
  // Kaizen #43 slice 2 review: the key is issued to this person — `finalizeVaultUpload` accepts only a key issued here.
  // Written here, not best-effort: without it the upload could not be finalized — no URL then.
  const { error: issueErr } = await (createServiceClient() as unknown as { from: (t: string) => any })
    .from('storage_object_ledger')
    .upsert({ provider: 'r2', bucket: BUCKET, object_key: key, status: 'missing', source: 'vault_upload_issued', classification: 'unidentified', linked_refs: [], uploaded_by: user?.id ?? null, metadata: { issued: true }, last_seen_at: new Date().toISOString() }, { onConflict: 'bucket,object_key' })
  if (issueErr) {
    await logError('vault: upload key not recorded', issueErr, { source: 'vault.createVaultUploadUrl' })
    return { error: 'upload_ledger' }
  }
  return { ok: true, key, url }
}

/** Step 2: after the browser PUT succeeds, check the object really landed and record it. */
export async function finalizeVaultUpload(input: {
  key: string
  name: string
  kind?: string | null
  notes?: string | null
  docDate?: string | null
  conceptId?: string | null
}): Promise<UploadResult> {
  const { error: authErr, supabase, user } = await guardTeam()
  if (authErr || !supabase || !user) return { error: authErr ?? 'Auth' }
  // Kaizen #43 slice 2 review: only a key `createVaultUploadUrl` issued to this person (flat, no folder: never a scan
  // page, research or card key: those are never issued here), so no one finalizes a row onto another paper's file and
  // reads or deletes it.
  if (!input.key || !(await keyIssuedTo(input.key, user.id))) return { error: 'key_not_issued' }

  let size: number
  let contentType: string
  try {
    const head = await r2Client().send(new HeadObjectCommand({ Bucket: BUCKET, Key: input.key }))
    size = head.ContentLength ?? 0
    contentType = head.ContentType ?? 'application/octet-stream'
  } catch {
    return { error: 'Fichier introuvable dans le stockage — envoi interrompu ?' }
  }
  // The key was issued to this person (checked above): the file is theirs, a too-large one is deleted.
  if (size > MAX_VAULT_UPLOAD_BYTES) {
    await r2Delete(input.key).catch(() => {})
    return { error: 'Fichier trop lourd' }
  }
  // One paper per file (unique index): a key another paper holds is refused, and that file is never touched.
  const typeStr = input.kind?.trim() || 'autre'
  const docName = input.name.trim() || input.key
  const notes = input.notes?.trim() || null
  const { data: doc, error: dbErr } = await fromDocument(supabase)
    .insert({
      name:         docName,
      kind:         typeStr,
      notes,
      doc_date:     input.docDate?.trim() || null,
      storage_path: input.key,
      file_size:    size,
      mime_type:    contentType,
      folder:       resolveVaultFolder({ kind: typeStr, notes, storage_path: input.key, name: docName }),
      concept_id:   input.conceptId || null,
    })
    .select()
    .single()
  if (dbErr) {
    if (dbErr.code === '23505') return { error: 'key_taken' }
    await r2Delete(input.key).catch(() => {})
    return { error: dbErr.message }
  }
  await recordStorageObject({
    bucket: BUCKET,
    objectKey: input.key,
    sizeBytes: size,
    contentType,
    source: 'vault_upload_direct',
    classification: 'linked',
    linkedRefs: [{ table: 'document', column: 'storage_path' }],
    uploadedBy: user?.id ?? null,
    metadata: { document_name: docName, kind: typeStr },
  })
  return { ok: true, doc: asVaultDoc(doc) }
}

/** The file ledger (admin-read only; service key here) says this key was issued to this person for a Vault upload. */
async function keyIssuedTo(key: string, userId: string): Promise<boolean> {
  // A flat key, issued by `createVaultUploadUrl` (source) to this person: a ledger row of another source (a scan's PDF
  // made when someone opened it, a page, a card) never counts, even when it names this person (security review B1).
  if (!key || key.includes('/')) return false
  const { data } = await (createServiceClient() as unknown as { from: (t: string) => any })
    .from('storage_object_ledger').select('uploaded_by, source').eq('bucket', BUCKET).eq('object_key', key).maybeSingle()
  return !!data && data.uploaded_by === userId && data.source === 'vault_upload_issued'
}

export async function getSignedUrl(storagePath: string): Promise<{ url: string } | { error: string }> {
  const { error: authErr, supabase } = await guardTeam()
  if (authErr || !supabase) return { error: authErr ?? 'Auth' }
  // Kaizen #43 slice 2: a file is signed only when this person reads its paper (a locked paper is its author's only) —
  // for a page-scan, any page or the PDF of a scan whose row they read.
  const page = /^(scans\/[^/]+)\/(p\d+\.avif|scan\.pdf)$/.exec(storagePath)
  const candidates = page ? [storagePath, `${page[1]}/p01.avif`] : [storagePath]
  const { data: held } = await fromDocument(supabase).select('id').in('storage_path', candidates).limit(1)
  if (!held?.length) return { error: 'NOT_FOUND' }

  try {
    const url = await r2SignedUrl(storagePath, 3600)
    return { url }
  } catch (e) {
    return { error: `Signed URL failed: ${String(e)}` }
  }
}

const TEXT_PREVIEW_MAX_BYTES = 512 * 1024
const TEXT_PREVIEW_MAX_CHARS = 20_000

/** First characters of a vault text file (.txt, .md, .csv) for the detail panel (TODO B10).
 *  Read on the server, so no bucket CORS and the UTF-8 accents decode right. */
export async function getDocumentTextPreview(
  storagePath: string,
): Promise<{ text: string; truncated: boolean } | { error: string }> {
  const { error: authErr, supabase } = await guardTeam()
  if (authErr || !supabase) return { error: authErr ?? 'Auth' }

  const { data: doc, error } = await fromDocument(supabase)
    .select('file_size')
    .eq('storage_path', storagePath)
    .limit(1)
    .maybeSingle()
  if (error) return { error: error.message }
  if (!doc) return { error: 'NOT_FOUND' }
  if (doc.file_size != null && doc.file_size > TEXT_PREVIEW_MAX_BYTES) return { error: 'TOO_LARGE' }

  try {
    // Vault bucket, not the images bucket (`r2GetObjectBuffer` reads R2_BUCKET).
    const obj = await r2Client().send(new GetObjectCommand({ Bucket: BUCKET, Key: storagePath }))
    const bytes = await obj.Body?.transformToByteArray()
    if (!bytes) return { error: 'EMPTY' }
    if (bytes.length > TEXT_PREVIEW_MAX_BYTES) return { error: 'TOO_LARGE' }
    const buf = Buffer.from(bytes)
    const all = buf.toString('utf8')
    return { text: all.slice(0, TEXT_PREVIEW_MAX_CHARS), truncated: all.length > TEXT_PREVIEW_MAX_CHARS }
  } catch (e) {
    return { error: `Read failed: ${String(e)}` }
  }
}

// ── Generate Certificate of Authenticity ─────────────────────────────────

/** `copy`: an edition's copy (« épreuve 7/30 »), printed beside the title; the certificate hash stays the work's (lib/coa-verify.ts). */
export async function generateCOA(oeuvreId: number, copy?: string | null): Promise<CoaResult> {
  const { error: authErr, supabase, user } = await guardTeam()
  if (authErr || !supabase) return { error: authErr ?? 'Auth' }

  // Fetch work data
  // annee_precision / annee_circa come with circa_dates.sql: typed by hand until gen:types runs after it is live.
  type CoaWork = {
    OeuvreID: number; Titre: string | null; Année: string | null; annee_precision: string | null; annee_circa: boolean | null
    Technique: number | null; Support: number | null; Hauteur: string | null; Largeur: string | null; Profondeur: string | null
    txtImageNameLink: string | null
  }
  const { data: oRow, error: fetchErr } = await fromOeuvres(supabase)
    .select('OeuvreID, Titre, "Année", annee_precision, annee_circa, Technique, Support, Hauteur, Largeur, Profondeur, txtImageNameLink' as 'OeuvreID')
    .eq('OeuvreID', oeuvreId)
    .single()
  const o = oRow as unknown as CoaWork | null

  if (fetchErr || !o) return { error: 'Œuvre introuvable' }

  // Fetch technique / support labels
  const [{ data: techRow }, { data: suppRow }] = await Promise.all([
    o.Technique ? fromTechnique(supabase).select('Technique').eq('TechniqueID', o.Technique).single() : Promise.resolve({ data: null }),
    o.Support   ? fromSupport(supabase).select('Support').eq('SupportID', o.Support).single()         : Promise.resolve({ data: null }),
  ])

  const techLabel = (techRow as { Technique: string } | null)?.Technique ?? ''
  const suppLabel = (suppRow as { Support: string }   | null)?.Support   ?? ''

  const dims = o.Hauteur && o.Largeur
    ? `${o.Hauteur} × ${o.Largeur}${o.Profondeur ? ` × ${o.Profondeur}` : ''} cm`
    : null

  // Certificate identifiers
  const certId   = `PEM-${oeuvreId}-${nanoid(8).toUpperCase()}`
  const hashData = `${certId}|${oeuvreId}|${o.Titre ?? ''}|${o.Année ?? ''}|${techLabel}|${dims ?? ''}`
  const certHash = createHash('sha256').update(hashData).digest('hex')

  // Fetch work image and convert to JPEG (pdfkit only handles JPEG/PNG/GIF, not AVIF/WebP)
  let imageBuffer: Buffer | null = null
  if (o.txtImageNameLink) {
    try {
      const base   = (process.env.NEXT_PUBLIC_R2_PUBLIC_URL ?? '').replace(/\/$/, '')
      const imgPath = o.txtImageNameLink.split('/').map(encodeURIComponent).join('/')
      const imgUrl  = `${base}/${imgPath}`
      const res = await fetch(imgUrl, { signal: AbortSignal.timeout(8000) })
      if (res.ok) {
        const raw = Buffer.from(await res.arrayBuffer())
        // Convert any format (AVIF, WebP, etc.) to JPEG for pdfkit compatibility
        const sharp = (await import('sharp')).default
        imageBuffer = await sharp(raw).jpeg({ quality: 85 }).toBuffer()
      } else {
        console.warn(`COA image fetch failed: ${res.status} ${imgUrl}`)
      }
    } catch (e) {
      console.warn(`COA image fetch/convert error: ${e}`)
    }
  }

  // Build PDF
  let pdfBuffer: Buffer
  try {
    pdfBuffer = await buildCoaPdf({
      certId, certHash, imageBuffer,
      titre:     copy ? `${o.Titre ?? 'Sans titre'} — ${copy}` : (o.Titre ?? 'Sans titre'),
      // Printed as the catalogue reads it (« c. 1999 », « années 1990 »); the hash above keeps the raw « Année »
      // (lib/coa-verify.ts recomputes it from the stored value).
      année:     o.Année ? formatAnnee(o.Année, (o as { annee_precision?: string | null }).annee_precision, (o as { annee_circa?: boolean | null }).annee_circa, 'fr-FR') : '',
      technique: techLabel,
      support:   suppLabel,
      dims:      dims ?? '',
      oeuvreId,
    })
  } catch (e) {
    return { error: `Génération PDF : ${String(e)}` }
  }

  // Upload to R2 vault
  const filename = `COA_${certId}.pdf`
  try {
    await r2Upload(filename, pdfBuffer, 'application/pdf', {
      source: 'coa',
      classification: 'linked',
      linkedRefs: [
        { table: 'document', column: 'storage_path' },
        { table: 'Oeuvres', column: 'OeuvreID', row_id: oeuvreId },
      ],
      uploadedBy: user?.id ?? null,
      metadata: { cert_id: certId },
    })
  } catch (e) {
    return { error: `Upload COA R2 : ${String(e)}` }
  }

  // Insert document record
  const { data: doc, error: dbErr } = await fromDocument(supabase)
    .insert({
      name:         filename,
      kind:         'coa',
      folder:       resolveVaultFolder({ kind: 'coa', storage_path: filename, name: filename }),
      oeuvre_id:    oeuvreId,
      storage_path: filename,
      file_size:    pdfBuffer.length,
      mime_type:    'application/pdf',
      cert_id:      certId,
      cert_hash:    certHash,
      notes:        `Certificat d'authenticité — ${o.Titre ?? 'Sans titre'}${copy ? ` — ${copy}` : ''} (${o.Année ? formatAnnee(o.Année, (o as { annee_precision?: string | null }).annee_precision, (o as { annee_circa?: boolean | null }).annee_circa, 'fr-FR') : ''})`,
    })
    .select()
    .single()

  if (dbErr) return { error: dbErr.message }
  return { ok: true, doc: asVaultDoc(doc) }
}

// ── PDF builder (pdfkit) ──────────────────────────────────────────────────

interface CoaData {
  certId:     string
  certHash:   string
  imageBuffer: Buffer | null
  titre:      string
  année:      string
  technique:  string
  support:    string
  dims:       string
  oeuvreId:   number
}

async function buildCoaPdf(data: CoaData): Promise<Buffer> {
  // Dynamic import so the module is only loaded server-side
  const PDFDocument = (await import('pdfkit')).default
  const QRCode      = await import('qrcode')

  const { certId, certHash, imageBuffer, titre, année, technique, support, dims } = data

  // Generate QR code synchronously BEFORE opening the PDF stream
  const siteOrigin = (process.env.NEXT_PUBLIC_SITE_URL || process.env.NEXT_PUBLIC_APP_URL || 'https://pem.studio').replace(/\/$/, '')
  const qrText = `${siteOrigin}/verify/${certId}`
  const qrBuf: Buffer = await QRCode.toBuffer(qrText, { type: 'png', width: 72, margin: 1 })

  return new Promise((resolve, reject) => {
    const doc    = new PDFDocument({ size: 'A4', margin: 60 })
    const chunks: Buffer[] = []
    doc.on('data',  (c: Buffer) => chunks.push(c))
    doc.on('end',   () => resolve(Buffer.concat(chunks)))
    doc.on('error', reject)

    const W   = 595 - 120  // usable width (A4 = 595pt, margins 60 each side)
    const col = 60          // left margin

    // ── Header ──────────────────────────────────────────────────
    doc.fontSize(9).fillColor('#999999')
       .text('CERTIFICAT D\'AUTHENTICITÉ', col, 60, { characterSpacing: 2 })

    doc.fontSize(22).fillColor('#1a1a1a')
       .text('the pem workshop', col, 76)

    doc.moveTo(col, 110).lineTo(col + W, 110).lineWidth(0.5).strokeColor('#cccccc').stroke()

    let y = 124

    // ── Work image — full-width top ──────────────────────────────
    if (imageBuffer) {
      try {
        // Cap at 200pt tall to leave room for all content on one A4 page
        const maxW = W, maxH = 200
        doc.image(imageBuffer, col, y, { fit: [maxW, maxH], align: 'center' })
        y += maxH + 14
      } catch (e) {
        console.warn('COA image embed failed:', e)
      }
    }

    // ── Work metadata ────────────────────────────────────────────
    doc.fontSize(18).fillColor('#1a1a1a').text(titre, col, y, { width: W })
    y += 28

    const metaParts: string[] = []
    if (année)     metaParts.push(année)
    if (technique) metaParts.push(technique + (support ? `, ${support}` : ''))
    if (dims)      metaParts.push(dims)

    if (metaParts.length) {
      doc.fontSize(10).fillColor('#666666').text(metaParts.join('  ·  '), col, y, { width: W })
      y += 18 + 16
    } else {
      y += 16
    }

    doc.moveTo(col, y).lineTo(col + W, y).lineWidth(0.5).strokeColor('#e0e0e0').stroke()
    y += 18

    // ── Authenticity statement ────────────────────────────────────
    doc.fontSize(9).fillColor('#333333').text(
      'Je soussigné, Pierre Emmanuel Moulin, certifie que cette œuvre est une création originale ' +
      'de ma main et qu\'elle est authentique. Ce certificat est délivré à titre de garantie ' +
      'd\'authenticité et accompagne l\'œuvre de manière permanente.',
      col, y, { width: W, align: 'justify', lineGap: 3 }
    )
    y += 64

    // ── Signature block ───────────────────────────────────────────
    const today = new Date().toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })
    doc.fontSize(9).fillColor('#888888').text('Marseille, ' + today, col, y)
    y += 30
    doc.moveTo(col, y).lineTo(col + 160, y).lineWidth(0.5).strokeColor('#bbbbbb').stroke()
    y += 8
    doc.fontSize(8).fillColor('#aaaaaa').text('Signature de l\'artiste', col, y)

    y += 40
    doc.moveTo(col, y).lineTo(col + W, y).lineWidth(0.5).strokeColor('#e0e0e0').stroke()
    y += 18

    // ── Certificate identifier block ──────────────────────────────
    doc.fontSize(8).fillColor('#aaaaaa')
       .text('RÉFÉRENCE DU CERTIFICAT', col, y, { characterSpacing: 1.5 })
    y += 14
    doc.fontSize(10).fillColor('#1a1a1a').font('Courier')
       .text(certId, col, y)
    y += 16
    doc.fontSize(7).fillColor('#aaaaaa').font('Helvetica')
       .text('EMPREINTE CRYPTOGRAPHIQUE (SHA-256)', col, y, { characterSpacing: 1 })
    y += 12
    doc.fontSize(7).fillColor('#555555').font('Courier')
       .text(certHash, col, y, { width: W - 90, lineGap: 2 })

    // ── QR code — synchronous, buffer pre-generated above ────────
    try { doc.image(qrBuf, col + W - 72, y - 14, { width: 72 }) } catch {}
    doc.fontSize(6).fillColor('#aaaaaa').font('Helvetica')
       .text('Vérification', col + W - 72, y + 60, { width: 72, align: 'center', lineBreak: false })

    // ── Footer — drawn last, anchored to bottom of page ───────────
    const pageH   = 842
    const footerY = pageH - 54
    doc.moveTo(col, footerY).lineTo(col + W, footerY).lineWidth(0.3).strokeColor('#e0e0e0').stroke()
    doc.fontSize(7).fillColor('#cccccc').font('Helvetica')
       .text(
         'Ce document est un certificat d\'authenticité officiel. Toute falsification est un délit.',
         col, footerY + 6, { width: W, align: 'center', lineBreak: false }
       )

    doc.end()
  })
}

// ── A paper attached to its dossier (pipeline process) — Kaizen, Pem 2026-11-30 ─────────────────────────────────────

/** A dossier a paper can be attached to: every process — applications, exhibitions, collaborations, editions, events…
 *  (Pem 2026-11-30 GO). `files`: whether attaching files the paper (applications only, lib/pipeline/process-papers.ts). */
export type ProcessChoice = { id: string; nom: string; type: string | null; statut: string | null; open: boolean; files: boolean }

/** The paper's current dossier and the dossiers to choose from: open ones first, then by name. */
export async function processChoicesFor(docId: string): Promise<{ ok: true; current: string | null; choices: ProcessChoice[] } | { error: string }> {
  const { error: authErr, supabase } = await guardTeam()
  if (authErr || !supabase) return { error: authErr ?? 'Auth' }
  const loose = supabase as unknown as { from: (t: string) => any }
  const [{ data: doc, error: dErr }, { data: procs, error: pErr }] = await Promise.all([
    loose.from('document').select('id, process_id').eq('id', String(docId)).maybeSingle(),
    loose.from('suivi_process').select('id, nom, type, statut').order('nom').limit(500),
  ])
  if (dErr || pErr) return { error: (dErr ?? pErr).message }
  if (!doc) return { error: 'gone' }
  const choices = ((procs ?? []) as Array<{ id: string; nom: string | null; type: string | null; statut: string | null }>)
    .map((p) => ({ id: String(p.id), nom: String(p.nom ?? ''), type: p.type, statut: p.statut, open: processOpen(p.statut), files: filesPapers(p.type) }))
    .sort((a, b) => Number(b.open) - Number(a.open) || a.nom.localeCompare(b.nom))
  return { ok: true, current: (doc as { process_id: string | null }).process_id ?? null, choices }
}

/**
 * Attach a Vault paper to its dossier (null = detach) — any kind of dossier. The person: the dossier's contact when the
 * paper has none, so the paper shows as a link on that person's page. The folder: only an application's papers follow its
 * status (Applications/Pending or /Past), only from the Vault root or an Applications folder; an exhibition's, an
 * edition's, an event's papers stay where they are (`files: false`; lib/pipeline/process-papers.ts). Detaching leaves
 * the person and the folder as they are. Returns the paper as stored now.
 */
export async function attachDocumentToProcess(
  docId: string,
  processId: string | null,
): Promise<{ ok: true; processId: string | null; contactId: number | null; folder: string | null; moved: number; files: boolean; papersError?: string } | { error: string }> {
  const { error: authErr, supabase } = await guardTeam()
  if (authErr || !supabase) return { error: authErr ?? 'Auth' }
  const loose = supabase as unknown as { from: (t: string) => any }
  const id = String(docId)
  const { data: doc, error: dErr } = await loose.from('document').select('id, contact_id, folder').eq('id', id).maybeSingle()
  if (dErr) return { error: dErr.message }
  if (!doc) return { error: 'gone' }
  const patch: Record<string, unknown> = { process_id: processId }
  let files = false
  if (processId) {
    const { data: proc, error: pErr } = await loose.from('suivi_process').select('id, contact_id, type').eq('id', processId).maybeSingle()
    if (pErr) return { error: pErr.message }
    if (!proc) return { error: 'gone' }
    files = filesPapers((proc as { type: string | null }).type)
    const contactId = (proc as { contact_id: number | null }).contact_id
    // An event's contact is its place; an open studio's place is Pem's own card, which would only put the paper on his
    // own page: left out.
    if ((doc as { contact_id: number | null }).contact_id == null && contactId != null && contactId !== STUDIO_CONTACT_ID) patch.contact_id = contactId
  }
  const { data: up, error: uErr } = await loose.from('document').update(patch).eq('id', id).select('id')
  if (uErr) return { error: uErr.message }
  if (!up?.length) return { error: 'gone' }
  let papersError: string | undefined
  let moved = 0
  if (processId) {
    const filed = await fileProcessPapers(supabase, processId)
    if ('error' in filed) papersError = filed.error
    else moved = filed.moved
  }
  // The paper as stored now (its folder may have moved). If that read fails, what this door wrote stands in — never
  // a blank row that would read as « detached ».
  const was = doc as { contact_id: number | null; folder: string | null }
  const { data: now, error: nErr } = await loose.from('document').select('process_id, contact_id, folder').eq('id', id).maybeSingle()
  const row = (!nErr && now
    ? now
    : { process_id: processId, contact_id: (patch.contact_id as number | undefined) ?? was.contact_id, folder: was.folder }) as {
    process_id: string | null
    contact_id: number | null
    folder: string | null
  }
  return { ok: true, processId: row.process_id ?? null, contactId: row.contact_id ?? null, folder: row.folder ?? null, moved, files, ...(papersError ? { papersError } : {}) }
}

// ── A page-scan's pages and its PDF (ScanAvif.scope.md) ─────────────────────────────────────────────────────────────

/** The scan as stored: a page-scan (its pages, signed, in order) or any other paper (its one file, signed). */
async function readScanRow(docId: string): Promise<
  | { error: string }
  | { supabase: Awaited<ReturnType<typeof createClient>>; storagePath: string | null; pageCount: number | null; userId: string | null }
> {
  const { error: authErr, supabase, user } = await guardTeam()
  if (authErr || !supabase) return { error: authErr ?? 'Auth' }
  const { data, error } = await (supabase as unknown as { from: (t: string) => any })
    .from('document').select('storage_path, page_count').eq('id', documentId(docId)).maybeSingle()
  if (error) return { error: error.message }
  if (!data) return { error: 'gone' }
  const row = data as { storage_path: string | null; page_count: number | null }
  return { supabase, storagePath: row.storage_path, pageCount: row.page_count, userId: user?.id ?? null }
}

/**
 * « Ouvrir » on a scan: a page-scan answers its pages (signed, in order, for one hour); any other paper — an old PDF
 * scan, a shared file — answers its own file. Keys come from the row's page count, never from a listing.
 */
export async function scanPages(docId: string): Promise<{ ok: true; pages: string[] } | { ok: true; file: string } | { error: string }> {
  const r = await readScanRow(docId)
  if ('error' in r) return r
  try {
    if (isPageScanKey(r.storagePath)) {
      const keys = scanPageKeys(r.storagePath, r.pageCount)
      if (!keys.length) return { error: 'pages' }
      return { ok: true, pages: await Promise.all(keys.map((k) => r2SignedUrl(k, 3600))) }
    }
    if (!r.storagePath) return { error: 'no_file' }
    return { ok: true, file: await r2SignedUrl(r.storagePath, 3600) }
  } catch (e) {
    await logError('scan pages: signed URLs failed', e, { source: 'vault.scanPages', metadata: { docId: String(docId) } })
    return { error: `Signed URL failed: ${String(e)}` }
  }
}

/**
 * « PDF » on a page-scan: made once from its pages, kept beside them (`scans/<…>/scan.pdf`; the pages never change, so
 * it never goes stale — the lead, 2026-11-30), then signed. Any other paper answers its own file.
 */
export async function scanPdf(docId: string): Promise<{ ok: true; url: string } | { error: string }> {
  const r = await readScanRow(docId)
  if ('error' in r) return r
  try {
    if (!isPageScanKey(r.storagePath)) {
      if (!r.storagePath) return { error: 'no_file' }
      return { ok: true, url: await r2SignedUrl(r.storagePath, 3600) }
    }
    const pdfKey = scanPdfKey(r.storagePath) as string
    const s3 = r2Client()
    const made = await s3.send(new HeadObjectCommand({ Bucket: BUCKET, Key: pdfKey })).then(() => true, () => false)
    if (!made) {
      const keys = scanPageKeys(r.storagePath, r.pageCount)
      if (!keys.length) return { error: 'pages' }
      const pages: Buffer[] = []
      for (const key of keys) {
        const obj = await s3.send(new GetObjectCommand({ Bucket: BUCKET, Key: key }))
        pages.push(Buffer.from(await (obj.Body as { transformToByteArray: () => Promise<Uint8Array> }).transformToByteArray()))
      }
      const pdf = await buildScanPdf(pages)
      await r2Upload(pdfKey, pdf, 'application/pdf', {
        source: 'scan_pdf',
        classification: 'linked',
        linkedRefs: [{ table: 'document', column: 'storage_path', row_id: String(documentId(docId)), label: 'scan_pdf' }],
        uploadedBy: r.userId,
        metadata: { pages: keys.length },
      })
    }
    return { ok: true, url: await r2SignedUrl(pdfKey, 3600) }
  } catch (e) {
    await logError('scan PDF: not made', e, { source: 'vault.scanPdf', metadata: { docId: String(docId) } })
    return { error: `PDF failed: ${String(e)}` }
  }
}
