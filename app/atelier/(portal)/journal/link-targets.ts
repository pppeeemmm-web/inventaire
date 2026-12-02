'use server'

// One picker for `#` (a work or an idea) and `@` (a person), wherever text is typed (principle 13). Themes are found
// here too (`searchThemeTargets`: the idea's « + Thème », IdeaThemeLink.scope.md), with the same matching rule; they are
// kept out of `LinkTarget` because a note cannot carry a theme link.
// Reads only. Contact RLS lets the team read private cards; this search drops them for non-admins. Team only.

import { createClient } from '@/lib/supabase/server'
import { contactListLabel } from '@/lib/contacts/contact-display'
import { searchBooks } from '@/lib/library/read'
import { ideaGlimpse } from '@/lib/ideas/glimpse'
import { rankIdeas, foldIdeaText } from '@/lib/ideas/match'

/** `document`: a Bibliothèque book (id = the paper's uuid, label = its title, `sub` = its author). `concept`: `sub` = its glimpse (#68). */
export type LinkTarget = { kind: 'oeuvre' | 'concept' | 'contact' | 'document'; id: number | string; label: string; thumb?: string | null; sub?: string | null }

const MAX_RESULTS = 8
/** Idea titles read to match a `#word` (same bound as `listNoteRouteTargets`). */
const IDEA_SCAN_MAX = 500
const byLabel = (a: LinkTarget, b: LinkTarget) => a.label.localeCompare(b.label, 'fr', { sensitivity: 'base' })

/** Characters that would change an ilike pattern or break an `.or()` filter. */
function clean(q: string): string {
  return q.replace(/[%_,()\\*]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60)
}

type WorkHit = { OeuvreID: number; Titre: string | null; txtImageNameLink: string | null }

/**
 * Works by typed words, accents and case off (same rule as `lib/ideas/match.ts`): the `search_work_titles` door
 * (supabase/sql/search_work_titles.sql, security invoker: the reader's own Oeuvres rules). Until that SQL is live the
 * door errors and the old accent-sensitive substring read answers, so the picker never breaks.
 */
async function searchWorkTitles(supabase: Awaited<ReturnType<typeof createClient>>, term: string): Promise<WorkHit[]> {
  // T-180: exact words first, then similar titles (a misspelled name still finds the work) — fuzzy_search.sql.
  // The fuzzy door starts at 3 characters; shorter words keep the exact door.
  if (term.length >= 3) {
    const fuzzy = await supabase.rpc('search_works_fuzzy' as never, { p_q: term, p_limit: 5 } as never)
    if (!fuzzy.error) return (fuzzy.data ?? []) as unknown as WorkHit[]
  }
  const { data, error } = await supabase.rpc('search_work_titles' as never, { p_q: term, p_limit: 5 } as never)
  if (!error) return (data ?? []) as unknown as WorkHit[]
  const { data: old } = await supabase.from('Oeuvres').select('OeuvreID, Titre, txtImageNameLink').ilike('Titre', `%${term}%`).is('deleted_at', null).limit(5)
  return [...(old ?? [])].sort((a, b) => (a.Titre ?? '').localeCompare(b.Titre ?? '', 'fr', { sensitivity: 'base' }))
}

