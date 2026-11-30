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
  people: WebPerson[]
}
export type WebResult = {
  mode: 'name' | 'site'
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
    people: list<{ name?: unknown; role?: unknown }>(c.people, 8)
      .map((x) => ({ name: str(x?.name, 120) ?? '', role: str(x?.role, 80), source: src(x) }))
      .filter((x) => x.name),
  }
  return out.prenom || out.nom || out.institution || out.emails.length || out.phones.length || out.addresses.length || out.websites.length || out.socials.length || out.people.length ? out : null
}

/** The agent's `result`, re-checked; null when it is not a web reading (a failed job keeps only its log). */
export function webResultOf(result: unknown): WebResult | null {
  const r = result as Record<string, unknown> | null
  if (!r || (r.mode !== 'name' && r.mode !== 'site')) return null
  const verdict: WebVerdict = r.verdict === 'contact' || r.verdict === 'historical' ? r.verdict : 'nothing'
  const contact = verdict === 'contact' ? contactOf(r.contact) : null
  return {
    mode: r.mode,
    verdict: verdict === 'contact' && !contact ? 'nothing' : verdict,
    kind: str(r.kind, 40),
    summary: str(r.summary, 400),
    born: str(r.born, 20),
    died: str(r.died, 20),
    contact,
    sources: (Array.isArray(r.sources) ? r.sources : [])
      .slice(0, 8)
      .map((s) => ({ url: httpUrl((s as { url?: unknown })?.url) ?? '', title: str((s as { title?: unknown })?.title, 200), ...((s as { guessed?: unknown })?.guessed === true ? { guessed: true } : {}) }))
      .filter((s) => s.url),
    query: str(r.query, 300),
  }
}
