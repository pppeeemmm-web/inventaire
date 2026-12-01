import 'server-only'

// Bibliothèque — the reads (docs/archive/design/2026-11-30/ReadingList.md). Served by GET /api/library: a route and not a
// Server Action because reads must not queue behind saves (PRINCIPLES 6), as /api/ideas. Counts are asked of the
// database (7); lists come in pages (5). A book = a `document` with `reading_status` (never a new table).

import type { SupabaseClient } from '@supabase/supabase-js'
import { createClient } from '@/lib/supabase/server'
import { logError } from '@/lib/error-reporter/server'
import { vaultR2SignedUrl } from '@/lib/vault-r2-get'
import { readJournalDays } from '@/lib/journal/day-read'
import type { JournalDayEntry } from '@/app/atelier/(portal)/journal/entry-actions'
import { contactListLabel } from '@/lib/contacts/contact-display'
import {
  BOOK_COLUMNS,
  READING_STATUSES,
  isAcquisition,
  isReadingKind,
  isReadingStatus,
  type Book,
  type ReadingKind,
  type ReadingStatus,
} from '@/lib/library/books'

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export const LIBRARY_PAGE = 30

type Ctx = { supabase: SupabaseClient<any, any, any>; userId: string; isAdmin: boolean }

async function ctx(): Promise<Ctx | { error: string }> {
  const supabase = await createClient()
  const [{ data: { user } }, { data: isTeam }, { data: isAdmin }] = await Promise.all([supabase.auth.getUser(), supabase.rpc('is_team'), supabase.rpc('is_admin')])
  if (!user || !isTeam) return { error: 'auth' }
  return { supabase: supabase as unknown as SupabaseClient<any, any, any>, userId: user.id, isAdmin: isAdmin === true }
}

type DocRow = {
  id: string; name: string; kind: string | null; reading_status: string | null; read_on: string | null; read_on_precision: string | null
  read_on_circa: boolean | null; acquisition: string | null; local_location: string | null; external_url: string | null; notes: string | null
  contact_id: number | null; concept_id: string | null; oeuvre_id: number | null; oeuvre_ids: number[] | null; expense_id: number | null; cover_key: string | null; created_at: string | null
}

type ContactLite = { ContactID: number; Prénom: string | null; Nom: string | null; NomInstitution: string | null; is_private: boolean | null }

/** Author names for a page of books (a private card's name is shown to an admin only). */
async function authorNames(c: Ctx, ids: number[]): Promise<Map<number, string>> {
  const out = new Map<number, string>()
  if (!ids.length) return out
  const { data } = await c.supabase.from('Contact').select('ContactID, "Prénom", Nom, NomInstitution, is_private').in('ContactID', ids)
  for (const x of (data ?? []) as ContactLite[]) {
    if (x.is_private && !c.isAdmin) continue
    out.set(x.ContactID, contactListLabel(x, { institution: 'none', fallback: `#${x.ContactID}` }))
  }
  return out
}

export function toBook(r: DocRow, names: Map<number, string>): Book | null {
  if (!isReadingStatus(r.reading_status)) return null
  const workIds = [...new Set([...(r.oeuvre_ids ?? []), ...(r.oeuvre_id != null ? [r.oeuvre_id] : [])])]
  return {
    id: r.id,
    title: r.name,
    kind: isReadingKind(r.kind) ? r.kind : 'livre',
    status: r.reading_status,
    readOn: r.read_on,
    readOnPrecision: r.read_on_precision,
    readOnCirca: r.read_on_circa === true,
    acquisition: isAcquisition(r.acquisition) ? r.acquisition : null,
    place: r.local_location,
    url: r.external_url,
    notes: r.notes,
    authorId: r.contact_id,
    authorName: r.contact_id != null ? names.get(r.contact_id) ?? null : null,
    conceptId: r.concept_id,
    workIds,
    expenseId: r.expense_id != null ? String(r.expense_id) : null,
    coverKey: r.cover_key ?? null,
    coverUrl: null,
    createdAt: r.created_at,
  }
}

/** Characters that would change an ilike pattern or break an `.or()` filter. */
const clean = (q: string) => q.replace(/[%_,()\\*]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60)

