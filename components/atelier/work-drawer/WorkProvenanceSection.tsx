'use client'

// Work card « Provenance » (CircaAndProvenance.md §4 + §6, Pem's answers 7–11): the work's past, oldest step first.
// « + Étape » opens one line: Quand (the shared « c. » date box) · Quoi · De → À (the shared `@` picker, « + Personne »)
// · Note (THE text box: `@` a person, `#` a work, kept as real links, role « cité ») · Papier (a Vault paper of the work
// or of the people named, or « pas d'acte »).
// Own read and own save (the door `save_provenance_step`, admin only), outside the drawer's dirty baseline: when the
// step moves the work, the card is patched (owner / holder / status) and its Historique re-read.

import { useCallback, useEffect, useMemo, useState, type CSSProperties } from 'react'
import DatedInput from '@/components/shared/DatedInput'
import { LinkedTextField, useLinkPicker } from '@/components/journal/LinkedTextField'
import {
  deleteProvenanceStep,
  listProvenancePapers,
  listProvenanceSteps,
  saveProvenanceStep,
  type ProvenancePaper,
  type ProvenancePerson,
  type ProvenanceStep,
  type ProvenanceWorkPatch,
} from '@/app/atelier/works/provenance-actions'
import { PROVENANCE_KINDS, PROVENANCE_NEEDS_TO, type ProvenanceKind } from '@/lib/provenance'
import { EMPTY_DATED, formatDated, type Dated } from '@/lib/dated'
import { useI18n } from '@/lib/i18n/context'
import { surfaceError } from '@/lib/error-reporter/client'
import { openReadOr } from '@/lib/atelier/open-reads'
import { drawerOpenKey } from '@/lib/atelier/open-read-keys'

const DONE_REASONS = ['not_latest', 'order_later', 'order_running', 'order_needed', 'record_only', 'same']
const PEM = 13

/** One year from today (local), the « Retour prévu » a running loan of Pem's starts with (a reminder, clearable). */
function inOneYear(): string {
  const d = new Date()
  d.setFullYear(d.getFullYear() + 1)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}
const REFUSALS = ['forbidden', 'bad_field', 'not_found', 'stale', 'succession_from_pem', 'edition_status_studio']

type Props = {
  oeuvreId: number
  narrow: boolean
  /** Today's owner (Oeuvres.ContactID) and their label: « De » of a first step. */
  ownerId: number | null
  ownerLabel: string | null
  onWorkPatched?: (patch: ProvenanceWorkPatch) => void
}

