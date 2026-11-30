'use client'

// Desk Journal: paste or drop an image onto a day (design docs/design/2026-11-23/JournalDesk.md §4 A, §5).
// Paste (Ctrl+V outside a text field) lands on the day on screen — the day whose divider is pinned at the top;
// a drop lands on the day under the pointer. Same door as the phone (`addInspirationPhoto`), with the day sent
// explicitly; the one-time id is made from the image's bytes, so the same image twice is one photo (the door
// answers `already`). No network → the phone's capture queue keeps it on this PC and sends it later.

import { useCallback, useEffect, useState, type DragEvent, type RefObject } from 'react'
import { useRouter } from 'next/navigation'
import { useI18n } from '@/lib/i18n/context'
import { toast } from '@/lib/ui/toast'
import { addInspirationPhoto, type PhotoLink } from '@/app/atelier/capture/inspiration-actions'
import { readPhotoMeta } from '@/lib/journal/photo-exif'
import { enqueueCapture, isNetworkFailure } from '@/lib/mobile/capture-queue'
import { DOC_CAPTURE_HREF, setPendingCaptureFiles } from '@/lib/pending-capture-files'

const MAX_BYTES = 12 * 1024 * 1024
const MAX_EDGE = 2100
const OK_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif'])
const DAY_SECTION = 'section[id^="js-day-"]'

const isHeic = (f: File) => /^image\/hei[cf]/i.test(f.type) || /\.hei[cf]$/i.test(f.name)
const isPdf = (f: File) => f.type === 'application/pdf' || /\.pdf$/i.test(f.name)

/** What a drag carries, read while it is over the stream (types only: names come with the drop). */
type DragKind = { day: string | null; images: number; pdfs: number }
function dragKindOf(e: DragEvent, day: string | null): DragKind {
  const items = [...(e.dataTransfer.items ?? [])].filter((i) => i.kind === 'file')
  return {
    day,
    images: items.filter((i) => i.type.startsWith('image/') && !/hei[cf]/i.test(i.type)).length,
    pdfs: items.filter((i) => i.type === 'application/pdf').length,
  }
}