/** `document` ids whose title or author matches (`q`), as a PostgREST `or` filter; null = no search. */
async function searchFilter(c: Ctx, q: string): Promise<string | null> {
  const term = clean(q)
  if (!term) return null
  // A private card is matched by an admin only (its name is never shown to the team, so it must not be findable either).
  let authors = c.supabase
    .from('Contact')
    .select('ContactID')
    .or(`"Prénom".ilike.%${term}%,Nom.ilike.%${term}%,NomInstitution.ilike.%${term}%`)
  if (!c.isAdmin) authors = authors.or('is_private.is.null,is_private.eq.false')
  const { data } = await authors.limit(100)
  const ids = ((data ?? []) as { ContactID: number }[]).map((x) => x.ContactID)
  return ids.length ? `name.ilike.%${term}%,contact_id.in.(${ids.join(',')})` : `name.ilike.%${term}%`
}

/** Signs the cover link of every book that holds one (local computation, nothing fetched; the file itself is never read here). */
async function withCoverUrls(books: Book[]): Promise<Book[]> {
  return Promise.all(
    books.map(async (b) => {
      if (!b.coverKey) return b
      try {
        return { ...b, coverUrl: await vaultR2SignedUrl(b.coverKey, 3600) }
        // eslint-disable-next-line pem-i18n/no-silent-catch -- a cover that cannot be signed is simply not shown
      } catch {
        return b
      }
    }),
  )
}

export type LibraryPage = { rows: Book[]; more: boolean }
export type LibraryCounts = Record<ReadingStatus, number>

/** One status column, one page (« Lu » by read date, the others by arrival). */
export async function readLibraryPage(opts: { status: ReadingStatus; q?: string; kind?: ReadingKind | null; offset?: number; limit?: number }): Promise<LibraryPage | { error: string }> {
  const c = await ctx()
  if ('error' in c) return c
  const limit = Math.min(60, Math.max(1, opts.limit ?? LIBRARY_PAGE))
  const offset = Math.max(0, opts.offset ?? 0)
  let query = c.supabase.from('document').select(BOOK_COLUMNS).eq('reading_status', opts.status)
  if (opts.kind) query = query.eq('kind', opts.kind)
  const search = await searchFilter(c, opts.q ?? '')
  if (search) query = query.or(search)
  query = opts.status === 'lu'
    ? query.order('read_on', { ascending: false, nullsFirst: false }).order('created_at', { ascending: false })
    : query.order('created_at', { ascending: false })
  const { data, error } = await query.range(offset, offset + limit)
  if (error) {
    await logError('library list failed', error, { source: 'library.read' })
    return { error: 'read' }
  }
  const raw = (data ?? []) as unknown as DocRow[]
  const names = await authorNames(c, [...new Set(raw.map((r) => r.contact_id).filter((x): x is number => x != null))])
  const rows = await withCoverUrls(raw.slice(0, limit).map((r) => toBook(r, names)).filter((b): b is Book => !!b))
  return { rows, more: raw.length > limit }
}

/** Counts per status, asked of the database (same search and support filter as the columns). */
export async function readLibraryCounts(opts: { q?: string; kind?: ReadingKind | null }): Promise<LibraryCounts | { error: string }> {
  const c = await ctx()
  if ('error' in c) return c
  const search = await searchFilter(c, opts.q ?? '')
  const out = {} as LibraryCounts
  const res = await Promise.all(
    READING_STATUSES.map(async (s) => {
      let query = c.supabase.from('document').select('id', { count: 'exact', head: true }).eq('reading_status', s)
      if (opts.kind) query = query.eq('kind', opts.kind)
      if (search) query = query.or(search)
      const { count, error } = await query
      return { s, count: count ?? 0, error }
    }),
  )
  for (const r of res) {
    if (r.error) return { error: 'read' }
    out[r.s] = r.count
  }
  return out
}

export type BookDesk = {
  book: Book
  /** Moments (Journal lines linked to the book), newest first — the Journal's own cards. */
  moments: JournalDayEntry[]
  idea: { id: string; title: string } | null
  works: Array<{ id: number; title: string | null }>
  /** The studio expense that paid for it (`document.expense_id`), when « Créer la dépense » was made or one was linked. */
  expense: { id: number; date: string; libelle: string | null; montantTtc: number; sellerId: number | null } | null
  /** Other books by the same author (title only). */
  sameAuthor: Array<{ id: string; title: string; status: ReadingStatus }>
  isAdmin: boolean
}

