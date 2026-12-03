// Slice names for the "one read per screen open" bundles (TODO 18, owner GO 2026-11-16).
// Shared by the server read actions (`app/atelier/works/drawer-open-actions.ts`,
// `app/atelier/atelier-open-actions.ts`) and the client registry (`lib/atelier/open-reads.ts`),
// so both sides name each slice the same way. Plain module: no 'use server' / 'use client'.

/** Server → client: one result per slice; `ok: false` = that read failed, the section reads it again itself. */
export type OpenReadSlice<T = unknown> = { ok: true; v: T } | { ok: false }
export type OpenReadBundle = Record<string, OpenReadSlice>

export const linkedVoiceNotesKey = (field: string, value: string | number) => `voiceNotes:${field}:${value}`
/** Voice notes linked to a record but locked for the reader (shared by works, ideas, processes). */
export const lockedVoiceNotesKey = (field: string, value: string | number) => `voiceNotesLocked:${field}:${value}`

/** Work card (drawer) — everything its sections read when a work opens. */
export const drawerOpenKey = {
  images: (id: number) => `drawer.images:${id}`,
  longText: (id: number) => `drawer.longText:${id}`,
  links: (id: number) => `drawer.links:${id}`,
  voiceNotes: (id: number) => linkedVoiceNotesKey('oeuvre_id', id),
  conditionReports: (id: number) => `drawer.conditionReports:${id}`,
  sessions: (id: number) => `drawer.sessions:${id}`,
  sessionLocations: (id: number) => `drawer.sessionLocations:${id}`,
  description: (id: number) => `drawer.description:${id}`,
  posts: (id: number) => `drawer.posts:${id}`,
  cost: (id: number) => `drawer.cost:${id}`,
  returnHint: (id: number) => `drawer.returnHint:${id}`,
  // T-188 slice 1: the five sections that still read on their own after the card's read.
  noteLines: (id: number) => `drawer.noteLines:${id}`,
  lockedVoiceNotes: (id: number) => lockedVoiceNotesKey('oeuvre_id', id),
  provenance: (id: number) => `drawer.provenance:${id}`,
  edition: (id: number) => `drawer.edition:${id}`,
  order: (id: number) => `drawer.order:${id}`,
} as const

export type DrawerOpenOptions = { cost: boolean; returnHint: boolean }

export function drawerOpenKeys(id: number, opts: DrawerOpenOptions): string[] {
  const k = drawerOpenKey
  const keys = [
    k.images(id), k.longText(id), k.links(id), k.voiceNotes(id), k.conditionReports(id), k.sessions(id), k.sessionLocations(id), k.description(id), k.posts(id),
    k.noteLines(id), k.lockedVoiceNotes(id), k.provenance(id), k.edition(id), k.order(id),
  ]
  if (opts.cost) keys.push(k.cost(id))
  if (opts.returnHint) keys.push(k.returnHint(id))
  return keys
}

/** Atelier frame (every tab) — reads it makes once when the page opens. */
export const shellOpenKey = {
  postPaint: 'shell.postPaint',
  teamActivity: (since: string) => `shell.teamActivity:${since}`,
  kaizen: 'shell.kaizen',
  conflicts: 'shell.conflicts',
  /** Menu counts of work under way (TODO 19): with the frame's read, not a separate action ahead of the tab's. */
  sidebar: 'shell.sidebar',
} as const

/** Overview tab — carried by the frame's read when the page opens on Overview. */
export const overviewOpenKey = {
  seeAgain: 'overview.seeAgain',
  reminders: 'overview.reminders',
  /** Counts over the whole catalogue (TODO 18): right before the background load finishes. */
  counts: 'overview.counts',
  // T-188 slice 3: the Overview's other sections, which read one after the other in the action line.
  business: 'overview.business',
  health: 'overview.health',
  dateGuesses: 'overview.dateGuesses',
  /** A team member's column (`OverviewMine`); served to non-admins only. */
  proposals: 'overview.proposals',
  todoMe: 'overview.todoMe',
  noteLines: 'overview.noteLines',
  /** Admin's column and cards (`OverviewFil`, `FilDecideSection`, `TabUseCard`, local jobs); served to admins only. */
  fil: 'overview.fil',
  waitingList: 'overview.waitingList',
  waitingCount: 'overview.waitingCount',
  tabUse: 'overview.tabUse',
  embedBacklog: 'overview.embedBacklog',
  voiceBacklog: 'overview.voiceBacklog',
  archiveRun: 'overview.archiveRun',
} as const

