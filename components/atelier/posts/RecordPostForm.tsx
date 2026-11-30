'use client'

// « Ajouter une publication » (FreezeSteps step 9): paste the post's link, tick the works (the card's work ticked
// first), date (today), caption optional → the door `record_post` writes one line per work, all or nothing.
// Same form on the work card (desk + phone) and in Diffusion. More works come through the shared `#` picker.

import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { useLinkPicker } from '@/components/journal/LinkPicker'
import { recordPost, type RecordPostResult } from '@/app/atelier/works/post-actions'
import { useI18n } from '@/lib/i18n/context'
import { toast } from '@/lib/ui/toast'

export type PostWork = { id: number; label: string }

/** « Today » as the door counts it: the day in Paris (Pem abroad would otherwise get « date in the future »). */
function todayLocal(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
}

const fieldSt: CSSProperties = { width: '100%', boxSizing: 'border-box', minHeight: 44, fontSize: 14 }
const labelSt: CSSProperties = { fontSize: 11, color: 'var(--tx3)', marginBottom: 4, display: 'block' }

export function RecordPostForm({
  initialWorks,
  onDone,
  onCancel,
  testId = 'record-post-form',
}: {
  initialWorks: PostWork[]
  onDone: (r: Extract<RecordPostResult, { ok: true }>) => void
  onCancel: () => void
  testId?: string
}) {
  const { t } = useI18n()
  const [url, setUrl] = useState('')
  const [postedOn, setPostedOn] = useState(todayLocal)
  const [caption, setCaption] = useState('')
  const [works, setWorks] = useState<PostWork[]>(initialWorks)
  const [ticked, setTicked] = useState<Set<number>>(() => new Set(initialWorks.map((w) => w.id)))
  const [addText, setAddText] = useState('')
  const [busy, setBusy] = useState(false)
  const [refusal, setRefusal] = useState<string | null>(null)
  const picker = useLinkPicker(addText, setAddText, { lookups: false })

  // A work chosen in the `#` field joins the list, ticked; the field empties for the next one.
  const { links, clear } = picker
  const clearRef = useRef(clear)
  clearRef.current = clear
  useEffect(() => {
    const picked = links.filter((l) => l.kind === 'oeuvre')
    if (!links.length) return
    if (picked.length) {
      setWorks((cur) => {
        const next = [...cur]
        for (const l of picked) if (!next.some((w) => w.id === Number(l.id))) next.push({ id: Number(l.id), label: l.label })
        return next
      })
      setTicked((cur) => new Set([...cur, ...picked.map((l) => Number(l.id))]))
    }
    clearRef.current()
    setAddText('')
  }, [links])

  function refusalText(r: Extract<RecordPostResult, { ok: false }>): string {
    const name = (id: number) => works.find((w) => w.id === id)?.label ?? `#${id}`
    switch (r.reason) {
      case 'work_missing':
        return t('post_err_work_missing_fmt').replace('{works}', (r.works ?? []).map((id) => `#${id}`).join(', '))
      case 'already_recorded':
        return t('post_err_already_fmt').replace(
          '{works}',
          (r.taken ?? [])
            .map((x) => `${name(x.work)} (${x.sameUrl ? t('post_err_already_same') : `${t('post_err_already_other')}${x.url ? ` : ${x.url}` : ''}`})`)
            .join(' · ') || '—',
        )
      case 'failed':
        return t('post_err_failed_fmt').replace('{msg}', r.message ?? '—')
      default:
        return t(`post_err_${r.reason}` as Parameters<typeof t>[0])
    }
  }

  async function save() {
    if (busy) return
    setBusy(true)
    setRefusal(null)
    try {
      const r = await recordPost({ url, postedOn, works: works.filter((w) => ticked.has(w.id)).map((w) => w.id), caption })
      if (!r.ok) {
        setRefusal(refusalText(r))
        return
      }
      toast.success(t('post_saved_fmt').replace('{n}', String(r.works.length)))
      onDone(r)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div
      data-testid={testId}
      style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: 10, border: '1px solid var(--bd)', background: 'var(--bg1)', minWidth: 0 }}
    >
      <div style={{ fontSize: 12, fontWeight: 600 }}>{t('post_form_title')}</div>
      <label>
        <span style={labelSt}>{t('post_url')}</span>
        <input
          className="input"
          data-testid="record-post-url"
          type="url"
          inputMode="url"
          autoFocus
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder={t('post_url_ph')}
          style={fieldSt}
        />
      </label>
      <div>
        <span style={labelSt}>{t('post_works')}</span>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          {works.map((w) => (
            <label key={w.id} style={{ display: 'flex', alignItems: 'center', gap: 8, minHeight: 44, fontSize: 13, minWidth: 0 }}>
              <input
                type="checkbox"
                data-testid={`record-post-work-${w.id}`}
                checked={ticked.has(w.id)}
                onChange={() =>
                  setTicked((cur) => {
                    const n = new Set(cur)
                    if (n.has(w.id)) n.delete(w.id)
                    else n.add(w.id)
                    return n
                  })
                }
                style={{ width: 20, height: 20, flex: 'none' }}
              />
              <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                #{w.id} {w.label}
              </span>
            </label>
          ))}
        </div>
        <input
          className="input"
          data-testid="record-post-add-work"
          value={addText}
          onChange={(e) => {
            // The picker reads `#…`: a bare title or number gets the « # » put in front (in the field too, so the
            // first key already searches).
            const el = e.currentTarget
            if (el.value && !el.value.startsWith('#')) {
              el.value = `#${el.value}`
              el.setSelectionRange(el.value.length, el.value.length)
            }
            setAddText(el.value)
            picker.onChange(e)
          }}
          onKeyDown={(e) => {
            picker.onKeyDown(e)
          }}
          onKeyUp={picker.onCaret}
          onClick={picker.onChange}
          placeholder={t('post_add_work_ph')}
          style={{ ...fieldSt, marginTop: 4 }}
        />
        {picker.popover}
      </div>
      <label>
        <span style={labelSt}>{t('post_date')}</span>
        <input
          className="input"
          data-testid="record-post-date"
          type="date"
          value={postedOn}
          max={todayLocal()}
          onChange={(e) => setPostedOn(e.target.value)}
          style={fieldSt}
        />
      </label>
      <label>
        <span style={labelSt}>{t('post_caption')}</span>
        <textarea
          className="input"
          data-testid="record-post-caption"
          value={caption}
          onChange={(e) => setCaption(e.target.value.slice(0, 2200))}
          rows={2}
          style={{ ...fieldSt, resize: 'vertical' }}
        />
      </label>
      {refusal ? (
        <div role="alert" data-testid="record-post-refusal" style={{ fontSize: 12, color: 'var(--danger, #b42318)' }}>
          {refusal}
        </div>
      ) : null}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button type="button" className="btn primary sm" data-testid="record-post-save" disabled={busy} onClick={() => void save()} style={{ minHeight: 44 }}>
          {busy ? t('post_saving') : t('post_save')}
        </button>
        <button type="button" className="btn ghost sm" disabled={busy} onClick={onCancel} style={{ minHeight: 44 }}>
          {t('post_cancel')}
        </button>
      </div>
    </div>
  )
}
