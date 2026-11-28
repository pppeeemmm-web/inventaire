'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useI18n } from '@/lib/i18n/context'
import type { DictKey } from '@/lib/i18n/dictionary'
import { parseWorkIdFromScanText } from '@/lib/mobile/parse-work-id-from-scan'
import { parsePlaceFromScanText, type PlaceRef } from '@/lib/mobile/parse-place-from-scan'
import { queueAdd, queueAll, queueRemove, type QueuedScan } from '@/lib/mobile/scan-queue'
import { placeHeader, resolvePlaceRef, sendPlaceScans, type ScanAnswer } from '@/app/atelier/(portal)/stock/place-actions'
import { FieldHubBackLink } from '@/components/shared/FieldHubBackLink'
import { useMediaQuery } from '@/lib/useMediaQuery'

type Mode = 'open' | 'store' | 'out'
type Detector = { detect: (v: HTMLVideoElement) => Promise<{ rawValue?: string }[]> }
type Target = { id: number; label: string; path: string }
/** A line on screen: waiting on the phone, or answered by the server. */
type Line = QueuedScan & { state: 'waiting' | 'sending' | 'saved' | 'already' | 'refused'; note?: string }

const SAME_SCAN_MS = 2500
/**
 * « Ranger » / « Sortir » (works into and out of boxes) stay off until the screens that show a work's place can read a
 * box: the work card « Où », the Œuvres list column, reports and the Carte look the place up among places linked to a
 * person, and the studio stage rule (oeuvre_location_by_stage) may move a work back out of a box of another studio.
 * Flow review 2026-11-28, QrLabels.md §20. Built and tested (a refused line, held offline); switch on with that fix.
 */
const SCAN_STORE_LIVE = false
const MODES: Mode[] = SCAN_STORE_LIVE ? ['open', 'store', 'out'] : ['open']

/**
 * The browser's barcode reader where it has one (Chrome on Android / desktop); on an iPhone (no `BarcodeDetector` in
 * Safari's engine, which every iOS browser uses) the open-source ZXing reader shipped with the app, its `.wasm` served
 * by our own site (`public/zxing/`), loaded only here. QrLabels.md §10, §14.
 */
async function makeDetector(): Promise<Detector> {
  type BDType = (new (opts: { formats: string[] }) => Detector) & { getSupportedFormats?: () => Promise<string[]> }
  const native = (window as unknown as { BarcodeDetector?: BDType }).BarcodeDetector
  if (native) {
    const formats = (await native.getSupportedFormats?.().catch(() => [])) ?? []
    if (!formats.length || formats.includes('qr_code')) return new native({ formats: ['qr_code', 'code_128', 'code_39', 'ean_13'] })
  }
  const m = await import('barcode-detector/ponyfill')
  m.prepareZXingModule({
    overrides: {
      locateFile: (path: string, prefix: string) => (path.endsWith('.wasm') ? `/zxing/zxing_reader-${m.ZXING_WASM_VERSION}.wasm` : prefix + path),
    },
  })
  return new m.BarcodeDetector({ formats: ['qr_code', 'code_128', 'code_39', 'ean_13'] })
}

/** A short beep on each scan (the iPhone has no vibration from a web page). */
function beep(ok: boolean) {
  try {
    const AC = (window as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext }).AudioContext
      ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!AC) return
    const ctx = new AC()
    const o = ctx.createOscillator()
    const g = ctx.createGain()
    o.frequency.value = ok ? 1320 : 330
    g.gain.value = 0.08
    o.connect(g); g.connect(ctx.destination)
    o.start(); o.stop(ctx.currentTime + 0.09)
    o.onended = () => void ctx.close()
    navigator.vibrate?.(ok ? 40 : [60, 40, 60])
  } catch (e) {
    // eslint-disable-next-line pem-i18n/no-silent-catch -- a missing beep is harmless; the line on screen says it
    console.warn('scan beep', e)
  }
}