export const OVERVIEW_REMINDER_LIMIT = 200

export function shellOpenKeys(since: string, overview: boolean): string[] {
  const keys: string[] = [shellOpenKey.postPaint, shellOpenKey.teamActivity(since), shellOpenKey.kaizen, shellOpenKey.conflicts, shellOpenKey.sidebar]
  if (overview) keys.push(...overviewOpenKeys())
  return keys
}

/**
 * Every Overview slice. The server serves the team member's or the admin's set (it checks `is_admin()` itself);
 * a key it does not serve resolves to « no slice » at once and that section reads alone (no wait).
 */
export function overviewOpenKeys(): string[] {
  const k = overviewOpenKey
  return [
    k.seeAgain, k.reminders, k.counts, k.business, k.health, k.dateGuesses,
    k.proposals, k.todoMe, k.noteLines,
    k.fil, k.waitingList, k.waitingCount, k.tabUse, k.embedBacklog, k.voiceBacklog, k.archiveRun,
  ]
}

/** Contact card (person page, T-188 slice 2) — everything it reads when a person opens. */
export const contactOpenKey = {
  owns: (id: number) => `contact.owns:${id}`,
  holds: (id: number) => `contact.holds:${id}`,
  bought: (id: number) => `contact.bought:${id}`,
  seenKit: (id: number) => `contact.seenKit:${id}`,
  seenEvent: (id: number) => `contact.seenEvent:${id}`,
  locked: (id: number) => `contact.locked:${id}`,
  links: (id: number) => `contact.links:${id}`,
  spheres: (id: number) => `contact.spheres:${id}`,
  timelineCounts: (id: number) => `contact.timelineCounts:${id}`,
  /** First page of the whole timeline (no kind chosen). */
  timeline: (id: number) => `contact.timeline:${id}`,
  orders: (id: number) => `contact.orders:${id}`,
  papers: (id: number) => `contact.papers:${id}`,
  journal: (id: number) => `contact.journal:${id}`,
  /** The PC's findings (admin only; null for anyone else). */
  findings: (id: number) => `contact.findings:${id}`,
  /** How many items each section holds (`ContactSectionCounts`): empty sections stay folded. */
  sections: (id: number) => `contact.sections:${id}`,
} as const

/** Items per person-page section; null = unknown (its read failed or was refused): the section shows. */
export type ContactSection = 'owns' | 'holds' | 'bought' | 'seenKit' | 'seenEvent' | 'links' | 'timeline' | 'orders' | 'papers' | 'journal'
export type ContactSectionCounts = Record<ContactSection, number | null>

export function contactOpenKeys(id: number): string[] {
  const k = contactOpenKey
  return [
    k.owns(id), k.holds(id), k.bought(id), k.seenKit(id), k.seenEvent(id), k.locked(id), k.links(id), k.spheres(id),
    k.timelineCounts(id), k.timeline(id), k.orders(id), k.papers(id), k.journal(id), k.findings(id), k.sections(id),
  ]
}

/** Contacts list (sphere chips), with the tab. */
export const contactListOpenKey = {
  spheres: 'contacts.spheres',
  sphereCounts: 'contacts.sphereCounts',
  /** Per card: e-mail, phone, cities, search text, work counts (T-188 slice 5, `readContactListIndex`). */
  index: 'contacts.index',
} as const

export function contactListOpenKeys(): string[] {
  const k = contactListOpenKey
  return [k.spheres, k.sphereCounts, k.index]
}
