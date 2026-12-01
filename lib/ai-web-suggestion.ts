/**
 * What the studio PC found on the web for one `ai_job` of kind 'web' (supabase/sql/ai_job_web.sql), as
 * scripts/ai-agent/web.mjs writes it in `result`. Read by Bureau IA and the contact editor; never trusted as is:
 * every field is re-checked here (the agent's output is data).
 *   mode 'name' — an `@word` with no matching card: a NEW contact card proposed, or « artiste historique », or nothing.
 *   mode 'site' — a contact's own web address re-read: what it would add to that contact (lib/ai-card-suggestion.ts).
 */
import type { CardSuggestion } from '@/lib/ai-card-suggestion'

export type WebVerdict = 'contact' | 'historical' | 'nothing'
/** `guessed`: the site was found by trying the name as a web address (no source named it). */
export type WebSource = { url: string; title: string | null; guessed?: boolean }
/** A social account as `contact_socials` keeps it (platform of lib/contacts/contact-links.ts + handle or profile URL). */
export type WebSocial = { platform: string; handle: string; source: string | null }
/** A person in charge the sources name (director, founder…): shown, and put in the new card's notes. */
export type WebPerson = { name: string; role: string | null; source: string | null }
/**
 * The card the PC proposes: the contact editor's shape (CardSuggestion) + where each value was read (`source` on every
 * row — Pem 2026-11-30 « what found what ») + socials and people in charge.
 */
export type WebContact = Omit<CardSuggestion, 'emails' | 'phones' | 'addresses' | 'websites'> & {
  emails: Array<CardSuggestion['emails'][number] & { source?: string | null }>
  phones: Array<CardSuggestion['phones'][number] & { source?: string | null }>
  addresses: Array<CardSuggestion['addresses'][number] & { source?: string | null }>
  websites: Array<CardSuggestion['websites'][number] & { source?: string | null }>
  socials: WebSocial[]
  /**
   * Accounts the pages only cite (Kaizen #50, Pem 2026-11-30: the residency's artists « do not belong to Astrid »):
   * shown apart, never put on the card. See `splitOwnSocials`.
   */
  cited: WebSocial[]
  people: WebPerson[]
}
export type WebResult = {
  /** 'card': a NEW card's name searched (« + Personne », Kaizen #92 a) — read like 'site', on that card. */
  mode: 'name' | 'site' | 'card'
  verdict: WebVerdict
  /** person / institution / gallery / museum / other, as the model judged it. */
  kind: string | null
  /** One line on who or what it is (the model's words). */
  summary: string | null
  /** A historical person: birth and death as Wikidata dates them (« 29/09/1518 », or a year). */
  born: string | null
  died: string | null
  contact: WebContact | null
  /** The pages opened, in order: the evidence beside every field. */
  sources: WebSource[]
  /** The words searched (name + the words around it). */
  query: string | null
}

const str = (v: unknown, max = 300): string | null => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null)
const httpUrl = (v: unknown): string | null => {
  const s = str(v, 500)
  return s && /^https?:\/\/[^\s]+$/i.test(s) ? s : null
}

const PLATFORMS = new Set(['Instagram', 'LinkedIn', 'Facebook', 'X', 'Behance', 'Vimeo', 'Pinterest'])

function contactOf(v: unknown): WebContact | null {
  const c = v as (Partial<CardSuggestion> & { socials?: unknown; people?: unknown }) | null
  if (!c || typeof c !== 'object') return null
  const list = <T,>(x: unknown, max: number): T[] => (Array.isArray(x) ? (x.slice(0, max) as T[]) : [])
  const src = (x: unknown) => httpUrl((x as { source?: unknown } | null)?.source)
  const out: WebContact = {
    prenom: str(c.prenom),
    nom: str(c.nom),
    institution: str(c.institution),
    role: null,
    notes: str(c.notes, 2000),
    emails: list<{ email?: unknown; label?: unknown }>(c.emails, 8)
      .map((e) => ({ email: str(e?.email)?.toLowerCase() ?? '', label: str(e?.label) ?? 'Travail', source: src(e) }))
      .filter((e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e.email)),
    phones: list<{ phone?: unknown; country_code?: unknown; label?: unknown }>(c.phones, 8)
      .map((p) => ({ phone: str(p?.phone, 60) ?? '', country_code: str(p?.country_code, 8), label: str(p?.label) ?? 'Travail', source: src(p) }))
      .filter((p) => p.phone.replace(/\D/g, '').length >= 6),
    addresses: list<{ label?: unknown; adresse?: unknown; code_postal?: unknown; ville?: unknown; pays?: unknown }>(c.addresses, 4)
      .map((a) => ({ label: str(a?.label) ?? 'Travail', adresse: str(a?.adresse), code_postal: str(a?.code_postal, 20), ville: str(a?.ville), pays: str(a?.pays), source: src(a) }))
      .filter((a) => a.adresse || a.code_postal || a.ville || a.pays),
    websites: list<{ url?: unknown; label?: unknown }>(c.websites, 6)
      .map((w) => ({ url: httpUrl(w?.url) ?? '', label: str(w?.label) ?? 'Site', source: src(w) }))
      .filter((w) => w.url),
    socials: list<{ platform?: unknown; handle?: unknown }>(c.socials, 8)
      .map((x) => ({ platform: str(x?.platform, 20) ?? '', handle: str(x?.handle, 300) ?? '', source: src(x) }))
      .filter((x) => PLATFORMS.has(x.platform) && x.handle),
    cited: [],
    people: list<{ name?: unknown; role?: unknown }>(c.people, 8)
      .map((x) => ({ name: str(x?.name, 120) ?? '', role: str(x?.role, 80), source: src(x) }))
      .filter((x) => x.name),
  }
  return out.prenom || out.nom || out.institution || out.emails.length || out.phones.length || out.addresses.length || out.websites.length || out.socials.length || out.people.length ? out : null
}

