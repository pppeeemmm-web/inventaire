'use client'

// T-187 — the desk Journal's input dock (mock docs/design/2026-12-02/InputDock.mock.html, owner GO 03/12): one row of
// tiles of one family (components/shared/InputDock.tsx), « Ajouter » · « Outils ». No « ⋯ »: everything is in view.
// Every door is the one it was — this only places them: ✍️ the writing box (`composeOpen`), 🎙️ the PC-microphone recorder,
// the wide tile = paste / drop / choose an image (DeskImageCapture's one door), 📄 the scan screen, 🖼️ a new work;
// tools: 🎧 import a recording (a real <label htmlFor> on a mounted input), 📁 « Sur ce PC », 🗓️ sessions, 🧪 Test, 🗑️ purge.
// The filters (streams, who) and the views (scale, date) are NOT here: they stay in the stream's own bar, a different look.
//
// T-196 HOOK (not built): this composition is the dock a hot corner (desk) opens as a floating window — render
// <JournalInputDock …/> in that window with the same props; no tile needs to know where it is shown.

import { useRef, type DragEvent, type ReactNode } from 'react'
import { useI18n } from '@/lib/i18n/context'
import { DockGroup, DockTile, DockWideTile } from '@/components/shared/InputDock'
import { DeskPurgeTile } from '@/components/journal/TestPurgeMenu'
import { DOC_CAPTURE_HREF } from '@/lib/pending-capture-files'
import { todayCalendarDayInParis } from '@/lib/session-calendar-day'

export type DockZone = {
  over: boolean
  pick: (files: File[]) => void
  handlers: { onDragOver: (e: DragEvent) => void; onDragLeave: () => void; onDrop: (e: DragEvent) => void }
}

export const IMPORT_AUDIO_INPUT_ID = 'journal-desk-import-audio-input'

export function JournalInputDock({
  isAdmin,
  composeOpen,
  onToggleCompose,
  composeTest,
  onToggleTest,
  onVoice,
  onImportFile,
  zone,
  tray,
  title,
}: {
  isAdmin: boolean
  composeOpen: boolean
  onToggleCompose: () => void
  composeTest: boolean
  onToggleTest: () => void
  onVoice: () => void
  onImportFile: (file: File) => void
  /** Admin, Jours view: the wide paste / drop tile. null = no such tile (a team member, Mois / Années). */
  zone: DockZone | null
  /** « Sur ce PC » (admin, a PC that can read the folder): null = no tile. */
  tray: { count: number | null; open: boolean; onToggle: () => void } | null
  /** The screen's title (« Journal »), a slim line above the dock. */
  title: ReactNode
}) {
  const { t } = useI18n()
  const pickRef = useRef<HTMLInputElement>(null)
  return (
    <div data-testid="journal-input-dock" style={{ background: 'var(--bg1)', borderBottom: '1px solid var(--bd)', boxShadow: composeTest ? 'inset 0 0 0 2px var(--rust)' : undefined }}>
      <div style={{ padding: '8px 20px 0' }}>{title}</div>
      <div role="toolbar" aria-label={t('dk_aria_desk')} style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-end', gap: '4px 18px', padding: '4px 20px 10px' }}>
        <DockGroup label={t('dk_group_add')} grow>
          <DockTile icon="✍️" label={t('today_bar_write')} tone="main" testId="js-bar-add" ariaLabel={t('js_bar_add')} title={t('js_bar_add')} expanded={composeOpen} onClick={onToggleCompose} />
          <DockTile icon="🎙️" label={t('dk_voice')} testId="journal-desk-mic" ariaLabel={t('jd_mic_aria')} title={t('jd_mic_aria')} onClick={onVoice} />
          {zone ? (
            <>
              <DockWideTile
                icon="🖼️"
                big={t('dk_drop_big')}
                sub={t('dk_drop_sub')}
                over={zone.over}
                testId="journal-desk-drop"
                ariaLabel={t('dk_drop_aria')}
                onClick={() => pickRef.current?.click()}
                {...zone.handlers}
              />
              <input
                ref={pickRef}
                type="file"
                accept="image/*,.heic,.heif,.pdf,.md,.markdown,.txt"
                multiple
                hidden
                data-testid="journal-desk-drop-input"
                onChange={(e) => {
                  const files = Array.from(e.target.files ?? [])
                  e.target.value = ''
                  if (files.length) zone.pick(files)
                }}
              />
            </>
          ) : (
            <span style={{ flex: 1 }} />
          )}
          {/* « Scanner un document » (Kaizen 2026-11-30): the same screen and door as the phone. */}
          <DockTile icon="📄" label={t('dk_document')} testId="journal-desk-scan" title={t('jd_scan_sub')} href={DOC_CAPTURE_HREF} />
          {isAdmin ? <DockTile icon="🖼️" label={t('today_bar_work')} testId="journal-desk-work" title={t('today_work_new_sub')} href="/atelier/works/new" /> : null}
        </DockGroup>
        <DockGroup label={t('dk_group_tools')}>
          {/* « Importer un enregistrement » (Voice Memos): filed on the day it was recorded. A real <label> on a mounted input. */}
          <DockTile icon="🎧" label={t('dk_import')} size="tool" testId="journal-desk-import-audio" title={t('vc_import')} htmlFor={IMPORT_AUDIO_INPUT_ID} />
          <input
            id={IMPORT_AUDIO_INPUT_ID}
            type="file"
            accept="audio/*,.m4a"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0]
              e.target.value = ''
              if (f) onImportFile(f)
            }}
          />
          {tray ? (
            <DockTile
              icon="📁"
              label={t('jt_title')}
              size="tool"
              testId="jt-open"
              ariaLabel={t('jt_button_aria')}
              title={t('jt_button_aria')}
              badge={tray.count != null && tray.count > 0 ? tray.count : null}
              pressed={tray.open}
              on={tray.open}
              onClick={tray.onToggle}
            />
          ) : null}
          {isAdmin ? <DockTile icon="🗓️" label={t('dk_seances')} size="tool" testId="journal-seances" title={t('jd_seances_menu')} href={`/atelier/journal?seance=${todayCalendarDayInParis()}`} /> : null}
          <DockTile icon="🧪" label={t('ts_switch')} size="tool" role="switch" on={composeTest} testId="js-composer-test" ariaLabel={t('ts_switch_aria')} title={t('ts_switch_aria')} onClick={onToggleTest} />
          <DeskPurgeTile isAdmin={isAdmin} />
        </DockGroup>
      </div>
    </div>
  )
}