const dayDiff = (a: string, b: string) => Math.abs(Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000

export async function readBookDesk(id: string): Promise<BookDesk | { error: string }> {
  if (!UUID_RE.test(id)) return { error: 'id' }
  const c = await ctx()
  if ('error' in c) return c
  const { data: row, error } = await c.supabase.from('document').select(BOOK_COLUMNS).eq('id', id).maybeSingle()
  if (error) {
    await logError('book read failed', error, { source: 'library.read', metadata: { id } })
    return { error: 'read' }
  }
  const raw = row as unknown as DocRow | null
  if (!raw || !isReadingStatus(raw.reading_status)) return { error: 'not_found' }
  const names = await authorNames(c, raw.contact_id != null ? [raw.contact_id] : [])
  const plain = toBook(raw, names)
  if (!plain) return { error: 'not_found' }
  const book = (await withCoverUrls([plain]))[0]

  const [links, idea, works, others, expense] = await Promise.all([
    c.supabase.from('journal_entry_link').select('entry_id').eq('document_id', id).not('validated_at', 'is', null).is('rejected_at', null).limit(1000),
    book.conceptId ? c.supabase.from('concept').select('id, titre').eq('id', book.conceptId).maybeSingle() : Promise.resolve({ data: null }),
    book.workIds.length ? c.supabase.from('Oeuvres').select('OeuvreID, Titre').in('OeuvreID', book.workIds).limit(50) : Promise.resolve({ data: [] }),
    book.authorId != null
      ? c.supabase.from('document').select('id, name, reading_status').eq('contact_id', book.authorId).not('reading_status', 'is', null).neq('id', id).limit(20)
      : Promise.resolve({ data: [] }),
    book.expenseId ? c.supabase.from('expense').select('id, date, libelle, montant_ttc, contact_id').eq('id', Number(book.expenseId)).maybeSingle() : Promise.resolve({ data: null }),
  ])

  const moments: JournalDayEntry[] = []
  const entryIds = [...new Set(((links.data ?? []) as { entry_id: number }[]).map((l) => l.entry_id))]
  if (entryIds.length) {
    const { data: days } = await c.supabase.from('journal_entry').select('id, event_on').in('id', entryIds).is('corrects_id', null)
    const byDay = [...new Set(((days ?? []) as { event_on: string }[]).map((d) => d.event_on))].sort()
    const wanted = new Set(entryIds)
    let i = 0
    while (i < byDay.length) {
      const from = byDay[i]
      let to = from
      while (i + 1 < byDay.length && dayDiff(to, byDay[i + 1]) <= 3) to = byDay[++i]
      i++
      const res = await readJournalDays(c.supabase as never, { userId: c.userId, isAdmin: c.isAdmin }, from, to, { folds: false, ideas: false })
      if ('error' in res) continue
      for (const extras of res.values()) for (const e of extras.entries) if (wanted.has(e.id)) moments.push(e)
    }
    moments.sort((a, b) => (a.event_on === b.event_on ? b.created_at.localeCompare(a.created_at) : b.event_on.localeCompare(a.event_on)))
  }

  return {
    book,
    moments,
    idea: idea.data ? { id: (idea.data as { id: string }).id, title: (idea.data as { titre: string | null }).titre?.trim() || '—' } : null,
    expense: expense.data
      ? (() => {
          const e = expense.data as { id: number; date: string; libelle: string | null; montant_ttc: number | null; contact_id: number | null }
          return { id: e.id, date: e.date, libelle: e.libelle, montantTtc: Number(e.montant_ttc ?? 0), sellerId: e.contact_id }
        })()
      : null,
    works: ((works.data ?? []) as { OeuvreID: number; Titre: string | null }[]).map((w) => ({ id: w.OeuvreID, title: w.Titre })),
    sameAuthor: ((others.data ?? []) as { id: string; name: string; reading_status: string }[])
      .filter((o) => isReadingStatus(o.reading_status))
      .map((o) => ({ id: o.id, title: o.name, status: o.reading_status as ReadingStatus })),
    isAdmin: c.isAdmin,
  }
}

/** The `#` picker's « Livres » group: books by title or author (slice B), 8 at most. */
export async function searchBooks(q: string): Promise<Array<{ id: string; title: string; author: string | null }>> {
  const c = await ctx()
  if ('error' in c) return []
  const search = await searchFilter(c, q)
  if (!search) return []
  const { data } = await c.supabase.from('document').select(BOOK_COLUMNS).not('reading_status', 'is', null).or(search).order('created_at', { ascending: false }).limit(8)
  const raw = (data ?? []) as unknown as DocRow[]
  const names = await authorNames(c, [...new Set(raw.map((r) => r.contact_id).filter((x): x is number => x != null))])
  return raw.map((r) => ({ id: r.id, title: r.name, author: r.contact_id != null ? names.get(r.contact_id) ?? null : null }))
}

