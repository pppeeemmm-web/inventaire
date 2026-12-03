'use client'

// ContactsTab — searchable, filterable contact list with full field set + edit/create.
// Supports multiple addresses per contact: places linked to the card (contact_place_lines, Places phase B).
// Reads (T-188 slice 5): the list's own data (e-mail, phone, cities, search text, work counts) comes with the tab's
// one GET read (`/api/open/contacts` → `readContactListIndex`); a card's full rows (e-mails, phones, places, sites,
// socials, works) are read for the opened card only. No whole detail table and no catalogue on open.

import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { useState, useMemo, useEffect, useCallback, useLayoutEffect, useRef } from 'react'
import { createClient } from '@/lib/supabase/client'
import { openReadOr, primeContactCardOpen, primeContactListOpen, whenOpenRead } from '@/lib/atelier/open-reads'
import { contactListOpenKey, contactOpenKey } from '@/lib/atelier/open-read-keys'

import { saveContactsBatch } from '@/app/atelier/(portal)/contacts/save-contact'
import { saveContactRefusalText } from '@/lib/contacts/save-contact-message'
import { confirmIfSimilarContact } from '@/lib/contacts/similar-contact-warning'
import {
  checkOllamaListening,
  deleteContacts,
  importGoogleContacts,
  mergeContacts,
  previewContactFromUrl,
  saveContactWithConflictCheck,
  type ImportedContact,
  type UrlEnrichMeta,
} from '@/app/atelier/(portal)/contacts/actions'
import { runOllamaInstructionScript } from '@/app/atelier/ollama/actions'
import { getCardSuggestion } from '@/app/atelier/(portal)/ai/actions'
import type { CardSuggestion } from '@/lib/ai-card-suggestion'
import { OLLAMA_SCRIPT_INSTRUCTIONS } from '@/lib/ollama-script'
import { useI18n } from '@/lib/i18n/context'
import { useMediaQuery } from '@/lib/useMediaQuery'
import { toast } from '@/lib/ui/toast'
import { ReportLinkButton } from '@/components/atelier/ReportLinkButton'
import { ContactsPhoneList } from '@/components/atelier/contacts/ContactsPhoneList'
import { formatContactDeleteBlockers } from '@/lib/contacts/delete-blockers'
import { compareContactsByName, contactListLabel, contactPersonListName, contactSearchText, pickableContacts } from '@/lib/contacts/contact-display'
import { useUnsavedActionGuard } from '@/hooks/useUnsavedActionGuard'
import { useUnsavedCloseGuard } from '@/hooks/useUnsavedCloseGuard'
import type { Oeuvre } from '@/lib/types/database'
import {
  ContactEditorPanel,
  type ContactEditorPanelHandle,
} from '@/components/atelier/ContactEditorPanel'
import { PHONE_SLIDE_UP_CLASS, PhoneSlideUpStyle } from '@/components/shared/phone/PhoneSlideUp'
import { PersonPage } from '@/components/atelier/PersonPage'
import type { TakenAnswer } from '@/components/atelier/CardFindings'
import {
  readContactIdsWithSphere,
  readSphereCounts,
  readSpheres,
  type Sphere,
} from '@/app/atelier/(portal)/contacts/people-actions'
import { readContactListIndex } from '@/app/atelier/(portal)/contacts/list-index-actions'
import { ADDRESS_LINE_COLS } from '@/components/atelier/contact-editor-types'
import { phoneMatches, phoneQueryDigits } from '@/lib/contacts/phone-search'
import {
  buildContactListEntry,
  EMPTY_WORK_COUNTS,
  type ContactListEntry,
  type ContactListIndex,
  type ContactWorkCounts,
} from '@/lib/contacts/contact-list-entry'
import type {
  ContactAddress,
  ContactEmail,
  ContactPhone,
  ContactRow,
  ContactSocial,
  ContactWebsite,
} from '@/components/atelier/contact-editor-types'

function SortInd({ k, current, dir }: { k: string; current: string; dir: 'asc' | 'desc' }) {
  if (k !== current) return <span style={{ opacity: 0.2, marginLeft: 4, fontSize: 13 }}>↕</span>
  return <span style={{ color: 'var(--ac)', marginLeft: 4, fontSize: 13 }}>{dir === 'asc' ? '↑' : '↓'}</span>
}

// ── Types ────────────────────────────────────────────────────────────

interface Props {
  contacts: ContactRow[]
  conflicts?: any[]
  /** The Atelier's own contact list (sidebar badge, work-card pickers) follows this tab's adds / edits / deletes / merges. */
  onContactsChange?: (rows: ContactRow[]) => void
  /** Works pointing at changed contacts follow too (the DB moves them on merge, clears them on delete). */
  onContactsMerged?: (fromId: number, intoId: number) => void
  onContactsDeleted?: (ids: number[]) => void
  /** The Atelier's address list (Inventory, work overlay, Curation dock, Compare) follows this tab's address edits,
   *  merges (rows re-pointed to the kept contact) and deletes. Reports the cards that changed and their rows (this
   *  tab holds the rows of the cards it opened only): the Atelier replaces those cards' rows. */
  onAddressesChange?: (contactIds: number[], rows: ContactAddress[]) => void
}

/** The opened card's own `Contact` columns beyond the list row (editor, person page). */
const EXTRA_COLS =
  'ContactID, NomInstitution, Nom, "Prénom", Role, is_private, archived_at, Email, IndicatifPays1, "Téléphone1", IndicatifPays2, "Téléphone2", Adresse, CodePostal, Ville, Pays, Notes, PersonneResponsable, RoleResponsable, Actif, Genre, is_team_member, auth_user_id, born_on, born_precision, born_circa, died_on, died_precision, died_circa, other_names'
const LIST_COLS = 'ContactID, NomInstitution, Nom, "Prénom", Role, Ville, Pays, is_private, archived_at'
const WORKS_PAGE = 1000

// ── Helpers ──────────────────────────────────────────────────────────

function isArchivedRow(c: ContactRow): boolean {
  return !!(c as ContactRow & { archived_at?: string | null }).archived_at
}

/** Lists: `DUPONT Marie · Galerie X`, `Galerie X`, else `#id` (lib/contacts/contact-display.ts). */
function displayName(c: ContactRow): string {
  return contactListLabel(c)
}

// ── Component ────────────────────────────────────────────────────────

