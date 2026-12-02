// Server client — use in Server Components, Server Actions, Route Handlers
import { createServerClient, type CookieOptions } from '@supabase/ssr'
import { cookies } from 'next/headers'
import { createClient as createSupabaseJsClient } from '@supabase/supabase-js'
import type { Database } from '@/lib/types/supabase.generated'

export async function createClient(opts?: { headers?: Record<string, string> }) {
  const cookieStore = await cookies()

  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL ?? '',
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '',
    {
      ...(opts?.headers ? { global: { headers: opts.headers } } : {}),
      cookies: {
        getAll() { return cookieStore.getAll() },
        setAll(cookiesToSet: { name: string; value: string; options: CookieOptions }[]) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options)
            )
          } catch {
            // Ignore — called from a Server Component where cookies can't be set
          }
        },
      },
    }
  )
}

// Anon client without cookies — public pages that must stay static / ISR
// (reading cookies() would make the route dynamic). Sees exactly what a
// logged-out visitor sees (anon role + RLS).
export function createPublicAnonClient() {
  return createSupabaseJsClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL ?? '',
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '',
    { auth: { persistSession: false, autoRefreshToken: false } },
  )
}

// Service-role client — server-side only, bypasses RLS.
// Used for /c/:token validation and other admin operations.
export function createServiceClient() {
  const { createClient } = require('@supabase/supabase-js')
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL ?? '',
    process.env.SUPABASE_SERVICE_ROLE_KEY ?? ''
  )
}
