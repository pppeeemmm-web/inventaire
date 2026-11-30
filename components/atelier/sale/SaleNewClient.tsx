'use client'

import Link from 'next/link'
import { useEffect, useId, useMemo, useRef, useState, useTransition } from 'react'
import { useI18n } from '@/lib/i18n/context'
import { contactListLabel } from '@/lib/contacts/contact-display'
import { SaleBuyerPicker } from '@/components/atelier/sale/SaleBuyerPicker'
import { statusOf } from '@/lib/data'
import { WorkThumb } from '@/components/atelier/WorkThumb'
import { ImageLoupe } from '@/components/atelier/ImageLoupe'
import { WorkCaption } from '@/components/atelier/WorkChip'
import { untitledLine } from '@/lib/work-preview-cache'
import { formatAnnee } from '@/lib/dated'
import { FieldHubBackLink } from '@/components/shared/FieldHubBackLink'
import { orderErrorText } from '@/app/atelier/(portal)/sales/_components/NewOrderForm'
import { completeMobileSale, searchSaleWorks, type CompleteMobileSaleResult } from '@/app/atelier/sale/new/actions'
import { VatLine } from '@/app/atelier/(portal)/sales/_components/VatLine'
import { TakeawayCheck } from '@/components/atelier/sale/TakeawayCheck'
import { NoAddressNote } from '@/components/atelier/sale/NoAddressNote'
import { listPartyAddresses } from '@/app/atelier/(portal)/sales/orders-actions'

export type MobileSaleWork = {
  OeuvreID: number
  Titre: string | null
  Technique: number | null
  Année: string | null
  /** The year's decade and « c. » (lib/dated.ts formatAnnee). */
  annee_precision?: string | null
  annee_circa?: boolean | null
  Prix: number | null
  PrixFinal: number | null
  Discount: number | null
  statusId: number | null
  Catalogué: boolean | null
  NeedsPhotograph: boolean | null
  txtImageNameLink: string | null
  /** VAT rate set on the work (0 / null = not decided yet). */
  tva_rate?: number | null
  /** Edition (editions.sql): the sale carries copies, a number or a count. */
  edition_kind?: string | null
  edition_size?: number | null
  edition_ea?: number | null
  edition_hc?: number | null
}

export type MobileSaleContact = {
  ContactID: number
  NomInstitution: string | null
  Nom: string | null
  Prénom: string | null
  Ville?: string | null
  Pays?: string | null
}

export type MobileSaleGroup = {
  id: string
  name: string
  created_at?: string | null
}

export type MobileSaleGroupLink = {
  group_id: string
  oeuvre_id: number
}

export type MobileSaleStatusRow = {
  id: number
  label: string
}

type Props = {
  works: MobileSaleWork[]
  contacts: MobileSaleContact[]
  groups: MobileSaleGroup[]
  groupLinks: MobileSaleGroupLink[]
  statuses: MobileSaleStatusRow[]
  techniques: { TechniqueID: number; Technique: string | null }[]
}

const STEPS = ['sale_mobile_step_work', 'sale_mobile_step_buyer', 'sale_mobile_step_payment', 'sale_mobile_step_review'] as const
const PAYMENT_METHODS = [
  ['Card terminal', 'sale_mobile_method_card'],
  ['Espèces', 'sale_mobile_method_cash'],
  ['Virement bancaire', 'sale_mobile_method_bank'],
  ['Chèque', 'sale_mobile_method_cheque'],
  ['PayPal', 'sale_mobile_method_paypal'],
] as const

function contactLabel(contact: MobileSaleContact): string {
  return contactListLabel(contact)
}

function numberInputValue(n: number): string {
  return Number.isFinite(n) && n > 0 ? String(Math.round(n * 100) / 100) : ''
}

