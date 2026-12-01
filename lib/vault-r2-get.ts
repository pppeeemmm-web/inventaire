import 'server-only'

import { S3Client, GetObjectCommand } from '@aws-sdk/client-s3'
import { getSignedUrl } from '@aws-sdk/s3-request-presigner'
import { VAULT_BUCKET } from '@/lib/vault-r2-put'

/** One text file of the Vault bucket (EU endpoint), read on the server. `null` when absent, unreadable or over `maxBytes`. */
export async function vaultR2GetText(key: string, maxBytes = 1024 * 1024): Promise<string | null> {
  const s3 = new S3Client({
    region: 'auto',
    endpoint: `https://${process.env.R2_ACCOUNT_ID ?? ''}.eu.r2.cloudflarestorage.com`,
    credentials: { accessKeyId: process.env.R2_ACCESS_KEY_ID ?? '', secretAccessKey: process.env.R2_SECRET_ACCESS_KEY ?? '' },
  })
  try {
    const obj = await s3.send(new GetObjectCommand({ Bucket: VAULT_BUCKET, Key: key }))
    const bytes = await obj.Body?.transformToByteArray()
    if (!bytes || bytes.length > maxBytes) return null
    return Buffer.from(bytes).toString('utf8')
  } catch {
    return null
  }
}

/**
 * A short-lived link to one Vault file (EU endpoint), signed locally — nothing is fetched. The caller checks first that this
 * person may see the file (the book cover reads: only a key a book they read holds, `document.cover_key`).
 */
export async function vaultR2SignedUrl(key: string, expiresIn = 3600): Promise<string> {
  const s3 = new S3Client({
    region: 'auto',
    endpoint: `https://${process.env.R2_ACCOUNT_ID ?? ''}.eu.r2.cloudflarestorage.com`,
    credentials: { accessKeyId: process.env.R2_ACCESS_KEY_ID ?? '', secretAccessKey: process.env.R2_SECRET_ACCESS_KEY ?? '' },
  })
  return getSignedUrl(s3, new GetObjectCommand({ Bucket: VAULT_BUCKET, Key: key }), { expiresIn })
}