export function WorkProvenanceSection({ oeuvreId, narrow, ownerId, ownerLabel, onWorkPatched }: Props) {
  const { t, tDynamic, lang } = useI18n()
  const locale = lang === 'fr' ? 'fr-FR' : 'en-GB'
  const [steps, setSteps] = useState<ProvenanceStep[] | null>(null)
  const [isAdmin, setIsAdmin] = useState(false)
  const [readError, setReadError] = useState<string | null>(null)
  /** null = closed; { corrects: null } = a new step; { corrects: step } = correcting that step. */
  const [form, setForm] = useState<{ corrects: ProvenanceStep | null } | null>(null)
  const [done, setDone] = useState<string | null>(null)

  /** `open`: the card just opened — take the card's read (T-188); every reload after an edit reads afresh. */
  const load = useCallback((open = false) => {
    let live = true
    const read = open ? openReadOr(drawerOpenKey.provenance(oeuvreId), () => listProvenanceSteps(oeuvreId)) : listProvenanceSteps(oeuvreId)
    void read.then((r) => {
      if (!live) return
      if ('ok' in r) {
        setSteps(r.steps)
        setIsAdmin(r.isAdmin)
        setReadError(null)
      } else {
        setSteps(null)
        setReadError(r.error)
      }
    })
    return () => {
      live = false
    }
  }, [oeuvreId])

  useEffect(() => {
    setSteps(null)
    setReadError(null)
    setForm(null)
    setDone(null)
    return load(true)
  }, [load])

  const name = (p: ProvenancePerson | null) => (p ? p.name ?? '—' : null)
  const [deleting, setDeleting] = useState<number | null>(null)

  // « Supprimer » (Pem 2026-11-30, with prudence): the step is named in the question; the door puts the work back if
  // this step had moved it, and refuses when the work changed since.
  async function remove(s: ProvenanceStep) {
    const what = [formatDated(s.on, s.precision, s.circa, locale), tDynamic(`prov_k_${s.kind}`), [name(s.from), name(s.to)].filter((x) => x != null).join(' → ')]
      .filter(Boolean).join(' · ')
    if (!window.confirm(t('prov_delete_confirm').replace('{step}', what))) return
    setDeleting(s.id)
    setDone(null)
    try {
      const r = await deleteProvenanceStep(s.id)
      if ('ok' in r) {
        setDone(r.workBack ? t('prov_deleted_back') : t('prov_deleted'))
        if (r.workBack && r.work) onWorkPatched?.(r.work)
        if (r.ordersCancelled.length) setDone(`${r.workBack ? t('prov_deleted_back') : t('prov_deleted')} ${t('prov_deleted_order_fmt').replace('{ref}', r.ordersCancelled.join(', '))}`)
        load()
      } else {
        setDone(
          r.refused === 'work_changed_since'
            ? t('prov_delete_refused_changed')
            : t('prov_refused_other_fmt').replace('{msg}', r.detail ?? r.refused),
        )
      }
    } catch (e) {
      surfaceError(t('prov_refused_other_fmt').replace('{msg}', ''), e, { source: 'WorkProvenanceSection.remove' })
      setDone(t('prov_refused_other_fmt').replace('{msg}', e instanceof Error ? e.message : String(e)))
    } finally {
      setDeleting(null)
    }
  }
  const last = steps && steps.length ? steps[steps.length - 1] : null
  const defaultFrom: ProvenancePerson | null = last?.to ?? (ownerId != null ? { id: ownerId, name: ownerLabel } : null)

  return (
    <div data-testid="work-card-provenance" style={{ display: 'flex', flexDirection: 'column', gap: 6, minWidth: 0 }}>
      {readError ? (
        <span role="alert" style={{ fontSize: 12, color: 'var(--danger, #b42318)' }}>
          {t('prov_read_error_fmt').replace('{msg}', readError)}
        </span>
      ) : null}
      {steps && steps.length === 0 && !form ? <span style={{ fontSize: 12, color: 'var(--tx3)' }}>{t('prov_none')}</span> : null}
      {(steps ?? []).map((s) => (
        <div
          key={s.id}
          data-testid="provenance-step"
          style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', gap: 6, fontSize: 12, minHeight: narrow ? 44 : 24, minWidth: 0, borderBottom: '1px solid var(--bd)', paddingBottom: 4 }}
        >
          <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--tx2)' }}>{formatDated(s.on, s.precision, s.circa, locale)}</span>
          <strong>{tDynamic(`prov_k_${s.kind}`)}</strong>
          {s.from || s.to ? (
            <span style={{ minWidth: 0, overflowWrap: 'anywhere' }}>
              {[name(s.from), name(s.to)].filter((x) => x != null).join(' → ')}
            </span>
          ) : null}
          {s.summary ? <span style={{ color: 'var(--tx2)', minWidth: 0, overflowWrap: 'anywhere' }}>· {s.summary}</span> : null}
          <span style={{ color: 'var(--tx3)' }}>· {s.document ? s.document.name || t('prov_paper') : t('prov_no_deed')}</span>
          <span style={{ color: 'var(--tx3)', fontSize: 11 }}>
            · {t('prov_noted_fmt').replace('{date}', new Date(s.notedAt).toLocaleDateString(locale, { day: '2-digit', month: '2-digit', year: 'numeric' }))}
          </span>
          {isAdmin && !form ? (
            <span style={{ display: 'inline-flex', gap: 4, marginLeft: 'auto' }}>
              <button
                type="button"
                className="btn ghost sm"
                data-testid="provenance-step-correct"
                onClick={() => { setDone(null); setForm({ corrects: s }) }}
                style={{ minHeight: narrow ? 44 : 26 }}
              >
                {t('prov_correct')}
              </button>
              <button
                type="button"
                className="btn ghost sm"
                data-testid="provenance-step-delete"
                disabled={deleting != null}
                onClick={() => void remove(s)}
                style={{ minHeight: narrow ? 44 : 26, color: 'var(--danger, #b42318)' }}
              >
                {deleting === s.id ? t('prov_deleting') : t('prov_delete')}
              </button>
            </span>
          ) : null}
        </div>
      ))}
      {done ? (
        <span role="status" data-testid="provenance-done" style={{ fontSize: 12, color: 'var(--tx2)' }}>
          {done}
        </span>
      ) : null}
      {form ? (
        <StepForm
          key={form.corrects?.id ?? 'new'}
          oeuvreId={oeuvreId}
          narrow={narrow}
          corrects={form.corrects}
          defaultFrom={defaultFrom}
          ownerIsPem={ownerId === PEM}
          onCancel={() => setForm(null)}
          onSaved={(msg, patch) => {
            setForm(null)
            setDone(msg)
            if (patch) onWorkPatched?.(patch)
            load()
          }}
        />
      ) : isAdmin ? (
        <div>
          <button
            type="button"
            className="btn ghost sm"
            data-testid="provenance-add"
            title={t('prov_add_tt')}
            onClick={() => { setDone(null); setForm({ corrects: null }) }}
            style={{ minHeight: narrow ? 44 : 30 }}
          >
            {t('prov_add')}
          </button>
        </div>
      ) : steps ? (
        <span style={{ fontSize: 11, color: 'var(--tx3)' }}>{t('prov_admin_only')}</span>
      ) : null}
    </div>
  )
}

