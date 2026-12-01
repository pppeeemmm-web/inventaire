'use client'

// « Sur ce PC » — the iPhone's photos synced to this PC (Syncthing / Synctrain), readied by the PC agent
// (scripts/ai-agent/tray.mjs) in the folder PEM-Tray: previews, 2100 px copies, tray.json. Design
// docs/archive/design/2026-11-23/JournalDesk.md §6. The page reads that folder through Chrome's folder access (linked
// once, kept by Chrome); nothing leaves the PC until Pem ticks photos and clicks « Mettre sur ce jour », which
// sends each copy through the same door as a paste (`putImageOnDay`, one-time id = the agent's id from the
// original file's bytes). What was sent or set aside is remembered here (IndexedDB, this PC only).

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'

import { useI18n } from '@/lib/i18n/context'
import { toast } from '@/lib/ui/toast'
import { MAIN_ACTION_STYLE } from '@/lib/ui/main-action'
import { doorErrorText, putImageOnDay } from '@/components/journal/DeskImageCapture'
import { trayAlreadyInJournal } from '@/app/atelier/(portal)/journal/tray-actions'

/* ── what the agent writes (tray.json) ── */
/** The photo's own data as tray.mjs reads it (EXIF of the original file; `taken` = the phone's clock, Paris). */
export type TrayMeta = { taken?: string | null; camera?: string | null; lens?: string | null; fnumber?: string | null; exposure?: string | null; iso?: string | null; gps?: { lat: number; lon: number } | null }
export type TrayItem = { id: string; rel: string; name: string; day: string; dayFrom: 'folder' | 'taken' | 'file'; preview: string; send: string; meta?: TrayMeta | null; w?: number | null; h?: number | null }

/** tray.json's meta → the door's `meta` field (journal_step_b2.sql: the place goes to its admin-only row). */
export function trayMetaForDoor(it: TrayItem): Record<string, unknown> | null {
  const m = it.meta ?? {}
  const num = (v: string | null | undefined) => {
    if (!v) return undefined
    const f = /^(\d+)\/(\d+)$/.exec(v.trim())
    const n = f ? Number(f[1]) / Number(f[2]) : Number(v)
    return Number.isFinite(n) ? n : undefined
  }
  // « 2026:06:03 11:17:11 » is Paris wall time: kept as an ISO string without zone (shown as written).
  const t = /^(\d{4}):(\d{2}):(\d{2}) (\d{2}):(\d{2}):(\d{2})/.exec(m.taken ?? '')
  const out: Record<string, unknown> = {
    taken_at: t ? `${t[1]}-${t[2]}-${t[3]}T${t[4]}:${t[5]}:${t[6]}` : undefined,
    model: m.camera || undefined,
    lens: m.lens || undefined,
    f_number: num(m.fnumber),
    exposure: num(m.exposure),
    iso: num(m.iso),
    width: it.w ?? undefined,
    height: it.h ?? undefined,
    file_name: it.name,
    gps: m.gps ?? undefined,
  }
  for (const k of Object.keys(out)) if (out[k] === undefined) delete out[k]
  return Object.keys(out).length ? out : null
}
type TrayFile = { v: number; from: string; updatedAt: string; items: TrayItem[]; failed?: { rel: string; reason: string }[] }

/* ── Chrome's folder access (not in TypeScript's DOM types yet) ── */
type PermState = 'granted' | 'denied' | 'prompt'
type DirHandle = {
  name: string
  getFileHandle(name: string): Promise<{ getFile(): Promise<File> }>
  getDirectoryHandle(name: string): Promise<DirHandle>
  queryPermission(o: { mode: 'read' }): Promise<PermState>
  requestPermission(o: { mode: 'read' }): Promise<PermState>
}
type PickerWindow = Window & { showDirectoryPicker?: (o?: { id?: string; mode?: 'read'; startIn?: 'desktop' }) => Promise<DirHandle> }

