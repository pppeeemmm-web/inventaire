'use server'

// Bibliothèque — the doors (docs/archive/design/2026-11-30/ReadingList.md, SQL supabase/sql/bibliotheque.sql, live 2026-11-30).
// ONE door writes a book: `save_reading(p_id, p, p_entry)` (team only; the paper, its author card and the Journal link,
// all or nothing; a key left out of `p` keeps its stored value). The app passes the request and says a refusal in words
// (a code the screen translates, `libraryErrorText`); it never answers « ok » when nothing changed (principle 3).
// No whole-Atelier refresh (principle 6): the screen reads the book again.

import { createClient } from '@/lib/supabase/server'
import { logError } from '@/lib/error-reporter/server'
import { COVER_KEY_RE } from '@/lib/library/cover-reading'
import { VAULT_BUCKET, vaultR2SoftDelete } from '@/lib/vault-r2-put'
import { linkStorageObject } from '@/lib/storage-object-ledger'
import {
  isAcquisition,
  isReadingKind,
  isReadingStatus,
  type Book,
  type BookInput,
} from '@/lib/library/books'
import { searchBooks, toBook } from '@/lib/library/read'
import { saveExpense, deleteExpense } from '@/app/atelier/(portal)/fiscal/expense-actions'

type Err = { error: string }
export type SaveBookResult = { ok: true; created: boolean; book: Book } | { unchanged: true; book: Book } | Err

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Keeps only the keys `save_reading` knows, typed; a key left out is not sent (an edit keeps the stored value). */
function cleanInput(input: BookInput): Record<string, unknown> | Err {
  const p: Record<string, unknown> = {}
  if ('name' in input) p.name = String(input.name ?? '').trim().slice(0, 300)
  if ('kind' in input) {
    if (!isReadingKind(input.kind)) return { error: 'bad_kind' }
    p.kind = input.kind
  }
  if ('reading_status' in input) {
    if (!isReadingStatus(input.reading_status)) return { error: 'status_required' }
    p.reading_status = input.reading_status
  }
  if ('acquisition' in input) {
    if (input.acquisition != null && !isAcquisition(input.acquisition)) return { error: 'failed' }
    p.acquisition = input.acquisition ?? null
  }
  if ('read_on' in input) {
    const v = input.read_on ?? null
    if (v != null && !/^\d{4}-\d{2}-\d{2}$/.test(v)) return { error: 'bad_date' }
    p.read_on = v
  }
  if ('read_on_precision' in input) p.read_on_precision = input.read_on_precision || null
  if ('read_on_circa' in input) p.read_on_circa = input.read_on_circa === true
  for (const k of ['local_location', 'external_url', 'notes'] as const) {
    if (k in input) p[k] = String(input[k] ?? '').trim().slice(0, 2000) || null
  }
  if ('contact_id' in input) {
    const n = input.contact_id
    if (n != null && !(Number.isInteger(n) && n > 0)) return { error: 'failed' }
    p.contact_id = n ?? null
  }
  if ('author_name' in input) p.author_name = String(input.author_name ?? '').trim().slice(0, 200)
  if ('cover_key' in input) {
    const v = input.cover_key ?? null
    // The database checks it again (pattern + a finished cover job of this person); a malformed key never reaches it.
    if (v != null && !COVER_KEY_RE.test(v)) return { error: 'cover_not_yours' }
    p.cover_key = v
  }
  if ('concept_id' in input) {
    const v = input.concept_id ?? null
    if (v != null && !UUID_RE.test(v)) return { error: 'failed' }
    p.concept_id = v
  }
  return p
}

/** Database refusal → a code the screen words (`lib_err_*`). */
function dbCode(e: { message?: string; code?: string } | null): string {
  const m = e?.message ?? ''
  if (m.includes('author refused') || m.includes('author not tagged')) return 'author_failed'
  if (m.includes('entry not readable')) return 'entry_unreadable'
  if (m.includes('author card has no id')) return 'author_failed'
  if (e?.code === '23503') return 'in_use'
  if (e?.code === '23514' || e?.code === '22007' || e?.code === '22008') return 'bad_date'
  if (e?.code === '42501') return 'not_allowed'
  return 'failed'
}

const REFUSALS = new Set(['forbidden', 'not_found', 'not_a_reading', 'title_required', 'status_required', 'cover_not_yours', 'cover_used'])

/**
 * Creates (`id` null) or changes a book through the door. `entryId`: also link that Journal line to the book (from a
 * line's « 📖 Livre »). Author: `contact_id` of an existing card, or `author_name` for a new one (made in the same
 * transaction and tagged « Auteur »).
 */
