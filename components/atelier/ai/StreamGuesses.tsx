'use client'

// Bureau IA, « À vérifier » — the stream colours the PC guessed (StreamDecide.md §4; Pem 30/11: « I'll trust your
// guesses, but I will be able to change them »; « everything the AI processes shows in the Bureau IA »). Nothing to
// accept: a guess already counts. Each row: the item (a link to its day), what was guessed and why, the colour it shows
// now as three taps — the same chips and door as the stream's box; a tap saves at once with « Enregistré · Annuler »
// (Kaizen #72, Pem 30/11: « Do I need a box… when I can do it inline with a confirmation ») — « Aucune couleur » and « Vu »
// (Kaizen #70, Pem 2026-11-30: « I confirm, change, and it's done, we forget about it »): a reviewed guess leaves the list,
// its colour stays. A change counts as reviewed too: the row leaves a few seconds after the last one (time to add a second
// colour or undo). « Tout est vu » marks the rows shown, never the older pages.
// Its own piece (the AI desk places it inside « À vérifier »): it reads its guesses itself (loadStreamGuesses), renders
// nothing when there are none, and calls `onDone` after a change so the desk may read itself again.
import { useCallback, useEffect, useRef, useState } from 'react'
import { useI18n } from '@/lib/i18n/context'
import { toast } from '@/lib/ui/toast'
import { STREAM_COLOUR, type Stream } from '@/lib/journal/streams'
import { setStreamMark } from '@/app/atelier/(portal)/journal/stream-mark-actions'
import { loadStreamGuesses, markStreamGuessesSeen, type StreamGuess } from '@/app/atelier/(portal)/ai/stream-guess-actions'
import { ClampedText } from '@/components/journal/ClampedText'
import { StreamChips, StreamSavedLine, useInstantStreams, type StreamSaveResult } from '@/components/journal/StreamPicker'

/** A changed row stays this long after the last change (a second colour, « Annuler »), then leaves as seen. */
const LEAVE_MS = 5000

const LABEL: Record<Stream, 'js_stream_creation' | 'js_stream_business' | 'js_stream_operations'> = {
  creation: 'js_stream_creation',
  business: 'js_stream_business',
  operations: 'js_stream_operations',
}
const KIND = { note: 'ai_stream_kind_note', voice: 'ai_stream_kind_voice', scan: 'ai_stream_kind_scan', research: 'ai_stream_kind_research' } as const
const same = (a: readonly Stream[], b: readonly Stream[]) => a.length === b.length && a.every((s) => b.includes(s))

function Chips({ streams }: { streams: Stream[] }) {
  const { t } = useI18n()
  if (!streams.length) return <span>{t('sm_none')}</span>
  return (
    <span style={{ display: 'inline-flex', gap: 4, flexWrap: 'wrap' }}>
      {streams.map((s) => (
        <span
          key={s}
          style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 12, padding: '1px 8px', borderRadius: 999, border: `1px solid ${STREAM_COLOUR[s]}`, background: `color-mix(in srgb, ${STREAM_COLOUR[s]} 16%, transparent)` }}
        >
          <i style={{ width: 7, height: 7, borderRadius: '50%', display: 'inline-block', background: STREAM_COLOUR[s] }} />
          {t(LABEL[s])}
        </span>
      ))}
    </span>
  )
}

