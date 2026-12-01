/**
 * Minimal R2 S3-compatible PUT/DELETE for non-work uploads (e.g. concept sketches).
 * Mirrors signing logic in app/atelier/works/actions.ts.
 */
import crypto from 'crypto'
import { r2S3Hostname } from '@/lib/r2-s3-host'
import {
  markStorageObject,
  recordStorageObject,
  type StorageObjectClassification,
  type StorageObjectLinkedRef,
} from '@/lib/storage-object-ledger'

export type R2PutObjectLedgerOptions = {
  source?: string
  classification?: StorageObjectClassification
  linkedRefs?: StorageObjectLinkedRef[]
  uploadedBy?: string | null
  metadata?: Record<string, string | number | boolean | null>
}

function r2PutHeaders(buf: Buffer, filename: string, contentType: string): Record<string, string> {
  const account = process.env.R2_ACCOUNT_ID ?? ''
  const accessKey = process.env.R2_ACCESS_KEY_ID!
  const secretKey = process.env.R2_SECRET_ACCESS_KEY!
  const bucket = (process.env.R2_BUCKET ?? 'paintings').trim()
  const host = r2S3Hostname(account)
  const pathname = `/${bucket}/${filename.split('/').map(encodeURIComponent).join('/')}`

  const now = new Date()
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '').slice(0, 15) + 'Z'
  const dateStamp = amzDate.slice(0, 8)
  const bodyHash = crypto.createHash('sha256').update(buf).digest('hex')

  const headers: Record<string, string> = {
    host,
    'content-type': contentType,
    'content-length': String(buf.length),
    'x-amz-date': amzDate,
    'x-amz-content-sha256': bodyHash,
  }

  const sortedKeys = Object.keys(headers).sort()
  const canonicalHeaders = sortedKeys.map((k) => `${k}:${headers[k]}\n`).join('')
  const signedHeaderStr = sortedKeys.join(';')
  const canonicalRequest = ['PUT', pathname, '', canonicalHeaders, signedHeaderStr, bodyHash].join('\n')

  const region = 'auto'
  const service = 's3'
  const credScope = `${dateStamp}/${region}/${service}/aws4_request`
  const strToSign = ['AWS4-HMAC-SHA256', amzDate, credScope,
    crypto.createHash('sha256').update(canonicalRequest).digest('hex')].join('\n')

  const hmac = (key: Buffer | string, data: string) =>
    crypto.createHmac('sha256', key).update(data).digest()

  const sigKey = hmac(hmac(hmac(hmac('AWS4' + secretKey, dateStamp), region), service), 'aws4_request')
  const sig = crypto.createHmac('sha256', sigKey).update(strToSign).digest('hex')

  headers.Authorization =
    `AWS4-HMAC-SHA256 Credential=${accessKey}/${credScope}, SignedHeaders=${signedHeaderStr}, Signature=${sig}`

  return headers
}

