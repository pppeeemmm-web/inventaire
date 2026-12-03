'use client'

import DatedInput from '@/components/shared/DatedInput'
import { asPrecision } from '@/lib/dated'
import { WorkRef } from '@/components/atelier/WorkRef'
import {
  useState,
  useEffect,
  useMemo,
  useLayoutEffect,
  useCallback,
  useImperativeHandle,
  forwardRef,
  useRef,
} from 'react'
import { saveContact, type ContactCard, type ContactFields } from '@/app/atelier/(portal)/contacts/save-contact'
import { saveContactRefusalText } from '@/lib/contacts/save-contact-message'
import { confirmIfSimilarContact } from '@/lib/contacts/similar-contact-warning'
import { useI18n } from '@/lib/i18n/context'
import { useUnsavedCloseGuard } from '@/hooks/useUnsavedCloseGuard'
import type { Oeuvre } from '@/lib/types/database'
import {
  connectTeamStudioAccess,
  getContactTeamAccessState,
  sendAuthInviteToContact,
  setContactTeamMember,
  type TeamAccessState,
} from '@/app/atelier/(portal)/contacts/team-actions'
import { toast } from '@/lib/ui/toast'
import { primaryContactEmail } from '@/lib/contacts/primary-contact-email'
import type {
  ContactAddress,
  ContactEmail,
  ContactPhone,
  ContactRow,
  ContactSocial,
  ContactWebsite,
} from '@/components/atelier/contact-editor-types'
import { ContactKitsSection } from '@/components/atelier/kits/ContactKitsSection'
import { ContactJournalSection } from '@/components/atelier/ContactJournalSection'
import { PersonSpheres } from '@/components/atelier/PersonSpheres'
import { PersonLinks } from '@/components/atelier/PersonLinks'
import { CardFindingsBadge, CardFindingsOverlay, CardFindingsQuiet, useCardFindings, type TakenAnswer } from '@/components/atelier/CardFindings'

import { decideAiJob } from '@/app/atelier/(portal)/ai/actions'
import { sameAddress, sameEmail, samePhone, sameUrl, type CardSuggestion } from '@/lib/ai-card-suggestion'
import type { WebContact } from '@/lib/ai-web-suggestion'
import { contactLinks, LINK_GLYPH } from '@/lib/contacts/contact-links'
import { PHONE_LABELS } from '@/lib/contacts/phone-labels'
import { useUnsavedActionGuard } from '@/hooks/useUnsavedActionGuard'
import { useRouter } from 'next/navigation'
import { useOpenOnTop, WORK_HREF_RE } from '@/components/atelier/on-top/OpenOnTopProvider'
import { AddressStudio } from '@/components/atelier/AddressStudio'

type EditorTab = 'identity' | 'addresses' | 'about' | 'relations'
const TAB_IDS: EditorTab[] = ['identity', 'addresses', 'about', 'relations']
const TAB_LABEL = {
  identity: 'contact_editor_tab_identity',
  addresses: 'contact_editor_tab_addresses',
  about: 'contact_editor_tab_about',
  relations: 'contact_editor_tab_relations',
} as const

/** Which tab holds a field named in a save refusal (save_contact `detail`): addresses, notes, else identity. */
const ADDRESS_FIELDS = new Set(['addresses', 'Adresse', 'CodePostal', 'Ville', 'Pays'])
function tabOfField(field: unknown): EditorTab {
  const f = String(field ?? '')
  if (ADDRESS_FIELDS.has(f)) return 'addresses'
  if (f === 'Notes') return 'about'
  return 'identity'
}

export type ContactEditorPanelHandle = {
  save: () => Promise<boolean>
  getDirty: () => boolean
}

function cap(s: string): string {
  if (!s) return s
  return s.charAt(0).toUpperCase() + s.slice(1)
}

const FIS: React.CSSProperties = {
  width: '100%',
  padding: '6px 8px',
  fontSize: 11,
  background: 'var(--bg0)',
  border: '1px solid var(--bd)',
  color: 'var(--tx)',
  outline: 'none',
}

function Section({ title }: { title: string }) {
  return (
    <div
      style={{
        fontSize: 8,
        letterSpacing: '0.12em',
        textTransform: 'uppercase',
        color: 'var(--tx3)',
        marginTop: 16,
        marginBottom: 8,
        paddingBottom: 4,
        borderBottom: '1px solid var(--bd)',
      }}
    >
      {title}
    </div>
  )
}

function FRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <div className="t-label" style={{ marginBottom: 3 }}>
        {label}
      </div>
      {children}
    </div>
  )
}

function Grid2({ narrow, children }: { narrow: boolean; children: React.ReactNode }) {
  return (
    <div
      style={{
        display: 'grid',
        // minmax(0, 1fr): a column may be narrower than its content's natural width. With plain 1fr the date boxes
        // (text box + « c. », ~230 px) pushed both columns past the 420 px desk panel, cutting off the right one.
        gridTemplateColumns: narrow ? 'minmax(0, 1fr)' : 'minmax(0, 1fr) minmax(0, 1fr)',
        gap: '8px 12px',
      }}
    >
      {children}
    </div>
  )
}

/** `Contact.other_names` when the loaded card carries it (undefined when the loader did not select it). */
function contactOtherNames(c: ContactRow | null | undefined): string[] | undefined {
  const v = (c as { other_names?: string[] | null } | null | undefined)?.other_names
  return Array.isArray(v) ? v : undefined
}

/** Same rule as the door: trimmed, no empty entry, no duplicate (case-insensitive). */
function splitOtherNames(s: string): string[] {
  const seen = new Set<string>()
  return s
    .split(',')
    .map((x) => x.trim())
    .filter((x) => {
      const k = x.toLowerCase()
      if (!x || seen.has(k)) return false
      seen.add(k)
      return true
    })
}

type FormState = {
  NomInstitution: string
  Nom: string
  Prénom: string
  /** « Autres noms »: the names separated by commas (split on save). */
  otherNames: string
  Genre: string
  Role: string
  Email: string
  IndicatifPays1: string
  Téléphone1: string
  IndicatifPays2: string
  Téléphone2: string
  PersonneResponsable: string
  RoleResponsable: string
  Notes: string
  born_on: string
  born_precision: string
  died_on: string
  died_precision: string
  born_circa: boolean
  died_circa: boolean
  Actif: boolean
  is_private: boolean
}

type AddrForm = {
  /** The live link person ↔ place (`contact_place_lines.id`); absent for a new address. */
  id?: number
  label: string
  adresse: string
  code_postal: string
  ville: string
  pays: string
  complement: string
  shipping_notes: string
}

function emptyAddr(): AddrForm {
  return { label: '', adresse: '', code_postal: '', ville: '', pays: '', complement: '', shipping_notes: '' }
}

function WorkMini({ label, items }: { label: string; items: Oeuvre[] }) {
  return (
    <div style={{ marginBottom: 14 }}>
      <div className="t-label" style={{ marginBottom: 6 }}>
        {label} ({items.length})
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 2, maxHeight: 140, overflow: 'auto' }}>
        {items.slice(0, 30).map((o) => (
          <div key={o.OeuvreID} className="t-mono-sm" style={{ color: 'var(--tx2)' }}>
            <WorkRef id={o.OeuvreID} style={{ color: 'var(--ac)' }} />
          </div>
        ))}
        {items.length > 30 && (
          <div className="t-mono-sm" style={{ color: 'var(--tx3)' }}>
            + {items.length - 30}
          </div>
        )}
      </div>
    </div>
  )
}

export type ContactEditorPanelProps = {
  contact: ContactRow | null
  initialAddresses: ContactAddress[]
  initialEmails: ContactEmail[]
  initialPhones: ContactPhone[]
  initialWebsites: ContactWebsite[]
  initialSocials: ContactSocial[]
  roleOptions: string[]
  isAdminUser: boolean
  narrow: boolean
  oeuvres: Oeuvre[]
  /** A finding taken with ✓ in the editor changed the card (name, dates…): the list beside it shows it at once (T-178). */
  onCardChanged?: (c: NonNullable<TakenAnswer['contact']>) => void
  onDirtyChange?: (dirty: boolean) => void
  /** After the person's spheres were saved (Identité or Relations tab), so list counts refresh. */
  onSpheresChanged?: () => void
  onCreated: (
    c: ContactRow,
    addrs: ContactAddress[],
    e: ContactEmail[],
    p: ContactPhone[],
    w: ContactWebsite[],
    s: ContactSocial[],
  ) => void
  onUpdated: (
    c: ContactRow,
    addrs: ContactAddress[],
    e: ContactEmail[],
    p: ContactPhone[],
    w: ContactWebsite[],
    s: ContactSocial[],
    /** What the door said (principle 3): only `saved` is a save; `stale` hands back the card as stored now (the
     *  refusal is already said), `unchanged` wrote nothing. A host closing on save closes on `saved` only. */
    outcome?: 'saved' | 'unchanged' | 'stale',
  ) => void
  onDismissEditor: () => void
  /** The header ✕ is left out: the editor sits in an on-top card whose frame carries the close (F6, G1). */
  hideHeaderClose?: boolean
  /** A person link in Relations opens that person's card on top (the editor sits in an on-top card); on the Contacts tab it keeps the tab's own navigation (F6 B7). */
  personOnTop?: boolean
  onDeleteContact?: () => void
  /** After invite / team flag change from server actions */
  onTeamAccessUpdated?: (patch: Pick<ContactRow, 'ContactID' | 'is_team_member' | 'auth_user_id' | 'Email'>) => void
  /** Bump after successful save (same contact) so dirty baseline resets */
  baselineEpoch: number
  /** Fill the parent (a pop-up) instead of sizing as the Contacts tab's side panel. */
  fill?: boolean
  /** Bureau IA « Ouvrir et vérifier » (AI desk phase 3): a business card read by the PC agent. Pre-filled by the rule
   *  of lib/ai-card-suggestion.ts (empty fields only, missing rows added); accepted once this editor's Save succeeds.
   *  `from: 'web'`: the studio PC's web reading (ai_job_web.sql) — a site re-read on this contact, or, on a NEW card,
   *  an `@name` looked up: its Save then links the name in its record to this card (decide_web_job). */
  aiSuggestion?: { jobId: number; contact: CardSuggestion; from?: 'card' | 'web'; link?: boolean; summary?: string | null } | null
  onAiSuggestionDone?: () => void
  /** After the reading's decision is stored (or failed): a host showing the list of readings re-reads it (Kaizen #63). */
  onAiDecided?: () => void
}