/* ── this PC's memory: the linked folder, what was sent, what was set aside ── */
const DB = 'pem-pc-tray-v1'
function kv<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest): Promise<T> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open(DB, 1)
    open.onupgradeneeded = () => open.result.createObjectStore('kv')
    open.onerror = () => reject(open.error)
    open.onsuccess = () => {
      const db = open.result
      const req = fn(db.transaction('kv', mode).objectStore('kv'))
      req.onsuccess = () => {
        resolve(req.result as T)
        db.close()
      }
      req.onerror = () => {
        reject(req.error)
        db.close()
      }
    }
  })
}
const kvGet = <T,>(k: string) => kv<T | undefined>('readonly', (s) => s.get(k))
const kvSet = (k: string, v: unknown) => kv<unknown>('readwrite', (s) => s.put(v, k))

async function readPath(dir: DirHandle, rel: string): Promise<File> {
  const parts = rel.split('/')
  let d = dir
  for (const p of parts.slice(0, -1)) d = await d.getDirectoryHandle(p)
  return (await d.getFileHandle(parts[parts.length - 1])).getFile()
}

/** On the PC: open the pem-ai: link (one agent pass, which ends with the tray step). Same as Bureau IA. */
export function startAgentHere() {
  // A real link click inside the button's click (Chrome drops a pem-ai: link opened from a hidden frame, Pem 2026-11-28).
  const a = document.createElement('a')
  a.href = 'pem-ai:run'
  a.style.display = 'none'
  document.body.appendChild(a)
  a.click()
  a.remove()
}

export type PcTray = ReturnType<typeof usePcTray>

