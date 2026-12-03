'use server'

// Atelier page open (TODO 18, owner GO 2026-11-16): the frame's background reads (lookups, Journal +
// Kaizen badges, contact conflicts) and the Overview's own reads (See again, reminders) went out as
// separate Server Actions, one after another. These are the single reads they make when the page
// opens; consumers take their slice via `lib/atelier/open-reads.ts`. Reads only; each action keeps
// its guard. Catalogue chunks are not here (TODO 19); the Overview's counts are (one small read, totals only).

import { fetchAtelierShellPostPaint } from '@/app/atelier/atelier-data-actions'
import { countTeamActivitySince } from '@/app/atelier/team-activity-actions'
import { kaizenUnseenCounts } from '@/app/atelier/(portal)/kaizen/actions'
import { fetchContactConflicts } from '@/app/atelier/(portal)/contacts/conflicts-actions'
import { getSeeAgain } from '@/app/atelier/see-again/actions'
import { listTodo } from '@/app/atelier/reminders-actions'
import { getOverviewCatalogueCounts, getOverviewHealthCounts } from '@/app/atelier/overview-stats-actions'
import { getOverviewBusiness } from '@/app/atelier/overview-business-actions'
import { getDateGuessCount } from '@/app/atelier/date-guesses-actions'
import { listMyProposals } from '@/app/atelier/(portal)/audit/pending-actions'
import { listMyNoteLines } from '@/app/atelier/fil/note-lines-actions'
import { listFil } from '@/app/atelier/fil/actions'
import { countWaitingInputs, listWaitingInputs } from '@/app/atelier/team-inputs-actions'
import { getTabUse30d } from '@/app/atelier/tab-use-actions'
import { countEmbeddingBacklog, countVoiceTranscriptBacklog, getLastArchiveRun } from '@/app/atelier/embedding-status-actions'
import { createClient } from '@/lib/supabase/server'
import { getSidebarCounts } from '@/app/atelier/sidebar-counts-actions'
import {
  OVERVIEW_REMINDER_LIMIT,
  overviewOpenKey,
  shellOpenKey,
  type OpenReadBundle,
} from '@/lib/atelier/open-read-keys'
import { runOpenReads } from '@/lib/atelier/open-read-server'

/**
 * The Overview's reads (T-188 slice 3: all its sections, not only three). The team member's column and the admin's
 * cards differ: `is_admin()` picks the set here, and each action still checks its own guard.
 */
async function overviewJobs(): Promise<[string, () => Promise<unknown>][]> {
  const k = overviewOpenKey
  const supabase = await createClient()
  const { data: isAdmin } = await supabase.rpc('is_admin')
  const jobs: [string, () => Promise<unknown>][] = [
    [k.seeAgain, () => getSeeAgain()],
    [k.reminders, () => listTodo('all', OVERVIEW_REMINDER_LIMIT)],
    [k.counts, () => getOverviewCatalogueCounts()],
    [k.business, () => getOverviewBusiness()],
    [k.health, () => getOverviewHealthCounts()],
    [k.dateGuesses, () => getDateGuessCount()],
  ]
  if (isAdmin) {
    jobs.push(
      [k.fil, () => listFil()],
      [k.waitingList, () => listWaitingInputs()],
      [k.waitingCount, () => countWaitingInputs()],
      [k.tabUse, () => getTabUse30d()],
      [k.embedBacklog, () => countEmbeddingBacklog()],
      [k.voiceBacklog, () => countVoiceTranscriptBacklog()],
      [k.archiveRun, () => getLastArchiveRun()],
    )
  } else {
    jobs.push(
      [k.proposals, () => listMyProposals()],
      [k.todoMe, () => listTodo('me')],
      [k.noteLines, () => listMyNoteLines()],
    )
  }
  return jobs
}

/** The frame's reads on page open; with `overview`, the Overview tab's too (page opened on Overview). */
export async function loadAtelierShellOpen(opts: { since: string; overview: boolean }): Promise<OpenReadBundle> {
  const jobs: [string, () => Promise<unknown>][] = [
    [shellOpenKey.postPaint, () => fetchAtelierShellPostPaint()],
    [shellOpenKey.teamActivity(opts.since), () => countTeamActivitySince(opts.since)],
    [shellOpenKey.kaizen, () => kaizenUnseenCounts()],
    [shellOpenKey.conflicts, () => fetchContactConflicts()],
    [shellOpenKey.sidebar, () => getSidebarCounts()],
  ]
  if (opts.overview) jobs.push(...(await overviewJobs()))
  return runOpenReads(jobs)
}

/** Overview reached from another tab: its reads in one call. */
export async function loadOverviewOpen(): Promise<OpenReadBundle> {
  return runOpenReads(await overviewJobs())
}