/** A UUID made from the image's SHA-256: the same bytes always give the same one-time id. */
async function idFromBytes(blob: Blob): Promise<string> {
  const h = [...new Uint8Array(await crypto.subtle.digest('SHA-256', await blob.arrayBuffer()))].map((b) => b.toString(16).padStart(2, '0')).join('')
  const v = ((parseInt(h[16], 16) & 0x3) | 0x8).toString(16)
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-${v}${h.slice(17, 20)}-${h.slice(20, 32)}`
}

/** Above the door's 12 MB (a big screenshot): scaled to 2100 px JPEG first — the door stores 2100 px anyway. */
async function fitForDoor(file: File): Promise<Blob | null> {
  if (file.size <= MAX_BYTES) return file
  try {
    const bmp = await createImageBitmap(file)
    const k = Math.min(1, MAX_EDGE / Math.max(bmp.width, bmp.height))
    const c = document.createElement('canvas')
    c.width = Math.round(bmp.width * k)
    c.height = Math.round(bmp.height * k)
    c.getContext('2d')?.drawImage(bmp, 0, 0, c.width, c.height)
    const out = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/jpeg', 0.9))
    return out && out.size <= MAX_BYTES ? out : null
    // eslint-disable-next-line pem-i18n/no-silent-catch -- shown by the caller as « too large »
  } catch {
    return null
  }
}

export type PutResult = { ok: true; id: string; day: string; already: boolean } | { queued: true } | { error: string }

/**
 * One image onto one day through the door; the same for a paste, a drop and the PC tray. No network → kept on
 * this PC (the capture queue) and sent later. `id` = the one-time id (from the image's bytes).
 */
export async function putImageOnDay(
  blob: Blob, name: string, day: string, id: string, meta?: Record<string, unknown> | null, links?: PhotoLink[],
): Promise<PutResult> {
  const fd = new FormData()
  fd.set('photo', blob, name)
  fd.set('day', day)
  fd.set('client_id', id)
  // The photo's own data (time taken, phone, place…), read before the image is re-encoded (journal_step_b2.sql).
  const metaJson = meta ? JSON.stringify(meta) : null
  if (metaJson) fd.set('meta', metaJson)
  // Links made by the door with the photo's line (an idea's write box: the idea), kept with it if it waits on this PC.
  const linksJson = links?.length ? JSON.stringify(links) : null
  if (linksJson) fd.set('links', linksJson)
  try {
    const res = await addInspirationPhoto(fd)
    return 'error' in res ? { error: res.error } : { ok: true, id: res.id, day: res.day, already: !!res.already }
    // eslint-disable-next-line pem-i18n/no-silent-catch -- network → kept on this PC (the caller says so); otherwise returned
  } catch (err) {
    if (isNetworkFailure(err)) {
      await enqueueCapture({ id, kind: 'photo', fields: { day, ...(metaJson ? { meta: metaJson } : {}), ...(linksJson ? { links: linksJson } : {}) }, blob, blobName: name, createdAt: Date.now() })
      return { queued: true }
    }
    return { error: err instanceof Error ? err.message : String(err) }
  }
}

/** The door's refusal in words (`je_err_fmt` for the rest). */
export function doorErrorText(code: string, t: (k: 'jd_err_heic' | 'jd_err_type' | 'jd_err_too_large' | 'jd_err_day' | 'je_err_fmt') => string): string {
  if (code === 'heic') return t('jd_err_heic')
  if (code === 'day') return t('jd_err_day')
  if (code === 'invalid_format') return t('jd_err_type')
  if (code === 'too_large') return t('jd_err_too_large')
  return t('je_err_fmt').replace('{msg}', code)
}

function dayOf(el: Element | null): string | null {
  const id = el?.closest(DAY_SECTION)?.id ?? ''
  return /^js-day-\d{4}-\d{2}-\d{2}$/.test(id) ? id.slice(7) : null
}

/** The first image of a paste or a drop (HEIC included, refused in words by `send`), else null. */
export function imageFileOf(files: FileList | null | undefined): File | null {
  return [...(files ?? [])].find((f) => f.type.startsWith('image/') || isHeic(f)) ?? null
}

/**
 * One image file onto one day, said in words: checks, scales, sends through the door (or keeps it on this PC), then
 * `onSaved`. Shared by the Journal desk (paste / drop on a day) and an idea's write box (Kaizen #41: links = the idea).
 */
export function useImageToDay(onSaved: (day: string, id: string, isNew: boolean) => void) {
  const { t, lang } = useI18n()
  const locale = lang === 'fr' ? 'fr-FR' : 'en-GB'
  const label = useCallback(
    (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString(locale, { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' }),
    [locale],
  )
  const send = useCallback(
    async (file: File, day: string, links?: PhotoLink[]) => {
      if (isHeic(file)) return void toast.error(t('jd_err_heic'))
      if (!OK_TYPES.has(file.type)) return void toast.error(t('jd_err_type'))
      const meta = await readPhotoMeta(file, file.name || 'image') // from the original, before any resize
      const blob = await fitForDoor(file)
      if (!blob) return void toast.error(t('jd_err_too_large'))
      const id = await idFromBytes(file)
      const name = blob === file ? file.name || 'image' : 'image.jpg'
      toast.info(t('jd_sending').replace('{day}', label(day)))
      const res = await putImageOnDay(blob, name, day, id, meta, links)
      if ('queued' in res) return void toast.info(t('jd_queued'))
      if ('error' in res) return void toast.error(doorErrorText(res.error, t))
      if (res.already) toast.info(t('jd_already').replace('{day}', label(res.day)))
      else toast.success(t('jd_saved_on').replace('{day}', label(res.day)))
      onSaved(res.day, res.id, !res.already)
    },
    [t, label, onSaved],
  )
  return { send, label }
}

export function useDeskImageCapture({
  enabled,
  scrollRef,
  onSaved,
}: {
  /** Admin, Jours view, stream loaded. */
  enabled: boolean
  scrollRef: RefObject<HTMLElement | null>
  /** The photo is on `day` (read that day again; open its text box when new). */
  onSaved: (day: string, id: string, isNew: boolean) => void
}) {
  const { t } = useI18n()
  const router = useRouter()
  const [drag, setDrag] = useState<DragKind | null>(null)
  const { send: sendTo, label } = useImageToDay(onSaved)
  const send = useCallback((file: File, day: string) => sendTo(file, day), [sendTo])

  // Paste: anywhere but a text field, onto the day on screen.
  useEffect(() => {
    if (!enabled) return
    const onPaste = (e: ClipboardEvent) => {
      const a = document.activeElement as HTMLElement | null
      if (a && (a.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName))) return
      const file = [...(e.clipboardData?.files ?? [])].find((f) => f.type.startsWith('image/') || isHeic(f))
      if (!file) return
      const root = scrollRef.current
      if (!root) return
      e.preventDefault()
      const top = root.getBoundingClientRect().top + 48
      const onScreen = [...root.querySelectorAll(DAY_SECTION)].find((s) => s.getBoundingClientRect().bottom > top)
      const day = dayOf(onScreen ?? null)
      if (day) void send(file, day)
    }
    document.addEventListener('paste', onPaste)
    return () => document.removeEventListener('paste', onPaste)
  }, [enabled, scrollRef, send])

  // A file, or a link dragged from another site (refused with a hint instead of the browser opening it);
  // into a text field a link drops as text, as usual.
  const isFileDrag = (e: DragEvent) => {
    const el = e.target as HTMLElement | null
    if (el && (el.isContentEditable || /^(INPUT|TEXTAREA)$/.test(el.tagName)) && ![...e.dataTransfer.types].includes('Files')) return false
    return [...e.dataTransfer.types].some((x) => x === 'Files' || x === 'text/uri-list')
  }
  const handlers = enabled
    ? {
        onDragOver: (e: DragEvent) => {
          if (!isFileDrag(e)) return
          e.preventDefault()
          e.dataTransfer.dropEffect = 'copy'
          const k = dragKindOf(e, dayOf(e.target as Element))
          if (k.day !== drag?.day || k.images !== drag?.images || k.pdfs !== drag?.pdfs) setDrag(k)
        },
        onDragLeave: (e: DragEvent) => {
          if (!(e.currentTarget as Node).contains(e.relatedTarget as Node | null)) setDrag(null)
        },
        onDrop: (e: DragEvent) => {
          const d = dayOf(e.target as Element)
          setDrag(null)
          if (!isFileDrag(e)) return
          e.preventDefault()
          const files = [...e.dataTransfer.files]
          if (!files.length) return void toast.error(t('jd_err_link'))
          const pdfs = files.filter(isPdf)
          const images = files.filter((f) => f.type.startsWith('image/') || isHeic(f))
          // A PDF is not read yet (its pages come from the PC reader, which only knows the scan screen's PDFs): said, not
          // the old « not its link » hint.
          if (pdfs.length) toast.info(t('jd_pdf_soon'))
          // Mixed with pictures or PDFs, any other file is left out — said, not silently skipped.
          if ((images.length || pdfs.length) && files.length > images.length + pdfs.length) toast.error(t('jd_err_type'))
          // Several pages dropped together = one document: the scan screen opens with them (same door as the phone).
          if (images.length > 1) {
            if (images.some(isHeic)) toast.error(t('jd_err_heic'))
            const pages = images.filter((f) => !isHeic(f))
            if (pages.length > 1) {
              setPendingCaptureFiles(pages)
              router.push(DOC_CAPTURE_HREF)
              return
            }
            if (pages.length === 1 && d) void send(pages[0], d)
            return
          }
          if (!d) return
          // One image: a photo on that day, as before. Anything else but a PDF is refused in words by `send`.
          const file = images[0] ?? (pdfs.length ? null : files[0])
          if (file) void send(file, d)
        },
      }
    : {}

  const scanDrop = !!drag && drag.images > 1
  const pdfOnly = !!drag && drag.pdfs > 0 && drag.images === 0
  // The day outlined: only where a drop lands on that day (a single picture, or a link refused in words).
  const dropDay = drag && !scanDrop && !pdfOnly ? drag.day : null
  const dropLabel = !drag
    ? null
    : scanDrop
      ? t('jd_drop_scan').replace('{n}', String(drag.images))
      : pdfOnly
        ? t('jd_pdf_soon')
        : drag.day
          ? t('jd_drop_on').replace('{day}', label(drag.day))
          : null
  // The one-line offer under a single picture: several pages together make a document.
  const dropHint = drag && !scanDrop && drag.images === 1 && drag.day ? t('jd_drop_scan_hint') : null
  return { dropDay, dropLabel, dropHint, handlers }
}