/** One person through the shared `@` picker: the last person picked is the one. */
function usePersonField(initial: ProvenancePerson | null) {
  const [text, setText] = useState(initial ? `@${initial.name ?? `#${initial.id}`}` : '')
  const picker = useLinkPicker(text, setText)
  const { setLinks } = picker
  useEffect(() => {
    if (initial) setLinks([{ kind: 'contact', id: initial.id, label: initial.name ?? `#${initial.id}` }])
    // Only on open: the field is prefilled once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const people = picker.links.filter((l) => l.kind === 'contact')
  const picked = people.length ? Number(people[people.length - 1].id) : null
  // One person per box: a new pick replaces the one before (its chip too).
  useEffect(() => {
    if (picker.links.length > 1 || (picker.links.length === 1 && picker.links[0].kind !== 'contact')) {
      const lastPerson = [...picker.links].reverse().find((l) => l.kind === 'contact')
      setLinks(lastPerson ? [lastPerson] : [])
    }
  }, [picker.links, setLinks])
  // Text emptied by hand → no person.
  const id = text.trim() === '' ? null : picked
  return { text, setText, picker, id }
}

function StepForm({
  oeuvreId,
  narrow,
  corrects,
  defaultFrom,
  ownerIsPem,
  onCancel,
  onSaved,
}: {
  oeuvreId: number
  narrow: boolean
  corrects: ProvenanceStep | null
  defaultFrom: ProvenancePerson | null
  /** Today's owner is Pem: a sale step asks the price received, a loan / deposit its planned return. */
  ownerIsPem: boolean
  onCancel: () => void
  onSaved: (message: string, patch: ProvenanceWorkPatch | null) => void
}) {
  const { t, tDynamic } = useI18n()
  const [when, setWhen] = useState<Dated>(() => (corrects ? { on: corrects.on, precision: corrects.precision, circa: corrects.circa } : EMPTY_DATED))
  const [whenOk, setWhenOk] = useState(true)
  const [kind, setKind] = useState<ProvenanceKind>(corrects?.kind ?? 'don')
  const from = usePersonField(corrects ? corrects.from : defaultFrom)
  const to = usePersonField(corrects ? corrects.to : null)
  const [summary, setSummary] = useState(corrects?.summary ?? '')
  const notePicker = useLinkPicker(summary, setSummary)
  const { setLinks: setNoteLinks } = notePicker
  useEffect(() => {
    // A correction keeps the note's links.
    if (corrects?.cited.length) setNoteLinks(corrects.cited.map((c) => ({ kind: c.kind, id: c.id, label: c.label })))
    // Only on open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const [documentId, setDocumentId] = useState<string>(corrects?.document?.id ?? '')
  const [papers, setPapers] = useState<ProvenancePaper[]>([])
  const [saving, setSaving] = useState(false)
  const [refusal, setRefusal] = useState<string | null>(null)
  const [price, setPrice] = useState('')
  const [until, setUntil] = useState<Dated>(() => ({ on: inOneYear(), precision: 'day', circa: false }))
  const [untilOk, setUntilOk] = useState(true)

  const peopleKey = `${from.id ?? ''}|${to.id ?? ''}`
  useEffect(() => {
    let live = true
    const ids = [from.id, to.id].filter((v): v is number => v != null)
    void listProvenancePapers(oeuvreId, ids).then((r) => {
      if (live && 'ok' in r) setPapers(r.papers)
    })
    return () => {
      live = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [oeuvreId, peopleKey])

  const needsTo = PROVENANCE_NEEDS_TO.includes(kind)
  // From Pem, today his: a sale asks the price received (never the catalogue's); a loan / deposit opens its order in
  // Commandes from the step's date, with a planned return as its reminder (empty = no term). Pem 2026-11-30.
  const fromPem = !corrects && ownerIsPem && (from.id === PEM || from.id == null)
  const askPrice = fromPem && kind === 'vente'
  const askUntil = fromPem && (kind === 'pret' || kind === 'depot')
  const priceValue = price.trim() === '' ? null : Number(price.replace(',', '.').replace(/\s/g, ''))
  const priceOk = priceValue == null || (Number.isFinite(priceValue) && priceValue >= 0)
  const canSave = !saving && whenOk && !!when.on && (!needsTo || to.id != null) && (!askPrice || priceOk) && (!askUntil || untilOk)
  const paperOptions = useMemo(() => {
    const list = [...papers]
    if (corrects?.document && !list.some((p) => p.id === corrects.document?.id)) list.unshift({ id: corrects.document.id, name: corrects.document.name, date: null })
    return list
  }, [papers, corrects])

  async function save() {
    if (!canSave || !when.on) return
    setSaving(true)
    setRefusal(null)
    try {
      const r = await saveProvenanceStep({
        oeuvreId,
        kind,
        happenedOn: when.on,
        precision: when.precision ?? 'day',
        circa: when.circa,
        fromId: from.id,
        toId: to.id,
        summary,
        documentId: documentId || null,
        corrects: corrects?.id ?? null,
        // The note's links (principle 13); an idea picked with `#` is not kept on a step (as on a moment).
        citedPeople: notePicker.links.filter((l) => l.kind === 'contact').map((l) => Number(l.id)),
        citedWorks: notePicker.links.filter((l) => l.kind === 'oeuvre').map((l) => Number(l.id)),
        price: askPrice ? priceValue : null,
        until: askUntil ? until.on : null,
      })
      if ('ok' in r) {
        const msg = r.orderRef
          ? t('prov_done_order_made_fmt').replace('{ref}', r.orderRef)
          : r.state === 'changed' ? t('prov_done_changed') : tDynamic(DONE_REASONS.includes(r.reason ?? '') ? `prov_done_${r.reason}` : 'prov_done_record_only')
        onSaved(msg, r.state === 'changed' ? r.work : null)
      } else if (r.refused === 'chain_break') {
        setRefusal(t('prov_refused_chain_break').replace('{name}', r.currentName ?? '—'))
      } else if (REFUSALS.includes(r.refused)) {
        setRefusal(tDynamic(`prov_refused_${r.refused}`).replace('{detail}', r.detail ?? ''))
      } else {
        setRefusal(t('prov_refused_other_fmt').replace('{msg}', r.detail ?? r.refused))
      }
    } catch (e) {
      surfaceError(t('prov_refused_other_fmt').replace('{msg}', ''), e, { source: 'WorkProvenanceSection' })
      setRefusal(t('prov_refused_other_fmt').replace('{msg}', e instanceof Error ? e.message : String(e)))
    } finally {
      setSaving(false)
    }
  }

  const field: CSSProperties = { minHeight: 44, boxSizing: 'border-box', width: '100%', border: '1px solid var(--bd2, var(--bd))', background: 'var(--bg0)', color: 'var(--tx)', font: 'inherit', fontSize: 14, padding: '6px 10px', borderRadius: 8 }
  const lbl: CSSProperties = { fontSize: 11, color: 'var(--tx3)' }
  const col: CSSProperties = { display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }

  return (
    <div
      data-testid="provenance-form"
      role="group"
      aria-label={corrects ? t('prov_correct_title') : t('prov_add')}
      style={{ display: 'flex', flexDirection: 'column', gap: 8, border: '1px solid var(--bd)', borderRadius: 10, padding: 10, minWidth: 0 }}
    >
      {corrects ? <div style={{ fontSize: 12, fontWeight: 600 }}>{t('prov_correct_title')}</div> : null}
      <div style={col}>
        <span style={lbl}>{t('prov_when')}</span>
        <DatedInput label={t('prov_when')} value={when} onChange={setWhen} onValidity={setWhenOk} testId="provenance-when" />
      </div>
      <div style={col}>
        <span style={lbl}>{t('prov_what')}</span>
        <div role="radiogroup" aria-label={t('prov_what')} style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {PROVENANCE_KINDS.map((k) => {
            const on = k === kind
            return (
              <button
                key={k}
                type="button"
                role="radio"
                aria-checked={on}
                data-testid={`provenance-kind-${k}`}
                onClick={() => setKind(k)}
                style={{ minHeight: 44, padding: '0 12px', borderRadius: 22, cursor: 'pointer', font: 'inherit', fontSize: 13, border: '1px solid var(--bd2, var(--bd))', background: on ? 'var(--ac)' : 'var(--bg0)', color: on ? 'var(--bg0)' : 'var(--tx)' }}
              >
                {tDynamic(`prov_k_${k}`)}
              </button>
            )
          })}
        </div>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: narrow ? '1fr' : '1fr 1fr', gap: 8, minWidth: 0 }}>
        <label style={col}>
          <span style={lbl}>{t('prov_from')}</span>
          <LinkedTextField picker={from.picker} value={from.text} onValue={from.setText} placeholder={t('prov_person_ph')} data-testid="provenance-from" style={field} />
        </label>
        <label style={col}>
          <span style={lbl}>{t('prov_to')}</span>
          <LinkedTextField picker={to.picker} value={to.text} onValue={to.setText} placeholder={t('prov_person_ph')} data-testid="provenance-to" style={field} />
        </label>
      </div>
      {needsTo && to.id == null ? <span style={{ fontSize: 11, color: 'var(--tx3)' }}>{t('prov_need_to')}</span> : null}
      {askPrice ? (
        <label style={col}>
          <span style={lbl}>{t('prov_price')}</span>
          <input
            className="input"
            inputMode="decimal"
            value={price}
            onChange={(e) => setPrice(e.target.value)}
            placeholder={t('prov_price_ph')}
            aria-invalid={!priceOk}
            data-testid="provenance-price"
            style={field}
          />
        </label>
      ) : null}
      {askUntil ? (
        <div style={col}>
          <span style={lbl}>{t('prov_until')}</span>
          <DatedInput label={t('prov_until')} value={until} onChange={setUntil} onValidity={setUntilOk} precisions={['day']} testId="provenance-until" />
          <span style={{ fontSize: 11, color: 'var(--tx3)' }}>{t('prov_until_hint')}</span>
        </div>
      ) : null}
      <label style={col}>
        <span style={lbl}>{t('prov_note')}</span>
        <LinkedTextField
          multiline
          rows={2}
          picker={notePicker}
          value={summary}
          onValue={(v) => setSummary(v.slice(0, 4000))}
          placeholder={t('prov_note_ph')}
          data-testid="provenance-note"
          style={{ ...field, resize: 'vertical' }}
        />
      </label>
      <label style={col}>
        <span style={lbl}>{t('prov_paper')}</span>
        <select className="input" value={documentId} onChange={(e) => setDocumentId(e.target.value)} data-testid="provenance-paper" style={field}>
          <option value="">{t('prov_paper_none')}</option>
          {paperOptions.map((p) => (
            <option key={p.id} value={p.id}>
              {p.date ? `${p.name} (${p.date.slice(0, 10)})` : p.name}
            </option>
          ))}
        </select>
      </label>
      {refusal ? (
        <div role="alert" data-testid="provenance-refusal" style={{ color: 'var(--danger, #b42318)', fontSize: 13 }}>
          {refusal}
        </div>
      ) : null}
      <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
        <button type="button" className="btn ghost sm" onClick={onCancel} disabled={saving} style={{ minHeight: 44, padding: '0 16px' }}>
          {t('prov_cancel')}
        </button>
        <button
          type="button"
          className="btn sm"
          data-testid="provenance-save"
          onClick={() => void save()}
          disabled={!canSave}
          style={{ minHeight: 44, padding: '0 16px', fontWeight: 600, opacity: canSave ? 1 : 0.5 }}
        >
          {saving ? t('prov_saving') : t('prov_save')}
        </button>
      </div>
    </div>
  )
}