export function ContactsTab({ contacts: initialContacts, conflicts = [], onContactsChange, onContactsMerged, onContactsDeleted, onAddressesChange }: Props) {
  const { t, lang } = useI18n()
  const listLocale = lang === 'fr' ? 'fr-FR' : 'en-GB'
  const narrow = useMediaQuery('(max-width: 767px)')
  const [quickBusy, setQuickBusy] = useState(false)
  const [isAdmin,    setIsAdmin]    = useState(false)
  const [contacts,   setContacts]   = useState<ContactRow[]>(initialContacts)
  // The Atelier's list arrives after its first paint, often after this tab mounted: follow it (this tab no longer
  // reads its own copy on open, T-188 slice 5). Its own edits go up first (onContactsChange), so they come back here.
  const seenContactsPropRef = useRef(initialContacts)
  useEffect(() => {
    if (seenContactsPropRef.current === initialContacts) return
    seenContactsPropRef.current = initialContacts
    setContacts(initialContacts)
  }, [initialContacts])
  // Report every change after the first render (a delete used to leave the sidebar badge and the pickers stale).
  const onContactsChangeRef = useRef(onContactsChange)
  onContactsChangeRef.current = onContactsChange
  const contactsReportedRef = useRef(contacts)
  useEffect(() => {
    if (contactsReportedRef.current === contacts) return
    contactsReportedRef.current = contacts
    onContactsChangeRef.current?.(contacts)
  }, [contacts])
  const [q,          setQ]          = useState('')
  const [searchBy,   setSearchBy]   = useState('all')
  const [role,       setRole]       = useState('all')
  /** Admin only: show only « Privé » contacts. */
  const [privateOnly, setPrivateOnly] = useState(false)
  /** Show only archived cards (the default list hides them). */
  const [archivedOnly, setArchivedOnly] = useState(false)
  /** Sphere filter: '' = all; sphereIds = contacts carrying the chosen sphere (asked of the database). */
  const [sphere, setSphere] = useState('')
  const [sphereIds, setSphereIds] = useState<Set<number> | null>(null)
  const [spheres, setSpheres] = useState<Sphere[]>([])
  const [sphereCounts, setSphereCounts] = useState<Record<string, number>>({})
  useEffect(() => {
    let alive = true
    // One GET with the tab (T-188): the chips, their counts and the list's own data (slice 5), not Server Actions in
    // the line ahead of the open card's read nor the browser reads of every detail table. Opened on a card by a link
    // (`?contact=`): the card's read goes first, the list's after it (F5: the card is what was asked for).
    const linked = Number(new URLSearchParams(window.location.search).get('contact'))
    const cardFirst = Number.isInteger(linked) && linked > 0
    if (cardFirst) primeContactCardOpen(linked)
    void (cardFirst ? whenOpenRead(contactOpenKey.sections(linked)) : Promise.resolve()).then(() => {
      if (!alive) return null
      primeContactListOpen()
      return Promise.all([
      openReadOr(contactListOpenKey.spheres, () => readSpheres()),
      openReadOr(contactListOpenKey.sphereCounts, () => readSphereCounts()),
      openReadOr(contactListOpenKey.index, () => readContactListIndex()),
      ])
    }).then((got) => {
      if (!alive || !got) return
      const [s, c, ix] = got
      if ('ok' in s) setSpheres(s.all)
      if ('ok' in c) setSphereCounts(c.counts)
      if ('ok' in ix) applyListIndex(ix.index)
      else toast.error(`${t('error_prefix')} ${ix.error}`)
    })
    return () => { alive = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per tab mount (applyListIndex / t are stable enough: a language switch needs no re-read)
  }, [])
  /** A person's spheres changed on the page: counts and the active filter's ids are asked again. */
  const sphereRef = useRef(sphere)
  sphereRef.current = sphere
  const refreshSpheres = useCallback(() => {
    void readSphereCounts().then((c) => {
      if ('ok' in c) setSphereCounts(c.counts)
    })
    const key = sphereRef.current
    if (!key) return
    void readContactIdsWithSphere(key).then((r) => {
      if ('ok' in r && sphereRef.current === key) setSphereIds(new Set(r.ids))
    })
  }, [])
  const pickSphere = useCallback((key: string) => {
    setSphere(key)
    if (!key) { setSphereIds(null); return }
    void readContactIdsWithSphere(key).then((r) => {
      if ('ok' in r) setSphereIds(new Set(r.ids))
      else { setSphere(''); setSphereIds(null) }
    })
  }, [])
  const sphereOptions = useMemo(
    () =>
      spheres
        .map((s) => ({ key: s.key, label: lang === 'fr' ? s.fr : s.en }))
        .sort((a, b) => a.label.localeCompare(b.label, lang === 'fr' ? 'fr-FR' : 'en-GB')),
    [spheres, lang],
  )
  const [sortKey,   setSortKey]    = useState<string>('alpha')
  const [sortDir,    setSortDir]    = useState<'asc' | 'desc'>('asc')
  const toggleSort = (k: string) => {
    if (sortKey === k) {
      setSortDir(sortDir === 'asc' ? 'desc' : 'asc')
    } else {
      setSortKey(k)
      setSortDir('asc')
    }
  }
  const [activeId,   setActiveId]   = useState<number | null>(null)
  const [isCreating, setIsCreating] = useState(false)
  /** A contact opened shows the person page; « Modifier » turns this on and shows the editor (People.md §5). */
  const [editing, setEditing] = useState(false)
  useEffect(() => {
    setEditing(false)
  }, [activeId])
  const [editorNonce, setEditorNonce] = useState(0)
  const [editorDirty, setEditorDirty] = useState(false)
  const editorRef = useRef<ContactEditorPanelHandle | null>(null)
  const pendingProceedRef = useRef<(() => void) | null>(null)
  const activeIdRef = useRef<number | null>(null)
  useEffect(() => {
    activeIdRef.current = activeId
  }, [activeId])
  const editingRef = useRef(false)
  useEffect(() => {
    editingRef.current = editing
  }, [editing])
  const [selected,   setSelected]   = useState<Set<number>>(new Set())
  const [busy,       setBusy]       = useState(false)
  const [importing,  setImporting]  = useState(false)
  const [urlModalOpen, setUrlModalOpen] = useState(false)

  // The opened card's full rows (editor, person page): read for that card only, when it opens. `detailIds` = the
  // cards whose rows here are complete; the list uses its index (`listIndex`) for every other card.
  const [extra,      setExtra]      = useState<Record<number, ContactRow>>({})
  const [addresses,  setAddresses]  = useState<Record<number, ContactAddress[]>>({})
  const [emails,     setEmails]     = useState<Record<number, ContactEmail[]>>({})
  const [phones,     setPhones]     = useState<Record<number, ContactPhone[]>>({})
  const [websites,   setWebsites]   = useState<Record<number, ContactWebsite[]>>({})
  const [socials,    setSocials]    = useState<Record<number, ContactSocial[]>>({})
  const [detailIds,  setDetailIds]  = useState<ReadonlySet<number>>(() => new Set())
  /** The opened card's works (owner / custodian / buyer), for the editor's lists — not the whole catalogue. */
  const [cardWorks,  setCardWorks]  = useState<Record<number, Oeuvre[]>>({})
  // Report address changes up, per card (the shell's list stayed stale until reload): only the cards whose rows
  // changed here, so a card never opened here keeps the Atelier's own rows.
  const onAddressesChangeRef = useRef(onAddressesChange)
  onAddressesChangeRef.current = onAddressesChange
  const addressesReportedRef = useRef(addresses)
  useEffect(() => {
    const prev = addressesReportedRef.current
    if (prev === addresses) return
    addressesReportedRef.current = addresses
    const changed = new Set<number>()
    for (const k of new Set([...Object.keys(prev), ...Object.keys(addresses)])) {
      const id = Number(k)
      if (prev[id] !== addresses[id]) changed.add(id)
    }
    if (changed.size === 0) return
    const ids = [...changed]
    onAddressesChangeRef.current?.(ids, ids.flatMap((id) => addresses[id] ?? []))
  }, [addresses])

  /** The list's own data, from the tab's GET (or its fallback): per card e-mail / phone / cities / search text. */
  const [listIndex, setListIndex] = useState<Record<number, ContactListEntry>>({})
  const [workCounts, setWorkCounts] = useState<ContactWorkCounts>(EMPTY_WORK_COUNTS)
  // List of all roles from tblRole
  const [allRoles,   setAllRoles]   = useState<string[]>([])
  const applyListIndex = useCallback((ix: ContactListIndex) => {
    setListIndex(ix.entries)
    setWorkCounts(ix.works)
    setAllRoles(ix.roles)
  }, [])

  useEffect(() => {
    let alive = true
    void createClient().rpc('is_admin').then(({ data }) => { if (alive) setIsAdmin(data === true) })
    return () => { alive = false }
  }, [])

  /** The opened card's rows arrived (the editor reads them only when it mounts). */
  const junctionsLoaded = activeId != null && detailIds.has(activeId)

  /** One card's full rows, for its person page and editor (as ContactQuickModal reads them). */
  const loadCardDetails = useCallback(async (id: number): Promise<boolean> => {
    const sb = createClient()
    try {
      const [exRes, addrRes, emailRes, phoneRes, webRes, socialRes] = await Promise.all([
        sb.from('Contact').select(EXTRA_COLS).eq('ContactID', id).maybeSingle(),
        sb.from('contact_place_lines').select(ADDRESS_LINE_COLS).eq('contact_id', id).order('position'),
        sb.from('contact_emails').select('*').eq('contact_id', id),
        sb.from('contact_phones').select('*').eq('contact_id', id),
        sb.from('contact_websites').select('*').eq('contact_id', id),
        sb.from('contact_socials').select('*').eq('contact_id', id),
      ])
      for (const r of [exRes, addrRes, emailRes, phoneRes, webRes, socialRes]) if (r.error) throw new Error(r.error.message)
      // No row (gone, or not readable): the list keeps its index line; the card shows its own refusal.
      if (!exRes.data) return false
      setExtra((p) => ({ ...p, [id]: exRes.data as unknown as ContactRow }))
      setAddresses((p) => ({ ...p, [id]: (addrRes.data ?? []) as ContactAddress[] }))
      setEmails((p) => ({ ...p, [id]: (emailRes.data ?? []) as ContactEmail[] }))
      setPhones((p) => ({ ...p, [id]: (phoneRes.data ?? []) as ContactPhone[] }))
      setWebsites((p) => ({ ...p, [id]: (webRes.data ?? []) as ContactWebsite[] }))
      setSocials((p) => ({ ...p, [id]: (socialRes.data ?? []) as ContactSocial[] }))
      setDetailIds((p) => (p.has(id) ? p : new Set([...p, id])))
      return true
    } catch (err) {
      console.error('[contact card rows]', err)
      toast.error(`${t('error_prefix')} ${err instanceof Error ? err.message : String(err)}`)
      return false
    }
  }, [t])

  /** The opened card's works (owner / custodian / buyer), read when its editor opens — the only place listing them. */
  const loadCardWorks = useCallback(async (id: number) => {
    const sb = createClient()
    const readWorks = async (): Promise<{ data: Oeuvre[]; error: { message: string } | null }> => {
      const all: Oeuvre[] = []
      for (let from = 0; ; from += WORKS_PAGE) {
        const { data, error } = await sb
          .from('Oeuvres')
          .select('OeuvreID, ContactID, LocalisationID, AcheteurID')
          .or(`ContactID.eq.${id},LocalisationID.eq.${id},AcheteurID.eq.${id}`)
          .is('deleted_at', null)
          .order('OeuvreID')
          .range(from, from + WORKS_PAGE - 1)
        if (error) return { data: all, error }
        const page = (data ?? []) as unknown as Oeuvre[]
        all.push(...page)
        if (page.length < WORKS_PAGE) return { data: all, error: null }
      }
    }
    const res = await readWorks()
    if (res.error) {
      toast.error(`${t('error_prefix')} ${res.error.message}`)
      return
    }
    setCardWorks((p) => ({ ...p, [id]: res.data }))
  }, [t])

  /** After an import / merge / quick add: the list, its index and the opened card's rows again. */
  const refreshContactsClientData = useCallback(async (): Promise<boolean> => {
    try {
      const [listRes, ix] = await Promise.all([
        createClient().from('Contact').select(LIST_COLS).order('ContactID'),
        readContactListIndex(),
      ])
      if (listRes.error) throw listRes.error
      if ('error' in ix) throw new Error(ix.error)
      if (listRes.data) setContacts(listRes.data as ContactRow[])
      applyListIndex(ix.index)
      setCardWorks({}) // a merge moves works: the editor reads its card's again
      // Rows read earlier may be stale (a merge moves e-mails / phones / sites onto the kept card): every card
      // opened from now on reads its rows again; until then the fresh index stands for it.
      setDetailIds(new Set())
      const open = activeIdRef.current
      if (open != null) return await loadCardDetails(open)
      return true
    } catch (err) {
      console.error('[contacts refresh]', err)
      toast.error(`${t('error_prefix')} ${err instanceof Error ? err.message : String(err)}`)
      return false
    }
  }, [applyListIndex, loadCardDetails, t])

  // The opened card: its one GET read starts as soon as the card is known (not once the list row has arrived),
  // and its own rows are read once.
  useLayoutEffect(() => {
    if (activeId != null && !isCreating) primeContactCardOpen(activeId)
  }, [activeId, isCreating])
  useEffect(() => {
    if (activeId == null || isCreating || detailIds.has(activeId)) return
    // A private card is admin only: its rows are never asked for by anyone else (the card read refuses it too).
    if (!isAdmin && contacts.find((c) => c.ContactID === activeId)?.is_private) return
    void loadCardDetails(activeId)
  }, [activeId, isCreating, detailIds, loadCardDetails, isAdmin, contacts])
  useEffect(() => {
    if (!editing || activeId == null || isCreating || activeId in cardWorks) return
    void loadCardWorks(activeId)
  }, [editing, activeId, isCreating, cardWorks, loadCardWorks])

  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()

  // Bureau IA « Ouvrir et vérifier » (AI desk phase 3): a business card read by the PC, pre-filled in the editor.
  // `contactId: null` = an `@name` the PC looked up (ai_job_web.sql, « Accepter »): a NEW card pre-filled.
  // `link`: a name looked up, chosen on Bureau IA as THIS existing card (« C'est une fiche existante »).
  const [aiSuggestion, setAiSuggestion] = useState<{ jobId: number; contactId: number | null; contact: CardSuggestion; from: 'card' | 'web'; link?: boolean; summary?: string | null } | null>(null)

  // Auto-open a contact card when navigated from Map / share-triage / capture / Bureau IA
  useEffect(() => {
    const fromQuery = searchParams.get('contact')
    if (fromQuery) {
      const id = parseInt(fromQuery, 10)
      if (!isNaN(id)) setActiveId(id)
      const aiJob = parseInt(searchParams.get('aiJob') ?? '', 10)
      // The admin check is the server action's (isAdmin is still loading here); a team member gets nothing.
      if (!isNaN(id) && !isNaN(aiJob)) {
        void getCardSuggestion(aiJob)
          .then((res) => {
            if ('error' in res) {
              if (res.error === 'gone') toast.error(t('ai_card_gone'))
            }
            else if (res.contactId === id) { setAiSuggestion({ jobId: aiJob, contactId: id, contact: res.contact, from: res.from, summary: res.summary }); setEditing(true) }
            // A name looked up, chosen on Bureau IA as this existing card: its Save links the name to it.
            else if (res.contactId == null && res.from === 'web') { setAiSuggestion({ jobId: aiJob, contactId: id, contact: res.contact, from: 'web', link: true, summary: res.summary }); setEditing(true) }
          })
          .catch((e: unknown) => toast.error(`${t('error_prefix')} ${e instanceof Error ? e.message : String(e)}`))
      }
      const next = new URLSearchParams(searchParams.toString())
      next.delete('contact')
      next.delete('aiJob')
      const q = next.toString()
      router.replace(q ? `${pathname}?${q}` : pathname, { scroll: false })
      return
    }
    // Bureau IA « Accepter » on a name the PC looked up: `?aiJob=` alone opens a new card pre-filled; Save = save_contact,
    // then the name in its record becomes the real `@` link (ContactEditorPanel → decideAiJob).
    const aiOnly = parseInt(searchParams.get('aiJob') ?? '', 10)
    if (!isNaN(aiOnly)) {
      void getCardSuggestion(aiOnly)
        .then((res) => {
          if ('error' in res) {
            if (res.error === 'gone') toast.error(t('ai_card_gone'))
            return
          }
          if (res.contactId == null) {
            setAiSuggestion({ jobId: aiOnly, contactId: null, contact: res.contact, from: res.from, summary: res.summary })
            setActiveId(null)
            setIsCreating(true)
          }
        })
        .catch((e: unknown) => toast.error(`${t('error_prefix')} ${e instanceof Error ? e.message : String(e)}`))
      const next = new URLSearchParams(searchParams.toString())
      next.delete('aiJob')
      const q = next.toString()
      router.replace(q ? `${pathname}?${q}` : pathname, { scroll: false })
      return
    }
    const raw = sessionStorage.getItem('pem_open_contact')
    if (!raw) return
    sessionStorage.removeItem('pem_open_contact')
    const id = parseInt(raw, 10)
    if (!isNaN(id)) setActiveId(id)
  }, [pathname, router, searchParams, t])

  // Per card what the list shows and searches: from the index, rebuilt here for a card whose full rows are loaded
  // (opened, saved, a finding taken) so the list follows its edits.
  const entries = useMemo(() => {
    if (detailIds.size === 0) return listIndex
    const next: Record<number, ContactListEntry> = { ...listIndex }
    for (const id of detailIds) {
      next[id] = buildContactListEntry(extra[id], {
        emails: emails[id] ?? [],
        phones: phones[id] ?? [],
        websites: websites[id] ?? [],
        socials: socials[id] ?? [],
        places: addresses[id] ?? [],
      })
    }
    return next
  }, [listIndex, detailIds, extra, emails, phones, websites, socials, addresses])

  const roles = useMemo(() => {
    const set = new Set<string>(allRoles)
    contacts.forEach((c) => { if (c.Role) set.add(c.Role) })
    return [...set].sort((a, b) => a.localeCompare(b, listLocale))
  }, [contacts, allRoles, listLocale])

  const listVille = useCallback((id: number): string => entries[id]?.cities || '—', [entries])

  // « Privé »: a team member does not browse or search private contacts here (admins see all). The full list still
  // goes up to the Atelier (onContactsChange) so works / orders tied to them keep their names.
  const browsable = useMemo(() => pickableContacts(contacts, { isAdmin, keepIds: [activeId], includeArchived: true }), [contacts, isAdmin, activeId])

  const filtered = useMemo(() => {
    const sq = q.trim().toLowerCase()
    const qDigits = phoneQueryDigits(sq)
    const base = browsable.filter((c) => {
      if (role !== 'all' && c.Role !== role) return false
      if (isArchivedRow(c) !== archivedOnly) return false
      if (isAdmin && privateOnly && !c.is_private) return false
      if (sphere && sphereIds && !sphereIds.has(c.ContactID)) return false
      if (sq) {
        const e = entries[c.ContactID]
        let target = ''
        if (searchBy === 'all') {
          target = [c.NomInstitution, c.Nom, c.Prénom, c.Role, e?.find.all].filter(Boolean).join(' ')
        } else if (searchBy === 'name') {
          target = contactSearchText(c)
        } else if (searchBy === 'city') {
          target = e?.find.city || [c.Ville, c.Pays].filter(Boolean).join(' ')
        } else if (searchBy === 'email') {
          target = e?.find.email ?? ''
        } else if (searchBy === 'notes') {
          target = e?.notes || ''
        }

        // A number, typed any way, finds the card (lib/contacts/phone-search.ts).
        const phoneHit = searchBy === 'all' && phoneMatches(qDigits, e?.phoneList ?? [])
        if (!phoneHit && !target.toLowerCase().includes(sq)) return false
      }
      return true
    })
    
    const list = [...base]
    const byName = compareContactsByName(lang)
    list.sort((a, b) => {
      const dir = sortDir === 'asc' ? 1 : -1
      
      if (sortKey === 'alpha') {
        return byName(a, b) * dir
      }
      if (sortKey === 'role') {
        const ra = (a.Role || 'Zzz').toLowerCase()
        const rb = (b.Role || 'Zzz').toLowerCase()
        if (ra !== rb) return ra.localeCompare(rb, listLocale) * dir
        return byName(a, b) * dir
      }
      if (sortKey === 'ContactID') {
        return (a.ContactID - b.ContactID) * dir
      }
      if (sortKey === 'ville') {
        return listVille(a.ContactID).localeCompare(listVille(b.ContactID), listLocale) * dir
      }
      if (sortKey === 'email') {
        const ea = entries[a.ContactID]?.email ?? ''
        const eb = entries[b.ContactID]?.email ?? ''
        return ea.localeCompare(eb, listLocale) * dir
      }
      if (sortKey === 'phone') {
        const pa = entries[a.ContactID]?.phone ?? ''
        const pb = entries[b.ContactID]?.phone ?? ''
        return pa.localeCompare(pb, listLocale) * dir
      }
      if (sortKey === 'works') {
        return ((workCounts.owner[a.ContactID] || 0) - (workCounts.owner[b.ContactID] || 0)) * dir
      }
      if (sortKey === 'loc') {
        return ((workCounts.loc[a.ContactID] || 0) - (workCounts.loc[b.ContactID] || 0)) * dir
      }
      if (sortKey === 'buyer') {
        return ((workCounts.buyer[a.ContactID] || 0) - (workCounts.buyer[b.ContactID] || 0)) * dir
      }
      return 0
    })
    return list
  }, [browsable, q, role, isAdmin, privateOnly, archivedOnly, sphere, sphereIds, searchBy, sortKey, sortDir, entries, workCounts, listVille, listLocale, lang])

  const privateCount = useMemo(() => contacts.filter((c) => c.is_private).length, [contacts])
  // The list is loaded whole client-side (as for « Privé »), so the count comes from it. Private cards stay out for non-admins.
  const archivedCount = useMemo(() => browsable.filter(isArchivedRow).length, [browsable])
  // The « n / total » counter: the total is the shelf on screen (archived cards only under the « archivées » chip).
  const shelfTotal = archivedOnly ? archivedCount : browsable.length - archivedCount
  const handleArchivedChanged = useCallback((archived: boolean) => {
    if (activeId == null) return
    const stamp = archived ? new Date().toISOString() : null
    setContacts((prev) => prev.map((c) => (c.ContactID === activeId ? ({ ...c, archived_at: stamp } as ContactRow) : c)))
  }, [activeId])

  // A PC finding taken (✓) on the person view: only this card's own data is merged (fields + the rows of its family).
  const handleFindingTaken = useCallback((a: TakenAnswer) => {
    if (activeId == null) return
    const cid = activeId
    if (a.contact) {
      const c = a.contact
      setContacts((prev) => prev.map((x) => (x.ContactID === cid ? ({ ...x, ...c } as ContactRow) : x)))
      setExtra((prev) => (prev[cid] ? { ...prev, [cid]: { ...prev[cid], ...c } as ContactRow } : prev))
    }
    if (a.rows.emails) setEmails((prev) => ({ ...prev, [cid]: a.rows.emails as unknown as ContactEmail[] }))
    if (a.rows.phones) setPhones((prev) => ({ ...prev, [cid]: a.rows.phones as unknown as ContactPhone[] }))
    if (a.rows.websites) setWebsites((prev) => ({ ...prev, [cid]: a.rows.websites as unknown as ContactWebsite[] }))
  }, [activeId])

  const handleCreated = useCallback((c: ContactRow, addrs: ContactAddress[], e: ContactEmail[], p: ContactPhone[], w: ContactWebsite[], s: ContactSocial[]) => {
    setContacts((prev) => [...prev, c])
    setExtra((prev) => ({ ...prev, [c.ContactID]: c }))
    setAddresses((prev) => ({ ...prev, [c.ContactID]: addrs }))
    setEmails((prev) => ({ ...prev, [c.ContactID]: e }))
    setPhones((prev) => ({ ...prev, [c.ContactID]: p }))
    setWebsites((prev) => ({ ...prev, [c.ContactID]: w }))
    setSocials((prev) => ({ ...prev, [c.ContactID]: s }))
    setDetailIds((prev) => new Set([...prev, c.ContactID]))
    setActiveId(c.ContactID)
    setIsCreating(false)
    setEditorNonce((n) => n + 1)
  }, [])

  const handleUpdated = useCallback((c: ContactRow, addrs: ContactAddress[], e: ContactEmail[], p: ContactPhone[], w: ContactWebsite[], s: ContactSocial[]) => {
    setContacts((prev) => prev.map((x) => x.ContactID === c.ContactID ? { ...x, ...c } : x))
    setExtra((prev) => ({ ...prev, [c.ContactID]: { ...prev[c.ContactID], ...c } }))
    setAddresses((prev) => ({ ...prev, [c.ContactID]: addrs }))
    setEmails((prev) => ({ ...prev, [c.ContactID]: e }))
    setPhones((prev) => ({ ...prev, [c.ContactID]: p }))
    setWebsites((prev) => ({ ...prev, [c.ContactID]: w }))
    setSocials((prev) => ({ ...prev, [c.ContactID]: s }))
    setDetailIds((prev) => (prev.has(c.ContactID) ? prev : new Set([...prev, c.ContactID])))
    setEditorNonce((n) => n + 1)
  }, [])

  const handleTeamAccessUpdated = useCallback(
    (patch: Pick<ContactRow, 'ContactID' | 'is_team_member' | 'auth_user_id' | 'Email'>) => {
      setExtra((prev) => ({
        ...prev,
        [patch.ContactID]: { ...prev[patch.ContactID], ...patch },
      }))
    },
    [],
  )

  const dismissEditor = useCallback(() => {
    // Closing the editor of an opened contact goes back to its page; closing a new card closes the panel.
    if (activeIdRef.current != null && editingRef.current) {
      setEditing(false)
      return
    }
    setIsCreating(false)
    setActiveId(null)
    // A new card from a name lookup closed without saving: the proposal stays on Bureau IA, not in the next new card.
    setAiSuggestion(null)
  }, [])

  const { attemptAction: attemptUnsavedProceed, unsavedDialog: navUnsavedDialog } = useUnsavedActionGuard({
    isDirty: editorDirty,
    onProceed: () => {
      pendingProceedRef.current?.()
      pendingProceedRef.current = null
    },
    performSave: async () => editorRef.current?.save() ?? Promise.resolve(false),
  })

  const requestSelectContact = useCallback(
    (id: number) => {
      if (id === activeId && !isCreating) return
      const go = () => {
        setActiveId(id)
        setIsCreating(false)
      }
      if (!editorDirty) {
        go()
        return
      }
      pendingProceedRef.current = go
      attemptUnsavedProceed()
    },
    [activeId, attemptUnsavedProceed, editorDirty, isCreating],
  )

  const requestStartCreate = useCallback(() => {
    const go = () => {
      setAiSuggestion(null)
      setIsCreating(true)
      setActiveId(null)
    }
    if (!editorDirty) {
      go()
      return
    }
    pendingProceedRef.current = go
    attemptUnsavedProceed()
  }, [attemptUnsavedProceed, editorDirty])

  const requestOpenBatch = useCallback(() => {
    const go = () => setBatchEditing(true)
    if (!editorDirty) {
      go()
      return
    }
    pendingProceedRef.current = go
    attemptUnsavedProceed()
  }, [attemptUnsavedProceed, editorDirty])

  const requestOpenMerge = useCallback(
    (pair: [number, number], keepId: number) => {
      const go = () => {
        setMergePair(pair)
        setMergeKeepId(keepId)
        setMergeOpen(true)
      }
      if (!editorDirty) {
        go()
        return
      }
      pendingProceedRef.current = go
      attemptUnsavedProceed()
    },
    [attemptUnsavedProceed, editorDirty],
  )

  const toggleAll = () => {
    if (selected.size === filtered.length) setSelected(new Set())
    else setSelected(new Set(filtered.map(c => c.ContactID)))
  }

  const toggleOne = (id: number) => {
    const next = new Set(selected)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    setSelected(next)
  }

  const [batchEditing, setBatchEditing] = useState(false)
  const [mergeOpen, setMergeOpen] = useState(false)
  const [mergePair, setMergePair] = useState<[number, number] | null>(null)
  const [mergeKeepId, setMergeKeepId] = useState<number | null>(null)

  async function handleBatchSave(data: { Role?: string; Actif?: boolean; Notes?: string; appendNotes?: boolean }): Promise<boolean> {
    setBusy(true)
    const ids = Array.from(selected)
    
    try {
      const updates: Record<number, any> = {}
      const items: Parameters<typeof saveContactsBatch>[0] = []
      for (const id of ids) {
        const update: any = {}
        if (data.Role !== undefined) update.Role = data.Role === 'Encadreur' ? 'Framer' : data.Role
        if (data.Actif !== undefined) update.Actif = data.Actif
        if (data.Notes !== undefined) {
          if (data.appendNotes) {
            const currentNotes = entries[id]?.notes || ''
            update.Notes = currentNotes ? `${currentNotes}\n${data.Notes}` : data.Notes
          } else {
            update.Notes = data.Notes
          }
        }

        // An append carries the notes it appended to, so notes changed meanwhile are refused, not lost.
        items.push({
          id,
          fields: update,
          read: data.Notes !== undefined && data.appendNotes ? { Notes: entries[id]?.notes || null } : null,
        })
        updates[id] = update
      }
      // All cards or none, in one transaction (save_contacts_batch.sql): a refused card names itself.
      const res = await saveContactsBatch(items)
      if (!('saved' in res)) {
        const refusal = saveContactRefusalText(res, t)
        const at = 'at' in res && res.at != null ? contacts.find((c) => c.ContactID === Number(res.at)) : undefined
        const who = at ? `${[at.Prénom, at.Nom].filter(Boolean).join(' ') || `#${at.ContactID}`} — ` : ''
        throw new Error(`${who}${refusal ?? ''} ${t('contacts_batch_none_saved')}`.trim())
      }

      // Bulk local update
      setContacts(prev => prev.map(c => updates[c.ContactID] ? { ...c, ...updates[c.ContactID] } : c))
      setExtra(prev => {
        const next = { ...prev }
        Object.entries(updates).forEach(([id, u]) => {
          const numId = parseInt(id)
          next[numId] = { ...next[numId], ...u }
        })
        return next
      })
      // The list's index follows (cards not opened here: « active » and notes; search text gets the new notes).
      setListIndex(prev => {
        const next = { ...prev }
        Object.entries(updates).forEach(([id, u]) => {
          const numId = parseInt(id)
          const e = next[numId]
          if (!e) return
          const notes = u.Notes !== undefined ? (u.Notes as string | null) : e.notes
          next[numId] = {
            ...e,
            actif: u.Actif !== undefined ? (u.Actif as boolean) : e.actif,
            notes,
            // Old notes out of the search text, new ones in (a replace must stop matching the old text).
            find: u.Notes !== undefined
              ? { ...e.find, all: `${(e.notes ? e.find.all.replace(e.notes.toLowerCase(), '') : e.find.all)} ${(notes ?? '').toLowerCase()}` }
              : e.find,
          }
        })
        return next
      })

      setSelected(new Set())
      setBatchEditing(false)
      return true
    } catch (err) {
      alert(`${t('error_prefix')} ${err instanceof Error ? err.message : String(err)}`)
      return false
    } finally {
      setBusy(false)
    }
  }

  async function handleDeleteSelected() {
    if (!selected.size) return
    if (!confirm(t('contacts_delete_n_confirm_fmt').replace('{n}', String(selected.size)))) return
    setBusy(true)
    const ids = Array.from(selected)
    const res = await deleteContacts(ids)
    if ('blocked' in res) { alert(formatContactDeleteBlockers(res.blocked, t)); setBusy(false); return }
    if ('error' in res) { alert(`${t('error_prefix')} ${res.error}`); setBusy(false); return }
    setContacts(prev => prev.filter(c => !selected.has(c.ContactID)))
    setAddresses(prev => {
      const next = { ...prev }
      for (const id of ids) delete next[id]
      return next
    })
    onContactsDeleted?.(ids)
    setSelected(new Set())
    if (activeId && selected.has(activeId)) {
      setActiveId(null)
      setIsCreating(false)
    }
    setBusy(false)
  }

  async function handleQuickAdd(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    // React clears `e.currentTarget` once the handler awaits: keep the form to reset it after the save.
    const form = e.currentTarget
    setQuickBusy(true)
    const fd = new FormData(form)
    const val = (k: string) => (fd.get(k) as string | null) ?? null
    // Same email or name as a card already there: warn first (not a refusal).
    let res: Awaited<ReturnType<typeof saveContactWithConflictCheck>>
    try {
      const go = await confirmIfSimilarContact(
        { nom: val('nom'), prenom: val('prenom'), institution: val('institution'), email: val('email') },
        t,
      )
      if (!go) return
      res = await saveContactWithConflictCheck(fd)
    } catch (err) {
      toast.error(`${t('error_prefix')} ${err instanceof Error ? err.message : String(err)}`)
      return
    } finally {
      setQuickBusy(false)
    }
    if ('error' in res) {
      toast.error(res.door ? (saveContactRefusalText(res.door, t) ?? res.error) : `${t('error_prefix')} ${res.error}`)
      return
    }
    toast.success(t('saveDoneUndoHint'))
    form.reset()
    refreshContactsClientData()
    window.setTimeout(() => setActiveId(res.id), 500)
  }

  const handleDeleteOne = useCallback(async (id: number) => {
    if (!confirm(t('contactDeleteOneConfirm'))) return
    setBusy(true)
    const res = await deleteContacts([id])
    if ('blocked' in res) { alert(formatContactDeleteBlockers(res.blocked, t)); setBusy(false); return }
    if ('error' in res) { alert(`${t('error_prefix')} ${res.error}`); setBusy(false); return }
    setContacts(prev => prev.filter(c => c.ContactID !== id))
    setAddresses(prev => {
      if (!(id in prev)) return prev
      const next = { ...prev }
      delete next[id]
      return next
    })
    onContactsDeleted?.([id])
    if (activeIdRef.current === id) {
      setActiveId(null)
      setIsCreating(false)
    }
    setBusy(false)
  }, [t])

  const requestDeleteActive = useCallback(() => {
    if (activeId == null) return
    const id = activeId
    const go = () => void handleDeleteOne(id)
    if (!editorDirty) {
      void go()
      return
    }
    pendingProceedRef.current = go
    attemptUnsavedProceed()
  }, [activeId, attemptUnsavedProceed, editorDirty, handleDeleteOne])

  const showEditor = isCreating || activeId != null
  const showPage = !isCreating && activeId != null && !editing
  // The card's own row read (names included) stands in until the Atelier's list has arrived.
  const editorSourceRow = activeId != null ? contacts.find((c) => c.ContactID === activeId) ?? (extra[activeId]?.ContactID === activeId ? extra[activeId] : null) : null
  const editorContactResolved: ContactRow | null =
    !isCreating && activeId != null && editorSourceRow ? { ...editorSourceRow, ...extra[activeId] } : null

  // Phone: the list stays mounted (display: none) under the editor; the outer scroller's offset is saved on open and restored on close.
  const phoneScrollRef = useRef<HTMLDivElement>(null)
  const savedPhoneScrollRef = useRef(0)
  const prevShowEditorRef = useRef(false)
  useLayoutEffect(() => {
    const el = phoneScrollRef.current
    const was = prevShowEditorRef.current
    prevShowEditorRef.current = showEditor
    if (!narrow || !el || was === showEditor) return
    el.scrollTop = showEditor ? 0 : savedPhoneScrollRef.current
  }, [showEditor, narrow])
  const rememberPhoneScroll = () => { savedPhoneScrollRef.current = phoneScrollRef.current?.scrollTop ?? 0 }

  const nameContent = (c: (typeof filtered)[number]) => (
    <>
      {(() => {
        const person = contactPersonListName(c)
        const inst = (c.NomInstitution ?? '').trim()
        return person && inst
          ? <>{person}<span style={{ color: 'var(--tx3)' }}> · {inst}</span></>
          : displayName(c)
      })()}
      {isAdmin && c.is_private && (
        <span
          data-testid="contacts-private-chip"
          title={t('contacts_private_chip_title')}
          style={{ marginLeft: 8, border: '1px solid var(--bd)', color: 'var(--tx2)', fontSize: 9, padding: '1px 5px', borderRadius: 2, letterSpacing: 0.5, verticalAlign: 'middle' }}
        >
          {t('contacts_private_chip')}
        </span>
      )}
      {conflicts.some(conf => conf.public_contact_id === c.ContactID) && (
        <span style={{ marginLeft: 8, background: 'var(--rust)', color: '#fff', fontSize: 8, padding: '1px 4px', borderRadius: 2, letterSpacing: 0.5, verticalAlign: 'middle' }}>
          {t('contacts_conflict_badge')}
        </span>
      )}
    </>
  )

  return (
    <div ref={phoneScrollRef} style={{ display: 'flex', flexDirection: 'column', height: '100%', overflowY: narrow ? 'auto' : undefined }}>

      {navUnsavedDialog}


      {batchEditing && (
        <BatchEditModal
          count={selected.size}
          roleOptions={roles}
          onClose={() => setBatchEditing(false)}
          onSave={handleBatchSave}
          busy={busy}
        />
      )}

      {/* Filter bar (desk; the phone has ContactsPhoneList) */}
      {!narrow && <div style={{
        display: 'flex', alignItems: 'center', gap: 8,
        padding: '12px 28px',
        borderBottom: '1px solid var(--bd)', flexShrink: 0, flexWrap: 'wrap',
      }}>
        <div className="t-mono-sm" style={{ color: 'var(--tx3)', whiteSpace: 'nowrap' }}>
          {filtered.length}<span style={{ opacity: 0.5 }}>/{shelfTotal}</span>
        </div>
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={t('searchPlaceholderContacts')}
          style={{ ...FIS, flex: 1, minWidth: 200 }}
        />
        <div style={{ display: 'contents' }}>
        <select value={searchBy} onChange={(e) => setSearchBy(e.target.value)} style={{ ...FIS, maxWidth: 110, minHeight: narrow ? 44 : undefined }}>
          <option value="all">{t('searchFieldAll')}</option>
          <option value="name">{t('searchFieldName')}</option>
          <option value="city">{t('searchFieldCity')}</option>
          <option value="email">{t('searchFieldEmail')}</option>
          <option value="notes">{t('searchFieldNotes')}</option>
        </select>
        <select value={role} onChange={(e) => setRole(e.target.value)} style={{ ...FIS, width: 'auto', minWidth: 140 }}>
          <option value="all">{t('allRoles')}</option>
          {roles.map((r) => <option key={r} value={r}>{r}</option>)}
        </select>
        {sphereOptions.length > 0 && (
          <select
            value={sphere}
            onChange={(e) => pickSphere(e.target.value)}
            data-testid="contacts-sphere-filter"
            style={{
              ...FIS,
              width: narrow ? '100%' : 'auto',
              minWidth: narrow ? 0 : 150,
              minHeight: narrow ? 44 : undefined,
            }}
          >
            <option value="">{t('cs_sphere_all')}</option>
            {sphereOptions.map((s) => (
              <option key={s.key} value={s.key}>{`${s.label} (${sphereCounts[s.key] ?? 0})`}</option>
            ))}
          </select>
        )}
        <button
          type="button"
          className="btn ghost sm"
          data-testid="contacts-archived-filter"
          aria-pressed={archivedOnly}
          title={t('cs_archived_title')}
          onClick={() => setArchivedOnly((v) => !v)}
          style={{
            whiteSpace: 'nowrap', flexShrink: 0, minHeight: narrow ? 44 : undefined,
            background: archivedOnly ? 'var(--bg2)' : undefined,
            borderColor: archivedOnly ? 'var(--ac)' : undefined,
            color: archivedOnly ? 'var(--ac)' : undefined,
          }}
        >
          {t('cs_archived_fmt').replace('{n}', String(archivedCount))}
        </button>
        {isAdmin && (
          <button
            type="button"
            className="btn ghost sm"
            data-testid="contacts-private-filter"
            aria-pressed={privateOnly}
            title={t('contacts_private_filter_title')}
            onClick={() => setPrivateOnly((v) => !v)}
            style={{
              whiteSpace: 'nowrap', flexShrink: 0, minHeight: narrow ? 44 : undefined,
              background: privateOnly ? 'var(--bg2)' : undefined,
              borderColor: privateOnly ? 'var(--ac)' : undefined,
              color: privateOnly ? 'var(--ac)' : undefined,
            }}
          >
            {t('contacts_private_filter_fmt').replace('{n}', String(privateCount))}
          </button>
        )}

        {selected.size > 0 && (
          <div style={{ display: 'flex', gap: 4 }}>
            <button className="btn sm" onClick={requestOpenBatch} disabled={busy} style={{ background: 'var(--ac)', borderColor: 'var(--ac)' }}>
              {t('contacts_bulk_modify_fmt').replace('{n}', String(selected.size))}
            </button>
            {isAdmin && selected.size === 2 && (
              <button
                type="button"
                className="btn sm"
                onClick={() => {
                  const sorted = Array.from(selected).sort((a, b) => a - b)
                  requestOpenMerge([sorted[0], sorted[1]], sorted[0])
                }}
                disabled={busy}
                style={{ background: 'var(--bg2)', borderColor: 'var(--bd)' }}
              >
                {t('contacts_bulk_merge')}
              </button>
            )}
            <button className="btn sm" onClick={handleDeleteSelected} disabled={busy} style={{ background: 'var(--rust)', borderColor: 'var(--rust)' }}>
              {t('contacts_bulk_delete_short')}
            </button>
          </div>
        )}
        {/* Sort toggles */}
        <div style={{ display: 'flex', border: '1px solid var(--bd)', flexShrink: 0 }}>
          {(['alpha', 'role'] as const).map((s) => (
            <button
              key={s}
              className="btn ghost sm"
              type="button"
              onClick={() => toggleSort(s)}
              style={{
                padding: '6px 12px', fontSize: 11, letterSpacing: 1,
                opacity: sortKey === s ? 1 : 0.4,
                fontWeight: sortKey === s ? 700 : 400,
                borderRight: s === 'alpha' ? '1px solid var(--bd)' : 'none',
              }}
            >
              {s === 'alpha' ? t('contacts_sort_alpha') : t('contactEditorRole')}
              {sortKey === s ? <span style={{ marginLeft: 4, color: 'var(--ac)', fontSize: 11 }}>{sortDir === 'asc' ? '↑' : '↓'}</span> : null}
            </button>
          ))}
        </div>
        <button
          className="btn ghost sm"
          onClick={requestStartCreate}
          style={{ whiteSpace: 'nowrap', flexShrink: 0 }}
        >
          {t('contacts_new_btn')}
        </button>
        <ReportLinkButton source="contacts" style={{ minHeight: undefined }} />
        <button
          className="btn ghost sm"
          onClick={() => setImporting(true)}
          style={{ whiteSpace: 'nowrap', flexShrink: 0 }}
        >
          {t('contacts_google_csv')}
        </button>
        <button
          className="btn ghost sm"
          onClick={() => setUrlModalOpen(true)}
          style={{ whiteSpace: 'nowrap', flexShrink: 0 }}
          title={t('contacts_url_tooltip')}
        >
          URL
        </button>
        </div>
      </div>}

      {importing && (
        <ImportGoogleModal
          onClose={() => setImporting(false)}
          onDone={(_n) => {
            setImporting(false)
            refreshContactsClientData()
          }}
        />
      )}

      {urlModalOpen && (
        <ImportUrlModal
          onClose={() => setUrlModalOpen(false)}
          onDone={() => {
            setUrlModalOpen(false)
            refreshContactsClientData()
          }}
        />
      )}

      {mergeOpen && mergePair && mergeKeepId != null && (
        <div
          role="presentation"
          style={{
            position: 'fixed', inset: 0, zIndex: 120,
            background: 'rgba(0,0,0,0.55)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            padding: 24,
          }}
          onClick={() => !busy && setMergeOpen(false)}
        >
          <div
            role="dialog"
            aria-labelledby="merge-title"
            onClick={(e) => e.stopPropagation()}
            style={{
              background: 'var(--bg1)', border: '1px solid var(--bd)',
              maxWidth: 440, width: '100%', padding: 24,
            }}
          >
            <div id="merge-title" className="t-eyebrow" style={{ marginBottom: 12 }}>
              {t('contacts_merge_title')}
            </div>
            <p className="t-mono-sm" style={{ color: 'var(--tx3)', lineHeight: 1.6, marginBottom: 16 }}>
              {t('contacts_merge_body')}
            </p>
            {[mergePair[0], mergePair[1]].map((id) => {
              const base = contacts.find((c) => c.ContactID === id)
              const label = base
                ? displayName({ ...base, ...extra[id] } as ContactRow)
                : `#${id}`
              return (
              <label
                key={id}
                style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10, cursor: 'pointer' }}
              >
                <input
                  type="radio"
                  name="merge-keep"
                  checked={mergeKeepId === id}
                  onChange={() => setMergeKeepId(id)}
                  disabled={busy}
                />
                <span style={{ fontSize: 13 }}>
                  #{id} — {label}
                </span>
              </label>
              )
            })}
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 20 }}>
              <button type="button" className="btn ghost sm" onClick={() => setMergeOpen(false)} disabled={busy}>
                {t('cancel')}
              </button>
              <button
                type="button"
                className="btn sm"
                style={{ background: 'var(--ac)', borderColor: 'var(--ac)' }}
                disabled={busy}
                onClick={async () => {
                  if (!mergePair || mergeKeepId == null) return
                  const fromId = mergePair[0] === mergeKeepId ? mergePair[1] : mergePair[0]
                  setBusy(true)
                  try {
                    const res = await mergeContacts(mergeKeepId, fromId)
                    if ('error' in res) {
                      const msg =
                        res.error === 'merge_invoices' ? t('contacts_merge_err_invoices')
                        : res.error === 'merge_both_invoiced' ? t('contacts_merge_err_both_invoiced')
                        : `${t('error_prefix')} ${res.error}`
                      toast.error(msg)
                      return
                    }
                    setContacts((prev) => prev.filter((c) => c.ContactID !== fromId))
                    onContactsMerged?.(fromId, mergeKeepId)
                    setExtra((prev) => {
                      const next = { ...prev }
                      delete next[fromId]
                      return next
                    })
                    setEmails((prev) => {
                      const next = { ...prev }
                      delete next[fromId]
                      return next
                    })
                    setPhones((prev) => {
                      const next = { ...prev }
                      delete next[fromId]
                      return next
                    })
                    setWebsites((prev) => {
                      const next = { ...prev }
                      delete next[fromId]
                      return next
                    })
                    setSocials((prev) => {
                      const next = { ...prev }
                      delete next[fromId]
                      return next
                    })
                    // The server moved them to the kept contact (mergeContacts): re-point here, the refresh below reloads.
                    setAddresses((prev) => {
                      // Same rule as the server (merge_contacts): a link to a place the kept contact already has is dropped.
                      const keptPlaces = new Set((prev[mergeKeepId] ?? []).map((a) => a.place_id).filter((x) => x != null))
                      const moved = (prev[fromId] ?? [])
                        .filter((a) => a.place_id == null || !keptPlaces.has(a.place_id))
                        .map((a) => ({ ...a, contact_id: mergeKeepId }))
                      const next = { ...prev }
                      delete next[fromId]
                      if (moved.length) next[mergeKeepId] = [...(next[mergeKeepId] ?? []), ...moved]
                      return next
                    })
                    const refreshed = await refreshContactsClientData()
                    if (!refreshed) {
                      toast.error(`${t('error_prefix')} ${t('contacts_merge_refresh_failed')}`)
                      return
                    }
                    setSelected(new Set())
                    setActiveId(res.keptId)
                    setEditorNonce((n) => n + 1)
                    setMergeOpen(false)
                    setMergePair(null)
                    toast.success(t('contacts_merge_success'))
                  } catch (err) {
                    console.error('[contacts merge]', err)
                    toast.error(`${t('error_prefix')} ${err instanceof Error ? err.message : String(err)}`)
                  } finally {
                    setBusy(false)
                  }
                }}
              >
                {busy ? t('loading') : t('contacts_merge_submit')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Table + editor drawer */}
      <div
        style={{
          flex: narrow ? 'none' : 1,
          display: 'flex',
          flexDirection: narrow && showEditor ? 'column' : 'row',
          minHeight: 0,
          minWidth: 0,
        }}
      >
        {narrow ? (
          <div style={{ display: showEditor ? 'none' : 'block' }}>
          <ContactsPhoneList
            rows={filtered.map((c) => {
              const owned = workCounts.owner[c.ContactID]
              const person = contactPersonListName(c)
              const inst = (c.NomInstitution ?? '').trim()
              return {
                id: c.ContactID,
                title: person && inst ? `${person} · ${inst}` : displayName(c),
                sub: [(c.Role ?? '').trim(), (listVille(c.ContactID) ?? '').toString().trim(), owned && owned > 0 ? `${owned} ${t('contacts_col_works_abbr')}` : '']
                  .filter((x) => x && x !== '—').join(' · '),
                badge: [isAdmin && c.is_private ? t('contacts_private_chip') : '', conflicts.some((conf) => conf.public_contact_id === c.ContactID) ? t('contacts_conflict_badge') : ''].filter(Boolean).join(' · '),
              }
            })}
            total={shelfTotal}
            search={q} onSearch={setQ}
            searchBy={searchBy} onSearchBy={setSearchBy}
            role={role} onRole={setRole}
            roleList={browsable.map((c) => (c.Role ?? '').trim())}
            sphere={sphere} onSphere={pickSphere} sphereOptions={sphereOptions} sphereCounts={sphereCounts}
            archivedOnly={archivedOnly} onArchived={setArchivedOnly} archivedCount={archivedCount}
            privateOnly={privateOnly} onPrivate={setPrivateOnly} privateCount={privateCount}
            isAdmin={isAdmin} sortKey={sortKey} sortDir={sortDir} onSort={toggleSort}
            onClear={() => { setQ(''); setSearchBy('all'); setRole('all'); pickSphere(''); setArchivedOnly(false); setPrivateOnly(false) }}
            onOpen={(id) => { rememberPhoneScroll(); requestSelectContact(id) }}
            onNewFull={() => { rememberPhoneScroll(); requestStartCreate() }}
            onQuickAdd={(e) => void handleQuickAdd(e)} quickBusy={quickBusy}
            onImportCsv={() => setImporting(true)} onImportUrl={() => setUrlModalOpen(true)}
          />
          </div>
        ) : null}
        {!narrow && (
        <div
          className="contacts-list-scroll"
          style={{ flex: 1, minWidth: 0, overflow: 'auto', borderRight: '1px solid var(--bd)' }}
        >
          <table
            className="tbl"
            style={{
              width: '100%',
              tableLayout: 'fixed',
              /* Fixed sibling cols sum ~982px; without a floor the lone `auto` name col collapses + clips on mid-width panes */
              minWidth: 982 + 180,
            }}
          >
            <thead style={{ whiteSpace: 'nowrap' }}>
              <tr>
                <th style={{ width: 40 }}>
                  <input type="checkbox" checked={selected.size > 0 && selected.size === filtered.length} onChange={toggleAll} />
                </th>
                <th onClick={() => toggleSort('ContactID')} style={{ width: 46, cursor: 'pointer' }}>{t('contacts_col_id')} <SortInd k="ContactID" current={sortKey} dir={sortDir} /></th>
                <th
                  onClick={() => toggleSort('alpha')}
                  style={{ width: 'auto', minWidth: 168, cursor: 'pointer' }}
                >
                  {t('contacts_col_name_institution')} <SortInd k="alpha" current={sortKey} dir={sortDir} />
                </th>
                <th onClick={() => toggleSort('role')} style={{ width: 120, cursor: 'pointer' }}>{t('contactEditorRole')} <SortInd k="role" current={sortKey} dir={sortDir} /></th>
                <th onClick={() => toggleSort('ville')} style={{ width: 180, cursor: 'pointer' }}>{t('contacts_col_cities')} <SortInd k="ville" current={sortKey} dir={sortDir} /></th>
                <th onClick={() => toggleSort('email')} style={{ width: 220, cursor: 'pointer' }}>{t('contacts_col_email')} <SortInd k="email" current={sortKey} dir={sortDir} /></th>
                <th onClick={() => toggleSort('phone')} style={{ width: 160, cursor: 'pointer' }}>{t('contacts_col_phone_abbr')} <SortInd k="phone" current={sortKey} dir={sortDir} /></th>
                <th onClick={() => toggleSort('works')} style={{ width: 72, cursor: 'pointer' }} className="num" title={t('contactEditorWorksLinked')}>{t('contacts_col_works_abbr')} <SortInd k="works" current={sortKey} dir={sortDir} /></th>
                <th onClick={() => toggleSort('loc')} style={{ width: 72, cursor: 'pointer' }} className="num" title={t('contactEditorWorksLoc')}>{t('contacts_col_loc_abbr')} <SortInd k="loc" current={sortKey} dir={sortDir} /></th>
                <th onClick={() => toggleSort('buyer')} style={{ width: 72, cursor: 'pointer' }} className="num" title={t('contactEditorWorksBuyer')}>{t('contacts_col_buyer_abbr')} <SortInd k="buyer" current={sortKey} dir={sortDir} /></th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((c) => {
                const isFoc    = c.ContactID === activeId && !isCreating
                const entry    = entries[c.ContactID]
                const rowEmail = entry?.email ?? ''
                const rowPhone = entry?.phone ?? ''
                const inactive = entry?.actif === false
                return (
                  <tr
                    key={c.ContactID}
                    onClick={() => requestSelectContact(c.ContactID)}
                    style={{ cursor: 'pointer', background: isFoc ? 'var(--bg2)' : '', opacity: inactive ? 0.45 : 1 }}
                  >
                    <td>
                      <input
                        type="checkbox"
                        checked={selected.has(c.ContactID)}
                        onChange={(e) => { e.stopPropagation(); toggleOne(c.ContactID) }}
                      />
                    </td>
                    <td style={{ color: 'var(--tx3)', fontSize: 11 }}>{c.ContactID}</td>
                    <td
                      style={{
                        fontWeight: isFoc ? 600 : undefined,
                        fontSize: 13,
                        minWidth: 168,
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {nameContent(c)}
                    </td>
                    <td style={{ color: 'var(--tx3)', fontSize: 12, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.Role ?? '—'}</td>
                    <td style={{ color: 'var(--tx3)', fontSize: 12, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{listVille(c.ContactID)}</td>
                    <td style={{ color: 'var(--tx3)', fontSize: 12, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{rowEmail || <span style={{ opacity: 0.3 }}>…</span>}</td>
                    <td style={{ color: 'var(--tx3)', fontSize: 12, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{rowPhone || '—'}</td>
                    <td className="num">{workCounts.owner[c.ContactID] ?? '—'}</td>
                    <td className="num" style={{ color: 'var(--tx3)' }}>{workCounts.loc[c.ContactID] ?? '—'}</td>
                    <td className="num" style={{ color: 'var(--tx3)' }}>{workCounts.buyer[c.ContactID] ?? '—'}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        )}

        {narrow && showEditor ? <PhoneSlideUpStyle /> : null}
        <div className={narrow && showEditor ? PHONE_SLIDE_UP_CLASS : undefined} style={narrow ? { display: 'flex', flexDirection: 'column', flex: showEditor ? 1 : undefined, minHeight: 0, minWidth: 0 } : { display: 'contents' }}>
        {showPage && editorContactResolved ? (
          <PersonPage
            key={activeId}
            contact={editorContactResolved}
            emails={emails[activeId!] ?? []}
            phones={phones[activeId!] ?? []}
            addresses={addresses[activeId!] ?? []}
            websites={websites[activeId!] ?? []}
            socials={socials[activeId!] ?? []}
            isAdmin={isAdmin}
            narrow={narrow}
            onEdit={() => setEditing(true)}
            onBack={() => setActiveId(null)}
            onDelete={requestDeleteActive}
            onSpheresChanged={refreshSpheres}
            onArchivedChanged={handleArchivedChanged}
            onFindingTaken={handleFindingTaken}
          />
        ) : showEditor && (isCreating || (activeId != null && editorContactResolved)) ? (
          <ContactEditorPanel
            // Remounted once when the junction rows arrive: an editor opened from a link before them started with
            // empty lists, and its Save (rows not in the form are removed) would have dropped the contact's emails / phones / addresses.
            key={`${isCreating ? 'new' : activeId}-${editorNonce}-${junctionsLoaded ? 1 : 0}`}
            ref={editorRef}
            contact={isCreating ? null : editorContactResolved}
            initialAddresses={isCreating || activeId == null ? [] : (addresses[activeId] ?? [])}
            initialEmails={isCreating || activeId == null ? [] : (emails[activeId] ?? [])}
            initialPhones={isCreating || activeId == null ? [] : (phones[activeId] ?? [])}
            initialWebsites={isCreating || activeId == null ? [] : (websites[activeId] ?? [])}
            initialSocials={isCreating || activeId == null ? [] : (socials[activeId] ?? [])}
            roleOptions={roles}
            isAdminUser={isAdmin}
            narrow={narrow}
            oeuvres={!isCreating && activeId != null ? (cardWorks[activeId] ?? []) : []}
            onCardChanged={(c) => handleFindingTaken({ contact: c, rows: {} } as TakenAnswer)}
            onDirtyChange={setEditorDirty}
            onSpheresChanged={refreshSpheres}
            onCreated={handleCreated}
            onUpdated={handleUpdated}
            onTeamAccessUpdated={handleTeamAccessUpdated}
            onDismissEditor={dismissEditor}
            onDeleteContact={!isCreating && activeId != null ? requestDeleteActive : undefined}
            baselineEpoch={editorNonce}
            aiSuggestion={
              aiSuggestion && (isCreating ? aiSuggestion.contactId === null : junctionsLoaded && aiSuggestion.contactId === activeId) ? aiSuggestion : null
            }
            onAiSuggestionDone={() => setAiSuggestion(null)}
          />
        ) : (
          !narrow && (
            <div style={{ width: 120, flexShrink: 0, padding: 20, color: 'var(--tx3)' }} className="t-mono-sm">
              —
            </div>
          )
        )}
        </div>
      </div>
    </div>
  )
}

// ── Modal sub-components (batch edit) ───────────────────────────────

const FIS: React.CSSProperties = {
  width: '100%', padding: '6px 8px', fontSize: 11,
  background: 'var(--bg0)', border: '1px solid var(--bd)',
  color: 'var(--tx)', outline: 'none',
}

function FRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <div className="t-label" style={{ marginBottom: 3 }}>{label}</div>
      {children}
    </div>
  )
}

function BatchEditModal({
  count, roleOptions, onClose, onSave, busy
}: {
  count: number; roleOptions: string[]; onClose: () => void; onSave: (data: any) => Promise<boolean>; busy: boolean
}) {
  const { t } = useI18n()
  const [role,   setRole]   = useState<string | undefined>()
  const [actif,  setActif]  = useState<'unchanged' | 'true' | 'false'>('unchanged')
  const [notes,  setNotes]  = useState<string | undefined>()
  const [append, setAppend] = useState(true)

  const hasChange = role !== undefined || actif !== 'unchanged' || notes !== undefined

  async function applyBatch() {
    const payload: any = {}
    if (role !== undefined)    payload.Role  = role
    if (actif !== 'unchanged') payload.Actif = actif === 'true'
    if (notes !== undefined)   { payload.Notes = notes; payload.appendNotes = append }
    return onSave(payload)
  }

  const { attemptClose, unsavedDialog } = useUnsavedCloseGuard({
    isDirty: hasChange,
    onClose,
    performSave: applyBatch,
  })

  return (
    <>
    {unsavedDialog}
    <div
      style={{
        position: 'fixed', inset: 0, zIndex: 300,
        background: 'rgba(0,0,0,0.6)',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        padding: 24,
      }}
      onClick={attemptClose}
    >
      <div
        style={{
          background: 'var(--bg1)', border: '1px solid var(--bd)',
          width: '100%', maxWidth: 400, padding: 28,
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ fontSize: 9, letterSpacing: '0.12em', textTransform: 'uppercase', color: 'var(--tx3)', marginBottom: 20 }}>
          {t('batchEdit')} · {count} {count === 1 ? t('contacts_batch_unit') : t('contacts_batch_unit_plural')}
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <FRow label={t('contactEditorRole')}>
            <select value={role ?? ''} onChange={e => setRole(e.target.value || undefined)} style={FIS}>
              <option value="">{t('contacts_batch_no_change')}</option>
              {roleOptions.map(r => <option key={r} value={r}>{r}</option>)}
            </select>
          </FRow>

          <FRow label={t('contactEditorActive')}>
            <select value={actif} onChange={e => setActif(e.target.value as 'unchanged' | 'true' | 'false')} style={FIS}>
              <option value="unchanged">{t('contacts_batch_no_change')}</option>
              <option value="true">{t('contactEditorActiveLabel')}</option>
              <option value="false">{t('contacts_batch_inactive')}</option>
            </select>
          </FRow>

          <FRow label={t('contactEditorSectionNotes')}>
            <textarea
              value={notes ?? ''}
              onChange={e => setNotes(e.target.value || undefined)}
              placeholder={t('contacts_batch_notes_placeholder')}
              style={{ ...FIS, height: 80, resize: 'vertical' }}
            />
            {notes && (
              <label style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 4, fontSize: 10, color: 'var(--tx3)', cursor: 'pointer' }}>
                <input type="checkbox" checked={append} onChange={e => setAppend(e.target.checked)} />
                {t('contacts_batch_append_label')}
              </label>
            )}
          </FRow>
        </div>

        <div style={{ display: 'flex', gap: 8, marginTop: 24 }}>
          <button type="button" className="btn sm ghost" onClick={attemptClose} disabled={busy} style={{ flex: 1 }}>{t('cancel')}</button>
          <button type="button" className="btn sm" onClick={() => void applyBatch()} disabled={busy || !hasChange} style={{ flex: 1, background: 'var(--ac)', borderColor: 'var(--ac)' }}>
            {busy ? t('modifying') : t('contacts_batch_apply')}
          </button>
        </div>
      </div>
    </div>
    </>
  )
}

// ── Google CSV Import ─────────────────────────────────────────────────────────

function parseGoogleCSV(text: string): ImportedContact[] {
  // Strip UTF-8 BOM
  const clean = text.replace(/^﻿/, '')

  // Auto-detect delimiter from first line (Google CSV = comma, some locales = semicolon)
  const firstLine = clean.split(/\r?\n/)[0] ?? ''
  const delim = firstLine.split(';').length > firstLine.split(',').length ? ';' : ','

  function parseRow(line: string): string[] {
    const fields: string[] = []
    let cur = '', inQ = false
    for (let i = 0; i < line.length; i++) {
      const ch = line[i]
      if (ch === '"') {
        if (inQ && line[i + 1] === '"') { cur += '"'; i++ }
        else inQ = !inQ
      } else if (ch === delim && !inQ) {
        fields.push(cur); cur = ''
      } else {
        cur += ch
      }
    }
    fields.push(cur)
    return fields
  }

  const lines = clean.split(/\r?\n/)
  if (lines.length < 2) return []
  const headers = parseRow(lines[0]).map(h => h.trim().replace(/^﻿/, ''))

  const contacts: ImportedContact[] = []

  for (let i = 1; i < lines.length; i++) {
    if (!lines[i].trim()) continue
    const vals = parseRow(lines[i])
    const get  = (h: string) => {
      const idx = headers.indexOf(h)
      return idx >= 0 ? (vals[idx] ?? '').trim() : ''
    }

    const prenom      = get('First Name') || get('Given Name') || null
    const nom         = get('Last Name')  || get('Family Name') || null
    const institution = get('Organization Name') || get('Organization 1 - Name') || null
    const role        = get('Organization Title') || get('Organization 1 - Title') || null
    const notes       = get('Notes') || null

    // Fallback: if Given/Family empty, split the Name field
    let resolvedPrenom = prenom
    let resolvedNom    = nom
    if (!resolvedPrenom && !resolvedNom) {
      const fullName = get('Name')
      if (fullName) {
        // Google sometimes stores as "Last, First"
        if (fullName.includes(',')) {
          const [last, ...rest] = fullName.split(',')
          resolvedNom    = last.trim() || null
          resolvedPrenom = rest.join(',').trim() || null
        } else {
          const parts = fullName.trim().split(/\s+/)
          resolvedPrenom = parts.slice(0, -1).join(' ') || fullName || null
          resolvedNom    = parts.length > 1 ? parts[parts.length - 1] : null
        }
      }
    }

    // Accept any row with at least a name or institution (email alone is not enough)
    if (!resolvedPrenom && !resolvedNom && !institution) continue

    // Emails — Google exports as "E-mail N - Value" / "E-mail N - Label"
    const emails: ImportedContact['emails'] = []
    for (let n = 1; n <= 10; n++) {
      const val   = get(`E-mail ${n} - Value`)
      const label = get(`E-mail ${n} - Label`)
      if (val) emails.push({ email: val, label: label || 'Personnel' })
    }

    // Phones — "Phone N - Value" / "Phone N - Label"
    // Google CSV sometimes packs multiple numbers in one cell separated by ' ::: '
    const phones: ImportedContact['phones'] = []
    for (let n = 1; n <= 10; n++) {
      const raw   = get(`Phone ${n} - Value`)
      const label = get(`Phone ${n} - Label`)
      if (!raw) continue
      const parts = raw.split(/\s+:::\s+/)
      for (const part of parts) {
        const p = part.trim()
        if (!p) continue
        const m = p.match(/^(\+\d{1,3})\s*(.+)$/)
        phones.push({
          country_code: m ? m[1] : null,
          phone:        m ? m[2].replace(/\s/g, '') : p.replace(/\s/g, ''),
          label:        label || 'Mobile',
        })
      }
    }

    // Addresses — "Address N - Street/City/Postal Code/Country"
    const addresses: ImportedContact['addresses'] = []
    for (let n = 1; n <= 5; n++) {
      const street  = get(`Address ${n} - Street`)
      const city    = get(`Address ${n} - City`)
      const postal  = get(`Address ${n} - Postal Code`)
      const country = get(`Address ${n} - Country`)
      const label   = get(`Address ${n} - Label`)
      if (street || city || country) {
        addresses.push({ label: label || 'Principal', adresse: street || null, code_postal: postal || null, ville: city || null, pays: country || null })
      }
    }

    // Websites — "Website N - Value" / "Website N - Label"
    const websites: ImportedContact['websites'] = []
    for (let n = 1; n <= 5; n++) {
      const url   = get(`Website ${n} - Value`)
      const label = get(`Website ${n} - Label`)
      if (url) websites.push({ url, label: label || 'Web' })
    }

    contacts.push({ prenom: resolvedPrenom, nom: resolvedNom, institution, role, notes, emails, phones, addresses, websites })
  }

  return contacts
}

const PEM_HIDE_OLLAMA_TIP = 'pem_hide_ollama_url_tip'

function ImportUrlModal({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const { t } = useI18n()
  const [url, setUrl] = useState('')
  const [refineLlm, setRefineLlm] = useState(true)
  const [busy, setBusy] = useState(false)
  const [parsed, setParsed] = useState<ImportedContact | null>(null)
  const [meta, setMeta] = useState<UrlEnrichMeta | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [result, setResult] = useState<{ imported: number; skipped: number; failed: number } | null>(null)
  const [showOllamaTip, setShowOllamaTip] = useState(true)
  const [scriptBusy, setScriptBusy] = useState(false)
  const [scriptOut, setScriptOut] = useState<string | null>(null)

  useEffect(() => {
    try {
      if (sessionStorage.getItem(PEM_HIDE_OLLAMA_TIP) === '1') setShowOllamaTip(false)
    } catch {
      /* ignore */
    }
  }, [])

  function dismissOllamaTip() {
    try {
      sessionStorage.setItem(PEM_HIDE_OLLAMA_TIP, '1')
    } catch {
      /* ignore */
    }
    setShowOllamaTip(false)
  }

  type OllamaPing =
    | { phase: 'checking' }
    | { phase: 'done'; ok: true; host: string }
    | { phase: 'done'; ok: false; host: string; message: string }

  const [ollamaPing, setOllamaPing] = useState<OllamaPing>({ phase: 'checking' })

  const runOllamaPing = useCallback(async () => {
    setOllamaPing({ phase: 'checking' })
    const r = await checkOllamaListening()
    if (r.ok) setOllamaPing({ phase: 'done', ok: true, host: r.host })
    else setOllamaPing({ phase: 'done', ok: false, host: r.host, message: r.message })
  }, [])

  useEffect(() => {
    runOllamaPing()
  }, [runOllamaPing])

  async function handleExtract() {
    const u = url.trim()
    if (!u) return
    setBusy(true)
    setErr(null)
    setParsed(null)
    setMeta(null)
    const res = await previewContactFromUrl(u, { refineWithLlm: refineLlm })
    setBusy(false)
    if ('error' in res) {
      setErr(res.error)
      return
    }
    setParsed(res.contact)
    setMeta(res.meta)
  }

  async function handleImport() {
    if (!parsed) return
    setBusy(true)
    setErr(null)
    const res = await importGoogleContacts([parsed])
    setBusy(false)
    if ('error' in res) {
      setErr(res.error)
      return
    }
    setResult({ imported: res.imported, skipped: res.skipped, failed: res.failed })
  }

  async function handleOllamaScript() {
    setScriptBusy(true)
    setScriptOut(null)
    const r = await runOllamaInstructionScript()
    setScriptBusy(false)
    if ('error' in r) setScriptOut(r.error)
    else setScriptOut(`— ${r.host} · ${r.model}\n\n${r.reply}`)
  }

  return (
    <div
      onClick={onClose}
      style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.55)', zIndex: 80, display: 'flex', alignItems: 'center', justifyContent: 'center' }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          background: 'var(--bg1)',
          border: '1px solid var(--bd)',
          width: 520,
          maxWidth: '96vw',
          maxHeight: '92vh',
          overflowY: 'auto',
          padding: 28,
          display: 'flex',
          flexDirection: 'column',
          gap: 16,
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div className="t-eyebrow">{t('contacts_url_title')}</div>
          <button type="button" className="btn ghost sm" onClick={onClose}>
            ✕
          </button>
        </div>

        <div className="t-mono-sm" style={{ color: 'var(--tx3)', lineHeight: 1.6 }}>
          {t('contacts_url_intro')}
        </div>

        {!result ? (
          <>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                flexWrap: 'wrap',
                padding: '10px 12px',
                border: '1px solid var(--bd)',
                background: 'var(--bg2)',
              }}
            >
              <span style={{ fontSize: 18, lineHeight: 1 }} aria-hidden>
                {ollamaPing.phase === 'checking' ? (
                  <span style={{ opacity: 0.45 }}>◌</span>
                ) : ollamaPing.phase === 'done' && ollamaPing.ok ? (
                  <span style={{ color: '#2ecc71' }} title={t('contacts_url_ollama_dot_ok_title')}>●</span>
                ) : (
                  <span style={{ color: 'var(--rust)' }} title={t('contacts_url_ollama_dot_fail_title')}>●</span>
                )}
              </span>
              <div style={{ flex: 1, minWidth: 200 }}>
                <div className="t-mono-sm" style={{ fontSize: 11, color: 'var(--tx)', lineHeight: 1.45 }}>
                  {ollamaPing.phase === 'checking' ? (
                    <>{t('contacts_url_ollama_checking')}</>
                  ) : ollamaPing.phase === 'done' && ollamaPing.ok ? (
                    <>
                      <strong>{t('contacts_url_ollama_up')}</strong>
                      {' · '}
                      <code style={{ fontSize: 10 }}>{ollamaPing.host}</code>
                      <span style={{ color: 'var(--tx3)', marginLeft: 6 }}>{t('contacts_url_ollama_tags_ok')}</span>
                    </>
                  ) : ollamaPing.phase === 'done' ? (
                    <>
                      <strong>{t('contacts_url_ollama_down')}</strong>
                      {ollamaPing.host ? (
                        <>
                          {' · '}
                          <code style={{ fontSize: 10 }}>{ollamaPing.host}</code>
                        </>
                      ) : null}
                      {ollamaPing.message ? (
                        <span style={{ color: 'var(--rust)', display: 'block', marginTop: 4, fontSize: 10 }}>
                          {ollamaPing.message}
                        </span>
                      ) : null}
                    </>
                  ) : null}
                </div>
                <div className="t-mono-sm" style={{ fontSize: 9, color: 'var(--tx3)', marginTop: 4, lineHeight: 1.4 }}>
                  {t('contacts_url_server_note')}
                </div>
              </div>
              <button type="button" className="btn ghost sm" onClick={() => runOllamaPing()} disabled={ollamaPing.phase === 'checking'}>
                {t('contacts_url_verify')}
              </button>
            </div>

            {showOllamaTip && (
              <div
                role="dialog"
                aria-label={t('contacts_url_tip_title')}
                style={{
                  position: 'relative',
                  padding: '14px 16px',
                  border: '1px solid var(--ac)',
                  background: 'var(--bg2)',
                  borderRadius: 2,
                  boxShadow: '0 8px 28px rgba(0,0,0,0.35)',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, marginBottom: 10 }}>
                  <div className="t-eyebrow" style={{ margin: 0 }}>
                    {t('contacts_url_tip_title')}
                  </div>
                  <button type="button" className="btn ghost sm" onClick={dismissOllamaTip} style={{ flexShrink: 0 }}>
                    {t('contacts_url_tip_hide')}
                  </button>
                </div>
                <pre
                  className="t-mono-sm"
                  style={{
                    margin: 0,
                    padding: '12px 14px',
                    background: 'var(--bg1)',
                    border: '1px solid var(--bd)',
                    color: 'var(--tx)',
                    fontSize: 11,
                    lineHeight: 1.55,
                    whiteSpace: 'pre-wrap',
                    wordBreak: 'break-all',
                  }}
                >
                  {t('contacts_url_ollama_pre')}
                </pre>
                <p className="t-mono-sm" style={{ margin: '12px 0 0', color: 'var(--tx3)', fontSize: 10, lineHeight: 1.6 }}>
                  {t('contacts_url_env_note')}
                </p>
                <p className="t-mono-sm" style={{ margin: '10px 0 0', color: 'var(--tx3)', fontSize: 10, lineHeight: 1.6 }}>
                  {t('contacts_url_model_note')}
                </p>
              </div>
            )}

            <input
              type="url"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder={t('contacts_url_url_ph')}
              style={{
                width: '100%',
                padding: '10px 12px',
                border: '1px solid var(--bd)',
                background: 'var(--bg2)',
                color: 'var(--tx)',
                fontSize: 13,
              }}
            />
            <label style={{ display: 'flex', gap: 10, alignItems: 'center', cursor: 'pointer' }}>
              <input type="checkbox" checked={refineLlm} onChange={(e) => setRefineLlm(e.target.checked)} />
              <span className="t-mono-sm">{t('contacts_url_refine_llm')}</span>
            </label>

            <button type="button" className="btn sm" onClick={handleExtract} disabled={busy || !url.trim()} style={{ alignSelf: 'flex-start' }}>
              {busy && !parsed ? t('contacts_url_extracting') : t('contacts_url_extract')}
            </button>

            {meta && (
              <div className="t-mono-sm" style={{ color: 'var(--tx3)', fontSize: 10, lineHeight: 1.6 }}>
                <div>
                  <strong>{t('contacts_url_sources')}</strong>: {meta.sources.length ? meta.sources.join(' · ') : '—'}
                </div>
                <div>
                  <strong>{t('contacts_url_llm')}</strong>: {meta.llm}
                  {meta.llmNote ? ` — ${meta.llmNote}` : ''}
                </div>
              </div>
            )}

            {parsed && (
              <div className="t-mono-sm" style={{ color: 'var(--tx)', lineHeight: 1.85, borderTop: '1px solid var(--bd)', paddingTop: 12 }}>
                <div><strong>{[parsed.prenom, parsed.nom].filter(Boolean).join(' ') || '—'}</strong></div>
                <div>{parsed.institution || '—'}</div>
                <div style={{ color: 'var(--tx3)', marginTop: 6 }}>
                  {parsed.emails.length > 0 && <div>{t('contacts_url_preview_email')} {parsed.emails.map((e) => e.email).join(', ')}</div>}
                  {parsed.phones.length > 0 && <div>{t('contacts_url_preview_phone')} {parsed.phones.map((p) => p.phone).join(', ')}</div>}
                  {parsed.websites.length > 0 && <div>{t('contacts_url_preview_web')} {parsed.websites.map((w) => w.url).join(', ')}</div>}
                  {parsed.role && <div>{t('contacts_url_preview_role')} {parsed.role}</div>}
                  {parsed.notes && (
                    <div style={{ marginTop: 6, maxHeight: 100, overflow: 'auto' }}>{t('contacts_url_preview_notes')} {parsed.notes}</div>
                  )}
                </div>
              </div>
            )}

            {err && <div className="t-mono-sm" style={{ color: 'var(--rust)' }}>{err}</div>}

            <div style={{ display: 'flex', gap: 8 }}>
              <button type="button" className="btn ghost sm" onClick={onClose} style={{ flex: 1 }}>
                {t('cancel')}
              </button>
              <button
                type="button"
                className="btn sm"
                onClick={handleImport}
                disabled={!parsed || busy}
                style={{ flex: 1, background: 'var(--ac)', borderColor: 'var(--ac)' }}
              >
                {busy && parsed ? t('contacts_url_importing') : t('contacts_url_import_this')}
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="t-mono-sm" style={{ lineHeight: 1.8 }}>
              <div>
                ✓{' '}
                {result.imported === 1
                  ? t('contacts_url_done_imported_1')
                  : t('contacts_url_done_imported_n').replace('{n}', String(result.imported))}
              </div>
              {result.skipped > 0 && (
                <div style={{ color: 'var(--tx3)' }}>
                  {t('contacts_url_done_skipped_fmt').replace('{n}', String(result.skipped))}
                </div>
              )}
              {result.failed > 0 && (
                <div style={{ color: 'var(--rust)' }}>
                  {t('contacts_import_failed_fmt').replace('{n}', String(result.failed))}
                </div>
              )}
            </div>
            <button type="button" className="btn sm" onClick={onDone} style={{ background: 'var(--ac)', borderColor: 'var(--ac)' }}>
              {t('close')}
            </button>
          </>
        )}

        <div style={{ borderTop: '1px solid var(--bd)', paddingTop: 14 }}>
          <div className="t-eyebrow" style={{ marginBottom: 8 }}>
            {t('contacts_url_script_heading')}
          </div>
          <div className="t-mono-sm" style={{ color: 'var(--tx3)', fontSize: 10, marginBottom: 8, lineHeight: 1.45 }}>
            {t('contacts_url_script_inline_code_help')}
          </div>
          <pre
            className="t-mono-sm"
            style={{
              margin: '0 0 12px',
              padding: '10px 12px',
              background: 'var(--bg2)',
              border: '1px solid var(--bd)',
              color: 'var(--tx3)',
              fontSize: 10,
              lineHeight: 1.5,
              whiteSpace: 'pre-wrap',
              wordBreak: 'break-word',
              maxHeight: 140,
              overflow: 'auto',
            }}
          >
            {OLLAMA_SCRIPT_INSTRUCTIONS}
          </pre>
          <button
            type="button"
            className="btn sm"
            onClick={handleOllamaScript}
            disabled={scriptBusy}
            style={{ background: 'var(--bg2)', borderColor: 'var(--bd)' }}
          >
            {scriptBusy ? t('contacts_url_script_running') : t('contacts_url_run_script')}
          </button>
          {scriptOut && (
            <div
              className="t-mono-sm"
              style={{
                marginTop: 12,
                padding: 12,
                background: 'var(--bg0)',
                border: '1px solid var(--bd)',
                color: 'var(--tx)',
                fontSize: 10,
                lineHeight: 1.55,
                whiteSpace: 'pre-wrap',
                wordBreak: 'break-word',
                maxHeight: 220,
                overflow: 'auto',
              }}
            >
              {scriptOut}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

function ImportGoogleModal({ onClose, onDone }: { onClose: () => void; onDone: (n: number) => void }) {
  const { t } = useI18n()
  const [parsed,  setParsed]  = useState<ImportedContact[] | null>(null)
  const [busy,    setBusy]    = useState(false)
  const [result,  setResult]  = useState<{ imported: number; skipped: number; failed: number } | null>(null)
  const [err,     setErr]     = useState<string | null>(null)

  function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = (ev) => {
      const text = ev.target?.result as string
      const contacts = parseGoogleCSV(text)
      setParsed(contacts)
    }
    reader.readAsText(file, 'UTF-8')
  }

  async function handleImport() {
    if (!parsed) return
    setBusy(true)
    setErr(null)
    const res = await importGoogleContacts(parsed)
    setBusy(false)
    if ('error' in res) { setErr(res.error); return }
    setResult({ imported: res.imported, skipped: res.skipped, failed: res.failed })
  }

  return (
    <div onClick={onClose} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.55)', zIndex: 80, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <div onClick={e => e.stopPropagation()} style={{ background: 'var(--bg1)', border: '1px solid var(--bd)', width: 440, padding: 28, display: 'flex', flexDirection: 'column', gap: 20 }}>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div className="t-eyebrow">{t('contacts_import_google_title')}</div>
          <button type="button" className="btn ghost sm" onClick={onClose} aria-label={t('close')}>✕</button>
        </div>

        <div className="t-mono-sm" style={{ color: 'var(--tx3)', lineHeight: 1.6 }}>
          {t('contacts_import_google_help')}
        </div>

        {!result ? (
          <>
            <label style={{ cursor: 'pointer' }}>
              <input type="file" accept=".csv" onChange={handleFile} style={{ display: 'none' }} />
              <div className="btn ghost sm" style={{ display: 'inline-block' }}>
                {t('contacts_import_pick_csv')}
              </div>
            </label>

            {parsed !== null && (
              <div className="t-mono-sm" style={{ color: 'var(--tx)', lineHeight: 1.8 }}>
                <div><strong>{parsed.length}</strong> {t('contacts_import_found_tail')}</div>
                {parsed.length > 0 && (
                  <div style={{ color: 'var(--tx3)', fontSize: 9, marginTop: 6, lineHeight: 1.6 }}>
                    {parsed.slice(0, 5).map((c, i) => (
                      <div key={i}>{[c.prenom, c.nom, c.institution].filter(Boolean).join(' ') || '—'}</div>
                    ))}
                    {parsed.length > 5 && <div>{t('contacts_import_more_fmt').replace('{n}', String(parsed.length - 5))}</div>}
                  </div>
                )}
                {parsed.length === 0 && (
                  <div style={{ color: 'var(--rust)', marginTop: 4 }}>
                    {t('contacts_import_none_recognized')}
                  </div>
                )}
              </div>
            )}

            {err && <div className="t-mono-sm" style={{ color: 'var(--rust)' }}>{err}</div>}

            <div style={{ display: 'flex', gap: 8 }}>
              <button className="btn ghost sm" onClick={onClose} style={{ flex: 1 }}>{t('cancel')}</button>
              <button
                className="btn sm"
                onClick={handleImport}
                disabled={!parsed || busy}
                style={{ flex: 1, background: 'var(--ac)', borderColor: 'var(--ac)' }}
              >
                {busy ? t('contacts_import_busy') : t('contacts_import_btn_fmt').replace('{n}', String(parsed?.length ?? 0))}
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="t-mono-sm" style={{ lineHeight: 1.8 }}>
              <div>
                ✓{' '}
                {result.imported === 1
                  ? t('contacts_import_done_1')
                  : t('contacts_import_done_n').replace('{n}', String(result.imported))}
              </div>
              {result.skipped > 0 && (
                <div style={{ color: 'var(--tx3)' }}>
                  {t('contacts_import_skipped_fmt').replace('{n}', String(result.skipped))}
                </div>
              )}
              {result.failed > 0 && (
                <div style={{ color: 'var(--rust)' }}>
                  {t('contacts_import_failed_fmt').replace('{n}', String(result.failed))}
                </div>
              )}
            </div>
            <button className="btn sm" onClick={() => onDone(result.imported)} style={{ background: 'var(--ac)', borderColor: 'var(--ac)' }}>
              {t('close')}
            </button>
          </>
        )}
      </div>
    </div>
  )
}