export function SaleNewClient({ works, contacts, groups, groupLinks, statuses, techniques }: Props) {
  const { t, lang } = useI18n()
  const [step, setStep] = useState(0)
  const [search, setSearch] = useState('')
  const [selectedIds, setSelectedIds] = useState<number[]>([])
  /** Edition works: the copy sold — a number (« 7 ») or, numbers not known, a count. */
  const [copyOf, setCopyOf] = useState<Record<number, { n: string; count: string }>>({})
  const [buyerId, setBuyerId] = useState('')
  /** Contacts created here through « + Nouveau contact ». */
  const [newContacts, setNewContacts] = useState<MobileSaleContact[]>([])
  const fid = useId()
  const [cataloguePrice, setCataloguePrice] = useState('')
  const [discountPct, setDiscountPct] = useState('')
  const [finalPrice, setFinalPrice] = useState('')
  const [paymentAmount, setPaymentAmount] = useState('')
  const [paymentMethod, setPaymentMethod] = useState<string>(PAYMENT_METHODS[0][0])
  const [notes, setNotes] = useState('')
  /** « Emportée aujourd'hui »: null = follows the payment (on when paid in full on the spot). */
  const [takeawayPick, setTakeawayPick] = useState<boolean | null>(null)
  /** The buyer's address count, once read: the sale takes their address only when there is exactly one
   *  (createWorkOrder); none or several → the quiet « Pas d'adresse » (never blocking; it can be picked later). */
  const [buyerAddresses, setBuyerAddresses] = useState<{ id: string; n: number } | null>(null)
  useEffect(() => {
    if (!buyerId) return
    let live = true
    void listPartyAddresses(Number(buyerId)).then((list) => {
      if (live) setBuyerAddresses({ id: buyerId, n: list.length })
    })
    return () => {
      live = false
    }
  }, [buyerId])
  const noAddress = !!buyerId && buyerAddresses?.id === buyerId && buyerAddresses.n !== 1
  const [result, setResult] = useState<CompleteMobileSaleResult | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, startTransition] = useTransition()

  const locale = lang === 'fr' ? 'fr-FR' : 'en-GB'
  const statusLabelMap = useMemo(
    () => Object.fromEntries(statuses.map((s) => [s.id, s.label])) as Record<number, string>,
    [statuses],
  )
  const techniqueMap = useMemo(
    () => Object.fromEntries(techniques.map((tech) => [tech.TechniqueID, tech.Technique ?? ''])) as Record<number, string>,
    [techniques],
  )
  // Works found on the server (older than the 300 the page loads), kept once picked.
  const [extraWorks, setExtraWorks] = useState<MobileSaleWork[]>([])
  const allWorks = useMemo(() => {
    const known = new Set(works.map((w) => w.OeuvreID))
    return [...works, ...extraWorks.filter((w) => !known.has(w.OeuvreID))]
  }, [works, extraWorks])
  const workMap = useMemo(() => new Map(allWorks.map((work) => [work.OeuvreID, work])), [allWorks])
  const selectedWorks = useMemo(
    () => selectedIds.flatMap((id) => {
      const work = workMap.get(id)
      return work ? [work] : []
    }),
    [selectedIds, workMap],
  )
  const saleableWorks = useMemo(
    () =>
      allWorks.filter((work) => {
        const key = statusOf(work, statusLabelMap)
        return key !== 'sold' && key !== 'gift' && key !== 'artist_archive' && key !== 'destroyed' && key !== 'lost'
      }),
    [allWorks, statusLabelMap],
  )
  // Nothing in the loaded list for this search: ask the server (debounced).
  useEffect(() => {
    const q = search.trim()
    if (!q) return
    const local = works.some((w) => String(w.OeuvreID).includes(q.replace(/^#/, '')) || (w.Titre ?? '').toLowerCase().includes(q.toLowerCase()))
    if (local) return
    const id = setTimeout(() => {
      void searchSaleWorks(q).then((found) => setExtraWorks((cur) => [...cur.filter((w) => !found.some((f) => f.OeuvreID === w.OeuvreID)), ...found]))
    }, 300)
    return () => clearTimeout(id)
  }, [search, works])
  const filteredWorks = useMemo(() => {
    const q = search.trim().toLowerCase()
    const pool = saleableWorks.filter((work) => !selectedIds.includes(work.OeuvreID))
    if (!q) return pool.slice(0, 14)
    return pool
      .filter((work) => String(work.OeuvreID).includes(q) || (work.Titre ?? '').toLowerCase().includes(q))
      .slice(0, 14)
  }, [saleableWorks, search, selectedIds])
  const groupMap = useMemo(() => {
    const map: Record<string, number[]> = {}
    for (const link of groupLinks) {
      if (!map[link.group_id]) map[link.group_id] = []
      map[link.group_id].push(link.oeuvre_id)
    }
    return map
  }, [groupLinks])
  const allContacts = useMemo(() => [...newContacts, ...contacts], [newContacts, contacts])
  const selectedBuyer = useMemo(
    () => allContacts.find((contact) => String(contact.ContactID) === buyerId) ?? null,
    [buyerId, allContacts],
  )
  const selectedTotal = useMemo(
    () => selectedWorks.reduce((sum, work) => sum + Number(work.PrixFinal ?? work.Prix ?? 0) * copiesOf(work), 0),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- copiesOf reads copyOf
    [selectedWorks, copyOf],
  )
  // A copy count changed on an edition: the prices follow (as when a work is added).
  const copyKey = JSON.stringify(copyOf)
  const lastCopyKey = useRef(copyKey)
  useEffect(() => {
    if (lastCopyKey.current === copyKey) return
    lastCopyKey.current = copyKey
    setCataloguePrice(numberInputValue(selectedTotal))
    setFinalPrice(recalcFinal(numberInputValue(selectedTotal), discountPct))
  // eslint-disable-next-line react-hooks/exhaustive-deps -- only when a copy count changes
  }, [copyKey])
  const finalNumber = Number(finalPrice || 0)
  const paidNumber = Number(paymentAmount || 0)
  const remaining = Math.max(0, finalNumber - paidNumber)
  const paidInFull = finalNumber > 0 && paidNumber >= finalNumber - 0.005
  const takeaway = paidInFull && (takeawayPick ?? true)

  function formatEur(n: number): string {
    return n > 0 ? `€ ${n.toLocaleString(locale)}` : '—'
  }

  function copiesOf(work: MobileSaleWork): number {
    if (!work.edition_kind) return 1
    const c = copyOf[work.OeuvreID]
    if (!c || c.n.trim()) return 1
    return Math.max(1, Math.trunc(Number(c.count) || 1))
  }

  function addWork(work: MobileSaleWork) {
    const nextIds = [...selectedIds, work.OeuvreID]
    setSelectedIds(nextIds)
    const nextWorks = nextIds.flatMap((id) => {
      const found = workMap.get(id)
      return found ? [found] : []
    })
    const total = nextWorks.reduce((sum, item) => sum + Number(item.PrixFinal ?? item.Prix ?? 0), 0)
    setCataloguePrice(numberInputValue(total))
    setFinalPrice(numberInputValue(total))
    if (!discountPct) {
      const firstDiscount = nextWorks.find((item) => item.Discount != null)?.Discount
      if (firstDiscount != null) setDiscountPct(String(firstDiscount))
    }
  }

  function removeWork(id: number) {
    const nextIds = selectedIds.filter((selectedId) => selectedId !== id)
    setSelectedIds(nextIds)
    const total = nextIds.reduce((sum, selectedId) => {
      const work = workMap.get(selectedId)
      return sum + Number(work?.PrixFinal ?? work?.Prix ?? 0)
    }, 0)
    setCataloguePrice(numberInputValue(total))
    setFinalPrice(numberInputValue(total))
  }

  function addGroup(groupId: string) {
    const ids = (groupMap[groupId] ?? []).filter((id) => workMap.has(id) && !selectedIds.includes(id))
    if (ids.length === 0) return
    const nextIds = [...selectedIds, ...ids]
    setSelectedIds(nextIds)
    const total = nextIds.reduce((sum, id) => {
      const work = workMap.get(id)
      return sum + Number(work?.PrixFinal ?? work?.Prix ?? 0)
    }, 0)
    setCataloguePrice(numberInputValue(total))
    setFinalPrice(numberInputValue(total))
  }

  function recalcFinal(price: string, discount: string) {
    const p = Number(price)
    const d = Number(discount)
    if (!Number.isFinite(p) || p <= 0) return ''
    if (!Number.isFinite(d) || d <= 0) return numberInputValue(p)
    return numberInputValue(p * (1 - d / 100))
  }

  function canContinue(): boolean {
    if (step === 0) return selectedIds.length > 0
    if (step === 1) return buyerId !== ''
    if (step === 2) return finalNumber > 0 && paidNumber >= 0
    return true
  }

  function nextStep() {
    setError(null)
    if (!canContinue()) {
      setError(t('sale_mobile_validation_step'))
      return
    }
    setStep((current) => Math.min(current + 1, STEPS.length - 1))
  }

  function submit() {
    setError(null)
    const fd = new FormData()
    selectedIds.forEach((id) => fd.append('oeuvre_ids', String(id)))
    const copyLines = selectedWorks.filter((w) => w.edition_kind).map((w) => {
      const c = copyOf[w.OeuvreID] ?? { n: '', count: '1' }
      return { oeuvre_id: w.OeuvreID, copy_set: 'num', copy_n: c.n.trim() ? Number(c.n) : null, copies: c.n.trim() ? 1 : copiesOf(w) }
    })
    if (copyLines.length) fd.set('copy_lines', JSON.stringify(copyLines))
    fd.set('buyer_id', buyerId)
    fd.set('prix_catalogue', cataloguePrice)
    fd.set('discount_pct', discountPct)
    fd.set('prix_final', finalPrice)
    fd.set('payment_amount', paymentAmount)
    fd.set('payment_method', paymentMethod)
    fd.set('deposit_pct', finalNumber > 0 && paidNumber > 0 && paidNumber < finalNumber ? String(Math.round((paidNumber / finalNumber) * 100)) : '')
    fd.set('notes', notes)
    if (takeaway) fd.set('takeaway', '1')

    startTransition(() => {
      void completeMobileSale(fd).then((response) => {
        setResult(response)
        if ('error' in response) setError(orderErrorText(response.error, t))
      })
    })
  }

  if (result && 'ok' in result) {
    return (
      <main data-testid="mobile-sale-root" style={rootStyle}>
        <div className="panel pad" style={cardStyle}>
          <div className="t-label" style={{ color: 'var(--sage)' }}>{t('sale_mobile_done_kicker')}</div>
          <h1 className="serif" style={titleStyle}>{t('sale_mobile_done_title')}</h1>
          <p style={mutedStyle}>
            {t(result.status === 'delivered' ? 'ord_mobile_done_delivered' : result.status === 'paid' ? 'sale_mobile_done_completed' : result.status === 'draft' ? 'sale_mobile_done_draft' : 'sale_mobile_done_pending')}
          </p>
          <div style={summaryGridStyle}>
            <span>{t('sale_mobile_summary_order')}</span>
            <strong>{result.order.ref ?? result.order.id}</strong>
            <span>{t('sale_mobile_summary_paid')}</span>
            <strong>{formatEur(result.totalPaid)}</strong>
          </div>
          <div style={{ display: 'grid', gap: 10, marginTop: 18 }}>
            <Link className="btn primary" href="/hub" style={actionButtonStyle}>
              {t('sale_mobile_done_hub')}
            </Link>
            <Link className="btn ghost" href={`/atelier/sales?order=${result.order.id}`} style={actionButtonStyle}>
              {t('sale_mobile_done_sales')}
            </Link>
          </div>
        </div>
      </main>
    )
  }

  return (
    <main data-testid="mobile-sale-root" style={rootStyle}>
      <div style={{ width: '100%', maxWidth: 480 }}>
        <FieldHubBackLink style={{ marginTop: 0, marginBottom: 14 }} />
        <div className="panel pad" style={cardStyle}>
          <div className="t-label">{t('sale_mobile_kicker')}</div>
          <h1 className="serif" style={titleStyle}>{t('sale_mobile_title')}</h1>
          <p style={mutedStyle}>{t('sale_mobile_intro')}</p>

          <div style={stepsStyle} aria-label={t('sale_mobile_steps_aria')}>
            {STEPS.map((key, index) => (
              <button
                key={key}
                type="button"
                onClick={() => setStep(index)}
                style={{
                  ...stepButtonStyle,
                  borderColor: index === step ? 'var(--ac)' : 'var(--bd)',
                  color: index === step ? 'var(--ac)' : 'var(--tx3)',
                }}
              >
                {index + 1}
              </button>
            ))}
          </div>

          <section style={{ display: step === 0 ? 'block' : 'none' }}>
            <StepTitle label={t('sale_mobile_step_work')} />
            {groups.length > 0 ? (
              <select defaultValue="" onChange={(event) => addGroup(event.target.value)} style={inputStyle} data-testid="mobile-sale-group-select">
                <option value="">{t('sale_mobile_group_placeholder')}</option>
                {groups.map((group) => (
                  <option key={group.id} value={group.id}>{group.name}</option>
                ))}
              </select>
            ) : null}
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder={t('sale_mobile_work_search')}
              style={{ ...inputStyle, marginTop: 10 }}
              data-testid="mobile-sale-work-search"
            />
            <div style={{ display: 'grid', gap: 8, marginTop: 12 }}>
              {selectedWorks.map((work) => (
                <div key={work.OeuvreID}>
                  <SelectedWorkRow work={work} onRemove={() => removeWork(work.OeuvreID)} />
                  {work.edition_kind && (
                    <div data-testid="mobile-sale-edition-copy" style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', margin: '6px 0 0 12px' }}>
                      <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, color: 'var(--tx3)' }}>
                        {t('ord_ed_number')}
                        <input className="input" type="number" inputMode="numeric" min={1} value={copyOf[work.OeuvreID]?.n ?? ''}
                          onChange={(e) => setCopyOf((m) => ({ ...m, [work.OeuvreID]: { n: e.target.value, count: m[work.OeuvreID]?.count ?? '1' } }))}
                          style={{ minHeight: 44, width: 84, fontSize: 16, boxSizing: 'border-box' }} />
                      </label>
                      {!(copyOf[work.OeuvreID]?.n ?? '').trim() && (
                        <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, color: 'var(--tx3)' }}>
                          {t('ord_ed_count')}
                          <input className="input" type="number" inputMode="numeric" min={1} value={copyOf[work.OeuvreID]?.count ?? '1'}
                            onChange={(e) => setCopyOf((m) => ({ ...m, [work.OeuvreID]: { n: '', count: e.target.value } }))}
                            style={{ minHeight: 44, width: 84, fontSize: 16, boxSizing: 'border-box' }} />
                        </label>
                      )}
                      <span style={{ fontSize: 12, color: 'var(--tx3)', flexBasis: '100%' }}>{t('ord_ed_number_hint')}</span>
                    </div>
                  )}
                </div>
              ))}
            </div>
            <div style={{ display: 'grid', gap: 8, marginTop: 12 }}>
              {filteredWorks.map((work) => (
                <button key={work.OeuvreID} type="button" className="btn ghost" onClick={() => addWork(work)} style={workButtonStyle}>
                  <WorkMini work={work} technique={work.Technique != null ? techniqueMap[work.Technique] : null} />
                  <span style={{ marginLeft: 'auto', opacity: 0.55 }}>{formatEur(Number(work.PrixFinal ?? work.Prix ?? 0))}</span>
                </button>
              ))}
            </div>
          </section>

          <section style={{ display: step === 1 ? 'block' : 'none' }}>
            <StepTitle label={t('sale_mobile_step_buyer')} />
            <SaleBuyerPicker
              contacts={allContacts}
              buyer={selectedBuyer}
              onPick={(contact) => {
                if (contact && !allContacts.some((c) => c.ContactID === contact.ContactID)) setNewContacts((list) => [contact, ...list])
                setBuyerId(contact ? String(contact.ContactID) : '')
              }}
            />
          </section>

          <section style={{ display: step === 2 ? 'block' : 'none' }}>
            <StepTitle label={t('sale_mobile_step_payment')} />
            <div style={fieldGridStyle}>
              <label htmlFor={`${fid}-catalogue`} style={labelStyle}>{t('sale_mobile_catalogue_price')}</label>
              <input
                id={`${fid}-catalogue`}
                value={cataloguePrice}
                onChange={(event) => {
                  setCataloguePrice(event.target.value)
                  setFinalPrice(recalcFinal(event.target.value, discountPct))
                }}
                inputMode="decimal"
                style={inputStyle}
              />
              <label htmlFor={`${fid}-discount`} style={labelStyle}>{t('sale_mobile_discount')}</label>
              <input
                id={`${fid}-discount`}
                value={discountPct}
                onChange={(event) => {
                  setDiscountPct(event.target.value)
                  setFinalPrice(recalcFinal(cataloguePrice, event.target.value))
                }}
                inputMode="decimal"
                style={inputStyle}
              />
              <label htmlFor={`${fid}-final`} style={labelStyle}>{t('sale_mobile_final_price')}</label>
              <input id={`${fid}-final`} value={finalPrice} onChange={(event) => setFinalPrice(event.target.value)} inputMode="decimal" style={inputStyle} data-testid="mobile-sale-final-price" />
              <VatLine price={finalNumber || null} rates={selectedWorks.map((w) => w.tva_rate)} />
              <label htmlFor={`${fid}-paid`} style={labelStyle}>{t('sale_mobile_payment_amount')}</label>
              <input id={`${fid}-paid`} value={paymentAmount} onChange={(event) => setPaymentAmount(event.target.value)} inputMode="decimal" style={inputStyle} data-testid="mobile-sale-payment-amount" />
              {paidInFull ? (
                <TakeawayCheck checked={takeaway} onChange={setTakeawayPick} testId="mobile-sale-takeaway" style={{ marginTop: 4 }} />
              ) : null}
              {noAddress ? <NoAddressNote testId="mobile-sale-no-address" style={{ marginTop: 4 }} /> : null}
              <label htmlFor={`${fid}-method`} style={labelStyle}>{t('sale_mobile_payment_method')}</label>
              <select id={`${fid}-method`} value={paymentMethod} onChange={(event) => setPaymentMethod(event.target.value)} style={inputStyle}>
                {PAYMENT_METHODS.map(([value, key]) => (
                  <option key={value} value={value}>{t(key)}</option>
                ))}
              </select>
              <label htmlFor={`${fid}-notes`} style={labelStyle}>{t('sale_mobile_notes')}</label>
              <textarea id={`${fid}-notes`} value={notes} onChange={(event) => setNotes(event.target.value)} rows={3} style={{ ...inputStyle, resize: 'vertical' }} />
            </div>
          </section>

          <section style={{ display: step === 3 ? 'block' : 'none' }}>
            <StepTitle label={t('sale_mobile_step_review')} />
            <div style={summaryGridStyle}>
              <span>{t('sale_mobile_summary_works')}</span>
              <strong>{String(selectedWorks.length)}</strong>
              <span>{t('sale_mobile_summary_buyer')}</span>
              <strong>{selectedBuyer ? contactLabel(selectedBuyer) : '—'}</strong>
              <span>{t('sale_mobile_final_price')}</span>
              <strong>{formatEur(finalNumber)}</strong>
              <span>{t('sale_mobile_summary_paid')}</span>
              <strong>{formatEur(paidNumber)}</strong>
              <span>{t('sale_mobile_summary_remaining')}</span>
              <strong>{formatEur(remaining)}</strong>
              {paidInFull ? <><span>{t('ord_takeaway')}</span><strong>{t(takeaway ? 'yes' : 'no')}</strong></> : null}
            </div>
          </section>

          {error ? <div style={errorStyle}>{error}</div> : null}

          <div style={{ display: 'grid', gridTemplateColumns: step === 0 ? '1fr' : '1fr 1fr', gap: 10, marginTop: 18 }}>
            {step > 0 ? (
              <button type="button" className="btn ghost" onClick={() => setStep((current) => Math.max(0, current - 1))} style={actionButtonStyle}>
                {t('back')}
              </button>
            ) : null}
            {step < STEPS.length - 1 ? (
              <button type="button" className="btn primary" onClick={nextStep} style={actionButtonStyle} data-testid="mobile-sale-next">
                {t('sale_mobile_next')}
              </button>
            ) : (
              <button type="button" className="btn primary" disabled={busy} onClick={submit} style={actionButtonStyle} data-testid="mobile-sale-complete">
                {busy ? t('sale_mobile_completing') : t('sale_mobile_complete')}
              </button>
            )}
          </div>
        </div>
      </div>
    </main>
  )
}

