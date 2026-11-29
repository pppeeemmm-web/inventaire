'use server'

// The Test stamp's purge (docs/design/2026-11-29/TestStamp.md step 4; SQL supabase/sql/journal_test_stamp.sql): admin
// only. The database holds every rule — which entries are tests, which are kept (Laboratoire), the delete itself, all or
// nothing (`journal_purge_tests`); this door checks who asks, sends the files the door returns to the R2 recycle bin and
// tells the truth. No path refresh: the stream reads its days again (JOURNAL_DAYS_CHANGED_EVENT).

import { createClient } from '@/lib/supabase/server'
import { logError } from '@/lib/error-reporter/server'
import { r2SoftDeleteObject } from '@/lib/r2-s3-object'
import { vaultR2SoftDelete } from '@/lib/vault-r2-put'

type Err = { error: string }
type Loose = { rpc: (f: string, a: Record<string, unknown>) => any }

export type JournalTestItem = {
  id: number
  day: string
  kind: string
  first_line: string
  voice: boolean
  photo: boolean
  document: boolean
  links: number
  correction: boolean
}
export type JournalTestKept = { id: number; reason: string; day: string; first_line: string }
export type JournalTestList = { count: number; entries: JournalTestItem[]; kept: JournalTestKept[] }

async function adminClient(): Promise<{ error: 'auth' | 'admin_only' } | { loose: Loose }> {
  const supabase = await createClient()
  const [
    {
      data: { user },
    },
    { data: isAdmin },
  ] = await Promise.all([supabase.auth.getUser(), supabase.rpc('is_admin')])
  if (!user) return { error: 'auth' as const }
  if (isAdmin !== true) return { error: 'admin_only' as const }
  return { loose: supabase as unknown as Loose }
}

/** What the purge would remove (dry run). A team member gets `admin_only` (the menu shows nothing then). */
export async function readJournalTests(): Promise<JournalTestList | Err> {
  const who = await adminClient()
  if ('error' in who) return { error: who.error }
  const { data, error } = await who.loose.rpc('journal_purge_tests', { p_dry_run: true })
  if (error) return { error: String(error.message ?? 'purge_read') }
  const r = (data ?? {}) as Partial<JournalTestList>
  return {
    count: Number(r.count ?? 0),
    entries: (r.entries ?? []).map((e) => ({ ...e, id: Number(e.id), day: String(e.day).slice(0, 10), links: Number(e.links ?? 0) })),
    kept: (r.kept ?? []).map((k) => ({ id: Number(k.id), reason: String(k.reason), day: String(k.day ?? '').slice(0, 10), first_line: String(k.first_line ?? '') })),
  }
}

/** The menu's « (n) »: asked of the database (principle 7). Null for a team member or when the read fails. */
export async function countJournalTests(): Promise<number | null> {
  const r = await readJournalTests()
  return 'error' in r ? null : r.count
}

/**
 * Deletes every test entry and what hangs off it (one database call, all or nothing), then sends its files to the R2
 * recycle bin as a photo removal does. `expected` = the count the sheet showed: a different set (someone stamped or
 * un-stamped meanwhile) is refused, never deleted unseen.
 */
export async function purgeJournalTests(expected: number): Promise<{ ok: true; deleted: number; filesFailed: number } | Err> {
  if (!Number.isInteger(expected) || expected <= 0) return { error: 'nothing' }
  const who = await adminClient()
  if ('error' in who) return { error: who.error }
  const before = await readJournalTests()
  if ('error' in before) return before
  if (before.count !== expected) return { error: 'changed' }
  const { data, error } = await who.loose.rpc('journal_purge_tests', { p_dry_run: false })
  if (error) {
    await logError('journal test purge failed', error, { source: 'journal.purgeJournalTests' })
    return { error: String(error.message ?? 'purge') }
  }
  const r = (data ?? {}) as { deleted?: number; r2_keys?: string[] | null; vault_keys?: string[] | null }
  const deleted = Number(r.deleted ?? 0)
  if (deleted === 0) return { error: 'nothing' }
  let filesFailed = 0
  const recycle = async (key: string, run: () => Promise<void>, counts: boolean) => {
    try {
      await run()
    } catch (e) {
      if (counts) filesFailed += 1
      await logError('journal test purge: recycle failed', e, { source: 'journal.purgeJournalTests', metadata: { key } })
    }
  }
  // Works bucket (voice notes, photos — a photo with its thumb), then the Vault bucket (documents), each to its recycle/.
  for (const key of r.r2_keys ?? []) {
    await recycle(key, () => r2SoftDeleteObject(key), true)
    if (key.startsWith('inspiration/')) await recycle(`thumbs/${key}`, () => r2SoftDeleteObject(`thumbs/${key}`), false)
  }
  for (const key of r.vault_keys ?? []) await recycle(key, () => vaultR2SoftDelete(key), true)
  return { ok: true, deleted, filesFailed }
}