export async function r2PutObject(
  buf: Buffer,
  filename: string,
  contentType: string,
  ledger?: R2PutObjectLedgerOptions,
): Promise<void> {
  const account = process.env.R2_ACCOUNT_ID ?? ''
  const bucket = (process.env.R2_BUCKET ?? 'paintings').trim()
  const host = r2S3Hostname(account)
  const url = `https://${host}/${bucket}/${filename.split('/').map(encodeURIComponent).join('/')}`
  const headers = r2PutHeaders(buf, filename, contentType)
  const res = await fetch(url, { method: 'PUT', headers, body: buf as unknown as BodyInit })
  if (!res.ok) {
    const body = await res.text()
    throw new Error(`R2 PUT ${res.status}: ${body}`)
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

export async function r2DeleteObject(filename: string): Promise<void> {
  const account = process.env.R2_ACCOUNT_ID ?? ''
  const secretKey = process.env.R2_SECRET_ACCESS_KEY!
  const accessKey = process.env.R2_ACCESS_KEY_ID!
  const bucket = (process.env.R2_BUCKET ?? 'paintings').trim()
  const host = r2S3Hostname(account)
  const encodedPath = `/${bucket}/${filename.split('/').map(encodeURIComponent).join('/')}`

  const now = new Date()
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '').slice(0, 15) + 'Z'
  const dateStamp = amzDate.slice(0, 8)
  const bodyHash = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'

  const headers: Record<string, string> = {
    host,
    'x-amz-date': amzDate,
    'x-amz-content-sha256': bodyHash,
  }
  const sortedKeys = Object.keys(headers).sort()
  const canonicalHeaders = sortedKeys.map((k) => `${k}:${headers[k]}\n`).join('')
  const signedHeaderStr = sortedKeys.join(';')
  const canonicalRequest = ['DELETE', encodedPath, '', canonicalHeaders, signedHeaderStr, bodyHash].join('\n')

  const region = 'auto'
  const service = 's3'
  const credScope = `${dateStamp}/${region}/${service}/aws4_request`
  const strToSign = ['AWS4-HMAC-SHA256', amzDate, credScope,
    crypto.createHash('sha256').update(canonicalRequest).digest('hex')].join('\n')

  const hmac = (key: Buffer | string, data: string) =>
    crypto.createHmac('sha256', key).update(data).digest()
  const sigKey = hmac(hmac(hmac(hmac('AWS4' + secretKey, dateStamp), region), service), 'aws4_request')
  const sig = crypto.createHmac('sha256', sigKey).update(strToSign).digest('hex')

  headers.Authorization =
    `AWS4-HMAC-SHA256 Credential=${accessKey}/${credScope}, SignedHeaders=${signedHeaderStr}, Signature=${sig}`

  const url = `https://${host}${encodedPath}`
  const res = await fetch(url, { method: 'DELETE', headers })
  if (!res.ok && res.status !== 404) throw new Error(`R2 DELETE ${res.status}: ${await res.text()}`)
  await markStorageObject({
    bucket,
    objectKey: filename,
    status: 'deleted',
    metadata: { source: 'r2DeleteObject', http_status: res.status },
  })
}

/** Server-side COPY inside the bucket (same signing as the works actions' r2Copy). Exported for the move of a locked recording / photo to a fresh key (Kaizen #43 slice 2, journal entry-actions moveLockedFiles). */
export async function r2CopyObject(srcKey: string, dstKey: string): Promise<void> {
  const account = process.env.R2_ACCOUNT_ID ?? ''
  const accessKey = process.env.R2_ACCESS_KEY_ID!
  const secretKey = process.env.R2_SECRET_ACCESS_KEY!
  const bucket = (process.env.R2_BUCKET ?? 'paintings').trim()
  const host = r2S3Hostname(account)
  const encodedPath = `/${bucket}/${dstKey.split('/').map(encodeURIComponent).join('/')}`
  const copySource = `/${bucket}/${srcKey.split('/').map(encodeURIComponent).join('/')}`

  const now = new Date()
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '').slice(0, 15) + 'Z'
  const dateStamp = amzDate.slice(0, 8)
  const bodyHash = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'

  const headers: Record<string, string> = {
    host,
    'x-amz-copy-source': copySource,
    'x-amz-date': amzDate,
    'x-amz-content-sha256': bodyHash,
  }
  const sortedKeys = Object.keys(headers).sort()
  const canonicalHeaders = sortedKeys.map((k) => `${k}:${headers[k]}\n`).join('')
  const signedHeaderStr = sortedKeys.join(';')
  const canonicalRequest = ['PUT', encodedPath, '', canonicalHeaders, signedHeaderStr, bodyHash].join('\n')

  const region = 'auto'
  const service = 's3'
  const credScope = `${dateStamp}/${region}/${service}/aws4_request`
  const strToSign = ['AWS4-HMAC-SHA256', amzDate, credScope,
    crypto.createHash('sha256').update(canonicalRequest).digest('hex')].join('\n')

  const hmac = (key: Buffer | string, data: string) =>
    crypto.createHmac('sha256', key).update(data).digest()
  const sigKey = hmac(hmac(hmac(hmac('AWS4' + secretKey, dateStamp), region), service), 'aws4_request')
  const sig = crypto.createHmac('sha256', sigKey).update(strToSign).digest('hex')

  headers.Authorization =
    `AWS4-HMAC-SHA256 Credential=${accessKey}/${credScope}, SignedHeaders=${signedHeaderStr}, Signature=${sig}`

  const res = await fetch(`https://${host}${encodedPath}`, { method: 'PUT', headers })
  if (!res.ok) throw new Error(`R2 COPY ${res.status}: ${await res.text()}`)
}

