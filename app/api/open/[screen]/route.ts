import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { canReadContactCard } from '@/lib/contacts/card-read-guard'
import { loadWorkDrawerOpen } from '@/app/atelier/works/drawer-open-actions'
import { fetchOeuvreById } from '@/app/atelier/works/actions'
import { getTeamVoiceCard } from '@/app/atelier/team-voice-actions'
import { fetchWorkPreviews } from '@/app/atelier/works/preview-actions'
import { loadHubWorkCard } from '@/app/hub/work-card-actions'
import { loadJournalBootstrap } from '@/app/atelier/session/actions'
import { loadAtelierShellOpen, loadOverviewOpen } from '@/app/atelier/atelier-open-actions'
import { loadContactCardOpen, loadContactListOpen } from '@/lib/atelier/contact-open-read'
import type { OpenReadBundle } from '@/lib/atelier/open-read-keys'

// One read per screen open, as a GET (T-188 slice 1, PRINCIPLES 6). A route and not a Server Action because
// Next.js sends a page's Server Actions one at a time: the work card's read waited ~13 s behind the frame's
// and the Inventory's reads (measured 02/12, docs/design/2026-12-02/SlowScreens.scope.md). GETs run side by side.
//   GET /api/open/work?id=<id>&cost=1&returnHint=1 → the work card's sections (loadWorkDrawerOpen)
//   GET /api/open/shell?since=<iso>&overview=1   → the Atelier frame's reads (loadAtelierShellOpen)
//   GET /api/open/overview                       → the Overview tab's reads (loadOverviewOpen)
//   GET /api/open/row?id=<id>                    → one work's list row, to open its card from a link (fetchOeuvreById)
//   GET /api/open/contact?id=<id>                → the person page's sections + a count per section (loadContactCardOpen)
//   GET /api/open/contacts                       → the contacts list: sphere chips + counts, per card e-mail / phone / cities / search text / work counts (loadContactListOpen)
//   GET /api/open/hubwork?id=<id>&lookups=1      → the phone /hub work card: work + theme / group ids (+ lookups on the first tap) (loadHubWorkCard)
//   GET /api/open/journal                        → the Journal day screen's list, days and roles (loadJournalBootstrap)
//   GET /api/open/teamvoice                      → /hub's team voice card, or null (getTeamVoiceCard)
//   GET /api/open/workpreviews?ids=1,2,3         → the work chips' previews, at most 500 numbers (fetchWorkPreviews)
// Guards: signed in (401) and team (403) here; inside, each bundled read is the existing action called as a
// function, so its own guard (team / admin / private contact) and the RLS client run exactly as before.
// Never cached: `no-store`, and the service worker sends /api/open/ to the network only (app/sw.ts).
export const dynamic = 'force-dynamic'

const NO_STORE = { 'Cache-Control': 'no-store, private' }

function refuse(error: string, status: number) {
  return NextResponse.json({ error }, { status, headers: NO_STORE })
}

export async function GET(req: NextRequest, ctx: { params: Promise<{ screen: string }> }) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return refuse('auth', 401)
  const { data: isTeam } = await supabase.rpc('is_team')
  if (!isTeam) return refuse('forbidden', 403)

  const { screen } = await ctx.params
  const q = req.nextUrl.searchParams
  let bundle: OpenReadBundle
  if (screen === 'row') {
    const id = Number(q.get('id'))
    if (!Number.isInteger(id) || id <= 0) return refuse('id', 400)
    return NextResponse.json({ row: await fetchOeuvreById(id) }, { headers: NO_STORE })
  }
  if (screen === 'hubwork') {
    // The phone /hub work card (T-212): the same payload as the action, which runs its own team check and RLS reads.
    const id = Number(q.get('id'))
    if (!Number.isInteger(id) || id <= 0) return refuse('id', 400)
    return NextResponse.json(await loadHubWorkCard(id, q.get('lookups') === '1'), { headers: NO_STORE })
  }
  if (screen === 'teamvoice') {
    // The action keeps its own check (signed in + team, else null) and the private-line filters of the service read.
    return NextResponse.json({ card: await getTeamVoiceCard() }, { headers: NO_STORE })
  }
  if (screen === 'workpreviews') {
    // Numbers are validated here (positive integers, at most 500: the action's own cap); the action reads through RLS.
    const raw = (q.get('ids') ?? '').split(',').filter(Boolean)
    const ids = raw.map(Number)
    if (raw.length === 0 || raw.length > 500 || !ids.every((n) => Number.isInteger(n) && n > 0)) return refuse('ids', 400)
    return NextResponse.json({ rows: await fetchWorkPreviews(ids) }, { headers: NO_STORE })
  }
  if (screen === 'journal') {
    // The Journal's day screen (`?seance=`): list + days + roles in one read, a GET so it never queues behind saves.
    return NextResponse.json(await loadJournalBootstrap(), { headers: NO_STORE })
  }
  if (screen === 'work') {
    const id = Number(q.get('id'))
    if (!Number.isInteger(id) || id <= 0) return refuse('id', 400)
    bundle = await loadWorkDrawerOpen(id, { cost: q.get('cost') === '1', returnHint: q.get('returnHint') === '1' })
  } else if (screen === 'shell') {
    const since = q.get('since') ?? ''
    if (!since || Number.isNaN(Date.parse(since))) return refuse('since', 400)
    bundle = await loadAtelierShellOpen({ since, overview: q.get('overview') === '1' })
  } else if (screen === 'overview') {
    bundle = await loadOverviewOpen()
  } else if (screen === 'contact') {
    const id = Number(q.get('id'))
    if (!Number.isInteger(id) || id <= 0) return refuse('id', 400)
    // A private card is admin-only (`is_private`, People.md): the door answers « not found » to anyone else and
    // to a card RLS hides, so nothing of it is read here. The card then shows its refused state and asks no
    // section action (`OpenReadRefused`); each section action runs the same check, so none leaks alone either.
    const may = await canReadContactCard(supabase, id)
    if (may === null) return refuse('error', 500)
    if (!may) return refuse('not_found', 404)
    bundle = await loadContactCardOpen(id)
  } else if (screen === 'contacts') {
    bundle = await loadContactListOpen()
  } else {
    return refuse('screen', 404)
  }
  return NextResponse.json(bundle, { headers: NO_STORE })
}