/** `ideas: false`: works only (the person page asks for works alone: no idea titles read). `books`: a third `#` group « Livres » (title or author) — only where the field saves a Journal link (useLinkPicker `books`). */
export async function searchLinkTargets(kind: 'hash' | 'at', q: string, opts: { books?: boolean; ideas?: boolean } = {}): Promise<LinkTarget[]> {
  const term = clean(String(q ?? ''))
  if (kind !== 'hash' && kind !== 'at') return []
  const digits = kind === 'hash' && /^\d{1,9}$/.test(term)
  if (!digits && term.length < 1) return []
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return []
  const { data: isTeam } = await supabase.rpc('is_team')
  if (!isTeam) return []

  if (kind === 'at') {
    const { data: isAdmin } = await supabase.rpc('is_admin')
    let query = supabase
      .from('Contact')
      .select('ContactID, "Prénom", Nom, NomInstitution')
      .or(`"Prénom".ilike.%${term}%,Nom.ilike.%${term}%,NomInstitution.ilike.%${term}%`)
      .is('archived_at', null)
    // Team RLS can read private cards; only an admin may see their names.
    if (!isAdmin) query = query.or('is_private.is.null,is_private.eq.false')
    const { data } = await query.limit(MAX_RESULTS)
    const named: LinkTarget[] = (data ?? [])
      .map((c) => ({
        kind: 'contact' as const,
        id: c.ContactID,
        label: contactListLabel({ Prénom: c.Prénom, Nom: c.Nom, NomInstitution: c.NomInstitution }),
      }))
      .sort(byLabel)
    if (named.length >= MAX_RESULTS) return named
    // « Autres noms »: other spellings (Contact.other_names), matched in JS (accents and case off). A variant ranks after a name.
    // Until the column is live the read errors and is ignored.
    let variantQuery = supabase
      .from('Contact')
      .select('ContactID, "Prénom", Nom, NomInstitution, other_names')
      .neq('other_names', '{}')
      .is('archived_at', null)
    if (!isAdmin) variantQuery = variantQuery.or('is_private.is.null,is_private.eq.false')
    const { data: withVariants, error: variantErr } = await variantQuery.limit(IDEA_SCAN_MAX)
    if (variantErr) return named
    const needle = foldIdeaText(term)
    const seen = new Set(named.map((n) => n.id))
    const variants: LinkTarget[] = (withVariants ?? [])
      .filter((c) => !seen.has(c.ContactID) && (c.other_names ?? []).some((n: string) => foldIdeaText(n).includes(needle)))
      .map((c) => ({
        kind: 'contact' as const,
        id: c.ContactID,
        label: contactListLabel({ Prénom: c.Prénom, Nom: c.Nom, NomInstitution: c.NomInstitution }),
      }))
      .sort(byLabel)
    return [...named, ...variants].slice(0, MAX_RESULTS)
  }

  const out: LinkTarget[] = []
  if (digits) {
    const { data } = await supabase.from('Oeuvres').select('OeuvreID, Titre, txtImageNameLink').eq('OeuvreID', Number(term)).is('deleted_at', null).limit(1)
    for (const w of data ?? []) {
      out.push({ kind: 'oeuvre', id: w.OeuvreID, label: w.Titre?.trim() || `#${w.OeuvreID}`, thumb: w.txtImageNameLink ?? null })
    }
  }
  if (!digits) {
    const [works, titles] = await Promise.all([
      searchWorkTitles(supabase, term),
      // Ideas are matched by `lib/ideas/match.ts` (accents and case off, every word anywhere in the title: Kaizen #81) on
      // their titles only; the ≤ 500 bound is the one `listNoteRouteTargets` already uses.
      opts.ideas === false ? Promise.resolve({ data: [] as Array<{ id: string; titre: string | null }> }) : supabase.from('concept').select('id, titre').order('updated_at', { ascending: false }).limit(IDEA_SCAN_MAX),
    ])
    // The rows come ranked (titles starting with the first word first, then A → Z); the fallback sorts itself.
    for (const w of works) {
      out.push({ kind: 'oeuvre', id: w.OeuvreID, label: w.Titre?.trim() || `#${w.OeuvreID}`, thumb: w.txtImageNameLink ?? null })
    }
    const top = rankIdeas((titles.data ?? []).filter((c) => (c.titre ?? '').trim()), term).slice(0, 5)
    // An idea row says what the idea is about (Kaizen #68): its glimpse, as `sub` — read for those five only.
    const texts = top.length
      ? await supabase.from('concept').select('id, description, notes').in('id', top.map((c) => c.id))
      : { data: [] as Array<{ id: string; description: string | null; notes: string | null }> }
    const textOf = new Map((texts.data ?? []).map((c) => [c.id, c]))
    const found: LinkTarget[] = top.map((c) => {
      const t = textOf.get(c.id)
      return { kind: 'concept' as const, id: c.id, label: c.titre, sub: ideaGlimpse(t?.description, t?.notes) }
    })
    out.push(...found)
  }
  // Books by title or author, three at most so works and ideas keep their room.
  const withBooks = opts.books === true && !digits
  if (withBooks) {
    const books = await searchBooks(term)
    out.push(...books.slice(0, 3).map((b) => ({ kind: 'document' as const, id: b.id, label: b.title, sub: b.author })))
  }
  return out.slice(0, MAX_RESULTS + (withBooks ? 3 : 0))
}

/** A theme found by name (id = theme.id). */
export type ThemeTarget = { kind: 'theme'; id: number; label: string }

/** Themes by name: every typed word anywhere, accents and case off (`lib/ideas/match.ts`, as idea titles). Team only. */
export async function searchThemeTargets(q: string): Promise<ThemeTarget[]> {
  const term = clean(String(q ?? ''))
  if (!term) return []
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return []
  const { data: isTeam } = await supabase.rpc('is_team')
  if (!isTeam) return []
  const { data } = await supabase.from('theme').select('id, name').order('name').limit(IDEA_SCAN_MAX)
  const needles = foldIdeaText(term).split(' ').filter(Boolean)
  const out: ThemeTarget[] = []
  for (const th of data ?? []) {
    const name = th.name?.trim()
    if (!name) continue
    const hay = foldIdeaText(name)
    if (needles.every((n) => hay.includes(n))) out.push({ kind: 'theme', id: th.id, label: name })
  }
  return out.slice(0, MAX_RESULTS)
}