export function usePcTray(enabled: boolean) {
  const { t } = useI18n()
  const [status, setStatus] = useState<'off' | 'unsupported' | 'none' | 'permission' | 'wrong' | 'sync' | 'ready'>('off')
  const [dir, setDir] = useState<DirHandle | null>(null)
  const [file, setFile] = useState<TrayFile | null>(null)
  const [sent, setSent] = useState<Set<string>>(() => new Set())
  const [dismissed, setDismissed] = useState<Set<string>>(() => new Set())
  const [showOld, setShowOld] = useState(false)

  const read = useCallback(async (d: DirHandle) => {
    try {
      const f = JSON.parse(await (await d.getFileHandle('tray.json')).getFile().then((x) => x.text())) as TrayFile
      // Same list as before (the 10 s re-read): nothing to redraw.
      setFile((cur) => (cur && cur.updatedAt === f.updatedAt ? cur : f))
      setStatus('ready')
      // eslint-disable-next-line pem-i18n/no-silent-catch -- shown: « not PEM-Tray » with what to do
    } catch {
      setStatus('wrong')
    }
  }, [])

  useEffect(() => {
    if (!enabled) return
    if (typeof window === 'undefined' || !(window as PickerWindow).showDirectoryPicker) return void setStatus('unsupported')
    let alive = true
    void (async () => {
      try {
        const [d, s, x] = await Promise.all([kvGet<DirHandle>('dir'), kvGet<string[]>('sent'), kvGet<string[]>('dismissed')])
        if (!alive) return
        setSent(new Set(s ?? []))
        setDismissed(new Set(x ?? []))
        if (!d) return void setStatus('none')
        setDir(d)
        if ((await d.queryPermission({ mode: 'read' })) !== 'granted') return void setStatus('permission')
        await read(d)
        // eslint-disable-next-line pem-i18n/no-silent-catch -- no IndexedDB (private window): the tray asks to link again
      } catch {
        if (alive) setStatus('none')
      }
    })()
    return () => {
      alive = false
    }
  }, [enabled, read])

  /** « Relier le dossier »: Chrome's folder picker (a click). */
  const link = useCallback(async () => {
    const w = window as PickerWindow
    if (!w.showDirectoryPicker) return
    let d: DirHandle
    try {
      // Called on `window` (a detached call is refused by Chrome); opens on the Desktop, where PEM-Tray sits.
      d = await w.showDirectoryPicker({ id: 'pem-tray-desktop', mode: 'read', startIn: 'desktop' })
      // eslint-disable-next-line pem-i18n/no-silent-catch -- shown as a toast (Annuler excepted)
    } catch (e) {
      // Closed with « Annuler »: nothing changes. Anything else is said (it was silent before — Pem 2026-11-23).
      if ((e as Error)?.name !== 'AbortError') toast.error(t('je_err_fmt').replace('{msg}', `${(e as Error)?.name ?? ''} ${(e as Error)?.message ?? String(e)}`))
      return
    }
    // The phone's own folder (« Sync all », Syncthing's `.stfolder` inside) is picked by mistake (Pem 2026-11-23):
    // say which folder is the right one, and keep nothing.
    const isSync = await d.getDirectoryHandle('.stfolder').then(
      () => true,
      () => false,
    )
    if (isSync) return void setStatus('sync')
    setDir(d)
    await read(d)
    try {
      await kvSet('dir', d)
      // eslint-disable-next-line pem-i18n/no-silent-catch -- shown as a toast
    } catch (e) {
      // Linked for this visit; it will ask again next time.
      toast.error(t('je_err_fmt').replace('{msg}', `IndexedDB ${(e as Error)?.message ?? String(e)}`))
    }
  }, [read, t])

  /** « Autoriser »: Chrome asks again after a restart unless « à chaque visite » was chosen (a click). */
  const allow = useCallback(async () => {
    if (!dir) return
    if ((await dir.requestPermission({ mode: 'read' })) === 'granted') await read(dir)
  }, [dir, read])

  // Also when the folder was linked before the agent's first pass (« not PEM-Tray » until tray.json appears).
  const reload = useCallback(async () => {
    if (dir && (status === 'ready' || status === 'wrong')) await read(dir)
  }, [dir, status, read])

  // Latest sets, so two days sending at once never lose each other's ids.
  const sets = useRef({ sent, dismissed })
  sets.current = { sent, dismissed }
  const remember = useCallback(async (key: 'sent' | 'dismissed', change: (cur: Set<string>) => Set<string>) => {
    const next = change(sets.current[key])
    sets.current = { ...sets.current, [key]: next }
    ;(key === 'sent' ? setSent : setDismissed)(next)
    try {
      await kvSet(key, [...next])
      // eslint-disable-next-line pem-i18n/no-silent-catch -- this PC's memory only; the door refuses a double anyway
    } catch {
      /* private window */
    }
  }, [])

  // Photos already in the Journal (put from the phone, another browser, or after this PC's memory was cleared) are
  // not offered again (Kaizen #88): asked once per tray list, only for the days on screen; a failed read changes nothing.
  const asked = useRef<string>('')
  useEffect(() => {
    if (!file) return
    const ids = file.items.filter((it) => !sent.has(it.id) && !dismissed.has(it.id) && it.day >= file.from).map((it) => it.id)
    const key = `${file.updatedAt}:${ids.length}`
    if (!ids.length || asked.current === key) return
    asked.current = key
    void trayAlreadyInJournal(ids).then((r) => {
      if ('ids' in r && r.ids.length) void remember('sent', (cur) => new Set([...cur, ...r.ids]))
    })
  }, [file, sent, dismissed, remember])

  const open = useMemo(() => (file?.items ?? []).filter((it) => !sent.has(it.id) && !dismissed.has(it.id)), [file, sent, dismissed])
  const shown = useMemo(() => open.filter((it) => showOld || it.day >= (file?.from ?? '')), [open, showOld, file])
  const byDay = useMemo(() => {
    const m = new Map<string, TrayItem[]>()
    for (const it of shown) m.set(it.day, [...(m.get(it.day) ?? []), it])
    return m
  }, [shown])

  // One object per change of what it shows (the stream redraws its days when this changes, not on every render).
  return useMemo(
    () => ({
      status,
      file,
      byDay,
      count: shown.length,
      olderCount: open.length - open.filter((it) => it.day >= (file?.from ?? '')).length,
      dismissedItems: (file?.items ?? []).filter((it) => dismissed.has(it.id)),
      showOld,
      setShowOld,
      link,
      allow,
      reload,
      readFile: (rel: string) => (dir ? readPath(dir, rel) : Promise.reject(new Error('no folder'))),
      markSent: (ids: string[]) => remember('sent', (cur) => new Set([...cur, ...ids])),
      dismiss: (ids: string[]) => remember('dismissed', (cur) => new Set([...cur, ...ids])),
      restore: (ids: string[]) => remember('dismissed', (cur) => new Set([...cur].filter((x) => !ids.includes(x)))),
    }),
    [status, file, byDay, shown, open, dismissed, showOld, link, allow, reload, dir, remember],
  )
}

