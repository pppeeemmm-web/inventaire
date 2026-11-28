// The year pass is the « Année » mode of the « Compléter » pass (Pem « OK » 2026-11-28). Old links keep working:
// `/atelier/year-pass?skip=…` → `/atelier/complete?field=year&skip=…`.

import { redirect } from 'next/navigation'

export default async function YearPassRedirect({ searchParams }: { searchParams: Promise<{ skip?: string }> }) {
  const { skip } = await searchParams
  const ids = (skip ?? '').split(',').map(Number).filter((n) => Number.isInteger(n) && n > 0).slice(0, 500)
  redirect(`/atelier/complete?field=year${ids.length ? `&skip=${ids.join(',')}` : ''}`)
}
