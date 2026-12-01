'use client'

// The Journal's idea changes as one « Idées » card per session (Pem 2026-11-29, JournalIdeaLines.mockup.html):
// changes less than an hour apart make one session; the card sits at the session's first change, among the notes in
// time order; one line per idea with its kinds of change (« plantée » in colour, the rest quiet, « ×n » when repeated);
// the reader's own name is left off, a team member's stays. Tap the line → the idea's changes open in place;
// tap the name → the idea. Read only: the rows come from `readJournalDays` (`concept_change`).
import type { CSSProperties, ReactNode } from 'react'
import { useI18n } from '@/lib/i18n/context'
import type { JournalDayIdeaChange } from '@/app/atelier/(portal)/journal/entry-actions'

const SESSION_GAP_MS = 60 * 60 * 1000

type Change = { at: string; conceptId: string; title: string | null; what: JournalDayIdeaChange['what']; to: string | null; by: string | null; mine: boolean }
type IdeaLine = { conceptId: string; title: string | null; changes: Change[] }
export type IdeaSession = { key: string; first: string; last: string; ideas: IdeaLine[]; total: number }

/** One day's idea changes → sessions (oldest first). */
export function ideaSessions(rows: JournalDayIdeaChange[]): IdeaSession[] {
  const all: Change[] = []
  for (const r of rows) {
    const each = r.changes?.length ? r.changes : [{ at: r.at, to: r.to, by: r.by, mine: false }]
    for (const c of each) all.push({ at: c.at, conceptId: r.conceptId, title: r.title, what: r.what, to: c.to === undefined ? r.to : c.to, by: c.by, mine: c.mine })
  }
  all.sort((a, b) => a.at.localeCompare(b.at))
  const out: IdeaSession[] = []
  let cur: IdeaSession | null = null
  for (const c of all) {
    if (!cur || Date.parse(c.at) - Date.parse(cur.last) > SESSION_GAP_MS) {
      cur = { key: `ideas-${c.at}`, first: c.at, last: c.at, ideas: [], total: 0 }
      out.push(cur)
    }
    cur.last = c.at
    cur.total += 1
    let line = cur.ideas.find((l) => l.conceptId === c.conceptId)
    if (!line) cur.ideas.push((line = { conceptId: c.conceptId, title: c.title, changes: [] }))
    line.changes.push(c)
  }
  return out
}

const cardStyle: CSSProperties = { border: '1px solid var(--bd)', borderRadius: 10, background: 'var(--bg2)', padding: '10px 12px', minWidth: 0 }
const tagStyle: CSSProperties = { fontSize: 12, color: 'var(--tx2)', background: 'color-mix(in srgb, var(--tx) 6%, transparent)', borderRadius: 10, padding: '1px 8px', whiteSpace: 'nowrap' }
const newTagStyle: CSSProperties = { ...tagStyle, color: 'var(--ac)', background: 'color-mix(in srgb, var(--ac) 14%, transparent)' }

