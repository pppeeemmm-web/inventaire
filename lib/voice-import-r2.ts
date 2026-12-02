/**
 * Direct browser → R2 upload of a long imported recording (Voice Memos .m4a over the Server Action body cap).
 * Server only. Doors: `createVoiceImportUrl` + `createVoiceNote` (app/atelier/(portal)/notes/actions.ts).
 * Same bucket (`R2_BUCKET`) and same key layout as a small import: `voice-note/{id}/recording.{ext}`.
 */
import { S3Client, PutObjectCommand, HeadObjectCommand } from '@aws-sdk/client-s3'
import { getSignedUrl } from '@aws-sdk/s3-request-presigner'
import { r2S3Hostname } from '@/lib/r2-s3-host'

export { MAX_VOICE_IMPORT_BYTES } from '@/lib/voice-import-limits'
export const VOICE_IMPORT_ISSUED_SOURCE = 'voice_import_issued'

export const voiceBucket = () => (process.env.R2_BUCKET ?? 'paintings').trim()

function client() {
  return new S3Client({
    region: 'auto',
    endpoint: `https://${r2S3Hostname(process.env.R2_ACCOUNT_ID ?? '')}`,
    credentials: {
      accessKeyId: process.env.R2_ACCESS_KEY_ID ?? '',
      secretAccessKey: process.env.R2_SECRET_ACCESS_KEY ?? '',
    },
  })
}

export function voiceImportKey(id: string, ext: string): string {
  return `voice-note/${id}/recording.${ext}`
}

export async function presignVoicePut(key: string, contentType: string): Promise<string> {
  return getSignedUrl(client(), new PutObjectCommand({ Bucket: voiceBucket(), Key: key, ContentType: contentType }), { expiresIn: 900 })
}

/** Size and type of an object that landed, or null when it is not there. */
export async function headVoiceObject(key: string): Promise<{ size: number; contentType: string } | null> {
  try {
    const h = await client().send(new HeadObjectCommand({ Bucket: voiceBucket(), Key: key }))
    return { size: h.ContentLength ?? 0, contentType: h.ContentType ?? '' }
  // eslint-disable-next-line pem-i18n/no-silent-catch -- a missing object is the answer (null): the door reports `audio_missing`
  } catch {
    return null
  }
}