/** One social account however written: « galerietemplon », « @galerietemplon », « https://instagram.com/galerietemplon/ ». */
function socialKey(h: string): string {
  return h.trim().toLowerCase().replace(/^https?:\/\/(www\.)?[^/]+\//, '').replace(/^@/, '').replace(/\/+$/, '')
}

export const ContactEditorPanel = forwardRef<ContactEditorPanelHandle, ContactEditorPanelProps>(
  function ContactEditorPanel(
    {
      contact,
      initialAddresses,
      initialEmails,
      initialPhones,
      initialWebsites,
      initialSocials,
      roleOptions,
      isAdminUser,
      narrow,
      oeuvres,
      onCardChanged,
      onDirtyChange,
      onSpheresChanged,
      onCreated,
      onUpdated,
      onDismissEditor,
      hideHeaderClose = false,
      personOnTop = false,
      onDeleteContact,
      onTeamAccessUpdated,
      baselineEpoch,
      fill = false,
      aiSuggestion = null,
      onAiSuggestionDone,
      onAiDecided,
    },
    ref,
  ) {
    const { t } = useI18n()
    const isNew = !contact
    const router = useRouter()
    const onTop = useOpenOnTop()
    const [tab, setTab] = useState<EditorTab>('identity')
    // Spheres draft (Identité or Relations) / half-done link (Relations): saved by their own buttons, never by this Save.
    const [spheresPending, setSpheresPending] = useState(false)
    const [linkPending, setLinkPending] = useState(false)
    // The spheres also show under Rôle on Identité (Kaizen #71: one card can be a gallery and an artist's workshop).
    // Two copies of PersonSpheres: each has its own pending flag; a save in one re-reads the other (its key changes).
    const [idSpheresPending, setIdSpheresPending] = useState(false)
    const [idSpheresRev, setIdSpheresRev] = useState(0)
    const [relSpheresRev, setRelSpheresRev] = useState(0)
    const relationsPending = spheresPending || linkPending || idSpheresPending
    const relationsPendingRef = useRef(false)
    relationsPendingRef.current = relationsPending
    /** Where Save sends Pem when a sphere / link draft is open: Identité only when that is the one open draft. */
    const pendingTabRef = useRef<EditorTab>('relations')
    pendingTabRef.current = idSpheresPending && !spheresPending && !linkPending ? 'identity' : 'relations'
    // AI card fill added address rows while another tab was shown: marker on the Addresses tab until opened.
    const [addrBadge, setAddrBadge] = useState(0)
    useEffect(() => {
      if (tab === 'addresses' && addrBadge > 0) setAddrBadge(0)
    }, [tab, addrBadge])
    // Same for the notes the fill wrote (the description, the people in charge): marker on « À propos » until opened.
    const [aboutBadge, setAboutBadge] = useState(false)
    useEffect(() => {
      if (tab === 'about' && aboutBadge) setAboutBadge(false)
    }, [tab, aboutBadge])
    // Every panel stays mounted (form state, dirty baseline); the inactive ones are only hidden.
    const panelStyle = (k: EditorTab): React.CSSProperties => ({ display: tab === k ? 'block' : 'none' })

    const [form, setForm] = useState<FormState>({
      NomInstitution: contact?.NomInstitution ?? '',
      Nom: contact?.Nom ?? '',
      Prénom: contact?.Prénom ?? '',
      otherNames: (contactOtherNames(contact) ?? []).join(', '),
      Genre: contact?.Genre ?? '',
      Role: contact?.Role ?? '',
      Email: contact?.Email ?? '',
      IndicatifPays1: contact?.IndicatifPays1 ?? '',
      Téléphone1: contact?.Téléphone1 ?? '',
      IndicatifPays2: contact?.IndicatifPays2 ?? '',
      Téléphone2: contact?.Téléphone2 ?? '',
      PersonneResponsable: contact?.PersonneResponsable ?? '',
      RoleResponsable: contact?.RoleResponsable ?? '',
      Notes: contact?.Notes ?? '',
      born_on: contact?.born_on ?? '',
      born_precision: contact?.born_precision ?? 'year',
      died_on: contact?.died_on ?? '',
      died_precision: contact?.died_precision ?? 'year',
      born_circa: !!contact?.born_circa,
      died_circa: !!contact?.died_circa,
      Actif: contact?.Actif ?? true,
      is_private: contact?.is_private ?? false,
    })

    const [addrList, setAddrList] = useState<AddrForm[]>(
      initialAddresses.length > 0
        ? initialAddresses.map((a) => ({
            id: a.id,
            label: a.label ?? '',
            adresse: a.adresse ?? '',
            code_postal: a.code_postal ?? '',
            ville: a.ville ?? '',
            pays: a.pays ?? '',
            complement: a.complement ?? '',
            shipping_notes: a.shipping_notes ?? '',
          }))
        : [
            {
              label: 'Principal',
              adresse: contact?.Adresse ?? '',
              code_postal: contact?.CodePostal ?? '',
              ville: contact?.Ville ?? '',
              pays: contact?.Pays ?? '',
              complement: '',
              shipping_notes: '',
            },
          ],
    )

    const [emailList, setEmailList] = useState<ContactEmail[]>(initialEmails)
    const [phoneList, setPhoneList] = useState<ContactPhone[]>(initialPhones)
    /** A number written with its country (« +34 … », « 0034 … ») and an empty code field: split it as the save does (Kaizen #90). */
    const splitPhoneCodes = async (only?: number) => {
      const { normalizePhone } = await import('@/lib/contacts/phone')
      setPhoneList((prev) =>
        prev.map((p, i) => {
          if ((only != null && i !== only) || (p.country_code ?? '').trim() || !/^\s*(\+|00)/.test(p.phone ?? '')) return p
          const n = normalizePhone({ country_code: null, phone: p.phone })
          return n.country_code ? { ...p, country_code: n.country_code, phone: n.phone } : p
        }),
      )
    }
    const splitPhoneCode = (i: number) => splitPhoneCodes(i)
    const [webList, setWebList] = useState<ContactWebsite[]>(initialWebsites)
    const [socialList, setSocialList] = useState<ContactSocial[]>(initialSocials)
    // What the PC's findings (✓) wrote into the stored card since this panel read it: the save's « as read » copy
    // (stale check) includes it, else the next Save would be refused as changed elsewhere. Resets with the remount after a save.
    const [readExtra, setReadExtra] = useState<{
      contact: Partial<ContactRow> | null
      emails: ContactEmail[]
      phones: ContactPhone[]
      websites: ContactWebsite[]
    }>({ contact: null, emails: [], phones: [], websites: [] })
    const readContact = useMemo<ContactRow | null>(() => (contact ? { ...contact, ...(readExtra.contact ?? {}) } : null), [contact, readExtra.contact])

    // AI desk phase 3: pre-fill once per card job; the form turns dirty, nothing is written until Save.
    const aiAppliedJob = useRef<number | null>(null)
    const addrListRef = useRef(addrList)
    addrListRef.current = addrList
    // The notes as typed right now: the pre-fill fills them, and marks « À propos », only when they are empty.
    const notesRef = useRef(form.Notes)
    notesRef.current = form.Notes
    useEffect(() => {
      // A new card takes only a name lookup's reading (a card photo always belongs to an existing contact).
      if (!aiSuggestion || (isNew && aiSuggestion.from !== 'web') || aiAppliedJob.current === aiSuggestion.jobId) return
      aiAppliedJob.current = aiSuggestion.jobId
      const s = aiSuggestion.contact
      const cid = contact?.ContactID ?? 0
      // Same « already there » as Bureau IA's list: the rows plus the contact's old single columns (websites: rows only).
      const oldEmail = contact?.Email ? [contact.Email] : []
      const oldPhones = [contact?.Téléphone1, contact?.Téléphone2].filter((x): x is string => !!x)
      setForm((p) => ({
        ...p,
        Prénom: p.Prénom.trim() ? p.Prénom : s.prenom ?? '',
        Nom: p.Nom.trim() ? p.Nom : s.nom ?? '',
        NomInstitution: p.NomInstitution.trim() ? p.NomInstitution : s.institution ?? '',
      }))
      setEmailList((prev) => {
        const add = s.emails.filter((e) => !prev.some((x) => sameEmail(x.email, e.email)) && !oldEmail.some((x) => sameEmail(x, e.email)))
        return [...prev, ...add.map((e, i) => ({ contact_id: cid, email: e.email, label: e.label, is_primary: prev.length === 0 && i === 0 }))]
      })
      void splitPhoneCodes()
      setPhoneList((prev) => {
        const add = s.phones.filter((ph) => !prev.some((x) => samePhone(x.phone, ph.phone)) && !oldPhones.some((x) => samePhone(x, ph.phone)))
        return [...prev, ...add.map((ph, i) => ({ contact_id: cid, phone: ph.phone, country_code: ph.country_code, label: ph.label, is_primary: prev.length === 0 && i === 0 }))]
      })
      setWebList((prev) => [
        ...prev,
        ...s.websites.filter((w) => !prev.some((x) => sameUrl(x.url, w.url))).map((w) => ({ contact_id: cid, url: w.url, label: w.label })),
      ])
      // A web reading also brings social accounts (added when missing) and the people in charge it names (into empty
      // notes, with where each was read) — Pem 2026-11-30.
      const web = s as Partial<WebContact>
      if (web.socials?.length) {
        setSocialList((prev) => [
          ...prev,
          ...web.socials!
            // « galerietemplon » and « https://instagram.com/galerietemplon/ » are one account.
            .filter((x) => !prev.some((y) => y.platform === x.platform && socialKey(y.handle) === socialKey(x.handle)))
            .map((x) => ({ contact_id: cid, platform: x.platform, handle: x.handle })),
        ])
      }
      // Kaizen #56c (Pem 2026-11-30 « no description, even a short one »): the reading's one-line description first.
      const nl = String.fromCharCode(10)
      const about = aiSuggestion.from === 'web' ? aiSuggestion.summary?.trim() || null : null
      const host = (u: string | null) => (u ? u.replace(/^https?:\/\/(www\.)?/, '').split('/')[0] : null)
      const people = web.people?.length
        ? [t('ai_web_people_note'), ...web.people.map((x) => `- ${x.name}${x.role ? ` (${x.role})` : ''}${host(x.source) ? ` — ${host(x.source)}` : ''}`)].join(nl)
        : null
      const note = [about, people].filter(Boolean).join(nl + nl)
      if (note && !notesRef.current.trim()) {
        setForm((p) => (p.Notes.trim() ? p : { ...p, Notes: note }))
        setAboutBadge(true)
      }
      const addedAddrs = s.addresses.filter((a) => !addrListRef.current.some((x) => sameAddress(x, a))).length
      if (addedAddrs > 0) setAddrBadge(addedAddrs)
      setAddrList((prev) => {
        const add = s.addresses.filter((a) => !prev.some((x) => sameAddress(x, a)))
        if (add.length === 0) return prev
        const rows = add.map((a) => ({ ...emptyAddr(), label: a.label, adresse: a.adresse ?? '', code_postal: a.code_postal ?? '', ville: a.ville ?? '', pays: a.pays ?? '' }))
        // One blank address row (a contact with no address) is replaced, not kept beside the new one.
        const blankOnly = prev.length === 1 && !prev[0].id && !prev[0].adresse && !prev[0].code_postal && !prev[0].ville && !prev[0].pays
        return blankOnly ? rows : [...prev, ...rows]
      })
    }, [aiSuggestion, isNew, contact, t])

    const [busy, setBusy] = useState(false)
    const [accessState, setAccessState] = useState<TeamAccessState | null>(null)
    const [accessLoading, setAccessLoading] = useState(false)
    const [connectBusy, setConnectBusy] = useState(false)
    const [inviteBusy, setInviteBusy] = useState(false)
    const [err, setErr] = useState<string | null>(null)
    const [teamMember, setTeamMember] = useState(Boolean(contact?.is_team_member))
    const [authUserId, setAuthUserId] = useState<string | null>(contact?.auth_user_id ?? null)

    const contactKey = contact?.ContactID ?? 'new'

    const refreshAccessState = useCallback(async (contactId: number) => {
      setAccessLoading(true)
      const res = await getContactTeamAccessState(contactId)
      setAccessLoading(false)
      if ('error' in res) {
        setErr(res.error)
        return
      }
      setAccessState(res)
      setTeamMember(res.isTeamMember)
      setAuthUserId(res.authUserId)
    }, [])

    useEffect(() => {
      if (!isAdminUser || isNew || contact == null) {
        setAccessState(null)
        return
      }
      void refreshAccessState(contact.ContactID)
    }, [contact?.ContactID, isAdminUser, isNew, refreshAccessState, baselineEpoch])

    function f(k: keyof Omit<FormState, 'Actif'>) {
      return (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
        setForm((p) => ({ ...p, [k]: e.target.value }))
      }
    }

    function b(k: keyof Omit<FormState, 'Actif' | 'Email' | 'Notes' | 'born_on' | 'born_precision' | 'died_on' | 'died_precision' | 'born_circa' | 'died_circa' | 'is_private'>) {
      return (e: React.FocusEvent<HTMLInputElement>) => {
        setForm((p) => ({ ...p, [k]: cap(e.target.value) }))
      }
    }

    /** The shared date box (decade / year / month / day + « c. »), stored as the period's first day. */
    function dateField(dk: 'born_on' | 'died_on', pk: 'born_precision' | 'died_precision') {
      const ck = dk === 'born_on' ? 'born_circa' : 'died_circa'
      const val = form[dk]
      return (
        <DatedInput
          label={t(dk === 'born_on' ? 'contact_editor_born' : 'contact_editor_died')}
          testId={`contact-${dk}`}
          value={{ on: val || null, precision: val ? asPrecision(form[pk]) ?? 'day' : null, circa: !!val && form[ck] }}
          onChange={(d) => setForm((p) => ({ ...p, [dk]: d.on ?? '', [pk]: d.precision ?? 'year', [ck]: d.circa && !!d.on }))}
          onValidity={(ok) => { datesOkRef.current[dk] = ok }}
          inputStyle={{ width: narrow ? '100%' : undefined }}
        />
      )
    }

    function addAddr() {
      setAddrList((prev) => [...prev, emptyAddr()])
    }

    function removeAddr(i: number) {
      setAddrList((prev) => prev.filter((_, j) => j !== i))
    }

    function updateAddr(i: number, k: keyof AddrForm, v: string) {
      setAddrList((prev) => {
        const next = prev.map((a, j) => (j === i ? { ...a, [k]: v } : a))
        if (k === 'code_postal' && v.length === 5 && /^\d+$/.test(v)) {
          fetch(`https://api-adresse.data.gouv.fr/search/?q=${v}&type=municipality&limit=1`)
            .then((r) => r.json())
            .then((data) => {
              const feat = data.features?.[0]
              if (feat) {
                const city = feat.properties.city
                setAddrList((cur) => cur.map((a, j) => (j === i ? { ...a, ville: city, pays: 'France' } : a)))
              }
            })
            .catch(() => {
              fetch(`https://api.zippopotam.us/fr/${v}`)
                .then((r) => r.json())
                .then((data) => {
                  if (data.places?.[0]) {
                    const city = data.places[0]['place name']
                    setAddrList((cur) => cur.map((a, j) => (j === i ? { ...a, ville: city, pays: 'France' } : a)))
                  }
                })
                .catch(() => {})
            })
        }
        return next
      })
    }

    // A private card is the admin's (the contact door answers « not found » to anyone else): say so, don't send.
    const lockedPrivate = !isNew && !isAdminUser && !!contact?.is_private
    const datesOkRef = useRef({ born_on: true, died_on: true })
    const handleSave = useCallback(async (): Promise<boolean> => {
      if (lockedPrivate) {
        setErr(t('contact_private_admin_only'))
        return false
      }
      setBusy(true)
      setErr(null)
      if (relationsPendingRef.current) {
        setTab(pendingTabRef.current)
        setErr(t('contact_editor_relations_pending'))
        setBusy(false)
        return false
      }
      // A born / died date the box does not understand (red) blocks the save: never the last valid value.
      if (!datesOkRef.current.born_on || !datesOkRef.current.died_on) {
        setTab('identity')
        setErr(t('dt_invalid'))
        setBusy(false)
        return false
      }
      if (form.born_on && form.died_on && form.died_on < form.born_on) {
        setTab('identity')
        setErr(t('contact_editor_died_before_born'))
        setBusy(false)
        return false
      }
      try {
        const validAddrs = addrList.filter((a) => a.adresse || a.ville || a.pays || a.code_postal)
        // The primary address stays the one stored when it is still on the card, else the first row (no « primary » control yet).
        const storedPrimary = initialAddresses.find((a) => a.is_primary)?.id
        const primaryId = validAddrs.some((a) => a.id != null && a.id === storedPrimary) ? storedPrimary : undefined

        // The one door (saveContact → SQL save_contact): who asks, stale check, child rows by id, the addresses through
        // save_contact_places (Places phase B: the same full line is the same building, « Étage / appartement » a floor,
        // an edited line corrected for everyone, a removed address ends this card's link only), all in one transaction. The fields and lists this screen read go with it, so a change made
        // meanwhile in another tab is refused instead of overwritten.
        const fields: ContactFields = {
          NomInstitution: form.NomInstitution,
          Nom: form.Nom,
          Prénom: form.Prénom,
          // « Autres noms »: sent only when it differs from the card as read (a loader that omits the column never wipes it).
          ...(JSON.stringify(splitOtherNames(form.otherNames)) !== JSON.stringify(splitOtherNames((contactOtherNames(readContact) ?? []).join(', ')))
            ? { other_names: splitOtherNames(form.otherNames) }
            : {}),
          Genre: form.Genre,
          Role: form.Role,
          IndicatifPays1: form.IndicatifPays1,
          Téléphone1: form.Téléphone1,
          IndicatifPays2: form.IndicatifPays2,
          Téléphone2: form.Téléphone2,
          PersonneResponsable: form.PersonneResponsable,
          RoleResponsable: form.RoleResponsable,
          Notes: form.Notes,
          born_on: form.born_on || null,
          born_precision: form.born_on ? form.born_precision : null,
          died_on: form.died_on || null,
          died_precision: form.died_on ? form.died_precision : null,
          born_circa: !!form.born_on && form.born_circa,
          died_circa: !!form.died_on && form.died_circa,
          Actif: form.Actif,
          // With email rows the door writes `Email` from the primary row; without any, the old single field is kept.
          ...(emailList.length === 0 ? { Email: form.Email } : {}),
          // Only an admin changes « Privé »; « Membre équipe » of an existing contact is saved by its own toggle.
          ...(isAdminUser ? { is_private: form.is_private } : {}),
          ...(isNew && isAdminUser && teamMember ? { is_team_member: true, IsTeamMember: true } : {}),
        }
        const read: ContactFields | null = isNew
          ? null
          : {
              NomInstitution: readContact!.NomInstitution ?? null,
              Nom: readContact!.Nom ?? null,
              Prénom: readContact!.Prénom ?? null,
              ...(contactOtherNames(readContact) ? { other_names: contactOtherNames(readContact) } : {}),
              Genre: readContact!.Genre ?? null,
              Role: readContact!.Role ?? null,
              IndicatifPays1: readContact!.IndicatifPays1 ?? null,
              Téléphone1: readContact!.Téléphone1 ?? null,
              IndicatifPays2: readContact!.IndicatifPays2 ?? null,
              Téléphone2: readContact!.Téléphone2 ?? null,
              PersonneResponsable: readContact!.PersonneResponsable ?? null,
              RoleResponsable: readContact!.RoleResponsable ?? null,
              Notes: readContact!.Notes ?? null,
              born_on: readContact!.born_on ?? null,
              born_precision: readContact!.born_precision ?? null,
              died_on: readContact!.died_on ?? null,
              died_precision: readContact!.died_precision ?? null,
              born_circa: readContact!.born_circa ?? false,
              died_circa: readContact!.died_circa ?? false,
              Actif: readContact!.Actif ?? null,
              Email: readContact!.Email ?? null,
              is_private: readContact!.is_private ?? null,
            }

        // A new card with the same email or name as one already there: warn first (not a refusal).
        if (isNew) {
          const email = emailList.find((e) => e.is_primary)?.email || emailList[0]?.email || form.Email
          const go = await confirmIfSimilarContact(
            { nom: form.Nom, prenom: form.Prénom, institution: form.NomInstitution, email },
            t,
          )
          if (!go) return false
        }

        const res = await saveContact({
          id: isNew ? null : contact!.ContactID,
          fields,
          read,
          lists: {
            addresses: validAddrs.map((a, i) => ({
              id: a.id,
              label: a.label || (validAddrs.length === 1 ? 'Principal' : `Adresse ${i + 1}`),
              adresse: a.adresse || null,
              code_postal: a.code_postal || null,
              ville: a.ville || null,
              pays: a.pays || null,
              complement: a.complement || null,
              shipping_notes: a.shipping_notes || null,
              is_primary: primaryId != null ? a.id === primaryId : i === 0,
              position: i,
            })),
            emails: emailList.map((e) => ({ id: e.id, email: e.email, label: e.label, is_primary: e.is_primary })),
            phones: phoneList.map((p) => ({ id: p.id, phone: p.phone, country_code: p.country_code, label: p.label, is_primary: p.is_primary })),
            websites: webList.map((w) => ({ id: w.id, url: w.url, label: w.label })),
            socials: socialList.map((s) => ({ id: s.id, platform: s.platform, handle: s.handle })),
          },
          readLists: isNew
            ? null
            : {
                addresses: initialAddresses,
                emails: [...initialEmails, ...readExtra.emails],
                phones: [...initialPhones, ...readExtra.phones],
                websites: [...initialWebsites, ...readExtra.websites],
                socials: initialSocials,
              },
        })
        const refusal = saveContactRefusalText(res, t)
        if (refusal) {
          // Changed elsewhere: the card as stored now comes back with the refusal; showing it means the next
          // save starts from the fresh copy (else « Rouvrez-la » would loop on the same old copy).
          const fresh = 'refused' in res && res.refused === 'stale' ? res.card : undefined
          if (fresh && !isNew) {
            toast.error(refusal)
            onUpdated(fresh.contact, fresh.addresses, fresh.emails, fresh.phones, fresh.websites, fresh.socials, 'stale')
          } else {
            if ('refused' in res && (res.refused === 'bad_field' || res.refused === 'admin_only')) setTab(tabOfField(res.detail))
            setErr(refusal)
          }
          return false
        }
        if ('unchanged' in res) toast.info(t('contact_save_unchanged'))
        const card = (res as { card: ContactCard }).card
        const savedContact = { ...card.contact, auth_user_id: authUserId ?? card.contact.auth_user_id ?? null } as ContactRow
        if ((savedContact.Email ?? '') !== form.Email) {
          setForm((p) => ({ ...p, Email: savedContact.Email ?? '' }))
        }
        if (isNew) {
          onCreated(savedContact, card.addresses, card.emails, card.phones, card.websites, card.socials)
        } else {
          onUpdated(savedContact, card.addresses, card.emails, card.phones, card.websites, card.socials, 'unchanged' in res ? 'unchanged' : 'saved')
        }
        // The card reading is accepted only now that its fields are saved (a Discard leaves it on Bureau IA).
        if (aiSuggestion && aiAppliedJob.current === aiSuggestion.jobId) {
          const jobId = aiSuggestion.jobId
          const fromWeb = aiSuggestion.from === 'web'
          onAiSuggestionDone?.() // cleared first: the editor remounts after a save and must not pre-fill again
          // A name lookup: the saved card becomes the real `@` link of the record it was written in (same door call).
          // Every outcome is said (principle 3). A link that failed leaves the proposal open, and Bureau IA then finds
          // this card under the same name and offers « C'est une fiche existante » — never a second new card.
          void decideAiJob(jobId, 'accepted', savedContact.ContactID)
            .then(async (r) => {
              if (!('error' in r)) {
                if (fromWeb && r.linked) toast.success(t('ai_web_linked'))
                return
              }
              if (r.error === 'gone') toast.info(t('ai_card_gone'))
              else if (r.error === 'entry_gone') {
                // The text was deleted meanwhile: nothing left to link, the proposal is closed.
                await decideAiJob(jobId, 'rejected').catch(() => undefined)
                toast.error(t('ai_web_entry_gone_saved'))
              } else toast.error(t(fromWeb ? 'ai_web_link_failed' : 'ai_card_decide_failed'))
            })
            .catch((e: unknown) => {
              console.error('[contact-editor] ai accept', e)
              toast.error(t(fromWeb ? 'ai_web_link_failed' : 'ai_card_decide_failed'))
            })
            // Decided (or failed, said above): a host listing the readings re-reads it.
            .finally(() => onAiDecided?.())
        }
        return true
      } catch (e) {
        setErr(String(e))
        return false
      } finally {
        setBusy(false)
      }
    }, [
      addrList,
      contact,
      readContact,
      readExtra,
      emailList,
      form,
      isAdminUser,
      lockedPrivate,
      isNew,
      onCreated,
      onUpdated,
      phoneList,
      socialList,
      teamMember,
      authUserId,
      webList,
      aiSuggestion,
      onAiSuggestionDone,
      onAiDecided,
      initialAddresses,
      initialEmails,
      initialPhones,
      initialWebsites,
      initialSocials,
      t,
    ])

    const inviteEmail = useMemo(
      () => primaryContactEmail(emailList, form.Email) ?? '',
      [emailList, form.Email],
    )

    async function handleTeamMemberToggle(checked: boolean) {
      setTeamMember(checked)
      if (isNew || contact == null) return
      const res = await setContactTeamMember(contact.ContactID, checked)
      if ('error' in res) {
        setTeamMember(!checked)
        setErr(res.error)
        return
      }
      onTeamAccessUpdated?.({
        ContactID: contact.ContactID,
        is_team_member: checked,
        auth_user_id: authUserId,
      })
    }

    async function handleConnectStudio() {
      if (isNew || contact == null) return
      if (!inviteEmail) {
        setErr(t('contact_team_save_email_first'))
        return
      }
      setConnectBusy(true)
      setErr(null)
      const res = await connectTeamStudioAccess(contact.ContactID, inviteEmail)
      setConnectBusy(false)
      if ('error' in res) {
        setErr(res.error)
        return
      }
      setTeamMember(true)
      setAuthUserId(res.authUserId)
      onTeamAccessUpdated?.({
        ContactID: contact.ContactID,
        is_team_member: true,
        auth_user_id: res.authUserId,
        Email: res.email,
      })
      toast.success(`${t('contact_team_connect_ok')} ${res.email}`)
      void refreshAccessState(contact.ContactID)
    }

    async function handleSendInvite() {
      if (isNew || contact == null) return
      if (!inviteEmail) {
        setErr(t('contact_team_invite_no_email'))
        return
      }
      if (!window.confirm(`${t('contact_team_invite_confirm')}\n\n${inviteEmail}`)) return
      setInviteBusy(true)
      setErr(null)
      const res = await sendAuthInviteToContact(contact.ContactID, inviteEmail)
      setInviteBusy(false)
      if ('error' in res) {
        setErr(res.error)
        return
      }
      setTeamMember(true)
      setAuthUserId(res.authUserId)
      onTeamAccessUpdated?.({
        ContactID: contact.ContactID,
        is_team_member: true,
        auth_user_id: res.authUserId,
      })
      toast.success(`${t('contact_team_invite_ok_invited')} ${res.email}`)
      void refreshAccessState(contact.ContactID)
    }

    const formPayload = useMemo(
      () => JSON.stringify({ form, addrList, emailList, phoneList, webList, socialList }),
      [form, addrList, emailList, phoneList, webList, socialList],
    )
    const [baselinePayload, setBaselinePayload] = useState<string | null>(null)
    useLayoutEffect(() => {
      setBaselinePayload(formPayload)
      // eslint-disable-next-line react-hooks/exhaustive-deps -- baseline when contact or post-save remount
    }, [contactKey, baselineEpoch])
    // An open spheres draft / half-done link counts as unsaved for every guard (not part of formPayload).
    const isDirty = (baselinePayload != null && formPayload !== baselinePayload) || relationsPending

    useEffect(() => {
      onDirtyChange?.(isDirty)
    }, [isDirty, onDirtyChange])

    // A finding of the PC taken (✓): the door already wrote it. Merge the stored values into the form AND the baseline
    // (a field the user has not touched follows; one being edited keeps the typed text), so Save never writes the old
    // values back and the card is not « dirty ». Taken rows (e-mail / phone / site) come back with their ids and join
    // the list and the baseline the same way; the stale check's « as read » copy follows (readExtra).
    const baselineRef = useRef<string | null>(null)
    baselineRef.current = baselinePayload
    const onFindingTaken = useCallback(
      (a: TakenAnswer) => {
        type Base = { form: FormState; emailList: ContactEmail[]; phoneList: ContactPhone[]; webList: ContactWebsite[] } & Record<string, unknown>
        let base: Base | null = null
        try {
          base = baselineRef.current ? (JSON.parse(baselineRef.current) as Base) : null
        // eslint-disable-next-line pem-i18n/no-silent-catch -- no baseline to patch: the form still follows
        } catch {
          base = null
        }
        const c = a.contact
        const patch: Partial<FormState> = c
          ? {
              Prénom: c.Prénom ?? '',
              Nom: c.Nom ?? '',
              Notes: c.Notes ?? '',
              otherNames: (c.other_names ?? []).join(', '),
              born_on: c.born_on ?? '',
              born_precision: c.born_precision ?? 'year',
              born_circa: !!c.born_circa,
              died_on: c.died_on ?? '',
              died_precision: c.died_precision ?? 'year',
              died_circa: !!c.died_circa,
            }
          : {}
        const before = base?.form
        setForm((p) => {
          const next: FormState = { ...p }
          for (const k of Object.keys(patch) as (keyof FormState)[]) {
            if (!before || p[k] === before[k]) (next as Record<string, unknown>)[k] = patch[k]
          }
          // Notes / other names being edited keep the typed text AND gain what the door just added (a taken summary
          // must not vanish when Save writes the typed Notes).
          if (before && c) {
            if (p.Notes !== before.Notes) {
              const added = c.Notes ?? ''
              const old = before.Notes ?? ''
              const tail = (added.startsWith(old) ? added.slice(old.length) : added).trim()
              if (tail && !(p.Notes ?? '').includes(tail)) next.Notes = `${(p.Notes ?? '').trimEnd()}\n\n${tail}`
            }
            if (p.otherNames !== before.otherNames) {
              const typed = p.otherNames.split(',').map((s) => s.trim()).filter(Boolean)
              const missing = (c.other_names ?? []).filter((n) => !typed.some((x) => x.toLowerCase() === n.toLowerCase()))
              if (missing.length) next.otherNames = [...typed, ...missing].join(', ')
            }
          }
          return next
        })
        const fresh = <R extends { id: number }>(have: R[] | undefined, rows: R[] | undefined) => (rows ?? []).filter((r) => !(have ?? []).some((x) => x.id === r.id))
        const addEmails = fresh(base?.emailList as (ContactEmail & { id: number })[] | undefined, a.rows.emails)
        const addPhones = fresh(base?.phoneList as (ContactPhone & { id: number })[] | undefined, a.rows.phones)
        const addWebs = fresh(base?.webList as (ContactWebsite & { id: number })[] | undefined, a.rows.websites)
        // A row typed but not saved yet (no id) that says the same thing as a taken row gives way to it: otherwise
        // Save would write it a second time (T-178).
        const append = <R extends { id?: number }>(list: R[], add: R[], key: (r: R) => string) => {
          const taken = new Set(add.map(key).filter(Boolean))
          const kept = list.filter((x) => x.id != null || !taken.has(key(x)))
          return [...kept, ...add.filter((r) => !kept.some((x) => x.id === r.id))]
        }
        const emailKey = (r: ContactEmail) => (r.email ?? '').trim().toLowerCase()
        const phoneKey = (r: ContactPhone) => (r.phone ?? '').replace(/\D/g, '')
        const webKey = (r: ContactWebsite) =>
          (r.url ?? '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/+$/, '')
        if (addEmails.length) setEmailList((l) => append(l, addEmails, emailKey))
        if (addPhones.length) setPhoneList((l) => append(l, addPhones, phoneKey))
        if (addWebs.length) setWebList((l) => append(l, addWebs, webKey))
        if (base) {
          setBaselinePayload(
            JSON.stringify({
              ...base,
              form: { ...base.form, ...patch },
              emailList: [...base.emailList, ...addEmails],
              phoneList: [...base.phoneList, ...addPhones],
              webList: [...base.webList, ...addWebs],
            }),
          )
        }
        setReadExtra((p) => {
          const extra = <R extends { id?: number }>(have: R[], initial: R[], rows: R[] | undefined) => [
            ...have,
            ...(rows ?? []).filter((r) => !initial.some((x) => x.id === r.id) && !have.some((x) => x.id === r.id)),
          ]
          return {
            contact: c ? { ...(p.contact ?? {}), ...c } : p.contact,
            emails: extra(p.emails, initialEmails, a.rows.emails),
            phones: extra(p.phones, initialPhones, a.rows.phones),
            websites: extra(p.websites, initialWebsites, a.rows.websites),
          }
        })
        if (c) onCardChanged?.(c)
      },
      [initialEmails, initialPhones, initialWebsites, onCardChanged],
    )
    const findings = useCardFindings(contact?.ContactID ?? null, isAdminUser && !isNew, onFindingTaken)

    const isDirtyRef = useRef(isDirty)
    useEffect(() => {
      isDirtyRef.current = isDirty
    }, [isDirty])

    useImperativeHandle(
      ref,
      () => ({
        save: () => handleSave(),
        getDirty: () => isDirtyRef.current,
      }),
      [handleSave],
    )

    const performSave = useCallback(async () => handleSave(), [handleSave])

    const { attemptClose, unsavedDialog } = useUnsavedCloseGuard({
      isDirty,
      onClose: onDismissEditor,
      performSave,
    })

    // A person / work opened from the Relations tab goes through the same Save / Discard / Cancel as closing.
    const openHrefRef = useRef<string | null>(null)
    const { attemptAction: attemptOpen, unsavedDialog: openDialog } = useUnsavedActionGuard({
      isDirty,
      getIsDirty: () => isDirtyRef.current,
      onProceed: () => {
        const href = openHrefRef.current
        openHrefRef.current = null
        if (href) router.push(href)
      },
      performSave,
    })
    const openFromRelations = (href: string) => {
      // F6 B7: with a shell provider a work opens over this card (nothing is closed, nothing to guard); a person opens
      // on top too when this editor is itself an on-top card (the provider's own guard handles the open one).
      if (onTop) {
        const w = WORK_HREF_RE.exec(href)
        if (w) return onTop.openWork(Number(w[1]))
        const c = personOnTop ? /^\/atelier\/contacts\?contact=(\d+)$/.exec(href) : null
        if (c) return onTop.openContact(Number(c[1]))
      }
      openHrefRef.current = href
      attemptOpen()
    }

    const mergedRoleOptions = useMemo(() => {
      const s = new Set(roleOptions)
      if (form.Role) s.add(form.Role)
      return [...s].sort((a, b) => a.localeCompare(b))
    }, [roleOptions, form.Role])

    const id = contact?.ContactID
    const works = id != null ? oeuvres.filter((o) => o.ContactID === id) : []
    const locs = id != null ? oeuvres.filter((o) => o.LocalisationID === id) : []
    const buys = id != null ? oeuvres.filter((o) => o.AcheteurID === id) : []

    // One clickable row: email, phone, websites, social profiles (TODO §1 social links, 2026-11-19).
    const linkRow = useMemo(() => {
      const out: { key: string; glyph: string; aria: string; href: string; external: boolean }[] = []
      for (const e of emailList) {
        const v = e.email.trim()
        if (v) out.push({ key: `m${out.length}`, glyph: '✉', aria: t('contact_links_email_fmt').replace('{label}', v), href: `mailto:${v}`, external: false })
      }
      for (const p of phoneList) {
        const cc = (p.country_code ?? '').replace(/[^\d+]/g, '')
        const num = p.phone.replace(/[^\d+]/g, '')
        // +33 06… → +336… (the trunk 0 is dropped after a country code; a number already starting with + is kept)
        const v = num.startsWith('+') || !cc ? num : `${cc.startsWith('+') ? cc : `+${cc}`}${num.replace(/^0/, '')}`
        if (v) out.push({ key: `p${out.length}`, glyph: '☎', aria: t('contact_links_phone_fmt').replace('{label}', `${p.country_code ?? ''} ${p.phone}`.trim()), href: `tel:${v}`, external: false })
      }
      for (const l of contactLinks(webList, socialList)) {
        out.push({ key: `l${out.length}`, glyph: LINK_GLYPH[l.kind] ?? '↗', aria: t('contact_links_open_fmt').replace('{label}', l.kind === 'site' ? l.label : `${l.kind} · ${l.label}`), href: l.href, external: true })
      }
      return out
    }, [emailList, phoneList, webList, socialList, t])

    const rowFlex: React.CSSProperties = narrow
      ? { display: 'flex', flexDirection: 'column', gap: 6, alignItems: 'stretch' }
      : { display: 'flex', gap: 6, alignItems: 'center' }

    return (
      <>
        {unsavedDialog}
        {openDialog}
        <div
          data-testid="contact-editor-root"
          style={{
            display: 'flex',
            flexDirection: 'column',
            height: '100%',
            minHeight: 0,
            minWidth: 0,
            position: 'relative',
            flex: fill ? '1 1 auto' : narrow ? 'none' : '0 0 min(420px, 42vw)',
            width: narrow ? '100%' : undefined,
            maxWidth: narrow ? '100%' : undefined,
            background: 'var(--bg1)',
          }}
        >
          <div
            style={{
              flex: 1,
              overflow: 'auto',
              minHeight: 0,
              padding: narrow ? '12px max(12px, env(safe-area-inset-right)) 12px max(12px, env(safe-area-inset-left))' : '16px 20px',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 12, gap: 8 }}>
              <div style={{ fontSize: 9, letterSpacing: '0.12em', textTransform: 'uppercase', color: 'var(--tx3)', flex: 1 }}>
                {isNew ? t('contactEditorNew') : `${t('contactEditorEdit')} #${contact!.ContactID}`}
                <CardFindingsBadge f={findings} narrow={narrow} />
              </div>
              <div style={{ display: 'flex', gap: 4, flexShrink: 0 }}>
                {!isNew && onDeleteContact && (
                  <button
                    type="button"
                    className="btn ghost sm"
                    onClick={onDeleteContact}
                    disabled={busy}
                    style={{ color: 'var(--rust)', minHeight: 44 }}
                  >
                    {t('delete')}
                  </button>
                )}
                {hideHeaderClose ? null : (
                  <button type="button" className="btn ghost sm" onClick={attemptClose} disabled={busy} aria-label={t('close')} style={{ minHeight: 44, minWidth: 44 }}>
                    ✕
                  </button>
                )}
              </div>
            </div>

            <CardFindingsQuiet f={findings} />

            {aiSuggestion && (!isNew || aiSuggestion.from === 'web') ? (
              <div
                data-testid="contact-editor-ai-banner"
                style={{ fontSize: 12, lineHeight: 1.5, color: 'var(--tx2)', padding: '8px 10px', border: '1px solid var(--bd)', borderLeft: '3px solid var(--sage)', background: 'var(--bg0)', marginBottom: 8 }}
              >
                {t(aiSuggestion.from === 'web' ? (isNew ? 'ai_web_banner_new' : aiSuggestion.link ? 'ai_web_banner_link' : 'ai_web_banner_site') : 'ai_card_banner')}
              </div>
            ) : null}

            {linkRow.length > 0 ? (
              <div data-testid="contact-editor-links" role="group" aria-label={t('contact_links_row')} style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 12 }}>
                {linkRow.map((l) => (
                  <a
                    key={l.key}
                    href={l.href}
                    aria-label={l.aria}
                    title={l.aria}
                    {...(l.external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
                    style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', minWidth: 44, height: 44, padding: '0 8px', border: '1px solid var(--bd)', borderRadius: 22, background: 'var(--bg0)', color: 'var(--tx1)', fontSize: 13, fontWeight: 600, textDecoration: 'none' }}
                  >
                    {l.glyph}
                  </a>
                ))}
              </div>
            ) : null}

            <div role="tablist" aria-label={t('contact_editor_tabs_label')} data-testid="contact-editor-tabs" style={{ display: 'flex', borderBottom: '1px solid var(--bd)', marginBottom: 12, overflowX: 'auto', WebkitOverflowScrolling: 'touch' }}>
              {TAB_IDS.map((tb) => {
                const on = tab === tb
                return (
                  <button
                    key={tb}
                    type="button"
                    role="tab"
                    id={`contact-tabbtn-${tb}`}
                    aria-selected={on}
                    aria-controls={`contact-tab-${tb}`}
                    data-testid={`contact-editor-tab-${tb}`}
                    onClick={() => setTab(tb)}
                    style={{
                      background: 'none',
                      border: 'none',
                      borderBottom: on ? '2px solid var(--ac)' : '2px solid transparent',
                      marginBottom: -1,
                      color: on ? 'var(--tx1)' : 'var(--tx3)',
                      fontWeight: on ? 600 : 400,
                      fontSize: narrow ? 12 : 13,
                      padding: narrow ? '0 10px' : '0 14px',
                      minHeight: 44,
                      cursor: 'pointer',
                      whiteSpace: 'nowrap',
                      flex: narrow ? '1 0 auto' : undefined,
                    }}
                  >
                    {t(TAB_LABEL[tb])}
                    {tb === 'addresses' && addrBadge > 0 && !on ? (
                      <span data-testid="contact-editor-addresses-badge" aria-label={String(addrBadge)} style={{ marginLeft: 6, fontSize: 10, color: 'var(--ac)' }}>
                        ● {addrBadge}
                      </span>
                    ) : null}
                    {tb === 'about' && aboutBadge && !on ? (
                      <span data-testid="contact-editor-about-badge" style={{ marginLeft: 6, fontSize: 10, color: 'var(--ac)' }}>●</span>
                    ) : null}
                  </button>
                )
              })}
            </div>

            <div role="tabpanel" id="contact-tab-identity" aria-labelledby="contact-tabbtn-identity" data-testid="contact-tab-identity" style={panelStyle('identity')}>
            <Section title={t('contactEditorSectionIdentity')} />
            <Grid2 narrow={narrow}>
              <FRow label={t('contactEditorInstitution')}>
                <input data-testid="contact-editor-institution" value={form.NomInstitution} onChange={f('NomInstitution')} style={FIS} />
              </FRow>
              <FRow label={t('contactEditorRole')}>
                <select value={form.Role} onChange={f('Role')} style={FIS}>
                  <option value="">{t('contactEditorRolePick')}</option>
                  {form.Role && !mergedRoleOptions.includes(form.Role) && (
                    <option value={form.Role}>{form.Role}</option>
                  )}
                  {mergedRoleOptions.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </FRow>
              <div data-testid="contact-identity-spheres-row" style={{ gridColumn: '1 / -1' }}>
                <div className="t-label" style={{ marginBottom: 3 }}>
                  {t('contact_editor_spheres_label')}
                </div>
                {isNew || contact == null ? (
                  <p className="t-mono-sm" style={{ color: 'var(--tx3)', margin: '4px 0' }}>
                    {t('contact_editor_relations_save_first')}
                  </p>
                ) : (
                  <PersonSpheres
                    key={`id-${contact.ContactID}-${idSpheresRev}`}
                    contactId={contact.ContactID}
                    narrow={narrow}
                    testId="contact-identity-spheres"
                    onChanged={() => {
                      setRelSpheresRev((r) => r + 1)
                      onSpheresChanged?.()
                    }}
                    onPendingChange={setIdSpheresPending}
                  />
                )}
              </div>
              <FRow label={t('contactEditorFirstName')}>
                <input value={form.Prénom} onChange={f('Prénom')} onBlur={b('Prénom')} style={FIS} />
              </FRow>
              <FRow label={t('contactEditorLastName')}>
                <input value={form.Nom} onChange={f('Nom')} onBlur={b('Nom')} style={FIS} />
              </FRow>
              <FRow label={t('contact_editor_other_names')}>
                <input
                  value={form.otherNames}
                  onChange={(e) => setForm((s) => ({ ...s, otherNames: e.target.value }))}
                  data-testid="contact-other-names"
                  style={FIS}
                />
                <div style={{ fontSize: 10, opacity: 0.7, marginTop: 4 }}>{t('contact_editor_other_names_hint')}</div>
              </FRow>
              <FRow label={t('contactEditorGenre')}>
                <select value={form.Genre} onChange={f('Genre')} style={FIS}>
                  <option value="">—</option>
                  <option value="M.">M.</option>
                  <option value="Mme">Mme</option>
                  <option value="Mx">Mx</option>
                </select>
              </FRow>
              <FRow label={t('contact_editor_born')}>
                {dateField('born_on', 'born_precision')}
              </FRow>
              <FRow label={t('contact_editor_died')}>
                {dateField('died_on', 'died_precision')}
                <div style={{ fontSize: 10, opacity: 0.7, marginTop: 4 }}>{t('contact_editor_died_hint')}</div>
              </FRow>
              <FRow label={t('contactEditorActive')}>
                <label
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    marginTop: 6,
                    fontSize: 11,
                    cursor: 'pointer',
                  }}
                >
                  <input
                    type="checkbox"
                    checked={form.Actif}
                    onChange={(e) => setForm((p) => ({ ...p, Actif: e.target.checked }))}
                  />
                  {t('contactEditorActiveLabel')}
                </label>
              </FRow>
            </Grid2>
            {isAdminUser && (
              <FRow label={t('contactEditorPrivate')}>
                <label
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    marginTop: 6,
                    fontSize: 11,
                    cursor: 'pointer',
                  }}
                >
                  <input
                    type="checkbox"
                    checked={form.is_private ?? false}
                    onChange={(e) => setForm((p) => ({ ...p, is_private: e.target.checked }))}
                  />
                  {t('contactEditorPrivateHint')}
                </label>
              </FRow>
            )}

            <Grid2 narrow={narrow}>
              <FRow label={t('contactEditorResponsible')}>
                <input value={form.PersonneResponsable} onChange={f('PersonneResponsable')} style={FIS} />
              </FRow>
              <FRow label={t('contactEditorResponsibleRole')}>
                <input value={form.RoleResponsable} onChange={f('RoleResponsable')} style={FIS} />
              </FRow>
            </Grid2>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <Section title={t('contactEditorSectionEmails')} />
              <button
                type="button"
                className="btn ghost sm"
                onClick={() => setEmailList([...emailList, { contact_id: 0, email: '', label: '', is_primary: false }])}
                style={{ fontSize: 9, minHeight: 44 }}
              >
                +
              </button>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {emailList.map((e, i) => (
                <div key={i} style={rowFlex}>
                  <input
                    value={e.email}
                    onChange={(ev) =>
                      setEmailList(emailList.map((x, j) => (i === j ? { ...x, email: ev.target.value } : x)))
                    }
                    placeholder={t('contactEditorEmailPh')}
                    style={{ ...FIS, flex: narrow ? undefined : 2 }}
                  />
                  <input
                    value={e.label}
                    onChange={(ev) =>
                      setEmailList(emailList.map((x, j) => (i === j ? { ...x, label: ev.target.value } : x)))
                    }
                    placeholder={t('contactEditorEmailLabelPh')}
                    style={{ ...FIS, flex: narrow ? undefined : 1 }}
                  />
                  <button type="button" className="btn ghost sm" style={{ minHeight: 44 }} onClick={() => setEmailList(emailList.filter((_, j) => i !== j))}>
                    ✕
                  </button>
                </div>
              ))}
              {emailList.length === 0 && (
                <div className="t-mono-sm" style={{ color: 'var(--tx3)', opacity: 0.5 }}>
                  {t('contactEditorNoEmails')}
                </div>
              )}
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <Section title={t('contactEditorSectionPhones')} />
              <button
                type="button"
                className="btn ghost sm"
                onClick={() => setPhoneList([...phoneList, { contact_id: 0, phone: '', label: '', is_primary: false }])}
                style={{ fontSize: 9, minHeight: 44 }}
              >
                +
              </button>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {phoneList.map((p, i) => (
                <div key={i} style={rowFlex}>
                  <input
                    value={p.country_code || ''}
                    onChange={(ev) =>
                      setPhoneList(phoneList.map((x, j) => (i === j ? { ...x, country_code: ev.target.value } : x)))
                    }
                    placeholder="+33"
                    style={{ ...FIS, width: narrow ? '100%' : 50 }}
                  />
                  <input
                    value={p.phone}
                    onChange={(ev) =>
                      setPhoneList(phoneList.map((x, j) => (i === j ? { ...x, phone: ev.target.value } : x)))
                    }
                    // « +34 902 76 05 11 » typed or proposed: the code goes to its own field now (Kaizen #90), as the save does.
                    onBlur={() => void splitPhoneCode(i)}
                    placeholder={t('contactEditorPhonePh')}
                    style={{ ...FIS, flex: narrow ? undefined : 2 }}
                  />
                  {/* A fixed list (PHONE_LABELS); an old imported label stays shown until it is changed. */}
                  <select
                    value={p.label ?? ''}
                    onChange={(ev) =>
                      setPhoneList(phoneList.map((x, j) => (i === j ? { ...x, label: ev.target.value } : x)))
                    }
                    aria-label={t('contactEditorLabelPh')}
                    style={{ ...FIS, flex: narrow ? undefined : 1, minHeight: 44 }}
                  >
                    <option value="">{t('contactEditorLabelPh')}</option>
                    {PHONE_LABELS.map((l) => <option key={l} value={l}>{t(`contact_phone_label_${l.toLowerCase()}` as never)}</option>)}
                    {p.label && !(PHONE_LABELS as readonly string[]).includes(p.label) ? <option value={p.label}>{t('contact_phone_label_old_fmt').replace('{label}', p.label)}</option> : null}
                  </select>
                  <button type="button" className="btn ghost sm" style={{ minHeight: 44 }} onClick={() => setPhoneList(phoneList.filter((_, j) => i !== j))}>
                    ✕
                  </button>
                </div>
              ))}
              {phoneList.length === 0 && (
                <div className="t-mono-sm" style={{ color: 'var(--tx3)', opacity: 0.5 }}>
                  {t('contactEditorNoPhones')}
                </div>
              )}
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <Section title={t('contactEditorSectionWebsites')} />
              <button
                type="button"
                className="btn ghost sm"
                onClick={() => setWebList([...webList, { contact_id: 0, url: '', label: '' }])}
                style={{ fontSize: 9, minHeight: 44 }}
              >
                +
              </button>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {webList.map((w, i) => (
                <div key={i} style={rowFlex}>
                  <input
                    value={w.url}
                    onChange={(ev) => setWebList(webList.map((x, j) => (i === j ? { ...x, url: ev.target.value } : x)))}
                    placeholder="https://…"
                    style={{ ...FIS, flex: narrow ? undefined : 2 }}
                  />
                  <input
                    value={w.label}
                    onChange={(ev) => setWebList(webList.map((x, j) => (i === j ? { ...x, label: ev.target.value } : x)))}
                    placeholder={t('contactEditorLabelPh')}
                    style={{ ...FIS, flex: narrow ? undefined : 1 }}
                  />
                  <button type="button" className="btn ghost sm" style={{ minHeight: 44 }} onClick={() => setWebList(webList.filter((_, j) => i !== j))}>
                    ✕
                  </button>
                </div>
              ))}
              {webList.length === 0 && (
                <div className="t-mono-sm" style={{ color: 'var(--tx3)', opacity: 0.5 }}>
                  {t('contactEditorNoWebsites')}
                </div>
              )}
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <Section title={t('contactEditorSectionSocials')} />
              <button
                type="button"
                className="btn ghost sm"
                onClick={() => setSocialList([...socialList, { contact_id: 0, platform: 'Instagram', handle: '' }])}
                style={{ fontSize: 9, minHeight: 44 }}
              >
                +
              </button>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {socialList.map((s, i) => (
                <div key={i} style={rowFlex}>
                  <select
                    value={s.platform}
                    onChange={(ev) =>
                      setSocialList(socialList.map((x, j) => (i === j ? { ...x, platform: ev.target.value } : x)))
                    }
                    style={{ ...FIS, flex: narrow ? undefined : 1 }}
                  >
                    <option value="Instagram">Instagram</option>
                    <option value="LinkedIn">LinkedIn</option>
                    <option value="Facebook">Facebook</option>
                    <option value="X">X (Twitter)</option>
                    <option value="Behance">Behance</option>
                    <option value="Vimeo">Vimeo</option>
                    <option value="Pinterest">Pinterest</option>
                    <option value="Autre">Autre</option>
                  </select>
                  <input
                    value={s.handle}
                    onChange={(ev) =>
                      setSocialList(socialList.map((x, j) => (i === j ? { ...x, handle: ev.target.value } : x)))
                    }
                    placeholder="@handle or URL"
                    style={{ ...FIS, flex: narrow ? undefined : 2 }}
                  />
                  <button type="button" className="btn ghost sm" style={{ minHeight: 44 }} onClick={() => setSocialList(socialList.filter((_, j) => i !== j))}>
                    ✕
                  </button>
                </div>
              ))}
              {socialList.length === 0 && (
                <div className="t-mono-sm" style={{ color: 'var(--tx3)', opacity: 0.5 }}>
                  {t('contactEditorNoSocials')}
                </div>
              )}
            </div>

            {/* Studio access (Kaizen #51, Pem 2026-11-30): only a few people get it — at the bottom of the card, folded,
                admin only; open by itself when the contact already has access. */}
            {isAdminUser && (
              <details
                data-testid="contact-team-access"
                open={Boolean(contact?.is_team_member || contact?.auth_user_id)}
                style={{ marginTop: 20, padding: 12, border: '1px solid var(--bd)', background: 'var(--bg1)' }}
              >
                <summary style={{ cursor: 'pointer', minHeight: 32, fontSize: 11, letterSpacing: 1, textTransform: 'uppercase', color: 'var(--tx3)' }}>
                  {t('contact_team_section')}
                </summary>
                {!isNew && contact != null ? (
                  <p className="t-mono-sm" style={{ color: 'var(--tx3)', margin: '0 0 10px' }}>
                    {t('contact_team_contact_id')} #{contact.ContactID}
                    {accessLoading ? ` · ${t('loading')}` : null}
                  </p>
                ) : null}
                <label
                  style={{
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: 8,
                    fontSize: 11,
                    cursor: 'pointer',
                    marginBottom: 10,
                  }}
                >
                  <input
                    type="checkbox"
                    checked={teamMember}
                    onChange={(e) => void handleTeamMemberToggle(e.target.checked)}
                    disabled={busy || connectBusy || inviteBusy || accessLoading}
                    data-testid="contact-team-member"
                  />
                  <span>
                    <span style={{ display: 'block', fontWeight: 600 }}>{t('contact_team_member')}</span>
                    <span className="t-mono-sm" style={{ color: 'var(--tx3)', lineHeight: 1.4 }}>
                      {t('contact_team_member_hint')}
                    </span>
                  </span>
                </label>
                <p className="t-mono-sm" style={{ color: 'var(--tx3)', margin: '0 0 6px', lineHeight: 1.4 }}>
                  {accessState?.authUserId
                    ? `${t('contact_team_linked')} · ${accessState.authUserId.slice(0, 8)}…`
                    : t('contact_team_not_linked')}
                </p>
                {accessState?.linkedOtherContactId ? (
                  <p className="t-mono-sm" style={{ color: 'var(--rust)', margin: '0 0 8px', lineHeight: 1.4 }}>
                    {t('contact_team_linked_other').replace('{id}', String(accessState.linkedOtherContactId))}
                  </p>
                ) : null}
                {!accessState?.authUserId && accessState?.authUserIdForEmail ? (
                  <p className="t-mono-sm" style={{ color: 'var(--tx2)', margin: '0 0 8px', lineHeight: 1.4 }}>
                    {t('contact_team_auth_exists')}
                  </p>
                ) : null}
                <p className="t-mono-sm" style={{ color: 'var(--tx3)', margin: '0 0 10px', lineHeight: 1.4 }}>
                  {inviteEmail || t('contact_team_save_email_first')}
                </p>
                <button
                  type="button"
                  className="btn sm"
                  disabled={busy || connectBusy || inviteBusy || accessLoading || isNew || !inviteEmail || Boolean(accessState?.linkedOtherContactId)}
                  onClick={() => void handleConnectStudio()}
                  data-testid="contact-team-connect"
                  style={{
                    minHeight: 44,
                    width: '100%',
                    marginBottom: 8,
                    border: '1px solid var(--ac)',
                    background: 'var(--ac)',
                    color: 'var(--bg0)',
                  }}
                >
                  {connectBusy ? t('contact_team_connecting') : t('contact_team_connect')}
                </button>
                {!accessState?.authUserIdForEmail ? (
                  <button
                    type="button"
                    className="btn ghost sm"
                    disabled={busy || connectBusy || inviteBusy || accessLoading || isNew || !inviteEmail}
                    onClick={() => void handleSendInvite()}
                    data-testid="contact-team-invite"
                    style={{ minHeight: 44, width: '100%' }}
                  >
                    {inviteBusy ? t('contact_team_invite_sending') : t('contact_team_invite_send')}
                  </button>
                ) : null}
                {isNew ? (
                  <p className="t-mono-sm" style={{ color: 'var(--tx3)', margin: '8px 0 0', lineHeight: 1.4 }}>
                    {t('contact_team_invite_save_first')}
                  </p>
                ) : null}
              </details>
            )}
            </div>

            <div role="tabpanel" id="contact-tab-addresses" aria-labelledby="contact-tabbtn-addresses" data-testid="contact-tab-addresses" style={panelStyle('addresses')}>
            <Section title={t('contactEditorSectionAddresses')} />
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {addrList.map((addr, i) => (
                <div
                  key={i}
                  style={{
                    border: '1px solid var(--bd)',
                    padding: '14px 16px',
                    background: 'var(--bg0)',
                    position: 'relative',
                    marginBottom: 4,
                  }}
                >
                  {addrList.length > 1 && (
                    <div style={{ display: 'flex', justifyContent: 'flex-end', margin: '-8px -8px 0 0' }}>
                    <button
                      type="button"
                      onClick={() => removeAddr(i)}
                      aria-label={t('contact_editor_addr_remove_aria')}
                      style={{
                        background: 'none',
                        border: 'none',
                        color: 'var(--tx3)',
                        cursor: 'pointer',
                        fontSize: 11,
                        minHeight: 44,
                        padding: '0 8px',
                      }}
                    >
                      {t('contact_editor_addr_remove')}
                    </button>
                    </div>
                  )}
                  <Grid2 narrow={narrow}>
                    <FRow label={t('contactEditorAddrLabel')}>
                      <input
                        value={addr.label}
                        onChange={(e) => updateAddr(i, 'label', e.target.value)}
                        onBlur={(e) => updateAddr(i, 'label', cap(e.target.value))}
                        placeholder={t('contactEditorAddrLabelPh')}
                        style={FIS}
                      />
                    </FRow>
                    <FRow label={t('contactEditorPostal')}>
                      <input value={addr.code_postal} onChange={(e) => updateAddr(i, 'code_postal', e.target.value)} placeholder="75001…" style={FIS} />
                    </FRow>
                    <FRow label={t('contactEditorCity')}>
                      <input
                        value={addr.ville}
                        onChange={(e) => updateAddr(i, 'ville', e.target.value)}
                        onBlur={(e) => updateAddr(i, 'ville', cap(e.target.value))}
                        style={FIS}
                      />
                    </FRow>
                    <FRow label={t('contactEditorCountry')}>
                      <input
                        value={addr.pays}
                        onChange={(e) => updateAddr(i, 'pays', e.target.value)}
                        onBlur={(e) => updateAddr(i, 'pays', cap(e.target.value))}
                        style={FIS}
                      />
                    </FRow>
                  </Grid2>
                  <div style={{ marginTop: 8 }}>
                    <FRow label={t('contactEditorStreet')}>
                      <input
                        value={addr.adresse}
                        onChange={(e) => updateAddr(i, 'adresse', e.target.value)}
                        onBlur={(e) => updateAddr(i, 'adresse', cap(e.target.value))}
                        style={FIS}
                      />
                    </FRow>
                  </div>
                  <div style={{ marginTop: 8 }}>
                    <FRow label={t('contact_editor_complement')}>
                      <input
                        value={addr.complement}
                        onChange={(e) => updateAddr(i, 'complement', e.target.value)}
                        placeholder={t('contact_editor_complement_ph')}
                        style={FIS}
                      />
                    </FRow>
                  </div>
                  {addr.id != null && (initialAddresses.find((a) => a.id === addr.id)?.others ?? 0) > 0 && (
                    <div className="t-mono-sm" style={{ marginTop: 6, color: 'var(--tx3)' }}>
                      {t('contact_editor_place_others_fmt').replace(
                        '{n}',
                        String(initialAddresses.find((a) => a.id === addr.id)?.others ?? 0),
                      )}
                    </div>
                  )}
                  {(() => {
                    // Active studios (ActiveStudios.md): Pem alone turns a saved address into a studio.
                    const saved = isAdminUser && addr.id != null ? initialAddresses.find((a) => a.id === addr.id) : undefined
                    return saved?.building_id ? <AddressStudio addressId={saved.building_id} town={saved.ville} /> : null
                  })()}
                  <div style={{ marginTop: 8 }}>
                    <FRow label={t('contactEditorShippingNotes')}>
                      <input
                        value={addr.shipping_notes}
                        onChange={(e) => updateAddr(i, 'shipping_notes', e.target.value)}
                        placeholder={t('contactEditorShippingNotesPh')}
                        style={FIS}
                      />
                    </FRow>
                  </div>
                </div>
              ))}
              <button
                type="button"
                onClick={addAddr}
                style={{
                  background: 'none',
                  border: '1px dashed var(--bd)',
                  color: 'var(--tx3)',
                  padding: '8px',
                  cursor: 'pointer',
                  fontSize: 10,
                  letterSpacing: 0.5,
                  textAlign: 'center',
                  minHeight: 44,
                }}
              >
                {t('contactEditorAddAddress')}
              </button>
            </div>

            </div>

            <div role="tabpanel" id="contact-tab-about" aria-labelledby="contact-tabbtn-about" data-testid="contact-tab-about" style={panelStyle('about')}>
            <Section title={t('contactEditorSectionNotes')} />
            <textarea
              value={form.Notes}
              onChange={f('Notes')}
              rows={3}
              style={{ ...FIS, resize: 'vertical', lineHeight: 1.6 }}
              placeholder={t('contactEditorNotesPh')}
            />

            {!isNew && (
              <>
                {works.length > 0 && (
                  <div style={{ marginTop: 8 }}>
                    <WorkMini label={t('contactEditorWorksLinked')} items={works} />
                    <button
                      type="button"
                      className="btn sm ghost"
                      onClick={() => {
                        const win = window as unknown as { setSelection?: (s: Set<number>) => void }
                        if (win.setSelection) {
                          win.setSelection(new Set(works.map((o) => o.OeuvreID)))
                          window.alert(`${works.length} ${t('contactEditorWorksSelectedTail')}`)
                        }
                      }}
                      style={{ width: '100%', fontSize: 9, minHeight: 44 }}
                    >
                      {`${t('contactEditorSelectWorks')} (${works.length})`}
                    </button>
                  </div>
                )}
                {locs.length > 0 && <WorkMini label={t('contactEditorWorksLoc')} items={locs} />}
                {buys.length > 0 && <WorkMini label={t('contactEditorWorksBuyer')} items={buys} />}
                <ContactKitsSection contactId={contact!.ContactID} />
                <ContactJournalSection contactId={contact!.ContactID} />
              </>
            )}
            </div>

            <div role="tabpanel" id="contact-tab-relations" aria-labelledby="contact-tabbtn-relations" data-testid="contact-tab-relations" style={panelStyle('relations')}>
              {isNew || contact == null ? (
                <p className="t-mono-sm" style={{ color: 'var(--tx3)', margin: '8px 0' }}>
                  {t('contact_editor_relations_save_first')}
                </p>
              ) : (
                <>
                  <p className="t-mono-sm" style={{ color: 'var(--tx3)', margin: '0 0 8px' }}>
                    {t('contact_editor_relations_hint')}
                  </p>
                  <PersonSpheres
                    key={`rel-${contact.ContactID}-${relSpheresRev}`}
                    contactId={contact.ContactID}
                    narrow={narrow}
                    onChanged={() => {
                      setIdSpheresRev((r) => r + 1)
                      onSpheresChanged?.()
                    }}
                    onPendingChange={setSpheresPending}
                  />
                  <PersonLinks contactId={contact.ContactID} narrow={narrow} onOpen={openFromRelations} onPendingChange={setLinkPending} />
                </>
              )}
            </div>

            {err && (
              <div style={{ fontSize: 11, color: 'var(--rust)', marginTop: 10 }}>{err}</div>
            )}
          </div>

          <div
            style={{
              flexShrink: 0,
              borderTop: '1px solid var(--bd)',
              padding: narrow
                ? '10px max(12px, env(safe-area-inset-right)) max(12px, env(safe-area-inset-bottom)) max(12px, env(safe-area-inset-left))'
                : '12px 20px',
              background: 'var(--bg1)',
              display: 'flex',
              gap: 8,
              justifyContent: 'flex-end',
              flexWrap: 'wrap',
            }}
          >
            <button type="button" className="btn ghost sm" onClick={attemptClose} disabled={busy} style={{ minHeight: 44 }}>
              {t('cancel')}
            </button>
            {lockedPrivate ? <span style={{ alignSelf: 'center', fontSize: 12, color: 'var(--tx3)', flex: '1 1 100%' }}>{t('contact_private_admin_only')}</span> : null}
            <button type="button" className="btn primary sm" onClick={() => void handleSave()} disabled={busy || lockedPrivate} style={{ minHeight: 44 }}>
              {busy ? '…' : isNew ? t('contactEditorCreate') : t('save')}
            </button>
          </div>
          <CardFindingsOverlay f={findings} narrow={narrow} />
        </div>
      </>
    )
  },
)

ContactEditorPanel.displayName = 'ContactEditorPanel'