function Row({ g, onSaved, onSeen }: { g: StreamGuess; onSaved: (jobId: number, now: StreamGuess['now']) => void; onSeen: (jobId: number) => void }) {
  const { t, lang } = useI18n()
  const [seenBusy, setSeenBusy] = useState(false)
  const markedSeen = useRef(false)
  const leave = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(() => () => {
    if (leave.current) clearTimeout(leave.current)
  }, [])
  const day = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString(lang === 'en' ? 'en-GB' : 'fr-FR', { timeZone: 'UTC', day: 'numeric', month: 'short' })
  const save = useCallback(
    async (next: Stream[]): Promise<StreamSaveResult> => {
      // A tap while the row was about to leave: it stays until this save is told.
      if (leave.current) clearTimeout(leave.current)
      const r = await setStreamMark(g.key, next)
      if ('error' in r) {
        if (r.error === 'nothing') return 'nothing'
        toast.error(t(r.error === 'not_found' ? 'sm_err_not_found' : 'sm_err_other'))
        return null
      }
      onSaved(g.jobId, r.marks.shown)
      // Changed = reviewed (#70). If that mark fails, the colour is saved all the same and the row stays.
      if (!markedSeen.current) {
        const seen = await markStreamGuessesSeen([g.jobId])
        if ('error' in seen && seen.error !== 'gone') toast.error(t('ai_stream_seen_err'))
        else markedSeen.current = true
      }
      if (leave.current) clearTimeout(leave.current)
      if (markedSeen.current) leave.current = setTimeout(() => onSeen(g.jobId), LEAVE_MS)
      return r.state
    },
    [g.key, g.jobId, onSaved, onSeen, t],
  )
  const s = useInstantStreams(g.now?.streams ?? g.guessed, save)
  const busy = s.busy || seenBusy
  const text = g.item?.text ?? ''
  const href = g.item?.href ?? null
  const changed = !same(s.current, g.guessed)
  const seenOne = async () => {
    if (leave.current) clearTimeout(leave.current)
    if (markedSeen.current) return onSeen(g.jobId)
    setSeenBusy(true)
    const r = await markStreamGuessesSeen([g.jobId])
    setSeenBusy(false)
    if ('error' in r && r.error !== 'gone') {
      toast.error(t('ai_stream_seen_err'))
      return
    }
    onSeen(g.jobId)
  }
  return (
    <div data-testid={`ai-guess-${g.jobId}`} style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) auto', gap: '4px 12px', padding: '10px 12px', borderTop: '1px solid var(--bd)', alignItems: 'center' }}>
      <div style={{ minWidth: 0, display: 'grid', gap: 4 }}>
        {g.item ? (
          <ClampedText text={g.item.text}>
            {(clamp, id) => (
              <a id={id} data-clamp="" data-testid={`ai-guess-text-${g.jobId}`} href={href ?? undefined} style={{ color: 'var(--tx)', ...clamp }}>
                « {text} »
              </a>
            )}
          </ClampedText>
        ) : (
          <span style={{ color: 'var(--tx3)' }}>{t('ai_stream_gone')}</span>
        )}
        <span style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', fontSize: 12, color: 'var(--tx3)' }}>
          {g.item ? <span>{t(KIND[g.item.kind])}{g.item.day ? ` · ${day(g.item.day)}` : ''}</span> : null}
          {!g.item ? <Chips streams={g.guessed} /> : null}
          {changed && g.item ? (
            <span data-testid={`ai-guess-changed-${g.jobId}`} style={{ display: 'inline-flex', gap: 4, alignItems: 'center' }}>
              {t('ai_stream_guessed')} <Chips streams={g.guessed} />
            </span>
          ) : null}
        </span>
      </div>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
        <button type="button" className="btn ghost sm" data-testid={`ai-guess-seen-${g.jobId}`} style={{ minHeight: 44 }} disabled={busy} onClick={() => void seenOne()}>
          {t('ai_stream_seen')}
        </button>
      </div>
      {g.item ? (
        <div style={{ gridColumn: '1 / -1', display: 'grid', gap: 6 }}>
          {/* The colours themselves are the control (#72): a tap saves at once. */}
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
            <div style={{ flex: '1 1 260px', minWidth: 0, maxWidth: 420 }}>
              <StreamChips value={s.current} busy={busy} onChange={(next) => void s.change(next)} testId={`ai-guess-chip-${g.jobId}`} />
            </div>
            {s.current.length ? (
              <button type="button" className="btn ghost sm" data-testid={`ai-guess-none-${g.jobId}`} style={{ minHeight: 44 }} disabled={busy} onClick={() => void s.change([])}>
                {t('sm_none')}
              </button>
            ) : null}
          </div>
          <StreamSavedLine saved={s.saved} current={s.current} busy={busy} onUndo={() => void s.undo()} testId={`ai-guess-saved-${g.jobId}`} />
        </div>
      ) : null}
      {g.why ? (
        <div style={{ gridColumn: '1 / -1', fontSize: 12, color: 'var(--tx3)', overflowWrap: 'anywhere' }}>
          {t('ai_stream_why')} {g.why}
        </div>
      ) : null}
    </div>
  )
}