function StepTitle({ label }: { label: string }) {
  return <h2 style={{ fontSize: 16, margin: '18px 0 12px' }}>{label}</h2>
}

function WorkMini({ work, technique }: { work: MobileSaleWork; technique: string | null | undefined }) {
  const { t, lang } = useI18n()
  const year = formatAnnee(work.Année, work.annee_precision, work.annee_circa, lang === 'fr' ? 'fr-FR' : 'en-GB') || null
  return (
    <span style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
      <span style={{ width: 44, height: 44, position: 'relative', flexShrink: 0, overflow: 'hidden', background: 'var(--bg0)' }}>
        {work.txtImageNameLink ? (
          // R4: hover / hold the thumbnail → the picture large with its caption.
          <ImageLoupe file={work.txtImageNameLink} alt={work.Titre ?? `#${work.OeuvreID}`} caption={<WorkCaption id={work.OeuvreID} />} style={{ width: '100%', height: '100%' }}>
            <WorkThumb file={work.txtImageNameLink} size={88} alt="" />
          </ImageLoupe>
        ) : null}
      </span>
      <span style={{ display: 'grid', gap: 3, minWidth: 0 }}>
        <strong style={{ fontSize: 13, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          #{work.OeuvreID} · {work.Titre || <span style={{ fontWeight: 400, color: 'var(--tx3)' }}>{untitledLine({ year, technique: technique ?? null }, t('wr_untitled'))}</span>}
        </strong>
        <span style={{ fontSize: 11, color: 'var(--tx3)' }}>{technique || year || '—'}</span>
      </span>
    </span>
  )
}

function SelectedWorkRow({ work, onRemove }: { work: MobileSaleWork; onRemove: () => void }) {
  const { t } = useI18n()
  return (
    <div style={{ ...workButtonStyle, borderStyle: 'solid' }}>
      <WorkMini work={work} technique={null} />
      <button type="button" onClick={onRemove} aria-label={t('sale_mobile_remove_work')} className="btn ghost sm" style={{ minHeight: 44, marginLeft: 'auto' }}>
        ×
      </button>
    </div>
  )
}

const rootStyle: React.CSSProperties = {
  minHeight: '100dvh',
  padding: 'max(18px, env(safe-area-inset-top, 0px)) max(14px, env(safe-area-inset-right, 0px)) max(18px, env(safe-area-inset-bottom, 0px)) max(14px, env(safe-area-inset-left, 0px))',
  display: 'flex',
  justifyContent: 'center',
  boxSizing: 'border-box',
}

const cardStyle: React.CSSProperties = {
  width: '100%',
  boxSizing: 'border-box',
}

const titleStyle: React.CSSProperties = {
  margin: '8px 0 8px',
  fontSize: 26,
}

const mutedStyle: React.CSSProperties = {
  margin: 0,
  color: 'var(--tx2)',
  fontSize: 13,
  lineHeight: 1.5,
}

const stepsStyle: React.CSSProperties = {
  display: 'flex',
  gap: 8,
  marginTop: 18,
}

const stepButtonStyle: React.CSSProperties = {
  minHeight: 44,
  minWidth: 44,
  border: '1px solid var(--bd)',
  background: 'var(--bg0)',
  color: 'var(--tx3)',
}

const inputStyle: React.CSSProperties = {
  width: '100%',
  minHeight: 46,
  padding: '10px 12px',
  background: 'var(--bg0)',
  color: 'var(--tx)',
  border: '1px solid var(--bd)',
  boxSizing: 'border-box',
  font: 'inherit',
}

const workButtonStyle: React.CSSProperties = {
  minHeight: 60,
  width: '100%',
  display: 'flex',
  alignItems: 'center',
  gap: 10,
  padding: 10,
  textAlign: 'left',
  boxSizing: 'border-box',
  border: '1px solid var(--bd)',
}

const fieldGridStyle: React.CSSProperties = {
  display: 'grid',
  gap: 8,
}

const labelStyle: React.CSSProperties = {
  fontSize: 11,
  color: 'var(--tx3)',
  textTransform: 'uppercase',
  letterSpacing: 1,
  marginTop: 6,
}

const actionButtonStyle: React.CSSProperties = {
  minHeight: 48,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
}

const summaryGridStyle: React.CSSProperties = {
  display: 'grid',
  gridTemplateColumns: '1fr auto',
  gap: '10px 14px',
  marginTop: 12,
  fontSize: 13,
}

const errorStyle: React.CSSProperties = {
  marginTop: 14,
  padding: 12,
  border: '1px solid var(--rust)',
  color: 'var(--rust)',
  fontSize: 13,
}
