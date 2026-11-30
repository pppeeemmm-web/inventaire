import { NextRequest, NextResponse } from 'next/server'
import { readBookDesk, readLibraryCounts, readLibraryPage } from '@/lib/library/read'
import { isReadingKind, isReadingStatus } from '@/lib/library/books'

// Bibliothèque reads (docs/design/2026-11-30/ReadingList.md). A route and not a Server Action because reads must not
// queue behind saves (BuildingPrinciples commandment 6) — same reason as /api/ideas.
// GET ?id=<uuid> → one book's page (book, moments, idea, works, same author).
// GET ?counts=1&q=&kind= → counts per status (asked of the database).
// GET ?status=a_lire&q=&kind=&offset=n → one column, one page of 30.
// Team only; each table's RLS applies.
export const dynamic = 'force-dynamic'

const noStore = { 'Cache-Control': 'no-store' }
const code = (e: string) => (e === 'auth' ? 401 : e === 'not_found' ? 404 : 400)

export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams
  const id = q.get('id')
  if (id) {
    const res = await readBookDesk(id)
    if ('error' in res) return NextResponse.json(res, { status: code(res.error) })
    return NextResponse.json(res, { headers: noStore })
  }
  const kindRaw = q.get('kind')
  const kind = isReadingKind(kindRaw) ? kindRaw : null
  const search = q.get('q') ?? ''
  if (q.get('counts')) {
    const res = await readLibraryCounts({ q: search, kind })
    if ('error' in res) return NextResponse.json(res, { status: code(res.error) })
    return NextResponse.json(res, { headers: noStore })
  }
  const status = q.get('status')
  if (!isReadingStatus(status)) return NextResponse.json({ error: 'status' }, { status: 400 })
  const res = await readLibraryPage({ status, q: search, kind, offset: Number(q.get('offset')) || 0 })
  if ('error' in res) return NextResponse.json(res, { status: code(res.error) })
  return NextResponse.json(res, { headers: noStore })
}