/** The fold under « À vérifier »: closed at first (side sections start collapsed); nothing when there is no guess. */
export function StreamGuesses({ onDone }: { onDone?: () => void }) {
  const { t } = useI18n()
  const [items, setItems] = useState<StreamGuess[]>([])
  const [next, setNext] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const load = useCallback(async () => {
    const r = await loadStreamGuesses(null)
    if ('error' in r) return // not an admin, or the read failed (logged on the server): nothing to show
    setItems(r.items)
    setNext(r.next)
  }, [])
  useEffect(() => void load(), [load])
  // From the latest list: a row's leave timer (#72) runs seconds after its render, while « Vu », another row or
  // « Plus anciennes » may have changed the list meanwhile.
  const gone = useCallback((id: number) => setItems((cur) => cur.filter((x) => x.jobId !== id)), [])
  const emptied = useRef(false)
  useEffect(() => {
    if (items.length) {
      emptied.current = false
      return
    }
    if (next && !emptied.current) {
      emptied.current = true
      void load()
    }
  }, [items.length, next, load])
  if (!items.length) return null
  // A reviewed row leaves; no desk read again (no desk count holds a guess — principle 6). The last row shown gone
  // while older guesses wait → the next ones are read, so the fold never looks finished when it is not.
  /** The rows shown (never the older pages not loaded), by 60 (the door's cap); then the first page is read again. */
  const allSeen = async () => {
    setBusy(true)
    const ids = items.map((x) => x.jobId)
    let n = 0
    let failed = false
    for (let i = 0; i < ids.length; i += 60) {
      const r = await markStreamGuessesSeen(ids.slice(i, i + 60))
      if ('ok' in r) n += r.ids.length
      else if (r.error !== 'gone') failed = true
    }
    await load()
    setBusy(false)
    if (failed) toast.error(t('ai_stream_seen_err'))
    else toast.success(t('ai_stream_seen_n').replace('{n}', String(n)))
  }
  const more = async () => {
    if (!next) return
    setBusy(true)
    const r = await loadStreamGuesses(next)
    setBusy(false)
    if ('error' in r) {
      toast.error(t('sm_err_other'))
      return
    }
    setItems((cur) => [...cur, ...r.items])
    setNext(r.next)
  }
  return (
    <details data-testid="ai-desk-guesses" style={{ marginTop: 10, border: '1px solid var(--bd)', borderRadius: 10, overflow: 'hidden' }}>
      <summary style={{ minHeight: 44, display: 'flex', alignItems: 'center', gap: 8, padding: '0 12px', cursor: 'pointer', background: 'var(--bg1)', fontWeight: 600 }}>
        {t('ai_stream_group').replace('{n}', String(items.length) + (next ? '+' : ''))}
      </summary>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', padding: '8px 12px' }}>
        <p style={{ margin: 0, flex: '1 1 220px', fontSize: 13, color: 'var(--tx2)' }}>{t('ai_stream_intro')}</p>
        <button type="button" className="btn ghost sm" data-testid="ai-guess-all-seen" style={{ minHeight: 44 }} disabled={busy} onClick={() => void allSeen()}>
          {t('ai_stream_all_seen').replace('{n}', String(items.length))}
        </button>
      </div>
      {items.map((g) => (
        <Row
          key={g.jobId}
          g={g}
          onSaved={(id, now) => {
            setItems((cur) => cur.map((x) => (x.jobId === id ? { ...x, now } : x)))
            onDone?.()
          }}
          onSeen={gone}
        />
      ))}
      {next ? (
        <div style={{ padding: '10px 12px', borderTop: '1px solid var(--bd)' }}>
          <button type="button" className="btn ghost sm" style={{ minHeight: 44 }} disabled={busy} onClick={() => void more()}>
            {t('ai_stream_more')}
          </button>
        </div>
      ) : null}
    </details>
  )
}
