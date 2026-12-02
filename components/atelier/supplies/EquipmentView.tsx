'use client'

import DatedInput from '@/components/shared/DatedInput'
import { useOnTopLinks } from '@/components/atelier/on-top/OpenOnTopProvider'
import { asPrecision, formatDated, EMPTY_DATED, type Dated } from '@/lib/dated'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ImageLoupe } from '@/components/atelier/ImageLoupe'
import { useI18n } from '@/lib/i18n/context'
import type { DictKey } from '@/lib/i18n/dictionary'
import { toast } from '@/lib/ui/toast'
import { getLiveDictationAvailability, startLiveDictation, type LiveDictationSession } from '@/lib/voice/web-speech'
import { speechTagOf, useDictationLang } from '@/lib/voice/dictation-lang'
import DictationLangToggle from '@/components/shared/DictationLangToggle'
import { PhoneListRow } from '@/components/shared/phone/PhoneListRow'
import { PhoneChip } from '@/components/shared/phone/PhoneListToolbar'
import { PhoneSheet } from '@/components/shared/phone/PhoneSheet'
import {
  addStudioPlace, closePcProposal, listEquipment, listPcProposals, saveStockItem, sendWalkToPc, setStockItemPhoto,
  type EquipmentCondition, type EquipmentItem, type PcProposal, type StudioKind, type StudioPlace,
} from '@/app/atelier/(portal)/stock/equipment-actions'
import {
  buildPlaceLabels, exportPlaceList, listPlaceWorks, listPlaceWorksOut, setPlaceCode, type ExportKind, type PlaceWork, type PlaceWorkOut,
} from '@/app/atelier/(portal)/stock/place-actions'
import { imageUrl, thumbUrl } from '@/lib/data'
import { downscaleImageFileForMobileIfNeeded } from '@/lib/mobile/image-upload-client'
import { splitSpokenList } from '@/lib/equipment-lines'
import { useSearchParams } from 'next/navigation'
import { setPlaceActive } from '@/app/atelier/(portal)/stock/studio-actions'
import { refreshPeriodSource } from '@/lib/atelier/use-period-source'
import { dayLabel, isActiveOn, isUpcoming, localToday } from '@/lib/places/active-studio'

/** The « Sans lieu » node: Équipement lines not placed yet. */
const UNPLACED = -1
const CONDITIONS: EquipmentCondition[] = ['bon', 'a_reparer', 'hors_service', 'prete']
const CHILD_KINDS: Exclude<StudioKind, 'studio'>[] = ['zone', 'furniture', 'container']
const field = { width: '100%', minHeight: 44, fontSize: 16, padding: '8px 10px', border: '1px solid var(--bd)', borderRadius: 8, background: 'var(--bg0)', color: 'var(--tx)' } as const
const codeField = { ...field, fontFamily: 'ui-monospace, Menlo, monospace', fontWeight: 700, textTransform: 'uppercase' } as const
const CODE_RE = /^[A-Z][A-Z0-9]*(-[A-Z0-9]+)*$/
const WORKS_PAGE = 24
/** One sheet for all place labels (QrLabels.md §8): Avery J8160 / L7160, 3 × 7. */
const LABELS_PER_SHEET = 21

type Draft = { id: number | null; readUpdatedAt: string | null; name: string; condition: EquipmentCondition | null; acquired: Dated; acquiredOk: boolean; placeId: number | null; notes: string }
type Proposed = { name: string; quantity: number; keep: boolean }
type Show = 'all' | 'equipment' | 'material' | 'works'
const ERR_CODES = new Set(['auth', 'forbidden', 'bad_field', 'not_found', 'db', 'empty', 'already', 'unchanged', 'too_large', 'invalid_format', 'upload', 'stale', 'code_taken', 'bad_code'])

const normCode = (s: string) => s.trim().toUpperCase().replace(/\s+/g, '-')

/** The code proposed under a parent: its code + the next free number (« MRS-1 » → « MRS-1-3 »); '' when it has none. */
function suggestCode(places: StudioPlace[], parentId: number): string {
  const parent = places.find((p) => p.id === parentId)
  if (!parent?.code) return ''
  const prefix = `${parent.code}-`
  let max = 0
  for (const c of places) {
    if (c.parent_id !== parentId || !c.code?.startsWith(prefix)) continue
    const n = Number(c.code.slice(prefix.length))
    if (Number.isInteger(n) && n > max) max = n
  }
  let next = max + 1
  while (places.some((p) => p.code === `${prefix}${next}`)) next++
  return `${prefix}${next}`
}

/** A studio with no code yet proposes the first three letters of its name (Pem picks MRS / TOO / WAT once). */
function studioCodeProposal(name: string): string {
  return name.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 3)
}

