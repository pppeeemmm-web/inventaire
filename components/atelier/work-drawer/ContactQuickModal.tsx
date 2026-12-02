'use client'

// Work drawer → contact card as a pop-up over the drawer (Kaizen #34, owner 2026-11-12: the
// round trip to the Contacts tab was "kind of heavy"). The work stays open underneath; closing
// returns to it with no reload. Same editor as the Contacts tab, with its own unsaved guard.
// Bureau IA (Kaizen #63, Pem 2026-11-30: « do I really need to be switched to the contact tab? »): the PC's reading
// opens here too, pre-filled exactly as the Contacts tab does it (`aiJobId`), and a name lookup opens a NEW card
// (`contactId` null). Every write is the editor's own Save; the reading is decided only after it (decideAiJob).

import { useCallback, useEffect, useRef, useState, type MutableRefObject } from 'react'
import { OnTopCard } from '@/components/atelier/on-top/OnTopCard'
import { useUnsavedActionGuard } from '@/hooks/useUnsavedActionGuard'
import { createClient } from '@/lib/supabase/client'
import { ContactEditorPanel, type ContactEditorPanelHandle } from '@/components/atelier/ContactEditorPanel'
import { ADDRESS_LINE_COLS } from '@/components/atelier/contact-editor-types'
import type {
  ContactAddress,
  ContactEmail,
  ContactPhone,
  ContactRow,
  ContactSocial,
  ContactWebsite,
} from '@/components/atelier/contact-editor-types'
import { contactListLabel } from '@/lib/contacts/contact-display'
import type { Oeuvre } from '@/lib/types/database'
import { useI18n } from '@/lib/i18n/context'
import { toast } from '@/lib/ui/toast'
import { surfaceError } from '@/lib/error-reporter/client'
import { getCardSuggestion } from '@/app/atelier/(portal)/ai/actions'
import type { CardSuggestion } from '@/lib/ai-card-suggestion'

type AiFill = { jobId: number; contact: CardSuggestion; from: 'card' | 'web'; link?: boolean; summary?: string | null }

type Loaded = {
  contact: ContactRow | null
  addresses: ContactAddress[]
  emails: ContactEmail[]
  phones: ContactPhone[]
  websites: ContactWebsite[]
  socials: ContactSocial[]
  roles: string[]
  isAdmin: boolean
  oeuvres: Oeuvre[]
}

