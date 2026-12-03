import 'server-only'

// The contact card's one read (T-188 slice 2): what the person page reads when it opens, served by
// `GET /api/open/contact?id=` (app/api/open/[screen]/route.ts), outside the Server Action line (PRINCIPLES 6).
// Server-only, not a Server Action: only the GET door calls it (PRINCIPLES 4). Each read is the existing action
// called as a function, so its own guard (team, admin, private card) and the RLS client run exactly as before;
// the person page takes each slice with `openReadOr` and keeps the action for « more » pages and reloads.
// `sections` = how many items each section holds (asked of the database by those reads), so the card can leave
// the empty ones folded (cause c). A failed read counts as unknown (null): that section shows, as before.

import { readPersonLocked, readPersonOrders, readPersonPapers, readPersonSeen, readPersonWorks } from '@/app/atelier/(portal)/contacts/person-page'
import { readCardFindings, readContactSpheres, readPersonLinks, readSphereCounts, readSpheres } from '@/app/atelier/(portal)/contacts/people-actions'
import { readPersonTimeline, readPersonTimelineCounts } from '@/app/atelier/(portal)/contacts/person-timeline'
import { readContactListIndex } from '@/app/atelier/(portal)/contacts/list-index-actions'
import { readContactJournalMentions } from '@/app/atelier/(portal)/contacts/journal-mentions'
import { TIMELINE_KINDS } from '@/lib/contacts/person-timeline-kinds'
import { runOpenReads } from '@/lib/atelier/open-read-server'
import { contactListOpenKey, contactOpenKey, type ContactSectionCounts, type OpenReadBundle } from '@/lib/atelier/open-read-keys'

type Job = [string, () => Promise<unknown>]

/** The person page's reads on open (desk and phone alike). */
export async function loadContactCardOpen(id: number): Promise<OpenReadBundle> {
  const k = contactOpenKey
  const jobs: Job[] = [
    [k.owns(id), () => readPersonWorks(id, 'owns')],
    [k.holds(id), () => readPersonWorks(id, 'holds')],
    [k.bought(id), () => readPersonWorks(id, 'bought')],
    [k.seenKit(id), () => readPersonSeen(id, 'kit')],
    [k.seenEvent(id), () => readPersonSeen(id, 'event')],
    [k.locked(id), () => readPersonLocked(id)],
    [k.links(id), () => readPersonLinks(id)],
    [k.spheres(id), () => readContactSpheres(id)],
    [k.timelineCounts(id), () => readPersonTimelineCounts(id)],
    [k.timeline(id), () => readPersonTimeline(id, null, null)],
    [k.orders(id), () => readPersonOrders(id, 0)],
    [k.papers(id), () => readPersonPapers(id, 0)],
    [k.journal(id), () => readContactJournalMentions(id)],
    // Admin only: the action answers null to anyone else (its own guard).
    [k.findings(id), () => readCardFindings(id)],
  ]
  const bundle = await runOpenReads(jobs)
  bundle[k.sections(id)] = { ok: true, v: sectionCounts(bundle, id) }
  return bundle
}

/** The contacts list's sphere chips and their counts (asked of the database), and per card what the list shows
 *  and searches (e-mail, phone, cities, notes, work counts — private cards left out for a non-admin). */
export async function loadContactListOpen(): Promise<OpenReadBundle> {
  const k = contactListOpenKey
  return runOpenReads([
    [k.spheres, () => readSpheres()],
    [k.sphereCounts, () => readSphereCounts()],
    [k.index, () => readContactListIndex()],
  ])
}

function value(bundle: OpenReadBundle, key: string): unknown {
  const s = bundle[key]
  return s && s.ok ? s.v : undefined
}

/** `count` of a paged read; null when it failed or was refused (the section then shows and reads itself). */
function pagedCount(v: unknown): number | null {
  return v && typeof v === 'object' && 'ok' in v && 'count' in v && typeof (v as { count: unknown }).count === 'number' ? (v as { count: number }).count : null
}

function itemsCount(v: unknown): number | null {
  const items = v && typeof v === 'object' && 'ok' in v ? (v as { items?: unknown }).items : undefined
  return Array.isArray(items) ? items.length : null
}

function sectionCounts(bundle: OpenReadBundle, id: number): ContactSectionCounts {
  const k = contactOpenKey
  const tl = value(bundle, k.timelineCounts(id))
  const tlCounts = tl && typeof tl === 'object' && 'ok' in tl ? ((tl as { counts?: Record<string, number> }).counts ?? null) : null
  const locked = value(bundle, k.locked(id))
  const papers = pagedCount(value(bundle, k.papers(id)))
  return {
    owns: pagedCount(value(bundle, k.owns(id))),
    holds: pagedCount(value(bundle, k.holds(id))),
    bought: pagedCount(value(bundle, k.bought(id))),
    seenKit: pagedCount(value(bundle, k.seenKit(id))),
    seenEvent: pagedCount(value(bundle, k.seenEvent(id))),
    links: itemsCount(value(bundle, k.links(id))),
    timeline: tlCounts ? TIMELINE_KINDS.reduce((n, kind) => n + (tlCounts[kind] ?? 0), 0) : null,
    orders: pagedCount(value(bundle, k.orders(id))),
    papers: papers == null || !Array.isArray(locked) ? null : papers + locked.length,
    journal: itemsCount(value(bundle, k.journal(id))),
  }
}