function download(content: string, mime: string, filename: string, base64: boolean) {
  const blob = base64
    ? new Blob([Uint8Array.from(atob(content), (c) => c.charCodeAt(0))], { type: mime })
    : new Blob([content], { type: mime })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

/**
 * Équipement (Equipment.md steps 3–4): the studio tree, what sits where, one item's card, and the voice walk —
 * stand at a shelf, say what is there, tick the proposed lines. Phone and desk use the same view (a list reads well
 * on both). Writes: `saveStockItem` (the Stock door) and `addStudioPlace`. The voice walk splits on the device, or
 * « Envoyer au PC » queues it for the studio PC's Ollama (`sendWalkToPc`); its lines come back as « Proposé par le PC ».
 */
export function EquipmentView() {
  const { t, lang } = useI18n()
  const onTopLinks = useOnTopLinks()
  const [dictLang] = useDictationLang(lang)
  const params = useSearchParams()
  const [places, setPlaces] = useState<StudioPlace[]>([])
  const [items, setItems] = useState<EquipmentItem[]>([])
  const [loading, setLoading] = useState(true)
  const [isAdmin, setIsAdmin] = useState(false)
  // Active studios (ActiveStudios.md): former studios folded under « Anciens ateliers (n) »; Pem sets the dates.
  const [showFormer, setShowFormer] = useState(false)
  const [datesEdit, setDatesEdit] = useState<{ id: number; from: string; until: string } | null>(null)
  // A place QR (`/atelier/p/<id>`) opens the view at that place; an archived one lands on its parent with a line.
  const [here, setHere] = useState<number | null>(() => {
    const n = Number(params.get('place'))
    return Number.isInteger(n) && n > 0 ? n : null
  })
  const [goneNote, setGoneNote] = useState<string | null>(() => {
    const gone = params.get('gone')
    if (gone) return t('eq_place_gone').replace('{name}', gone)
    const missing = params.get('place_missing')
    return missing ? t('eq_place_missing').replace('{ref}', missing) : null
  })
  // Another QR opened while this view is already on screen: follow it (the state above reads the address once).
  const qrKey = `${params.get('place') ?? ''}|${params.get('gone') ?? ''}|${params.get('place_missing') ?? ''}`
  const seenQr = useRef(qrKey)
  useEffect(() => {
    if (seenQr.current === qrKey) return
    seenQr.current = qrKey
    const [place, gone, missing] = qrKey.split('|')
    const n = Number(place)
    if (Number.isInteger(n) && n > 0) setHere(n)
    setGoneNote(gone ? t('eq_place_gone').replace('{name}', gone) : missing ? t('eq_place_missing').replace('{ref}', missing) : null)
  }, [qrKey, t])
  const [show, setShow] = useState<Show>('all')
  const [deep, setDeep] = useState(false)
  const [works, setWorks] = useState<{ placeId: number; deep: boolean; rows: PlaceWork[]; total: number } | null>(null)
  // « Sorties »: works taken out of this place with the Scanner (home_place_id), and where they are now.
  const [worksOut, setWorksOut] = useState<{ placeId: number; deep: boolean; rows: PlaceWorkOut[]; total: number } | null>(null)
  const [worksBusy, setWorksBusy] = useState(false)
  const [codeEdit, setCodeEdit] = useState<{ id: number; value: string } | null>(null)
  const [labels, setLabels] = useState<{ withContents: boolean; start: number } | null>(null)
  const [exporting, setExporting] = useState<ExportKind | null>(null)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [newPlace, setNewPlace] = useState<{ name: string; kind: Exclude<StudioKind, 'studio'>; code: string } | null>(null)
  const [walk, setWalk] = useState<{ text: string; listening: boolean; proposed: Proposed[] | null } | null>(null)
  const [busy, setBusy] = useState(false)
  const [photoBusy, setPhotoBusy] = useState(false)
  const photoInput = useRef<HTMLInputElement | null>(null)
  const [pc, setPc] = useState<PcProposal[]>([])
  const [pcOpen, setPcOpen] = useState(false)
  /** Per proposal: its lines as ticked / renamed in the sheet (from the PC's answer until touched). */
  const [pcPick, setPcPick] = useState<Record<number, Proposed[]>>({})
  const session = useRef<LiveDictationSession | null>(null)
  /** False once the walk sheet closes or the view unmounts: a dictation that starts after that is stopped at once. */
  const walkOpen = useRef(false)
  const errText = useCallback((code: string, detail?: string) => (ERR_CODES.has(code) ? t(`eq_err_${code}` as DictKey) : code) + (detail ? ` (${detail})` : ''), [t])

  const load = useCallback(async () => {
    const r = await listEquipment()
    if ('error' in r) toast.error(t('eq_load_error').replace('{e}', errText(r.error)))
    else { setPlaces(r.places); setItems(r.items); setIsAdmin(r.isAdmin) }
    const q = await listPcProposals()
    if (!('error' in q)) setPc(q.rows)
    setLoading(false)
  }, [t, errText])
  useEffect(() => { void load() }, [load])
  useEffect(() => () => { walkOpen.current = false; session.current?.stop() }, [])

  const byId = useMemo(() => new Map(places.map((p) => [p.id, p])), [places])
  const roots = useMemo(() => places.filter((p) => p.parent_id == null || !byId.has(p.parent_id)), [places, byId])
  const today = localToday()
  // At the root: studios in use (or booked ahead) first; the others folded below (read from the dates, never typed).
  const formerRoots = here == null ? roots.filter((p) => !isActiveOn(p, today) && !isUpcoming(p, today)) : []
  const children = here == null ? roots.filter((p) => !formerRoots.includes(p)) : here === UNPLACED ? [] : places.filter((p) => p.parent_id === here)
  // A line whose place is gone from the tree (archived) counts as « Sans lieu », so it never disappears.
  const isUnplaced = (i: EquipmentItem) => i.place_id == null || !byId.has(i.place_id)
  /** The place and, with « avec tout ce qu'il contient », every place below it. */
  const scope = useMemo(() => {
    const s = new Set<number>()
    if (here == null || here === UNPLACED) return s
    s.add(here)
    if (!deep) return s
    for (let grew = true; grew;) {
      grew = false
      for (const p of places) if (p.parent_id != null && s.has(p.parent_id) && !s.has(p.id)) { s.add(p.id); grew = true }
    }
    return s
  }, [here, deep, places])
  const hereItems = here == null ? [] : here === UNPLACED ? items.filter(isUnplaced) : show === 'works' ? [] : items.filter((i) =>
    i.place_id != null && scope.has(i.place_id)
    && (show === 'all' || (show === 'equipment') === (i.category === 'Équipement')))
  const unplacedCount = items.filter(isUnplaced).length
  const current = here != null && here !== UNPLACED ? byId.get(here) : undefined
  const pathLabel = (id: number | null): string => {
    const names: string[] = []
    for (let p = id != null ? byId.get(id) : undefined; p; p = p.parent_id != null ? byId.get(p.parent_id) : undefined) names.unshift(p.name)
    return names.join(' › ')
  }
  const placeOptions = useMemo(() => places.map((p) => {
    const names: string[] = []
    for (let n: StudioPlace | undefined = p; n; n = n.parent_id != null ? byId.get(n.parent_id) : undefined) names.unshift(n.name)
    return { id: p.id, label: names.join(' › ') }
  }).sort((a, b) => a.label.localeCompare(b.label, lang)), [places, byId, lang])
  const kindLabel = (k: StudioKind) => t(`eq_kind_${k}` as DictKey)
  /** « actif », « actif jusqu'au … », « à partir du … », « inactif · 2009 – 2014 » — studios only. */
  const activeLabel = (p: StudioPlace): string => {
    if (p.kind !== 'studio') return ''
    if (isUpcoming(p, today)) return t('as_upcoming').replace('{d}', dayLabel(p.valid_from!))
    if (isActiveOn(p, today)) return p.valid_to ? t('as_active_until').replace('{d}', dayLabel(p.valid_to)) : t('as_active')
    const range = t('as_range').replace('{from}', p.valid_from ? dayLabel(p.valid_from) : '…').replace('{until}', p.valid_to ? dayLabel(p.valid_to) : '…')
    return `${t('as_inactive')} · ${range}`
  }
  const placeSub = (p: StudioPlace) => [kindLabel(p.kind), activeLabel(p)].filter(Boolean).join(' · ')
  const saveDates = async () => {
    if (!datesEdit) return
    setBusy(true)
    const r = await setPlaceActive(datesEdit.id, datesEdit.from || null, datesEdit.until || null)
    setBusy(false)
    if ('error' in r) { toast.error(t('as_error').replace('{e}', t(`as_err_${r.error}` as DictKey))); return }
    if ('unchanged' in r) toast.info(t('as_err_unchanged'))
    else toast.success(t('as_dates_saved'))
    setDatesEdit(null)
    void refreshPeriodSource()
    await load()
  }
  const condLabel = (c: EquipmentCondition) => t(`eq_cond_${c}` as DictKey)
  const countUnder = (id: number) => items.filter((i) => i.place_id === id).length + places.filter((p) => p.parent_id === id).length

  const openItem = (it: EquipmentItem) => setDraft({
    id: it.id, readUpdatedAt: it.updated_at, name: it.name, condition: it.condition,
    acquired: { on: it.acquired_on, precision: it.acquired_on ? asPrecision(it.acquired_precision) ?? 'day' : null, circa: !!it.acquired_circa && !!it.acquired_on },
    acquiredOk: true, placeId: it.place_id, notes: it.notes ?? '',
  })

  const pickPhoto = async (file: File | undefined) => {
    if (!file || !draft || draft.id == null || draft.readUpdatedAt == null) return
    setPhotoBusy(true)
    const fd = new FormData()
    fd.set('file', await downscaleImageFileForMobileIfNeeded(file, true))
    const r = await setStockItemPhoto(draft.id, draft.readUpdatedAt, fd)
    setPhotoBusy(false)
    if ('error' in r) { toast.error(t('eq_error').replace('{e}', errText(r.error))); return }
    if ('refused' in r) { toast.error(t('eq_error').replace('{e}', errText(r.refused, r.detail))); return }
    // Keep the typed fields; only the read version moves, so a later Save is not refused as stale.
    const v = r.item.updated_at
    setDraft((d) => (d && d.id === r.item.id ? { ...d, readUpdatedAt: v } : d))
    toast.success(t('eq_photo_saved'))
    await load()
  }

  const saveDraft = async () => {
    if (!draft || !draft.name.trim()) return
    if (!draft.acquiredOk) { toast.error(t('dt_invalid')); return }
    setBusy(true)
    const acq = draft.acquired
    const r = await saveStockItem({
      id: draft.id,
      readUpdatedAt: draft.readUpdatedAt,
      fields: {
        name: draft.name.trim(), condition: draft.condition, place_id: draft.placeId, notes: draft.notes.trim() || null,
        acquired_on: acq.on, acquired_precision: acq.on ? acq.precision : null, acquired_circa: !!acq.on && acq.circa,
        ...(draft.id == null ? { category: 'Équipement', quantity: 1, unit: '' } : {}),
      },
    })
    setBusy(false)
    if ('error' in r) { toast.error(t('eq_error').replace('{e}', errText(r.error))); return }
    if ('refused' in r) {
      if (r.refused === 'stale' && r.item) { toast.error(t('eq_stale')); openItem(r.item); await load(); return }
      toast.error(t('eq_error').replace('{e}', errText(r.refused, r.detail))); return
    }
    setDraft(null)
    await load()
  }

  const savePlace = async () => {
    if (!newPlace || !newPlace.name.trim() || here == null || here === UNPLACED) return
    const code = normCode(newPlace.code)
    if (code && !CODE_RE.test(code)) { toast.error(t('eq_error').replace('{e}', errText('bad_code'))); return }
    setBusy(true)
    const r = await addStudioPlace(newPlace.name, newPlace.kind, here, code || null)
    setBusy(false)
    if ('error' in r) { toast.error(t('eq_error').replace('{e}', errText(r.error))); return }
    setNewPlace(null)
    await load()
  }

  const openNewPlace = () => {
    if (here == null || here === UNPLACED) return
    setNewPlace({ name: '', kind: 'furniture', code: suggestCode(places, here) })
  }

  const saveCode = async () => {
    if (!codeEdit) return
    const code = normCode(codeEdit.value)
    if (code && !CODE_RE.test(code)) { toast.error(t('eq_error').replace('{e}', errText('bad_code'))); return }
    setBusy(true)
    const r = await setPlaceCode(codeEdit.id, code || null)
    setBusy(false)
    if ('error' in r) { toast.error(t('eq_error').replace('{e}', errText(r.error))); return }
    // The label carries the place id, so a stuck label still opens this place; only its printed code is old.
    if ('ok' in r) toast.success(t('eq_code_saved'))
    setCodeEdit(null)
    await load()
  }

  // Works stored here (or below): first page, then « Plus » (principle 5: pages, the count from the database).
  const loadWorks = useCallback(async (placeId: number, withBelow: boolean, from: number) => {
    setWorksBusy(true)
    const r = await listPlaceWorks(placeId, withBelow, from, WORKS_PAGE)
    setWorksBusy(false)
    if ('error' in r) { toast.error(t('eq_load_error').replace('{e}', errText(r.error))); return }
    setWorks((w) => (from > 0 && w && w.placeId === placeId && w.deep === withBelow
      ? { ...w, rows: [...w.rows, ...r.rows], total: r.total }
      : { placeId, deep: withBelow, rows: r.rows, total: r.total }))
  }, [t, errText])
  const placeInTree = here != null && here !== UNPLACED && byId.has(here)
  useEffect(() => {
    if (!placeInTree || here == null || show === 'equipment' || show === 'material') return
    void loadWorks(here, deep, 0)
  }, [placeInTree, here, deep, show, loadWorks])
  useEffect(() => {
    if (!placeInTree || here == null || show === 'equipment' || show === 'material') return
    let off = false
    void listPlaceWorksOut(here, deep).then((r) => {
      if (off) return
      if ('error' in r) { toast.error(t('eq_load_error').replace('{e}', errText(r.error))); return }
      setWorksOut({ placeId: here, deep, rows: r.rows, total: r.total })
    })
    return () => { off = true }
  }, [placeInTree, here, deep, show, t, errText])

  /** The places one print covers: the current one, and with its contents every place below it. */
  const labelPlaces = (withContents: boolean): StudioPlace[] => {
    if (here == null || here === UNPLACED) return []
    const ids = new Set([here])
    for (let grew = withContents; grew;) {
      grew = false
      for (const p of places) if (p.parent_id != null && ids.has(p.parent_id) && !ids.has(p.id)) { ids.add(p.id); grew = true }
    }
    return places.filter((p) => ids.has(p.id))
  }

  const printLabels = async () => {
    if (!labels || here == null || here === UNPLACED) return
    setBusy(true)
    const r = await buildPlaceLabels(here, labels.withContents, labels.start)
    setBusy(false)
    if ('error' in r) { toast.error(t('eq_error').replace('{e}', errText(r.error))); return }
    download(r.pdf, 'application/pdf', r.filename, true)
    toast.success(t('eq_labels_done').replace('{n}', String(r.count)))
    setLabels(null)
  }

  const exportList = async (format: 'csv' | 'pdf') => {
    if (here == null || here === UNPLACED) return
    const kind: ExportKind = show
    setExporting(kind)
    const r = await exportPlaceList({
      placeId: here, deep, kind, format,
      labels: {
        place: t('eq_x_place'), kind: t('eq_x_kind'), name: t('eq_name'), qty: t('eq_x_qty'), state: t('eq_condition'),
        year: t('eq_x_year'), work: t('eq_show_works'), equipment: t('eq_show_equipment'), material: t('eq_show_material'),
        untitled: t('eq_x_untitled'), out: t('eq_x_out'), conditions: Object.fromEntries(CONDITIONS.map((c) => [c, condLabel(c)])),
      },
    })
    setExporting(null)
    if ('error' in r) { toast.error(t('eq_error').replace('{e}', errText(r.error))); return }
    download(r.content, r.mime, r.filename, r.base64)
  }

  const startWalk = async () => {
    walkOpen.current = true
    setWalk({ text: '', listening: false, proposed: null })
    if (getLiveDictationAvailability() !== 'ready') return
    setWalk((w) => (w ? { ...w, listening: true } : w))
    const s = await startLiveDictation(speechTagOf(dictLang), {
      onInterim: () => {},
      onFinal: (chunk) => setWalk((w) => (w ? { ...w, text: `${w.text} ${chunk}`.trim() } : w)),
      onError: () => setWalk((w) => (w ? { ...w, listening: false } : w)),
    })
    if (!walkOpen.current) { s.stop(); return }
    session.current = s
    if (!s.ok) setWalk((w) => (w ? { ...w, listening: false } : w))
  }
  const stopListening = () => { session.current?.stop(); session.current = null; setWalk((w) => (w ? { ...w, listening: false } : w)) }
  const closeWalk = () => { walkOpen.current = false; stopListening(); setWalk(null) }
  const propose = () => {
    if (!walk?.text.trim()) return
    stopListening()
    setWalk((w) => (w ? { ...w, proposed: splitSpokenList(w.text).map((l) => ({ ...l, keep: true })) } : w))
  }
  const addProposed = async () => {
    const list = walk?.proposed ?? []
    if (!list.some((p) => p.keep && p.name.trim()) || here == null) return
    setBusy(true)
    let added = 0
    const left: Proposed[] = []
    for (const p of list) {
      if (!p.keep || !p.name.trim()) continue
      const r = await saveStockItem({ fields: { name: p.name.trim(), category: 'Équipement', quantity: p.quantity, unit: '', place_id: here === UNPLACED ? null : here } })
      if ('ok' in r) added++
      else left.push(p)
    }
    setBusy(false)
    await load()
    if (!left.length) { toast.success(t('eq_added_n').replace('{n}', String(added))); closeWalk(); return }
    // Principle 3: what did not save stays in the sheet, ticked, and says so.
    toast.error(t('eq_added_failed').replace('{n}', String(added)).replace('{m}', String(left.length)))
    setWalk((w) => (w ? { ...w, proposed: left } : w))
  }

  const sendToPc = async () => {
    if (!walk?.text.trim() || here == null) return
    stopListening()
    setBusy(true)
    const r = await sendWalkToPc({ walkId: crypto.randomUUID(), text: walk.text, placeId: here === UNPLACED ? null : here, lang: dictLang })
    setBusy(false)
    if ('error' in r) { toast.error(t('eq_error').replace('{e}', errText(r.error))); return }
    toast.success(t('eq_pc_sent'))
    closeWalk()
    await load()
  }

  const pickOf = (p: PcProposal): Proposed[] => pcPick[p.id] ?? p.lines.map((l) => ({ name: l.name, quantity: l.quantity, keep: true }))
  const setPick = (id: number, list: Proposed[]) => setPcPick((m) => ({ ...m, [id]: list }))
  const addFromPc = async (p: PcProposal) => {
    const list = pickOf(p).filter((x) => x.keep && x.name.trim())
    if (!list.length) return
    setBusy(true)
    // Claim the proposal first: a second tap or another phone gets « rien n'a changé », never the lines twice.
    const c = await closePcProposal(p.id, 'accepted')
    if ('error' in c) { setBusy(false); toast.error(t('eq_error').replace('{e}', errText(c.error))); await load(); return }
    // The place it was said in; archived since → « Sans lieu », so nothing is lost.
    const placeId = p.placeId != null && byId.has(p.placeId) ? p.placeId : null
    const left: Proposed[] = []
    for (const x of list) {
      const r = await saveStockItem({ fields: { name: x.name.trim(), category: 'Équipement', quantity: x.quantity, unit: '', place_id: placeId } })
      if (!('ok' in r)) left.push(x)
    }
    setBusy(false)
    await load()
    if (!left.length) { toast.success(t('eq_added_n').replace('{n}', String(list.length))); return }
    // Principle 3: what did not save opens in the walk sheet at that place, ticked, to add again.
    toast.error(t('eq_added_failed').replace('{n}', String(list.length - left.length)).replace('{m}', String(left.length)))
    setPcOpen(false)
    setHere(placeId ?? UNPLACED)
    walkOpen.current = true
    setWalk({ text: p.text, listening: false, proposed: left })
  }
  /** A walk the PC could not read: queue the same words again, then close the failed one. */
  const resendPc = async (p: PcProposal) => {
    setBusy(true)
    const r = await sendWalkToPc({ walkId: crypto.randomUUID(), text: p.text, placeId: p.placeId, lang: dictLang })
    if (!('error' in r)) await closePcProposal(p.id, 'rejected')
    setBusy(false)
    if ('error' in r) toast.error(t('eq_error').replace('{e}', errText(r.error)))
    else toast.success(t('eq_pc_sent'))
    await load()
  }
  const ignorePc = async (p: PcProposal) => {
    const c = await closePcProposal(p.id, 'rejected')
    if ('error' in c) toast.error(t('eq_error').replace('{e}', errText(c.error)))
    await load()
  }

  const inPlace = here != null && here !== UNPLACED

  return (
    <div data-testid="equipment-view" style={{ flex: 1, minHeight: 0, minWidth: 0, overflow: 'auto', padding: '12px 12px 24px' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, minHeight: 44 }}>
        {here != null ? (
          <button type="button" className="btn ghost sm" style={{ minHeight: 44 }} onClick={() => setHere(current?.parent_id != null && byId.has(current.parent_id) ? current.parent_id : null)}>{t('eq_back')}</button>
        ) : null}
        <h2 style={{ flex: 1, minWidth: 0, margin: 0, fontSize: 17, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {here == null ? t('eq_title_root') : here === UNPLACED ? t('eq_unplaced') : pathLabel(here)}
        </h2>
      </div>
      {goneNote ? (
        <p role="status" className="t-mono-sm" style={{ color: 'var(--rust)', margin: '6px 0' }}>
          {goneNote}{' '}
          <button type="button" className="btn ghost sm" style={{ minHeight: 32 }} onClick={() => setGoneNote(null)}>{t('eq_ok')}</button>
        </p>
      ) : null}
      {current ? (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', margin: '6px 0' }}>
          <button
            type="button"
            data-testid="equipment-code"
            onClick={() => setCodeEdit({ id: current.id, value: current.code ?? (current.kind === 'studio' ? studioCodeProposal(current.name) : suggestCode(places, current.parent_id ?? -1)) })}
            style={{ minHeight: 44, padding: '4px 10px', border: `2px solid ${current.code ? 'var(--tx)' : 'var(--bd)'}`, borderRadius: 8, background: 'var(--bg0)', color: current.code ? 'var(--tx)' : 'var(--tx3)', font: '700 20px/1 ui-monospace, Menlo, monospace', letterSpacing: '0.03em', cursor: 'pointer' }}
          >
            {current.code ?? t('eq_code_none')}
          </button>
          <span className="t-mono-sm" data-testid="equipment-place-kind" style={{ color: 'var(--tx3)', flex: 1, minWidth: 80 }}>{placeSub(current)}</span>
          {isAdmin && current.kind === 'studio' ? (
            <button type="button" className="btn ghost sm" data-testid="equipment-dates" style={{ minHeight: 44 }} onClick={() => setDatesEdit({ id: current.id, from: current.valid_from ?? '', until: current.valid_to ?? '' })}>{t('as_dates')}</button>
          ) : null}
          <button type="button" className="btn ghost sm" data-testid="equipment-labels" style={{ minHeight: 44 }} onClick={() => setLabels({ withContents: false, start: 1 })}>{t('eq_labels')}</button>
        </div>
      ) : null}
      {pc.length ? (
        <div style={{ margin: '8px 0' }}>
          <PhoneChip label={t('eq_pc_proposed_fmt').replace('{n}', String(pc.filter((p) => p.status === 'done').length))} onClick={() => setPcOpen(true)} testId="equipment-pc-proposed" />
        </div>
      ) : null}
      {inPlace || here === UNPLACED ? (
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', margin: '8px 0' }}>
          <button type="button" className="btn primary sm" data-testid="equipment-say" style={{ minHeight: 44 }} onClick={() => void startWalk()}>{t('eq_say')}</button>
          <DictationLangToggle />
          <button type="button" className="btn ghost sm" style={{ minHeight: 44 }} onClick={() => setDraft({ id: null, readUpdatedAt: null, name: '', condition: 'bon', acquired: EMPTY_DATED, acquiredOk: true, placeId: inPlace ? here : null, notes: '' })}>{t('eq_add_item')}</button>
          {inPlace ? <button type="button" className="btn ghost sm" style={{ minHeight: 44 }} onClick={openNewPlace}>{t('eq_add_place')}</button> : null}
        </div>
      ) : null}
      {inPlace ? (
        <>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, margin: '4px 0' }} data-testid="equipment-show">
            {(['all', 'equipment', 'material', 'works'] as Show[]).map((s) => (
              <PhoneChip key={s} label={t(`eq_show_${s}` as DictKey)} active={show === s} onClick={() => setShow(s)} />
            ))}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', margin: '2px 0 8px' }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, minHeight: 44, flex: 1, minWidth: 0, fontSize: 14, color: 'var(--tx2, var(--tx))' }}>
              <input type="checkbox" checked={deep} onChange={(e) => setDeep(e.target.checked)} style={{ width: 22, height: 22, flexShrink: 0 }} />
              {t('eq_deep')}
            </label>
            <button type="button" className="btn ghost sm" disabled={exporting != null} style={{ minHeight: 44 }} onClick={() => void exportList('pdf')}>{t('eq_export_pdf')}</button>
            <button type="button" className="btn ghost sm" disabled={exporting != null} style={{ minHeight: 44 }} onClick={() => void exportList('csv')}>{t('eq_export_csv')}</button>
          </div>
        </>
      ) : null}

      {loading ? <p className="t-mono-sm" style={{ color: 'var(--tx3)' }}>{t('loading')}</p> : null}
      {!loading && here == null && roots.length === 0 ? <p className="t-mono-sm" style={{ color: 'var(--tx3)' }}>{t('eq_no_studio')}</p> : null}

      <ul style={{ margin: 0, padding: 0 }}>
        {children.map((p) => (
          <PhoneListRow key={`p${p.id}`} title={p.name} sub={placeSub(p)} value={String(countUnder(p.id))} onClick={() => setHere(p.id)} testId={`equipment-place-${p.id}`} />
        ))}
        {formerRoots.length > 0 ? (
          <PhoneListRow title={`${showFormer ? '▾' : '▸'} ${t('as_former').replace('{n}', String(formerRoots.length))}`} onClick={() => setShowFormer((v) => !v)} testId="equipment-former" />
        ) : null}
        {showFormer ? formerRoots.map((p) => (
          <PhoneListRow key={`p${p.id}`} title={p.name} sub={placeSub(p)} value={String(countUnder(p.id))} onClick={() => setHere(p.id)} testId={`equipment-place-${p.id}`} />
        )) : null}
        {here == null && unplacedCount > 0 ? (
          <PhoneListRow title={t('eq_unplaced')} value={String(unplacedCount)} onClick={() => setHere(UNPLACED)} testId="equipment-unplaced" />
        ) : null}
        {hereItems.map((it) => (
          <PhoneListRow
            key={`i${it.id}`}
            leading={it.photo_key ? (
              // eslint-disable-next-line @next/next/no-img-element -- small R2 thumb in a list row; no optimizer by design (see thumbUrl)
              <img src={thumbUrl(it.photo_key) ?? ''} alt="" loading="lazy" style={{ width: 40, height: 40, objectFit: 'cover', borderRadius: 6, flexShrink: 0 }} />
            ) : undefined}
            title={it.quantity > 1 ? `${it.name} ×${it.quantity}` : it.name}
            sub={[
              deep && it.place_id != null && it.place_id !== here ? (byId.get(it.place_id)?.code ?? byId.get(it.place_id)?.name ?? '') : '',
              it.condition ? condLabel(it.condition) : '', formatDated(it.acquired_on, it.acquired_precision, it.acquired_circa, lang === 'en' ? 'en-GB' : 'fr-FR'),
            ].filter(Boolean).join(' · ')}
            alert={it.condition === 'hors_service' || it.condition === 'a_reparer'}
            value={it.condition && it.condition !== 'bon' ? condLabel(it.condition) : undefined}
            onClick={() => openItem(it)}
            testId={`equipment-item-${it.id}`}
          />
        ))}
      </ul>
      {inPlace && (show === 'all' || show === 'works') && works && works.placeId === here && works.deep === deep ? (
        <section data-testid="equipment-works" style={{ marginTop: 12 }}>
          <div className="t-eyebrow" style={{ color: 'var(--tx3)', margin: '0 0 6px' }}>{t('eq_works_here').replace('{n}', String(works.total))}</div>
          {works.rows.length ? (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(72px, 1fr))', gap: 6 }}>
              {works.rows.map((w) => (
                <a key={w.id} {...onTopLinks.work(w.id)} style={{ display: 'block', textDecoration: 'none', color: 'var(--tx3)' }} title={w.title ?? ''}>
                  <div style={{ aspectRatio: '1', borderRadius: 6, overflow: 'hidden', background: 'var(--bg1)', border: '1px solid var(--bd)' }}>
                    {w.image ? (
                      // eslint-disable-next-line @next/next/no-img-element -- R2 thumb in a grid; no optimizer by design (see thumbUrl)
                      <ImageLoupe file={w.image} alt="" style={{ width: '100%', height: '100%' }}><img src={thumbUrl(w.image) ?? ''} alt="" loading="lazy" style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} /></ImageLoupe>
                    ) : null}
                  </div>
                  <span className="t-mono-sm" style={{ fontSize: 11 }}>#{w.id}{deep && w.placeId !== here ? ` · ${byId.get(w.placeId)?.code ?? ''}` : ''}</span>
                </a>
              ))}
            </div>
          ) : null}
          {works.rows.length < works.total ? (
            <button type="button" className="btn ghost" disabled={worksBusy} style={{ width: '100%', minHeight: 44, marginTop: 8 }} onClick={() => here != null && void loadWorks(here, deep, works.rows.length)}>
              {t('eq_works_more').replace('{n}', String(works.total - works.rows.length))}
            </button>
          ) : null}
        </section>
      ) : null}
      {inPlace && (show === 'all' || show === 'works') && worksOut && worksOut.placeId === here && worksOut.deep === deep && worksOut.total > 0 ? (
        <section data-testid="equipment-works-out" style={{ marginTop: 12 }}>
          <div className="t-eyebrow" style={{ color: 'var(--tx3)', margin: '0 0 6px' }}>{t('eq_works_out').replace('{n}', String(worksOut.total))}</div>
          <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
            {worksOut.rows.map((w) => (
              <li key={w.id} style={{ borderTop: '1px solid var(--bd)' }}>
                <a {...onTopLinks.work(w.id)} style={{ display: 'flex', alignItems: 'center', gap: 8, minHeight: 44, padding: '4px 0', color: 'var(--tx)', textDecoration: 'none', minWidth: 0 }}>
                  <span className="t-mono-sm" style={{ flexShrink: 0 }}>#{w.id}{deep && w.homeId !== here ? ` · ${byId.get(w.homeId)?.code ?? ''}` : ''}</span>
                  <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{w.title ?? ''}</span>
                  {w.now ? <span className="t-mono-sm" style={{ color: 'var(--tx3)', flexShrink: 0, maxWidth: '45%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t('eq_works_out_now').replace('{place}', w.now)}</span> : null}
                </a>
              </li>
            ))}
          </ul>
          {worksOut.rows.length < worksOut.total ? (
            <p className="t-mono-sm" style={{ color: 'var(--tx3)', margin: '6px 0 0' }}>{t('eq_works_out_more').replace('{n}', String(worksOut.total - worksOut.rows.length))}</p>
          ) : null}
        </section>
      ) : null}
      {!loading && here != null && children.length === 0 && hereItems.length === 0 && !(works && works.placeId === here && works.total > 0) && !(worksOut && worksOut.placeId === here && worksOut.total > 0) ? <p className="t-mono-sm" style={{ color: 'var(--tx3)' }}>{t('eq_empty')}</p> : null}

      {draft ? (
        <PhoneSheet
          title={draft.id == null ? t('eq_add_item') : draft.name}
          onClose={() => setDraft(null)}
          testId="equipment-item-sheet"
          footer={<button type="button" className="btn primary" disabled={busy || !draft.name.trim()} onClick={() => void saveDraft()} style={{ width: '100%', minHeight: 48 }}>{t('eq_save')}</button>}
        >
          {draft.id != null ? (
            <div style={{ marginBottom: 12 }}>
              {(() => {
                const pk = items.find((i) => i.id === draft.id)?.photo_key
                const src = imageUrl(pk)
                return src ? (
                  // eslint-disable-next-line @next/next/no-img-element -- R2 photo preview in a sheet; no optimizer by design (see imageUrl)
                  <img src={src} alt="" style={{ display: 'block', maxWidth: '100%', maxHeight: 220, objectFit: 'contain', margin: '0 auto 8px' }} />
                ) : <div style={{ height: 96, border: '1px dashed var(--bd)', borderRadius: 8, marginBottom: 8 }} />
              })()}
              <input ref={photoInput} type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; void pickPhoto(f) }} />
              <button type="button" className="btn ghost" disabled={photoBusy} onClick={() => photoInput.current?.click()} style={{ width: '100%', minHeight: 44 }}>
                {photoBusy ? t('eq_photo_sending') : items.find((i) => i.id === draft.id)?.photo_key ? t('eq_photo_change') : t('eq_photo_add')}
              </button>
            </div>
          ) : <p className="t-mono-sm" style={{ color: 'var(--tx3)', margin: '0 0 12px' }}>{t('eq_photo_after_save')}</p>}
          <label className="t-eyebrow" style={{ color: 'var(--tx3)' }}>{t('eq_name')}</label>
          <input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} style={field} />
          <div className="t-eyebrow" style={{ color: 'var(--tx3)', marginTop: 12 }}>{t('eq_condition')}</div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 4 }}>
            {CONDITIONS.map((c) => <PhoneChip key={c} label={condLabel(c)} active={draft.condition === c} onClick={() => setDraft({ ...draft, condition: draft.condition === c ? null : c })} />)}
          </div>
          <label className="t-eyebrow" style={{ color: 'var(--tx3)', display: 'block', marginTop: 12 }}>{t('eq_acquired_year')}</label>
          <DatedInput label={t('eq_acquired_year')} testId="equipment-acquired" value={draft.acquired}
            onChange={(d) => setDraft({ ...draft, acquired: d, acquiredOk: true })}
            onValidity={(ok) => setDraft((cur) => (cur ? { ...cur, acquiredOk: ok } : cur))} />
          <label className="t-eyebrow" style={{ color: 'var(--tx3)', display: 'block', marginTop: 12 }}>{t('eq_place')}</label>
          <select value={draft.placeId ?? ''} onChange={(e) => setDraft({ ...draft, placeId: e.target.value ? Number(e.target.value) : null })} style={field}>
            <option value="">{t('eq_unplaced')}</option>
            {placeOptions.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
          </select>
          <label className="t-eyebrow" style={{ color: 'var(--tx3)', display: 'block', marginTop: 12 }}>{t('eq_notes')}</label>
          <textarea value={draft.notes} onChange={(e) => setDraft({ ...draft, notes: e.target.value })} rows={3} style={{ ...field, minHeight: 88 }} />
        </PhoneSheet>
      ) : null}

      {newPlace ? (
        <PhoneSheet
          title={t('eq_add_place')}
          onClose={() => setNewPlace(null)}
          footer={<button type="button" className="btn primary" disabled={busy || !newPlace.name.trim()} onClick={() => void savePlace()} style={{ width: '100%', minHeight: 48 }}>{t('eq_save')}</button>}
        >
          <input value={newPlace.name} autoFocus placeholder={t('eq_name')} onChange={(e) => setNewPlace({ ...newPlace, name: e.target.value })} style={field} />
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 10 }}>
            {CHILD_KINDS.map((k) => <PhoneChip key={k} label={kindLabel(k)} active={newPlace.kind === k} onClick={() => setNewPlace({ ...newPlace, kind: k })} />)}
          </div>
          <label className="t-eyebrow" style={{ color: 'var(--tx3)', display: 'block', marginTop: 12 }}>{t('eq_code')}</label>
          <input value={newPlace.code} autoCapitalize="characters" autoCorrect="off" spellCheck={false} placeholder={t('eq_code_ph')} onChange={(e) => setNewPlace({ ...newPlace, code: e.target.value })} style={codeField} data-testid="equipment-new-place-code" />
          <p className="t-mono-sm" style={{ color: 'var(--tx3)', margin: '6px 0 0' }}>{newPlace.code ? t('eq_code_rule') : t('eq_code_parent_first')}</p>
        </PhoneSheet>
      ) : null}

      {datesEdit ? (
        <PhoneSheet
          title={t('as_dates_title')}
          onClose={() => setDatesEdit(null)}
          testId="equipment-dates-sheet"
          footer={<button type="button" className="btn primary" disabled={busy || (!!datesEdit.from && !!datesEdit.until && datesEdit.until < datesEdit.from)} onClick={() => void saveDates()} style={{ width: '100%', minHeight: 48 }}>{t('as_save')}</button>}
        >
          <label className="t-eyebrow" style={{ color: 'var(--tx3)', display: 'block' }}>{t('as_from')}</label>
          <input type="date" value={datesEdit.from} onChange={(e) => setDatesEdit({ ...datesEdit, from: e.target.value })} style={field} data-testid="equipment-dates-from" />
          <label className="t-eyebrow" style={{ color: 'var(--tx3)', display: 'block', marginTop: 10 }}>{t('as_until')}</label>
          <input type="date" value={datesEdit.until} onChange={(e) => setDatesEdit({ ...datesEdit, until: e.target.value })} style={field} data-testid="equipment-dates-until" />
          <p className="t-mono-sm" style={{ color: datesEdit.from && datesEdit.until && datesEdit.until < datesEdit.from ? 'var(--rust)' : 'var(--tx3)', margin: '8px 0 0' }}>
            {datesEdit.from && datesEdit.until && datesEdit.until < datesEdit.from ? t('as_err_bad_range') : t('as_dates_hint')}
          </p>
        </PhoneSheet>
      ) : null}

      {codeEdit ? (
        <PhoneSheet
          title={t('eq_code')}
          onClose={() => setCodeEdit(null)}
          testId="equipment-code-sheet"
          footer={<button type="button" className="btn primary" disabled={busy} onClick={() => void saveCode()} style={{ width: '100%', minHeight: 48 }}>{t('eq_save')}</button>}
        >
          <input value={codeEdit.value} autoFocus autoCapitalize="characters" autoCorrect="off" spellCheck={false} placeholder={t('eq_code_ph')} onChange={(e) => setCodeEdit({ ...codeEdit, value: e.target.value })} style={codeField} />
          <p className="t-mono-sm" style={{ color: 'var(--tx3)', margin: '8px 0 0' }}>{t('eq_code_rule')}</p>
          {byId.get(codeEdit.id)?.code ? <p className="t-mono-sm" style={{ color: 'var(--tx3)', margin: '6px 0 0' }}>{t('eq_code_relabel')}</p> : null}
        </PhoneSheet>
      ) : null}

      {labels && current ? (
        <PhoneSheet
          title={t('eq_labels_title')}
          onClose={() => setLabels(null)}
          testId="equipment-labels-sheet"
          footer={<button type="button" className="btn primary" disabled={busy} onClick={() => void printLabels()} style={{ width: '100%', minHeight: 48 }}>{busy ? t('eq_labels_making') : t('eq_labels_make')}</button>}
        >
          <div className="t-eyebrow" style={{ color: 'var(--tx3)' }}>{t('eq_labels_what')}</div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 4 }}>
            <PhoneChip label={t('eq_labels_this')} active={!labels.withContents} onClick={() => setLabels({ ...labels, withContents: false })} />
            <PhoneChip label={t('eq_labels_with').replace('{n}', String(labelPlaces(true).length))} active={labels.withContents} onClick={() => setLabels({ ...labels, withContents: true })} />
          </div>
          <p className="t-mono-sm" style={{ color: 'var(--tx3)', margin: '10px 0 0' }}>{t('eq_labels_sheet')}</p>
          <label className="t-eyebrow" style={{ color: 'var(--tx3)', display: 'block', marginTop: 12 }}>{t('eq_labels_start')}</label>
          <input
            type="number" inputMode="numeric" min={1} max={LABELS_PER_SHEET} value={labels.start}
            onChange={(e) => setLabels({ ...labels, start: Math.min(LABELS_PER_SHEET, Math.max(1, Math.floor(Number(e.target.value) || 1))) })}
            style={{ ...field, width: 120 }}
          />
          {labelPlaces(labels.withContents).some((p) => !p.code) ? (
            <p className="t-mono-sm" style={{ color: 'var(--tx3)', margin: '10px 0 0' }}>{t('eq_labels_nocode')}</p>
          ) : null}
        </PhoneSheet>
      ) : null}

      {walk ? (
        <PhoneSheet
          title={walk.proposed ? t('eq_proposed_title') : t('eq_say')}
          onClose={closeWalk}
          testId="equipment-walk-sheet"
          footer={walk.proposed ? (
            <button type="button" className="btn primary" disabled={busy || !walk.proposed.some((p) => p.keep)} onClick={() => void addProposed()} style={{ width: '100%', minHeight: 48 }}>
              {t('eq_add_n').replace('{n}', String(walk.proposed.filter((p) => p.keep).length))}
            </button>
          ) : (
            <div style={{ display: 'flex', gap: 8 }}>
              <button type="button" className="btn ghost" disabled={busy || !walk.text.trim()} onClick={() => void sendToPc()} data-testid="equipment-send-pc" style={{ flex: 1, minHeight: 48 }}>{t('eq_send_pc')}</button>
              <button type="button" className="btn primary" disabled={busy || !walk.text.trim()} onClick={propose} style={{ flex: 1, minHeight: 48 }}>{t('eq_propose')}</button>
            </div>
          )}
        >
          {walk.proposed ? (
            <>
              <p className="t-mono-sm" style={{ color: 'var(--tx3)' }}>{t('eq_proposed_split')}</p>
              {walk.proposed.map((p, i) => (
                <label key={i} style={{ display: 'flex', alignItems: 'center', gap: 10, minHeight: 48, borderBottom: '1px solid var(--bd)' }}>
                  <input type="checkbox" checked={p.keep} onChange={(e) => setWalk({ ...walk, proposed: walk.proposed!.map((x, j) => (j === i ? { ...x, keep: e.target.checked } : x)) })} style={{ width: 22, height: 22 }} />
                  <input value={p.name} onChange={(e) => setWalk({ ...walk, proposed: walk.proposed!.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)) })} style={{ ...field, minHeight: 40 }} />
                  {p.quantity > 1 ? <span className="t-mono-sm">×{p.quantity}</span> : null}
                </label>
              ))}
            </>
          ) : (
            <>
              {walk.listening ? (
                <button type="button" className="btn ghost" onClick={stopListening} style={{ width: '100%', minHeight: 48, marginBottom: 8 }}>{t('eq_listening')}</button>
              ) : getLiveDictationAvailability() !== 'ready' ? (
                <p className="t-mono-sm" style={{ color: 'var(--tx3)' }}>{t('eq_no_dictation')}</p>
              ) : null}
              <textarea value={walk.text} placeholder={t('eq_typed_ph')} onChange={(e) => setWalk({ ...walk, text: e.target.value })} rows={4} style={{ ...field, minHeight: 110 }} />
            </>
          )}
        </PhoneSheet>
      ) : null}

      {pcOpen ? (
        <PhoneSheet title={t('eq_pc_title')} onClose={() => setPcOpen(false)} testId="equipment-pc-sheet">
          {pc.length === 0 ? <p className="t-mono-sm" style={{ color: 'var(--tx3)' }}>{t('eq_pc_none')}</p> : null}
          {pc.map((p) => (
            <section key={p.id} style={{ borderBottom: '1px solid var(--bd)', padding: '10px 0' }}>
              <div className="t-eyebrow" style={{ color: 'var(--tx3)' }}>{p.placeId != null && byId.has(p.placeId) ? pathLabel(p.placeId) : t('eq_unplaced')}</div>
              <p style={{ margin: '4px 0', fontSize: 13, color: 'var(--tx2)' }}>« {p.text} »</p>
              {p.status === 'failed' ? (
                <>
                  <p className="t-mono-sm" style={{ color: 'var(--rust)', margin: 0 }}>{t('eq_pc_failed')}</p>
                  <div style={{ display: 'flex', gap: 8, marginTop: 6 }}>
                    <button type="button" className="btn ghost" disabled={busy} onClick={() => void ignorePc(p)} style={{ flex: 1, minHeight: 44 }}>{t('eq_pc_ignore')}</button>
                    <button type="button" className="btn primary" disabled={busy} onClick={() => void resendPc(p)} style={{ flex: 1, minHeight: 44 }}>{t('eq_pc_resend')}</button>
                  </div>
                </>
              ) : p.status !== 'done' ? (
                <p className="t-mono-sm" style={{ color: 'var(--tx3)', margin: 0 }}>{t('eq_pc_waiting')}</p>
              ) : (
                <>
                  {pickOf(p).map((x, i) => (
                    <label key={i} style={{ display: 'flex', alignItems: 'center', gap: 10, minHeight: 48 }}>
                      <input type="checkbox" checked={x.keep} onChange={(e) => setPick(p.id, pickOf(p).map((y, j) => (j === i ? { ...y, keep: e.target.checked } : y)))} style={{ width: 22, height: 22 }} />
                      <input value={x.name} onChange={(e) => setPick(p.id, pickOf(p).map((y, j) => (j === i ? { ...y, name: e.target.value } : y)))} style={{ ...field, minHeight: 40 }} />
                      {x.quantity > 1 ? <span className="t-mono-sm">×{x.quantity}</span> : null}
                    </label>
                  ))}
                  <div style={{ display: 'flex', gap: 8, marginTop: 6 }}>
                    <button type="button" className="btn ghost" disabled={busy} onClick={() => void ignorePc(p)} style={{ flex: 1, minHeight: 44 }}>{t('eq_pc_ignore')}</button>
                    <button type="button" className="btn primary" disabled={busy || !pickOf(p).some((x) => x.keep)} onClick={() => void addFromPc(p)} style={{ flex: 1, minHeight: 44 }}>
                      {t('eq_add_n').replace('{n}', String(pickOf(p).filter((x) => x.keep).length))}
                    </button>
                  </div>
                </>
              )}
            </section>
          ))}
        </PhoneSheet>
      ) : null}
    </div>
  )
}
