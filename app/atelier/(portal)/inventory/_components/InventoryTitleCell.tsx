'use client'

// Inline title editing in the desk Inventory list (Pem 2026-11-29): click a Titre cell → an input in place. Only
// Enter saves (then opens the next row's title); Tab / Shift+Tab move to the next / previous row's title when nothing
// is typed, else say « Entrée pour enregistrer »; Esc gives up. Saves through saveWork, the work card's door, with
// only the title proposed (`__base_json` = the row as this list read it, the lists sent as read so they are kept):
// a title changed elsewhere meanwhile is refused by name; a team member's save becomes a proposal for Pem.

import { useEffect, useRef } from 'react'
import { useI18n } from '@/lib/i18n/context'
import { saveWork } from '@/app/atelier/works/actions'
import { workSaveErrorToastMessage } from '@/lib/work-save-error'
import { PENDING_LOADED_BASE_FIELD } from '@/lib/work-pending-keys'
import type { Oeuvre } from '@/lib/types/database'

export type TitleEdit = {
  id: number
  text: string
  busy: boolean
  /** Refusal shown under the input (already translated). */
  err: string | null
  /** « Entrée pour enregistrer · Échap pour annuler » after Tab / a click away with typed text. */
  hint: boolean
}

export type TitleSaveResult =
  | { ok: true; unchanged: boolean; pending: boolean; patch: Partial<Oeuvre> }
  | { error: string }

/** The one save: title only, the lists sent as this list read them, so saveWork keeps what is stored. */
export async function saveInventoryTitle(
  o: Oeuvre,
  text: string,
  themeIds: number[],
  groupIds: string[],
  t: Parameters<typeof workSaveErrorToastMessage>[1],
): Promise<TitleSaveResult> {
  const titre = text.trim()
  const fd = new FormData()
  fd.set('oeuvre_id', String(o.OeuvreID))
  fd.set('titre', titre)
  for (const id of themeIds) fd.append('themes', String(id))
  for (const id of groupIds) fd.append('groups', id)
  fd.set(PENDING_LOADED_BASE_FIELD, JSON.stringify({
    Titre: o.Titre && o.Titre.trim() ? o.Titre.trim() : null,
    themes: themeIds.join(','),
    groups: groupIds.join(','),
  }))
  const r = await saveWork(fd).catch(() => null)
  if (!r) return { error: t('inv_title_err_network') }
  if ('error' in r) return { error: workSaveErrorToastMessage(r.error, t) }
  return {
    ok: true,
    unchanged: !!r.unchanged,
    pending: !!r.pending,
    patch: r.saved ?? { Titre: titre || null },
  }
}

export function InventoryTitleInput({
  edit,
  original,
  onChange,
  onEnter,
  onMove,
  onCancel,
  onBlurDirty,
}: {
  edit: TitleEdit
  original: string
  onChange: (text: string) => void
  onEnter: () => void
  /** +1 next row, -1 previous row (only when nothing is typed). */
  onMove: (delta: 1 | -1) => void
  onCancel: () => void
  /** Focus left the input: close when nothing is typed, else keep it open with the hint. */
  onBlurDirty: () => void
}) {
  const { t } = useI18n()
  const ref = useRef<HTMLInputElement>(null)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    el.focus()
    el.select()
  }, [edit.id])

  return (
    <div onClick={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}>
      <input
        ref={ref}
        value={edit.text}
        readOnly={edit.busy}
        aria-label={t('inv_title_edit_label')}
        onChange={(e) => onChange(e.target.value)}
        onBlur={onBlurDirty}
        onKeyDown={(e) => {
          e.stopPropagation()
          if (e.key === 'Enter') { e.preventDefault(); onEnter(); return }
          if (e.key === 'Escape') { e.preventDefault(); onCancel(); return }
          if (e.key === 'Tab') { e.preventDefault(); onMove(e.shiftKey ? -1 : 1) }
        }}
        style={{
          width: '100%', boxSizing: 'border-box', height: 28, padding: '0 6px', fontSize: 13,
          background: 'var(--bg0, var(--bg))', color: 'var(--tx)',
          border: `1px solid ${edit.err ? 'var(--red)' : 'var(--ac)'}`, borderRadius: 4, outline: 'none',
          opacity: edit.busy ? 0.6 : 1,
        }}
        placeholder={original ? undefined : t('inv_title_placeholder')}
      />
      {edit.err || edit.hint ? (
        <div
          role={edit.err ? 'alert' : undefined}
          style={{ fontSize: 11, lineHeight: 1.2, marginTop: 2, color: edit.err ? 'var(--red)' : 'var(--tx3)', whiteSpace: 'normal' }}
        >
          {edit.err ?? t('inv_title_hint')}
        </div>
      ) : null}
    </div>
  )
}
