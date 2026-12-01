import 'server-only'

import { S3Client, PutObjectCommand, CopyObjectCommand, DeleteObjectCommand } from '@aws-sdk/client-s3'
import { markStorageObject, recordStorageObject } from '@/lib/storage-object-ledger'

/** Vault bucket (documents), EU endpoint only. Same upload as `app/atelier/capture/actions.ts` and
 *  `share-triage/actions.ts` (still their own copies — one R2 helper is stress-test proposal 6). */
export const VAULT_BUCKET = process.env.R2_VAULT_BUCKET ?? 'vault'

function vaultClient(): S3Client {
  const accountId = process.env.R2_ACCOUNT_ID ?? ''
  return new S3Client({
    region: 'auto',
    endpoint: `https://${accountId}.eu.r2.cloudflarestorage.com`,
    credentials: {
      accessKeyId: process.env.R2_ACCESS_KEY_ID ?? '',
      secretAccessKey: process.env.R2_SECRET_ACCESS_KEY ?? '',
    },
  })
}

/**
 * Soft delete in the Vault bucket (as `r2SoftDeleteObject` does in the works bucket): copy to `recycle/<YYYY-MM-DD>/<key>`
 * in the Vault bucket, then delete. If the copy fails (object already gone) the delete still runs. First user: the Test
 * purge (journal_purge_tests `vault_keys`). The Vault screen's own delete stays a plain delete.
 */
export async function vaultR2SoftDelete(key: string): Promise<void> {
  const s3 = vaultClient()
  const dst = `recycle/${new Date().toISOString().slice(0, 10)}/${key}`
  let copied = false
  try {
    await s3.send(new CopyObjectCommand({ Bucket: VAULT_BUCKET, Key: dst, CopySource: `${VAULT_BUCKET}/${key.split('/').map(encodeURIComponent).join('/')}` }))
    copied = true
    await recordStorageObject({
      bucket: VAULT_BUCKET,
      objectKey: dst,
      source: 'vault_soft_delete',
      classification: 'recycle',
      status: 'present',
      linkedRefs: [{ table: 'storage_object_ledger', column: 'object_key', row_id: key, label: 'source' }],
      metadata: { original_key: key },
    })
  // eslint-disable-next-line pem-i18n/no-silent-catch -- same as r2SoftDeleteObject: an object already gone is deleted anyway
  } catch (e) {
    console.warn('[vaultR2SoftDelete] copy failed, deleting anyway:', (e as Error).message)
  }
  await s3.send(new DeleteObjectCommand({ Bucket: VAULT_BUCKET, Key: key }))
  await markStorageObject({ bucket: VAULT_BUCKET, objectKey: key, status: copied ? 'recycled' : 'deleted', metadata: copied ? { recycle_key: dst } : { source: 'vault_soft_delete' } })
}

export async function vaultR2Put(
  key: string,
  body: Buffer,
  contentType: string,
  source: string,
  uploadedBy?: string | null,
  /** The ledger row says « linked to document.storage_path » unless told otherwise (a book cover photo is transient until a book keeps it). */
  ledger?: { classification: 'linked' | 'transient'; linkedRefs?: { table: string; column: string; row_id?: string | number | null }[]; metadata?: Record<string, string | number | boolean | null> },
): Promise<void> {
  const s3 = vaultClient()
  await s3.send(new PutObjectCommand({ Bucket: VAULT_BUCKET, Key: key, Body: body, ContentType: contentType }))
  await recordStorageObject({
    bucket: VAULT_BUCKET,
    objectKey: key,
    sizeBytes: body.length,
    contentType,
    source,
    classification: ledger?.classification ?? 'linked',
    linkedRefs: ledger ? ledger.linkedRefs ?? [] : [{ table: 'document', column: 'storage_path' }],
    uploadedBy,
    ...(ledger?.metadata ? { metadata: ledger.metadata } : {}),
  })
}