export async function saveBook(id: string | null, input: BookInput, entryId?: number | null): Promise<SaveBookResult> {
  if (id != null && !UUID_RE.test(id)) return { error: 'not_found' }
  if (entryId != null && !(Number.isInteger(entryId) && entryId > 0)) return { error: 'entry_unreadable' }
  const p = cleanInput(input)
  if ('error' in p) return p as Err
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'not_allowed' }
  // `p_id` has no default in the function: a new book sends an explicit null (PostgREST matches by the names sent).
  const { data, error } = await supabase.rpc('save_reading', { p_id: (id ?? null) as never, p: p as never, p_entry: (entryId ?? null) as never })
  if (error) {
    const c = dbCode(error)
    if (c === 'failed' || c === 'author_failed') await logError('save_reading failed', error, { source: 'library.saveBook', metadata: { id } })
    return { error: c }
  }
  const d = (data ?? {}) as { ok?: boolean; unchanged?: boolean; created?: boolean; refused?: string; replaced_cover?: string | null; document?: Record<string, unknown> }
  if (d.refused) return { error: REFUSALS.has(d.refused) ? d.refused : 'failed' }
  const doc = d.document
  const book = doc ? toBook(doc as never, new Map()) : null
  if (!book) return { error: 'failed' }
  // The author's name is read again by the screen (a new card was made in the door).
  if (d.unchanged) return { unchanged: true, book }
  if (d.ok) {
    // The database said ok: now the file side. A cover the book kept is « linked » in the file ledger; the one it replaced
    // (or a cleared one) goes to the bin — after the ok, never before, and a failure there never undoes the save.
    if (book.coverKey && p.cover_key === book.coverKey) {
      await linkStorageObject({ bucket: VAULT_BUCKET, objectKey: book.coverKey, ref: { table: 'document', column: 'cover_key', row_id: book.id } })
    }
    if (typeof d.replaced_cover === 'string' && COVER_KEY_RE.test(d.replaced_cover)) {
      await vaultR2SoftDelete(d.replaced_cover).catch((e) => logError('book cover: bin after replace failed', e, { source: 'library.saveBook', metadata: { id: book.id } }))
    }
    return { ok: true, created: d.created === true, book }
  }
  return { error: 'failed' }
}

/** Deletes a book (only from its book page). The database refuses while a Journal line links to it. */
export async function deleteBook(id: string): Promise<{ ok: true } | Err> {
  if (!UUID_RE.test(id)) return { error: 'not_found' }
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'not_allowed' }
  const { data: row } = await supabase.from('document').select('id, reading_status, cover_key').eq('id', id).maybeSingle()
  if (!row || !row.reading_status) return { error: 'not_found' }
  const { data, error } = await supabase.from('document').delete().eq('id', id).select('id')
  if (error) {
    const c = dbCode(error)
    if (c === 'failed') await logError('book delete failed', error, { source: 'library.deleteBook', metadata: { id } })
    return { error: c }
  }
  if (!data?.length) return { error: 'not_allowed' }
  // The cover goes to the recycle bin with the book (soft delete, as other Vault files) — after the database said ok.
  const cover = (row as { cover_key?: string | null }).cover_key
  if (cover && COVER_KEY_RE.test(cover)) {
    await vaultR2SoftDelete(cover).catch((e) => logError('book cover: bin after delete failed', e, { source: 'library.deleteBook', metadata: { id } }))
  }
  return { ok: true }
}

/** Books by title or author for a line's « 📖 Livre » (link an existing one). Team only; 8 at most. */
export async function searchBooksToLink(q: string): Promise<Array<{ id: string; title: string; author: string | null }>> {
  return searchBooks(String(q ?? ''))
}

/** Links a Journal line to a book that already exists (the same door, no field changed: a key left out keeps its value). */
export async function linkBookToEntry(bookId: string, entryId: number): Promise<{ ok: true } | Err> {
  const res = await saveBook(bookId, {}, entryId)
  if ('error' in res) return res
  // « unchanged » = the line was already linked to this book.
  return { ok: true }
}

/** The category of a book bought for the studio (Fiscal's own list). */
const BOOK_EXPENSE_CATEGORY = 'Documentation & formation'

/**
 * « Créer la dépense » on a book (slice C): a studio expense through the Fiscal door (`save_expense`, no new door), then the
 * book paper carries it (`document.expense_id`, the same column a receipt scan uses). The seller is the author's card unless
 * another card is given. Two writes, no new SQL: if the second one fails the expense just made is deleted again, so a failed
 * call leaves nothing. Answers the expense, never « ok » on nothing (principle 3).
 */
export async function createBookExpense(
  bookId: string,
  input: { date: string; montant_ttc: number; libelle?: string | null; receipt_ref?: string | null; seller_id?: number | null },
): Promise<{ ok: true; expenseId: number } | Err> {
  if (!UUID_RE.test(bookId)) return { error: 'not_found' }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(input?.date ?? ''))) return { error: 'bad_date' }
  if (typeof input.montant_ttc !== 'number' || !Number.isFinite(input.montant_ttc) || !(input.montant_ttc > 0)) return { error: 'bad_amount' }
  if (input.seller_id != null && !(Number.isInteger(input.seller_id) && input.seller_id > 0)) return { error: 'failed' }
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'not_allowed' }
  const { data: book } = await supabase.from('document').select('id, name, contact_id, expense_id, reading_status').eq('id', bookId).maybeSingle()
  if (!book || !book.reading_status) return { error: 'not_found' }
  if (book.expense_id != null) return { error: 'has_expense' }
  const saved = await saveExpense(null, {
    date: input.date,
    libelle: input.libelle?.trim() || `Livre : ${book.name}`,
    category: BOOK_EXPENSE_CATEGORY,
    type: 'receipt',
    contact_id: input.seller_id ?? book.contact_id ?? null,
    montant_ht: null,
    tva_rate: null,
    montant_ttc: input.montant_ttc,
    notes: null,
    receipt_ref: input.receipt_ref?.trim() || null,
  })
  if ('error' in saved) return { error: saved.error === 'auth' ? 'not_allowed' : saved.error === 'bad_date' || saved.error === 'bad_amount' ? saved.error : 'failed' }
  const expenseId = saved.expense.id
  const { data: linked, error } = await supabase.from('document').update({ expense_id: expenseId }).eq('id', bookId).is('expense_id', null).select('id')
  if (error || !linked?.length) {
    await deleteExpense(expenseId)
    if (error) await logError('book expense link failed', error, { source: 'library.createBookExpense', metadata: { bookId } })
    return { error: error ? 'failed' : 'has_expense' }
  }
  return { ok: true, expenseId }
}