export default function AtelierScanPage() {
  const { t } = useI18n()
  const router = useRouter()
  const narrow = useMediaQuery('(max-width: 767px)')
  const videoRef = useRef<HTMLVideoElement>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const timerRef = useRef<number | null>(null)
  const lastScan = useRef<{ raw: string; at: number }>({ raw: '', at: 0 })
  const [manualId, setManualId] = useState('')
  const [hint, setHint] = useState('')
  const [scanning, setScanning] = useState(false)
  const [mode, setMode] = useState<Mode>('open')
  const [target, setTarget] = useState<Target | null>(null)
  const [lines, setLines] = useState<Line[]>([])
  const [online, setOnline] = useState(true)
  const sendingRef = useRef(false)
  const modeRef = useRef<Mode>('open')
  const targetRef = useRef<Target | null>(null)
  const linesRef = useRef<Line[]>([])
  modeRef.current = mode
  targetRef.current = target
  linesRef.current = lines

  const stopCamera = useCallback(() => {
    if (timerRef.current != null) { window.clearTimeout(timerRef.current); timerRef.current = null }
    streamRef.current?.getTracks().forEach((tr) => tr.stop())
    streamRef.current = null
    if (videoRef.current) videoRef.current.srcObject = null
    setScanning(false)
  }, [])

  const reasonText = useCallback((a: ScanAnswer, names: Record<number, string>): string => {
    const key = `scanq_reason_${a.reason ?? 'other'}` as DictKey
    const txt = t(key)
    return (txt === key ? t('scanq_reason_other') : txt).replace('{place}', a.place_id != null ? (names[a.place_id] ?? `#${a.place_id}`) : '—')
  }, [t])

  /** Sends what waits on the phone; each answered line leaves the phone's list (principle 3: one answer per line). */
  const flush = useCallback(async () => {
    if (sendingRef.current) return
    const waiting = await queueAll().catch(() => [] as QueuedScan[])
    if (!waiting.length) return
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return
    sendingRef.current = true
    setLines((ls) => ls.map((l) => (waiting.some((w) => w.line === l.line) ? { ...l, state: 'sending' } : l)))
    const r = await sendPlaceScans(waiting.map(({ line, work_id, place_id, scanned_at }) => ({ line, work_id, place_id, scanned_at })))
      .catch(() => ({ error: 'network' as const }))
    sendingRef.current = false
    if ('error' in r) {
      setLines((ls) => ls.map((l) => (l.state === 'sending' ? { ...l, state: 'waiting' } : l)))
      if (r.error !== 'network') setHint(t('scanq_send_error'))
      return
    }
    const byLine = new Map(r.rows.map((a) => [a.line, a]))
    await queueRemove([...byLine.keys()]).catch(() => undefined)
    setLines((ls) => {
      const known = new Set(ls.map((l) => l.line))
      // Lines left from an earlier visit (sent now) show too.
      const extra: Line[] = waiting.filter((w) => !known.has(w.line)).map((w) => ({ ...w, state: 'waiting' }))
      return [...ls, ...extra].map((l) => {
        const a = byLine.get(l.line)
        if (!a) return l
        const placeName = (id: number | null | undefined) => (id != null ? (r.names[id] ?? `#${id}`) : '')
        if (a.outcome === 'moved') return { ...l, state: 'saved', note: a.was != null ? t('scanq_was').replace('{place}', placeName(a.was)) : undefined }
        if (a.outcome === 'taken_out') return { ...l, state: 'saved', note: t('scanq_out_of').replace('{place}', placeName(a.home_place_id)) }
        if (a.outcome === 'already_there' || a.outcome === 'already_out') return { ...l, state: 'already' }
        return { ...l, state: 'refused', note: reasonText(a, r.names) }
      })
    })
  }, [t, reasonText])

  // Lines left on the phone from an earlier visit: show them and send them when there is network.
  useEffect(() => {
    void queueAll().then((ws) => {
      if (ws.length) setLines(ws.map((w) => ({ ...w, state: 'waiting' })))
      void flush()
    }).catch(() => undefined)
    const up = () => { setOnline(true); void flush() }
    const down = () => setOnline(false)
    setOnline(navigator.onLine !== false)
    window.addEventListener('online', up)
    window.addEventListener('offline', down)
    return () => { window.removeEventListener('online', up); window.removeEventListener('offline', down); stopCamera() }
  }, [flush, stopCamera])

  const setTargetFrom = useCallback(async (ref: PlaceRef): Promise<boolean> => {
    // With network: the place's code and path. Without: a place QR still carries its id, the name comes later.
    if ('id' in ref && typeof navigator !== 'undefined' && navigator.onLine === false) {
      setTarget({ id: ref.id, label: `#${ref.id}`, path: '' }); return true
    }
    const r = 'id' in ref ? { id: ref.id, gone: null } : await resolvePlaceRef(ref.code).catch(() => ({ error: 'network' as const }))
    if ('error' in r) { setHint(r.error === 'network' ? t('scanq_code_offline') : t('scanq_place_unknown')); return false }
    const h = await placeHeader(r.id).catch(() => ({ error: 'network' as const }))
    if ('error' in h) {
      if (h.error === 'network') { setTarget({ id: r.id, label: `#${r.id}`, path: '' }); return true }
      setHint(t('scanq_place_not_studio')); return false
    }
    setTarget(h)
    return true
  }, [t])

  const addLine = useCallback(async (workId: number) => {
    const m = modeRef.current
    const tg = targetRef.current
    if (m === 'store' && !tg) { setHint(t('scanq_scan_place_first')); beep(false); return }
    const placeId = m === 'out' ? null : tg!.id
    // The same work for the same place, still waiting: one line is enough.
    if (linesRef.current.some((l) => l.work_id === workId && l.place_id === placeId && (l.state === 'waiting' || l.state === 'sending'))) return
    const scan: QueuedScan = {
      line: crypto.randomUUID(), work_id: workId, place_id: placeId,
      target: m === 'out' ? t('scanq_out') : tg!.label, scanned_at: new Date().toISOString(),
    }
    try {
      await queueAdd(scan)
    } catch (e) {
      // eslint-disable-next-line pem-i18n/no-silent-catch -- said on screen: this browser cannot keep the line
      console.warn('scan queue', e)
      setHint(t('scanq_no_storage'))
      beep(false)
      return
    }
    beep(true)
    setHint('')
    setLines((ls) => [{ ...scan, state: 'waiting' }, ...ls])
    void flush()
  }, [t, flush])

  /** One read (camera or typed): a place sets the target (Ranger) or opens it; a work opens or becomes a line. */
  const handleText = useCallback(async (raw: string): Promise<'stop' | 'go'> => {
    const place = parsePlaceFromScanText(raw)
    const workId = place && 'id' in place && /\/atelier\/p\//.test(raw) ? null : parseWorkIdFromScanText(raw)
    const m = modeRef.current
    if (m === 'open') {
      if (workId != null) { stopCamera(); router.push(`/atelier/inventory?work=${workId}`); return 'stop' }
      if (place) { stopCamera(); router.push(`/atelier/p/${'id' in place ? place.id : encodeURIComponent(place.code)}`); return 'stop' }
      setHint(t('scan_not_found')); return 'go'
    }
    if (workId != null) { await addLine(workId); return 'go' }
    if (place) {
      if (m === 'out') { setHint(t('scanq_out_no_place')); return 'go' }
      if (await setTargetFrom(place)) beep(true)
      return 'go'
    }
    setHint(t('scan_not_found'))
    return 'go'
  }, [router, stopCamera, t, addLine, setTargetFrom])

  async function startCamera() {
    setHint('')
    setScanning(true)
    let detector: Detector
    try {
      detector = await makeDetector()
    } catch (e) {
      // eslint-disable-next-line pem-i18n/no-silent-catch -- said on screen; typing the number still works
      console.warn('scan reader', e)
      setHint(t('scan_no_barcode')); setScanning(false); return
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false })
      streamRef.current = stream
      const video = videoRef.current
      if (!video) return
      video.srcObject = stream
      await video.play()
      // A timer, not requestAnimationFrame: ~4 reads a second is plenty and keeps the phone cool.
      const tick = async () => {
        if (!streamRef.current) return
        if (video.videoWidth) {
          try {
            const codes = await detector.detect(video)
            const raw = codes[0]?.rawValue?.trim()
            const now = Date.now()
            if (raw && !(raw === lastScan.current.raw && now - lastScan.current.at < SAME_SCAN_MS)) {
              lastScan.current = { raw, at: now }
              if ((await handleText(raw)) === 'stop') return
            }
          } catch (e) {
            // eslint-disable-next-line pem-i18n/no-silent-catch -- one unreadable frame; the next one is tried
            console.debug('scan frame', e)
          }
        }
        timerRef.current = window.setTimeout(() => void tick(), 250)
      }
      void tick()
    } catch (e) {
      // eslint-disable-next-line pem-i18n/no-silent-catch -- said on screen (camera refused or missing)
      console.warn('scan camera', e)
      setHint(t('scanq_no_camera'))
      setScanning(false)
    }
  }

  function onManualSubmit(e: React.FormEvent) {
    e.preventDefault()
    const v = manualId
    setManualId('')
    void handleText(v)
  }

  const finish = async () => {
    await flush()
    // Answered lines go; lines still waiting stay on the phone and on screen.
    setLines((ls) => ls.filter((l) => l.state === 'waiting' || l.state === 'sending'))
    setTarget(null)
    setMode('open')
  }

  const waitingCount = lines.filter((l) => l.state === 'waiting' || l.state === 'sending').length
  const stateColor: Record<Line['state'], string> = { waiting: 'var(--tx3)', sending: 'var(--tx3)', saved: 'var(--ok, #3d7a3d)', already: 'var(--tx3)', refused: 'var(--rust)' }

  return (
    <div
      data-testid="atelier-scan-root"
      style={{
        minHeight: '100dvh',
        display: 'flex',
        flexDirection: 'column',
        background: 'var(--bg0)',
        padding: narrow
          ? 'max(12px, env(safe-area-inset-top)) max(16px, env(safe-area-inset-right)) max(20px, env(safe-area-inset-bottom)) max(16px, env(safe-area-inset-left))'
          : 32,
        gap: 14,
        maxWidth: 560,
        margin: '0 auto',
        boxSizing: 'border-box',
        width: '100%',
      }}
    >
      <div className="row between" style={{ alignItems: 'center', gap: 12 }}>
        <button type="button" className="btn ghost sm" style={{ minHeight: 44 }} onClick={() => router.back()}>
          ← {t('back')}
        </button>
        <div className="t-eyebrow" style={{ color: 'var(--ac)' }}>
          {t('scan_page_title')}
        </div>
      </div>

      {MODES.length > 1 ? <div role="tablist" aria-label={t('scanq_modes')} style={{ display: 'flex', gap: 6 }} data-testid="scan-modes">
        {MODES.map((m) => (
          <button
            key={m}
            type="button"
            role="tab"
            aria-selected={mode === m}
            className={mode === m ? 'btn primary sm' : 'btn ghost sm'}
            style={{ flex: 1, minHeight: 44 }}
            onClick={() => { setMode(m); setHint(''); if (m !== 'store') setTarget(null) }}
          >
            {t(`scanq_mode_${m}` as DictKey)}
          </button>
        ))}
      </div> : null}
      <p className="t-mono-sm" style={{ color: 'var(--tx3)', lineHeight: 1.5, margin: 0 }}>{t(`scanq_hint_${mode}` as DictKey)}</p>

      {mode === 'store' ? (
        <div data-testid="scan-target" style={{ border: '1px solid var(--bd)', borderRadius: 10, padding: '8px 12px', minHeight: 52, background: 'var(--bg1)' }}>
          {target ? (
            <>
              <div style={{ fontWeight: 600 }}>{t('scanq_into').replace('{place}', target.label)}</div>
              {target.path ? <div className="t-mono-sm" style={{ color: 'var(--tx3)' }}>{target.path}</div> : null}
            </>
          ) : <div className="t-mono-sm" style={{ color: 'var(--tx3)' }}>{t('scanq_scan_place_first')}</div>}
        </div>
      ) : null}

      <div style={{ border: '1px solid var(--bd)', borderRadius: 8, overflow: 'hidden', background: '#000' }}>
        <video ref={videoRef} muted playsInline style={{ width: '100%', display: 'block', maxHeight: 'min(42dvh, 320px)' }} />
      </div>

      <div className="row gap-sm" style={{ flexWrap: 'wrap' }}>
        <button type="button" className="btn primary" style={{ minHeight: 44 }} onClick={() => void startCamera()} disabled={scanning}>
          {scanning ? t('scanq_camera_on') : t('scan_start_camera')}
        </button>
        <button type="button" className="btn ghost sm" style={{ minHeight: 44 }} onClick={stopCamera}>
          {t('cancel')}
        </button>
      </div>

      {hint ? <div role="status" className="t-mono-sm" style={{ color: 'var(--rust)' }}>{hint}</div> : null}

      {lines.length ? (
        <section data-testid="scan-lines">
          {waitingCount ? (
            <div role="status" style={{ border: '1px solid var(--mid, #b07a12)', borderRadius: 10, padding: '8px 12px', marginBottom: 8 }}>
              <strong>{t('scanq_waiting_n').replace('{n}', String(waitingCount))}</strong>
              <span className="t-mono-sm" style={{ display: 'block', color: 'var(--tx3)' }}>{online ? t('scanq_waiting_online') : t('scanq_waiting_offline')}</span>
            </div>
          ) : null}
          <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
            {lines.map((l) => (
              <li key={l.line} style={{ display: 'flex', gap: 10, alignItems: 'center', minHeight: 48, borderBottom: '1px solid var(--bd)' }}>
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span style={{ display: 'block' }}>#{l.work_id} → {l.target}</span>
                  {l.note ? <span className="t-mono-sm" style={{ display: 'block', color: 'var(--tx3)', overflowWrap: 'anywhere' }}>{l.note}</span> : null}
                </span>
                <span className="t-mono-sm" style={{ color: stateColor[l.state], flexShrink: 0 }}>{t(`scanq_state_${l.state}` as DictKey)}</span>
              </li>
            ))}
          </ul>
          <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
            <button type="button" className="btn ghost" style={{ flex: 1, minHeight: 44 }} disabled={!waitingCount} onClick={() => void flush()}>{t('scanq_send_now')}</button>
            <button type="button" className="btn primary" style={{ flex: 1, minHeight: 44 }} onClick={() => void finish()}>{t('scanq_finish')}</button>
          </div>
        </section>
      ) : null}

      <form onSubmit={onManualSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 4 }}>
        <label className="t-label" style={{ fontSize: 11 }} htmlFor="scan-manual">
          {t('scanq_manual_label')}
        </label>
        <input
          id="scan-manual"
          value={manualId}
          onChange={(e) => setManualId(e.target.value)}
          autoCapitalize="characters"
          autoCorrect="off"
          spellCheck={false}
          placeholder={t('scanq_manual_ph')}
          style={{ padding: '12px 14px', border: '1px solid var(--bd)', borderRadius: 4, background: 'var(--bg1)', color: 'var(--tx)', fontSize: 16 }}
        />
        <button type="submit" className="btn primary" style={{ minHeight: 44 }}>
          {t('scan_go')}
        </button>
      </form>

      <FieldHubBackLink />
    </div>
  )
}
