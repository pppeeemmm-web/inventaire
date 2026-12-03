'use client'

// « À décider » inside the Fil (Pem 2026-11-29: the Fil and « À décider » are one place). What a team member put in
// waits for Pem: Accepter · Plus tard · Refuser, and their suggested links ✓ / ✗ (design 2026-11-29 TeamInputs.md).
// The rest of the Fil keeps its own rule (accepted unless Pem removes it). Phone `/hub/fil`: open, first. Desk Overview
// column: folded until opened (side sections start collapsed), its count on the fold. Read when it mounts and after each
// decision (principle 7: the list and count come from the database). Nothing shows when nothing waits, or for the team.

import { useCallback, useEffect, useState } from 'react'
import { useI18n } from '@/lib/i18n/context'
import { countWaitingInputs, listWaitingInputs } from '@/app/atelier/team-inputs-actions'
import { openReadOr } from '@/lib/atelier/open-reads'
import { overviewOpenKey } from '@/lib/atelier/open-read-keys'
import { TeamInputsDecide } from '@/components/journal/TeamInputsDecide'
import type { WaitingList } from '@/lib/journal/team-inputs'

export function FilDecideSection({ folded = false, onCount }: { folded?: boolean; /** What waits (the Overview tally). */ onCount?: (n: number) => void }) {
  const { t } = useI18n()
  const [list, setList] = useState<WaitingList | null>(null)
  const [count, setCount] = useState<number | null>(null)
  const load = useCallback((initial = false) => {
    // The list (capped) and the count, asked of the database apart (principle 7): the count is never the list's length.
    // On mount: slices of the Overview's one read (T-188 slice 3; on /hub/fil there is none: the actions); after a decision: the actions.
    const list = () => listWaitingInputs()
    const count = () => countWaitingInputs()
    Promise.all(initial ? [openReadOr(overviewOpenKey.waitingList, list), openReadOr(overviewOpenKey.waitingCount, count)] : [list(), count()])
      .then(([res, c]) => {
        setList('error' in res ? null : res)
        const n = c ? c.inputs + c.links + c.colours : null
        setCount(n)
        if (n != null) onCount?.(n)
      })
      // A failed read shows nothing, as when nothing waits: the Journal header's count still says what waits.
      .catch(() => undefined)
  }, [onCount])
  useEffect(() => load(true), [load])
  if (!list) return null
  const n = count ?? 0
  if (!n && !list.parked.length && !list.refused.length) return null
  return (
    <details
      open={!folded}
      data-testid="fil-decide"
      style={{ borderBottom: '1px solid var(--bd)', padding: '0 12px 10px', background: 'var(--bg1)', minWidth: 0, maxWidth: '100%', boxSizing: 'border-box' }}
    >
      <summary style={{ minHeight: 44, display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', listStyle: 'none' }}>
        <span style={{ fontSize: 11, fontWeight: 600, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'var(--tx2)' }}>{t('ti_title')}</span>
        {n ? <b data-testid="fil-decide-count" style={{ color: 'var(--rust)' }}>{n}</b> : null}
      </summary>
      <TeamInputsDecide list={list} onChanged={() => load()} />
    </details>
  )
}