export function ContactQuickModal({
  contactId,
  aiJobId,
  narrow,
  onClose,
  onSaved,
  onAiDecided,
  guardRef,
}: {
  /** null = a new card (Bureau IA « Accepter » on a name the PC looked up). */
  contactId: number | null
  /** Bureau IA: the PC's reading to pre-fill (a card photo, a site re-read, a name lookup). */
  aiJobId?: number
  narrow: boolean
  onClose: () => void
  /** The card as stored now (after a save, a refusal as changed elsewhere, or nothing changed): the drawer refreshes
   *  the contact's name in its pickers. */
  onSaved: (c: ContactRow) => void
  /** After the reading's decision is stored (by the editor, after a successful Save). */
  onAiDecided?: () => void
  /** F6: the opener replaces this card only through its Save / Discard / Cancel. */
  guardRef?: MutableRefObject<((fn: () => void) => void) | null>
}) {
  const { t } = useI18n()
  const [data, setData] = useState<Loaded | null>(null)
  const [ai, setAi] = useState<AiFill | null>(null)
  const [epoch, setEpoch] = useState(0)
  const editorRef = useRef<ContactEditorPanelHandle | null>(null)
  // The card loads once per (contact, reading): a host that re-renders (Bureau IA re-reads its list every 2 s while a
  // PC job runs) hands a new `onClose` each time, which must never reload the form under the hands typing in it.
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose
  const tRef = useRef(t)
  tRef.current = t

  const load = useCallback(async () => {
    const t = tRef.current
    const onClose = () => onCloseRef.current()
    // The reading first, by the same rule as the Contacts tab (ContactsTab.tsx `?aiJob=`): a gone job opens nothing.
    if (aiJobId != null) {
      let res: Awaited<ReturnType<typeof getCardSuggestion>>
      try {
        res = await getCardSuggestion(aiJobId)
      } catch (e) {
        // Thrown (network, server): said and logged, and the card closes instead of staying on « Chargement ».
        surfaceError(`${t('error_prefix')} ${e instanceof Error ? e.message : String(e)}`, e, { source: 'contact-quick-modal.ai' })
        onClose()
        return
      }
      if ('error' in res) {
        toast.error(res.error === 'gone' ? t('ai_card_gone') : `${t('error_prefix')} ${res.error}`)
        onClose()
        return
      }
      if (contactId != null && res.contactId === contactId) setAi({ jobId: aiJobId, contact: res.contact, from: res.from, summary: res.summary })
      // A name looked up, chosen as this existing card: its Save links the name to it.
      else if (contactId != null && res.contactId == null && res.from === 'web') setAi({ jobId: aiJobId, contact: res.contact, from: 'web', link: true, summary: res.summary })
      // A name looked up, nothing chosen: a new card pre-filled.
      else if (contactId == null && res.contactId == null) setAi({ jobId: aiJobId, contact: res.contact, from: res.from, summary: res.summary })
      // A new card asked for a reading that belongs to an existing contact: nothing to open (as the Contacts tab).
      else if (contactId == null) {
        toast.error(t('ai_card_gone'))
        onClose()
        return
      }
    }
    const sb = createClient()
    if (contactId == null) {
      const [adminRes, rolesRes] = await Promise.all([sb.rpc('is_admin'), sb.from('tblRole').select('Nom').order('Nom')])
      if (rolesRes.error) {
        toast.error(`${t('error_prefix')} ${rolesRes.error.message}`)
        onClose()
        return
      }
      setData({
        contact: null, addresses: [], emails: [], phones: [], websites: [], socials: [],
        roles: ((rolesRes.data ?? []) as { Nom: string }[]).map((r) => r.Nom).filter(Boolean).sort((a, b) => a.localeCompare(b)),
        isAdmin: adminRes.data === true,
        oeuvres: [],
      })
      return
    }
    const [adminRes, cRes, addrRes, emailRes, phoneRes, webRes, socialRes, rolesRes, worksRes] = await Promise.all([
      sb.rpc('is_admin'),
      sb.from('Contact').select('*').eq('ContactID', contactId).maybeSingle(),
      sb.from('contact_place_lines')
        .select(ADDRESS_LINE_COLS)
        .eq('contact_id', contactId)
        .order('position'),
      sb.from('contact_emails').select('*').eq('contact_id', contactId),
      sb.from('contact_phones').select('*').eq('contact_id', contactId),
      sb.from('contact_websites').select('*').eq('contact_id', contactId),
      sb.from('contact_socials').select('*').eq('contact_id', contactId),
      sb.from('tblRole').select('Nom').order('Nom'),
      sb.from('Oeuvres')
        .select('*')
        .or(`ContactID.eq.${contactId},LocalisationID.eq.${contactId},AcheteurID.eq.${contactId}`)
        .is('deleted_at', null)
        .limit(500),
    ])
    const err = [cRes, addrRes, emailRes, phoneRes, webRes, socialRes, rolesRes, worksRes].find((r) => r.error)?.error
    if (err || !cRes.data) {
      toast.error(`${t('error_prefix')} ${err?.message ?? t('cq_not_found')}`)
      onClose()
      return
    }
    const roles = new Set(((rolesRes.data ?? []) as { Nom: string }[]).map((r) => r.Nom).filter(Boolean))
    const contact = cRes.data as unknown as ContactRow
    if (contact.Role) roles.add(contact.Role)
    setData({
      contact,
      addresses: (addrRes.data ?? []) as ContactAddress[],
      emails: (emailRes.data ?? []) as ContactEmail[],
      phones: (phoneRes.data ?? []) as ContactPhone[],
      websites: (webRes.data ?? []) as ContactWebsite[],
      socials: (socialRes.data ?? []) as ContactSocial[],
      roles: [...roles].sort((a, b) => a.localeCompare(b)),
      isAdmin: adminRes.data === true,
      oeuvres: (worksRes.data ?? []) as unknown as Oeuvre[],
    })
  }, [contactId, aiJobId])

  useEffect(() => {
    void load()
  }, [load])

  // F6 (G4): ×, Esc, a tap outside and phone Back close through the editor's own Save / Discard / Cancel; the
  // opener replacing this card goes through the same guard (`guardRef`).
  const pendingAfter = useRef<(() => void) | null>(null)
  const { attemptAction, unsavedDialog } = useUnsavedActionGuard({
    isDirty: false,
    getIsDirty: () => editorRef.current?.getDirty() ?? false,
    onProceed: () => {
      const fn = pendingAfter.current
      pendingAfter.current = null
      fn?.()
    },
    performSave: async () => (await editorRef.current?.save()) ?? true,
  })
  const attemptRef = useRef<(fn: () => void) => void>(() => {})
  attemptRef.current = (fn) => {
    pendingAfter.current = fn
    attemptAction()
  }
  const attemptClose = useCallback(() => attemptRef.current(() => onCloseRef.current()), [])
  useEffect(() => {
    if (!guardRef) return
    guardRef.current = (fn) => attemptRef.current(fn)
    return () => {
      guardRef.current = null
    }
  }, [guardRef])

  const name = data?.contact ? contactListLabel(data.contact, { institution: 'prefer', fallback: '' }) : ''
  const titleText = data ? name || (contactId != null ? `#${contactId}` : t('contactEditorNew')) : t('cq_loading')

  return (
    <OnTopCard
      kind="person"
      title={titleText}
      titleText={titleText}
      tabHref={contactId != null ? `/atelier/contacts?contact=${contactId}` : undefined}
      onCloseAttempt={attemptClose}
      testId="contact-quick-modal"
      body="fill"
    >
      {unsavedDialog}
        {data && data.contact?.is_private && !data.isAdmin ? (
          // A « Privé » card: the team sees the name and the role only (details are Pem's; the database hides them).
          <div data-testid="contact-quick-private" style={{ padding: 24, display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div className="t-mono-sm" style={{ color: 'var(--tx)', fontSize: 16 }}>
              {contactListLabel(data.contact, { institution: 'prefer', fallback: '' })}
            </div>
            {data.contact.Role ? <div className="t-mono-sm" style={{ color: 'var(--tx3)' }}>{data.contact.Role}</div> : null}
            <div className="t-mono-sm" style={{ color: 'var(--tx3)' }}>{t('contact_private_details_reserved')}</div>
            <div>
              <button type="button" className="btn" onClick={onClose} style={{ minHeight: 44 }}>
                {t('close')}
              </button>
            </div>
          </div>
        ) : data ? (
          <ContactEditorPanel
            key={`${contactId}-${epoch}`}
            ref={editorRef}
            contact={data.contact}
            initialAddresses={data.addresses}
            initialEmails={data.emails}
            initialPhones={data.phones}
            initialWebsites={data.websites}
            initialSocials={data.socials}
            roleOptions={data.roles}
            isAdminUser={data.isAdmin}
            narrow={narrow}
            personOnTop
            oeuvres={data.oeuvres}
            onCreated={(c) => {
              onSaved(c)
              toast.success(t('cq_saved'))
              onClose()
            }}
            aiSuggestion={ai}
            onAiSuggestionDone={() => setAi(null)}
            onAiDecided={onAiDecided}
            onUpdated={(c, addrs, e, p, w, s, outcome = 'saved') => {
              setData((d) => (d ? { ...d, contact: c, addresses: addrs, emails: e, phones: p, websites: w, socials: s } : d))
              setEpoch((n) => n + 1)
              onSaved(c)
              // A door tells the truth (principle 3): « Enregistré » and closing only for a real save. Changed
              // elsewhere: the card as stored now is shown (as the Contacts tab does), the refusal is already said,
              // and the pop-up stays open; nothing changed: said by the editor, the pop-up stays open.
              if (outcome !== 'saved') return
              // Saved: say so and close (it stayed open with no sign it had saved — stress test 2026-11-18).
              toast.success(t('cq_saved'))
              onClose()
            }}
            onDismissEditor={onClose}
            hideHeaderClose
            baselineEpoch={epoch}
            fill
          />
        ) : (
          <div className="t-mono-sm" style={{ padding: 24, color: 'var(--tx3)' }}>
            {t('cq_loading')}
          </div>
        )}
    </OnTopCard>
  )
}