// Words too common to tie an account to a name (« therapeia_art » is Therapeia's, « art » alone proves nothing).
const COMMON = new Set(['www', 'http', 'https', 'html', 'index', 'home', 'about', 'the', 'and', 'les', 'des', 'art', 'arts', 'artist', 'artiste',
  'gallery', 'galerie', 'galeria', 'collection', 'residency', 'residence', 'studio', 'atelier', 'museum', 'musee', 'museo', 'fondation',
  'foundation', 'fundacion', 'official', 'officiel', 'prize', 'prix', 'center', 'centre', 'centro'])
const fold = (v: string) => v.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

/**
 * A site's social accounts split in two (Kaizen #50): the contact's OWN — the handle carries a word (4+ letters) of the
 * contact's name or of its site's address, or it is the only account of its platform the pages show — and the accounts
 * the pages only CITE (artists of a residency, people in a list). Only the own ones are ever proposed for the card.
 */
export function splitOwnSocials(socials: WebSocial[], who: { names: Array<string | null | undefined>; urls: Array<string | null | undefined> }): { own: WebSocial[]; cited: WebSocial[] } {
  const tokens = new Set<string>()
  const add = (w: string) => {
    const t = fold(w).replace(/[^a-z0-9]/g, '')
    if (t.length >= 4 && !COMMON.has(t)) tokens.add(t)
  }
  for (const n of who.names) if (n) {
    fold(n).split(/[^a-z0-9]+/).forEach(add)
    add(n) // the name run together (« Ruth Borchard » → « ruthborchard »)
  }
  for (const u of who.urls) {
    if (!u) continue
    let host = ''
    try {
      host = new URL(u).hostname.replace(/^www\./, '')
      // eslint-disable-next-line pem-i18n/no-silent-catch -- a malformed address names nothing
    } catch {
      continue
    }
    const labels = host.split('.').slice(0, -1) // the address without its ending (.art, .org.uk → org kept, too short to count)
    labels.forEach((l) => l.split('-').forEach(add))
    add(labels.join(''))
  }
  const perPlatform = new Map<string, number>()
  for (const x of socials) perPlatform.set(x.platform, (perPlatform.get(x.platform) ?? 0) + 1)
  const own: WebSocial[] = []
  const cited: WebSocial[] = []
  for (const x of socials) {
    const h = fold(x.handle.replace(/^https?:\/\/[^/]+\//, '')).replace(/[^a-z0-9]/g, '')
    const tied = [...tokens].some((t) => h.includes(t) || (h.length >= 4 && t.includes(h)))
    ;(tied || perPlatform.get(x.platform) === 1 ? own : cited).push(x)
  }
  return { own, cited }
}

/** The agent's `result`, re-checked; null when it is not a web reading (a failed job keeps only its log). */
export function webResultOf(result: unknown): WebResult | null {
  const r = result as Record<string, unknown> | null
  if (!r || (r.mode !== 'name' && r.mode !== 'site' && r.mode !== 'card')) return null
  const verdict: WebVerdict = r.verdict === 'contact' || r.verdict === 'historical' ? r.verdict : 'nothing'
  const contact = verdict === 'contact' ? contactOf(r.contact) : null
  const sources = (Array.isArray(r.sources) ? r.sources : [])
    .slice(0, 8)
    .map((s) => ({ url: httpUrl((s as { url?: unknown })?.url) ?? '', title: str((s as { title?: unknown })?.title, 200), ...((s as { guessed?: unknown })?.guessed === true ? { guessed: true } : {}) }))
    .filter((s) => s.url)
  if (contact) {
    const split = splitOwnSocials(contact.socials, {
      // Not the searched words: around an @name they can hold other people's names.
      names: [contact.institution, [contact.prenom, contact.nom].filter(Boolean).join(' ')],
      urls: [...contact.websites.map((w) => w.url), ...sources.map((s) => s.url)],
    })
    contact.socials = split.own
    contact.cited = split.cited
  }
  return {
    mode: r.mode,
    verdict: verdict === 'contact' && !contact ? 'nothing' : verdict,
    kind: str(r.kind, 40),
    summary: str(r.summary, 400),
    born: str(r.born, 20),
    died: str(r.died, 20),
    contact,
    sources,
    query: str(r.query, 300),
  }
}
