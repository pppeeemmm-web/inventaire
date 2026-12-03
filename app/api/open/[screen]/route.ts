import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { loadWorkDrawerOpen } from '@/app/atelier/works/drawer-open-actions'
import { fetchOeuvreById } from '@/app/atelier/works/actions'
import { loadAtelierShellOpen, loadOverviewOpen } from '@/app/atelier/atelier-open-actions'
import type { OpenReadBundle } from '@/lib/atelier/open-read-keys'

// One read per screen open, as a GET (T-188 slice 1, PRINCIPLES 6). A route and not a Server Action because
// Next.js sends a page's Server Actions one at a time: the work card's read waited ~13 s behind the frame's
// and the Inventory's reads (measured 02/12, docs/design/2026-12-02/SlowScreens.scope.md). GETs run side by side.
//   GET /api/open/work?id=<id>&cost=1&returnHint=1 → the work card's sections (loadWorkDrawerOpen)
//   GET /api/open/shell?since=<iso>&overview=1   → the Atelier frame's reads (loadAtelierShellOpen)
//   GET /api/open/overview                       → the Overview tab's reads (loadOverviewOpen)
//   GET /api/open/row?id=<id>                    → one work's list row, to open its card from a link (fetchOeuvreById)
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
  } else {
    return refuse('screen', 404)
  }
  return NextResponse.json(bundle, { headers: NO_STORE })
}
