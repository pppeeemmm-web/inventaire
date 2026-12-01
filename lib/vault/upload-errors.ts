import type { DictKey } from '@/lib/i18n/dictionary'

/**
 * The Vault upload doors' refusal codes said in words (Kaizen #43 slice 2 security review): a key not issued to this
 * person, a key another paper holds, a key the file ledger could not record. Any other code: null (shown as it is).
 */
const UPLOAD_ERROR_KEYS: Record<string, DictKey> = {
  key_not_issued: 'sp_upload_key_not_issued' as DictKey,
  key_taken: 'sp_upload_key_taken' as DictKey,
  upload_ledger: 'sp_upload_ledger' as DictKey,
}

export function uploadErrorKey(code: string): DictKey | null {
  return UPLOAD_ERROR_KEYS[code] ?? null
}