/**
 * Soft delete for non-work objects (CLAUDE.md "R2 delete"): copy to `recycle/<YYYY-MM-DD>/<key>`
 * (purged after 90 days by the bucket lifecycle), then delete. If the copy fails (object already
 * gone) the delete still runs, like the works actions' r2SoftDelete.
 */
export async function r2SoftDeleteObject(filename: string): Promise<void> {
  const day = new Date().toISOString().slice(0, 10)
  const dst = `recycle/${day}/${filename}`
  const bucket = (process.env.R2_BUCKET ?? 'paintings').trim()
  let copied = false
  try {
    await r2CopyObject(filename, dst)
    copied = true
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
    console.warn('[r2SoftDeleteObject] copy failed, deleting anyway:', (e as Error).message)
  }
  await r2DeleteObject(filename)
  if (copied) {
    await markStorageObject({ bucket, objectKey: filename, status: 'recycled', metadata: { recycle_key: dst } })
  }
}

/**
 * Thrown when a GET target is absent. Callers finalizing staged keys need to tell
 * "object already consumed" apart from a real R2 failure — a missing staged shot is
 * recoverable (skip it), a 500 is not.
 */
export class R2ObjectNotFound extends Error {
  readonly status = 404
  constructor(readonly objectKey: string) {
    super(`R2 GET 404: ${objectKey}`)
    this.name = 'R2ObjectNotFound'
  }
}

export function isR2ObjectNotFound(e: unknown): boolean {
  if (e instanceof R2ObjectNotFound) return true
  return (
    typeof e === 'object'
    && e !== null
    && (e as { status?: unknown }).status === 404
  )
}

/** SigV4 GET — returns object bytes (used to finalize staged `work-session/*` keys). */
export async function r2GetObjectBuffer(filename: string): Promise<Buffer> {
  const account = process.env.R2_ACCOUNT_ID ?? ''
  const secretKey = process.env.R2_SECRET_ACCESS_KEY!
  const accessKey = process.env.R2_ACCESS_KEY_ID!
  const bucket = (process.env.R2_BUCKET ?? 'paintings').trim()
  const host = r2S3Hostname(account)
  const encodedPath = `/${bucket}/${filename.split('/').map(encodeURIComponent).join('/')}`

  const now = new Date()
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '').slice(0, 15) + 'Z'
  const dateStamp = amzDate.slice(0, 8)
  const bodyHash = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'

  const headers: Record<string, string> = {
    host,
    'x-amz-date': amzDate,
    'x-amz-content-sha256': bodyHash,
  }
  const sortedKeys = Object.keys(headers).sort()
  const canonicalHeaders = sortedKeys.map((k) => `${k}:${headers[k]}\n`).join('')
  const signedHeaderStr = sortedKeys.join(';')
  const canonicalRequest = ['GET', encodedPath, '', canonicalHeaders, signedHeaderStr, bodyHash].join('\n')

  const region = 'auto'
  const service = 's3'
  const credScope = `${dateStamp}/${region}/${service}/aws4_request`
  const strToSign = ['AWS4-HMAC-SHA256', amzDate, credScope,
    crypto.createHash('sha256').update(canonicalRequest).digest('hex')].join('\n')

  const hmac = (key: Buffer | string, data: string) =>
    crypto.createHmac('sha256', key).update(data).digest()
  const sigKey = hmac(hmac(hmac(hmac('AWS4' + secretKey, dateStamp), region), service), 'aws4_request')
  const sig = crypto.createHmac('sha256', sigKey).update(strToSign).digest('hex')

  headers.Authorization =
    `AWS4-HMAC-SHA256 Credential=${accessKey}/${credScope}, SignedHeaders=${signedHeaderStr}, Signature=${sig}`

  const url = `https://${host}${encodedPath}`
  const res = await fetch(url, { method: 'GET', headers })
  if (res.status === 404) throw new R2ObjectNotFound(filename)
  if (!res.ok) throw new Error(`R2 GET ${res.status}: ${await res.text()}`)
  return Buffer.from(await res.arrayBuffer())
}