/* ── pictures read from the folder (object URLs, freed when they leave) ── */
function TrayPic({ tray, rel, size, style }: { tray: PcTray; rel: string; size: [number, number]; style?: CSSProperties }) {
  const [src, setSrc] = useState<string | null>(null)
  const readFile = tray.readFile
  useEffect(() => {
    let url: string | null = null
    let alive = true
    void readFile(rel)
      .then((f) => {
        url = URL.createObjectURL(f)
        if (alive) setSrc(url)
        else URL.revokeObjectURL(url)
      })
      // eslint-disable-next-line pem-i18n/no-silent-catch -- a preview gone (next agent pass removes it): grey square
      .catch(() => undefined)
    return () => {
      alive = false
      if (url) URL.revokeObjectURL(url)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rel])
  const box: CSSProperties = { width: size[0], height: size[1], borderRadius: 8, objectFit: 'cover', background: 'var(--bg3)', display: 'block', ...style }
  // eslint-disable-next-line @next/next/no-img-element -- a local file (object URL), not an R2 image
  return src ? <img src={src} alt="" style={box} /> : <span aria-hidden="true" style={box} />
}

/** Under a day's divider: « 📁 3 sur ce PC », and the strip to tick and send. */
export function DayTray({ tray, day, onSaved }: { tray: PcTray; day: string; onSaved: (day: string, id: string, isNew: boolean) => void }) {
  const { t, lang } = useI18n()
  const items = tray.byDay.get(day) ?? []
  const [openStrip, setOpenStrip] = useState(false)
  const [picked, setPicked] = useState<Set<string>>(() => new Set())
  const [busy, setBusy] = useState(false)
  // What the last « Mettre sur ce jour » did, kept on screen (Kaizen #74: a toast alone went unseen and the
  // strip just shrank); « Voir » scrolls to the new photos on the day and flashes them.
  const [lastPut, setLastPut] = useState<{ text: string; ids: string[] } | null>(null)
  // The tile last clicked (Shift + click ticks the series between it and the next click) and the sending progress.
  const [anchor, setAnchor] = useState<string | null>(null)
  const [progress, setProgress] = useState(0)
  if (!items.length && !lastPut) return null
  const dayLabel = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString(lang === 'fr' ? 'fr-FR' : 'en-GB', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' })
  const label = dayLabel(day)
  const toggle = (id: string, range = false) => {
    const a = items.findIndex((x) => x.id === anchor)
    const b = items.findIndex((x) => x.id === id)
    setPicked((cur) => {
      const n = new Set(cur)
      if (range && a >= 0 && b >= 0) {
        // Shift + click: the whole series takes the state the clicked tile is about to get.
        const on = !cur.has(id)
        for (const it of items.slice(Math.min(a, b), Math.max(a, b) + 1)) (on ? n.add(it.id) : n.delete(it.id))
      } else if (n.has(id)) n.delete(id)
      else n.add(id)
      return n
    })
    setAnchor(id)
  }
  const chosen = items.filter((it) => picked.has(it.id))

  const put = async () => {
    if (!chosen.length || busy) return
    setBusy(true)
    let ok = 0
    let already = 0
    let alreadyDay: string | null = null
    let queued = 0
    const done: string[] = []
    const kept: string[] = []
    setProgress(0)
    let lastNew: string | null = null
    const newIds: string[] = []
    for (const it of chosen) {
      setProgress(done.length + kept.length)
      try {
        const blob = await tray.readFile(it.send)
        const res = await putImageOnDay(blob, it.name.replace(/\.[^.]+$/, '.jpg'), day, it.id, trayMetaForDoor(it))
        if ('error' in res) {
          toast.error(`${it.name} — ${doorErrorText(res.error, t)}`)
          kept.push(it.id)
          continue
        }
        done.push(it.id)
        if ('queued' in res) queued++
        else if (res.already) {
          already++
          alreadyDay = res.day
        }
        else {
          ok++
          lastNew = res.id
          newIds.push(String(res.id))
        }
        // eslint-disable-next-line pem-i18n/no-silent-catch -- shown as a toast with the file name
      } catch (e) {
        toast.error(`${it.name} — ${t('je_err_fmt').replace('{msg}', e instanceof Error ? e.message : String(e))}`)
        kept.push(it.id)
      }
    }
    await tray.markSent(done)
    // A photo the door refused stays ticked and on the strip (Kaizen #87: it must not look as if it had gone).
    setPicked(new Set(kept))
    setBusy(false)
    const parts = [ok ? t('jt_put_done').replace('{n}', String(ok)).replace('{day}', label) : '', already ? t('jt_put_already').replace('{n}', String(already)).replace('{day}', alreadyDay ? dayLabel(alreadyDay) : label) : '', queued ? t('jt_put_queued').replace('{n}', String(queued)) : ''].filter(Boolean)
    if (kept.length) parts.push(t('jt_put_kept').replace('{n}', String(kept.length)))
    if (parts.length) {
      if (ok || already || queued) toast.success(parts.join(' · '))
      setLastPut({ text: parts.join(' · '), ids: newIds })
    }
    if (ok) onSaved(day, ok === 1 && lastNew ? lastNew : '', ok === 1)
    // A photo already in the Journal is shown on the day it is really on, not the one clicked.
    else if (alreadyDay) onSaved(alreadyDay, '', false)
  }

  const skip = async () => {
    if (!chosen.length) return void toast.info(t('jt_skip_first'))
    await tray.dismiss(chosen.map((it) => it.id))
    setPicked(new Set())
    toast.info(t('jt_skipped'))
  }

  const showNew = () => {
    const els = (lastPut?.ids ?? []).map((id) => document.querySelector<HTMLElement>(`[data-testid="js-photo-${id}"]`)).filter((el): el is HTMLElement => !!el)
    els[0]?.scrollIntoView({ block: 'center', behavior: 'smooth' })
    for (const el of els) el.animate?.([{ boxShadow: '0 0 0 3px var(--ac)' }, { boxShadow: '0 0 0 3px var(--ac)', offset: 0.7 }, { boxShadow: '0 0 0 0 transparent' }], { duration: 2200 })
  }

  return (
    <div data-testid={`jt-day-${day}`} style={{ margin: '8px 0 0' }}>
      {lastPut ? (
        <div data-testid={`jt-put-result-${day}`} role="status" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, fontSize: 13, color: 'var(--tx2)', margin: '0 0 8px' }}>
          <span>✓ {lastPut.text}</span>
          {lastPut.ids.length ? (
            <button type="button" className="btn ghost sm" onClick={showNew} style={{ minHeight: 32 }}>
              {t('jt_put_see')}
            </button>
          ) : null}
          <button type="button" aria-label={t('jt_close')} onClick={() => setLastPut(null)} style={{ border: 0, background: 'none', color: 'var(--tx3)', cursor: 'pointer', minHeight: 32, minWidth: 32 }}>
            ×
          </button>
        </div>
      ) : null}
      {items.length ? (
        <button
          type="button"
          aria-expanded={openStrip}
          onClick={() => setOpenStrip((v) => !v)}
          data-testid={`jt-chip-${day}`}
          style={{ border: '1px dashed var(--bd2)', borderRadius: 999, padding: '2px 12px', fontSize: 12, color: openStrip ? 'var(--ac)' : 'var(--tx2)', background: 'none', cursor: 'pointer', minHeight: 30 }}
        >
          {t('jt_day_chip').replace('{n}', String(items.length))}
        </button>
      ) : null}
      {openStrip && items.length ? (
        <div style={{ border: '1px dashed var(--bd2)', borderRadius: 10, padding: 10, marginTop: 8, background: 'var(--bg0)' }}>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 8 }}>
            <button type="button" className="btn ghost sm" disabled={busy} onClick={() => setPicked(new Set(items.map((it) => it.id)))} data-testid={`jt-all-${day}`} style={{ minHeight: 36 }}>
              {t('jt_pick_all')}
            </button>
            <button type="button" className="btn ghost sm" disabled={busy || !picked.size} onClick={() => setPicked(new Set())} data-testid={`jt-none-${day}`} style={{ minHeight: 36 }}>
              {t('jt_pick_none')}
            </button>
            <span style={{ fontSize: 12, color: 'var(--tx3)' }}>{t('jt_pick_hint')}</span>
          </div>
          <div style={{ fontSize: 12, color: 'var(--tx3)', marginBottom: 8 }}>{t('jt_day_head').replace('{folder}', items[0].rel.includes('/') ? items[0].rel.split('/')[0] : 'Sync all')}</div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {items.map((it) => {
              const on = picked.has(it.id)
              return (
                <button
                  key={it.id}
                  type="button"
                  aria-pressed={on}
                  title={it.name}
                  onClick={(e) => toggle(it.id, e.shiftKey)}
                  data-testid={`jt-tile-${it.id}`}
                  style={{ position: 'relative', padding: 0, border: `2px solid ${on ? 'var(--ac)' : 'transparent'}`, borderRadius: 10, background: 'none', cursor: 'pointer' }}
                >
                  <TrayPic tray={tray} rel={it.preview} size={[120, 90]} />
                  <span aria-hidden="true" style={{ position: 'absolute', top: 5, left: 5, width: 22, height: 22, borderRadius: '50%', display: 'grid', placeItems: 'center', fontSize: 13, background: on ? 'var(--ac)' : 'rgba(0,0,0,.55)', color: on ? 'var(--onac, #14110a)' : '#fff', border: '1px solid #fff8' }}>
                    ✓
                  </span>
                  {it.dayFrom !== 'folder' ? (
                    <span style={{ position: 'absolute', right: 5, bottom: 4, fontSize: 10, color: '#fff', background: 'rgba(0,0,0,.55)', padding: '0 4px', borderRadius: 3 }}>{t(it.dayFrom === 'taken' ? 'jt_by_taken' : 'jt_by_file')}</span>
                  ) : null}
                </button>
              )
            })}
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginTop: 10 }}>
            <button type="button" className="btn sm" disabled={!chosen.length || busy} onClick={() => void put()} data-testid={`jt-put-${day}`} style={{ minHeight: 36, ...(chosen.length ? MAIN_ACTION_STYLE : {}) }}>
              {busy ? t('jt_put_busy').replace('{done}', String(progress)).replace('{n}', String(chosen.length)) : t('jt_put').replace('{n}', String(chosen.length))}
            </button>
            <button type="button" className="btn ghost sm" disabled={busy} onClick={() => void skip()} style={{ minHeight: 36 }}>
              {t('jt_skip')}
            </button>
          </div>
        </div>
      ) : null}
    </div>
  )
}

