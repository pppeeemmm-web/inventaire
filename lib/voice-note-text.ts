/**
 * The text of a voice note to show first (Kaizen #98): the latest visible correction of its Journal line (Pem's typed
 * fix or the PC's Whisper text), else the line itself, else the raw words the phone heard (`voice_note.transcript`).
 * Corrections are Journal rows with `corrects_id` that carry the note's `voice_note_id` (`correctJournalEntry`,
 * `voice_batch.py`), so the newest visible row of a note IS the latest correction (`lib/journal-corrections.ts` rule).
 * Pure: readers pass the rows they already read; nothing here reads.
 */
import { isPlaceholderText } from '@/lib/journal/nothing-heard'

export type VoiceLineRow = {
  id: number
  corrects_id: number | null
  body: string
  created_at: string
  engine?: string | null
  verification?: string | null
  hidden_at?: string | null
}

export type VoiceText = {
  text: string
  /** The first words (the line, else the phone's words) when they differ from `text`: « voir le texte d'origine ». */
  original: string | null
  /** Shown text read by the PC and not checked by a person: keep its « à vérifier » label. */
  machine: boolean
  engine: string | null
}

const usable = (s: string | null | undefined): s is string => !!s?.trim() && !isPlaceholderText(s)

/** Best text of one voice note from its raw phone words and its visible Journal rows; null = nothing usable. */
export function bestVoiceText(raw: string | null | undefined, rows: ReadonlyArray<VoiceLineRow>): VoiceText | null {
  const live = rows.filter((r) => !r.hidden_at && usable(r.body))
  const newest = [...live].sort((a, b) => b.created_at.localeCompare(a.created_at) || b.id - a.id)[0]
  const root = live.find((r) => r.corrects_id == null)
  const text = newest?.body ?? (usable(raw) ? raw : null)
  if (text == null) return null
  const same = (s: string) => s.trim() === text.trim()
  const first = [root?.body, raw].find((s): s is string => usable(s) && !same(s)) ?? null
  return { text, original: first, machine: newest ? newest.verification === 'unverified' : false, engine: newest?.engine ?? null }
}

/** Searchable text of a voice note: every text it has, so a search matches the corrected and the original words. */
export function voiceSearchText(raw: string | null | undefined, best: VoiceText | null): string {
  return [best?.text, best?.original, raw].filter(usable).filter((s, i, a) => a.indexOf(s) === i).join('\n')
}