export function IdeaSessionCard({ s, time }: { s: IdeaSession; time: (iso: string) => string }) {
  const { t } = useI18n()
  const what = (c: Pick<Change, 'what' | 'to'>) =>
    c.what === 'planted'
      ? t('js_idea_planted')
      : c.what === 'stage'
        ? t('js_idea_stage').replace('{seed}', c.to ? t(`ideas_maturity_${c.to}` as never) : '')
        : c.what === 'text'
          ? t('js_idea_text_short')
          : c.what === 'title'
            ? t('js_idea_title')
            : c.what === 'theme'
              ? (c.to ? t('js_idea_theme_on') : t('js_idea_theme_off')).replace('{name}', c.to ?? '')
              : t(c.to ? 'js_idea_parent' : 'js_idea_trunk')
  const range = time(s.first) === time(s.last) ? time(s.first) : `${time(s.first)} – ${time(s.last)}`
  const summary = (s.ideas.length === 1 ? t('js_ideas_one') : t('js_ideas_n').replace('{n}', String(s.ideas.length))) +
    ' · ' + (s.total === 1 ? t('js_ideas_change_one') : t('js_ideas_change_n').replace('{n}', String(s.total)))
  return (
    <article data-testid={`js-ideas-${s.first}`} style={cardStyle}>
      {/* Safari draws its own disclosure triangle beside our « ▾ ». */}
      <style>{'.js-ideas-sum::-webkit-details-marker{display:none}'}</style>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'baseline', fontSize: 12, color: 'var(--tx3)' }}>
        <span style={{ fontVariantNumeric: 'tabular-nums' }}>{range}</span>
        <span style={{ color: 'var(--ac)', fontWeight: 600 }}>{t('js_ideas_card')}</span>
        <span>{summary}</span>
      </div>
      <ul style={{ margin: '6px 0 0', padding: 0, listStyle: 'none' }}>
        {s.ideas.map((l, i) => {
          // Kinds in the order they happened, each once with its count.
          const kinds: Array<{ c: Change; n: number }> = []
          for (const c of l.changes) {
            const k = kinds.find((x) => x.c.what === c.what && x.c.to === c.to)
            if (k) k.n += 1
            else kinds.push({ c, n: 1 })
          }
          const others = [...new Set(l.changes.filter((c) => !c.mine && c.by).map((c) => c.by as string))]
          const tags: ReactNode = (
            <span style={{ display: 'flex', flexWrap: 'wrap', gap: 6, justifyContent: 'flex-end' }}>
              {kinds.map(({ c, n }) => (
                <span key={`${c.what}:${c.to}`} style={c.what === 'planted' ? newTagStyle : tagStyle}>
                  {what(c)}
                  {n > 1 ? ` ${t('js_idea_times').replace('{n}', String(n))}` : ''}
                </span>
              ))}
            </span>
          )
          return (
            <li key={l.conceptId} data-testid={`js-ideas-line-${l.conceptId}`} style={{ borderTop: i ? '1px solid var(--bd)' : 0 }}>
              <details>
                <summary
                  className="js-ideas-sum"
                  aria-label={t('js_ideas_open_changes').replace('{title}', l.title ?? '—')}
                  style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: '4px 8px', alignItems: 'center', minHeight: 44, padding: '4px 0', cursor: 'pointer', listStyle: 'none' }}
                >
                  <span style={{ minWidth: 0, flex: '1 1 12em', overflowWrap: 'anywhere' }}>
                    <a
                      href={`/atelier/concepts?concept=${l.conceptId}`}
                      onClick={(e) => e.stopPropagation()}
                      style={{ color: 'var(--tx)', fontWeight: 500, textDecoration: 'none' }}
                    >
                      {l.title ?? '—'}
                    </a>
                    {others.length ? <span style={{ color: 'var(--tx3)', fontSize: 12 }}> · {others.join(', ')}</span> : null}
                    <span aria-hidden style={{ color: 'var(--tx3)', fontSize: 12 }}> ▾</span>
                  </span>
                  {tags}
                </summary>
                <div style={{ margin: '0 0 8px', paddingLeft: 12, borderLeft: '2px solid var(--bd)', fontSize: 13, color: 'var(--tx2)' }}>
                  {l.changes.map((c, j) => (
                    <div key={`${c.at}:${j}`} style={{ padding: '2px 0' }}>
                      <span style={{ color: 'var(--tx3)', marginRight: 8, fontVariantNumeric: 'tabular-nums' }}>{time(c.at)}</span>
                      {c.what === 'text' ? t('js_idea_text') : what(c)}
                      {!c.mine && c.by ? <span style={{ color: 'var(--tx3)' }}> · {c.by}</span> : null}
                    </div>
                  ))}
                  <a href={`/atelier/concepts?concept=${l.conceptId}`} style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, color: 'var(--ac)', fontSize: 13 }}>
                    {t('js_ideas_open_idea')}
                  </a>
                </div>
              </details>
            </li>
          )
        })}
      </ul>
    </article>
  )
}
