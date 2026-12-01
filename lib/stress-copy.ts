// The throwaway test copy (scripts/stress, docs/design/test-copy/TestsOnDockerCopy.md): its app runs with STRESS_COPY=1
// and a database on this machine. Used to let the copy's finished build (`run-stress-dev.mjs --prod`) sign in the fake
// team account like development mode does (Pem 02/12: tests in seconds instead of minutes).
// Both conditions, never one: the live site's database URL is never local, so this is false there whatever is set.
// Edge-safe (middleware): plain env reads only.
export function isLocalStressCopy(): boolean {
  if (process.env.STRESS_COPY !== '1') return false
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? ''
  return /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?\/?$/.test(url)
}