/** The side pane (in place of the rail): link / allow the folder, prepare, the days, what was set aside, older. */
export function TrayPane({ tray, onClose, onJump }: { tray: PcTray; onClose: () => void; onJump: (day: string) => void }) {
  const { t, lang } = useI18n()
  const locale = lang === 'fr' ? 'fr-FR' : 'en-GB'
  const day = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString(locale, { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })
  const reload = tray.reload
  // « Écartées » starts folded (Kaizen #78: « collapse the discarded »); a tap opens it.
  const [showDismissed, setShowDismissed] = useState(false)
  const poll = useRef<number | null>(null)
  // While the pane is open, read tray.json again every 10 s (a local file): a pass started here shows up by itself.
  useEffect(() => {
    poll.current = window.setInterval(() => void reload(), 10_000)
    return () => {
      if (poll.current) window.clearInterval(poll.current)
    }
  }, [reload])
  const head: CSSProperties = { fontSize: 11, letterSpacing: '.08em', textTransform: 'uppercase', color: 'var(--tx3)', margin: '16px 0 6px' }
  const muted: CSSProperties = { color: 'var(--tx3)', fontSize: 13, margin: '6px 0' }
  return (
    <div data-testid="jt-pane">
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <h3 style={{ ...head, margin: 0 }}>{t('jt_title')}</h3>
        <button type="button" className="btn ghost sm" onClick={onClose} style={{ marginLeft: 'auto', minHeight: 32 }}>
          {t('jt_close')}
        </button>
      </div>
      <p style={muted}>{t('jt_intro')}</p>
      {tray.status === 'unsupported' ? <p style={muted}>{t('jt_unsupported')}</p> : null}
      {tray.status === 'none' || tray.status === 'wrong' || tray.status === 'sync' ? (
        <>
          {tray.status === 'wrong' ? <p style={{ ...muted, color: 'var(--rust, #d9734a)' }}>{t('jt_wrong_folder')}</p> : null}
          {tray.status === 'sync' ? <p style={{ ...muted, color: 'var(--rust, #d9734a)' }}>{t('jt_sync_folder')}</p> : null}
          <button type="button" className="btn sm" onClick={() => void tray.link()} style={{ ...MAIN_ACTION_STYLE, minHeight: 36 }} data-testid="jt-link">
            {t('jt_link')}
          </button>
          <p style={muted}>{t('jt_link_help')}</p>
        </>
      ) : null}
      {tray.status === 'permission' ? (
        <button type="button" className="btn sm" onClick={() => void tray.allow()} style={{ ...MAIN_ACTION_STYLE, minHeight: 36 }} data-testid="jt-allow">
          {t('jt_allow')}
        </button>
      ) : null}
      <div style={{ marginTop: 10 }}>
        <button
          type="button"
          className="btn ghost sm"
          onClick={() => {
            startAgentHere()
            toast.info(t('jt_prepare_started'))
          }}
          style={{ minHeight: 36 }}
        >
          {t('jt_prepare')}
        </button>
        <p style={muted}>{t('jt_prepare_help')}</p>
      </div>
      {tray.status === 'ready' && tray.file ? (
        <>
          <p style={muted}>
            {t('jt_last').replace('{when}', new Date(tray.file.updatedAt).toLocaleString(locale, { dateStyle: 'short', timeStyle: 'short' }))} · {t('jt_from').replace('{day}', day(tray.file.from))}
            {tray.file.failed?.length ? ` · ${t('jt_failed').replace('{n}', String(tray.file.failed.length))}` : ''}
          </p>
          {tray.count ? (
            [...tray.byDay.entries()].map(([d, items]) => (
              <button key={d} type="button" onClick={() => onJump(d)} style={{ display: 'flex', width: '100%', gap: 8, alignItems: 'center', padding: '8px 0', border: 0, borderBottom: '1px solid var(--bd)', background: 'none', color: 'var(--tx)', cursor: 'pointer', textAlign: 'left', font: 'inherit', fontSize: 13 }}>
                <span style={{ fontWeight: 600 }}>{day(d)}</span>
                <span style={{ marginLeft: 'auto', color: 'var(--tx3)' }}>{items.length}</span>
              </button>
            ))
          ) : (
            <p style={muted}>{t('jt_none')}</p>
          )}
          {tray.olderCount || tray.showOld ? (
            <button type="button" className="btn ghost sm" onClick={() => tray.setShowOld(!tray.showOld)} style={{ minHeight: 32, marginTop: 10 }} data-testid="jt-older">
              {tray.showOld ? t('jt_older_hide') : `${t('jt_older')} (${tray.olderCount})`}
            </button>
          ) : null}
          {tray.dismissedItems.length ? (
            <>
              <button
                type="button"
                aria-expanded={showDismissed}
                onClick={() => setShowDismissed((v) => !v)}
                data-testid="jt-dismissed-toggle"
                style={{ ...head, display: 'flex', alignItems: 'center', gap: 6, border: 0, background: 'none', padding: 0, cursor: 'pointer', minHeight: 44 }}
              >
                <span aria-hidden="true">{showDismissed ? '▾' : '▸'}</span>
                {t('jt_dismissed_toggle').replace('{n}', String(tray.dismissedItems.length))}
              </button>
              {showDismissed ? (
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  {tray.dismissedItems.map((it) => (
                    <span key={it.id} style={{ display: 'inline-flex', flexDirection: 'column', gap: 4, alignItems: 'center' }}>
                      <TrayPic tray={tray} rel={it.preview} size={[72, 54]} style={{ opacity: 0.7 }} />
                      <button type="button" className="btn ghost sm" onClick={() => void tray.restore([it.id])} style={{ minHeight: 28, fontSize: 11, padding: '0 6px' }}>
                        {t('jt_restore')}
                      </button>
                    </span>
                  ))}
                </div>
              ) : null}
            </>
          ) : null}
        </>
      ) : null}
    </div>
  )
}
