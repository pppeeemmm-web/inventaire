// Supabase auth session refresh middleware.
// Keeps the auth token alive on every request — required for SSR auth.
// Auth gating for private apps uses layout.tsx + redirect() so React Flight / Server Actions
// never receive an HTML redirect from middleware (that causes "unexpected response").
import { createServerClient, type CookieOptions } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'
import { requestPublicOrigin } from '@/lib/request-public-origin'
import { isLocalStressCopy } from '@/lib/stress-copy'

/** Same-origin path only (blocks open redirects). */
function safeRelativeNext(raw: string | null): string | null {
  if (raw == null || typeof raw !== 'string') return null
  const trimmed = raw.trim()
  if (!trimmed.startsWith('/')) return null
  if (trimmed.startsWith('//') || trimmed.includes('://')) return null
  if (trimmed.includes('\\')) return null
  return trimmed
}

/** Forward pathname to RSC loaders for tab-specific Atelier shell (see loadAtelierShellProps). */
function forwardRequest(request: NextRequest, pathname: string) {
  const requestHeaders = new Headers(request.headers)
  if (pathname.startsWith('/atelier')) {
    requestHeaders.set('x-atelier-pathname', pathname)
  }
  return { headers: requestHeaders }
}

export async function middleware(request: NextRequest) {
  // Never touch Next internals / static assets (matcher should skip these; bail out hard if not).
  const p = request.nextUrl.pathname
  const fwd = forwardRequest(request, p)
  if (p.startsWith('/_next/') || p === '/favicon.ico') {
    return NextResponse.next({ request: fwd })
  }

  // Flight / RSC / prefetch / Server Actions: Supabase cookie refresh here can break the RSC
  // binary/text stream → client shows "An unexpected response was received from the server".
  // See Next.js + Supabase middleware discussions (refresh session on full navigations only).
  const h = request.headers
  if (h.has('RSC') || h.has('Next-Router-Prefetch')) {
    return NextResponse.next({ request: fwd })
  }

  // OAuth return: let the route handler run exchangeCodeForSession alone.
  // Running getUser()/refresh here can race PKCE cookies and cause redirect loops to Google.
  if (p === '/auth/callback' || p.startsWith('/auth/callback/')) {
    return NextResponse.next({ request: fwd })
  }

  let supabaseResponse = NextResponse.next({ request: fwd })

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() { return request.cookies.getAll() },
        setAll(cookiesToSet: { name: string; value: string; options: CookieOptions }[]) {
          cookiesToSet.forEach(({ name, value }: { name: string; value: string }) =>
            request.cookies.set(name, value)
          )
          supabaseResponse = NextResponse.next({ request: fwd })
          cookiesToSet.forEach(({ name, value, options }: { name: string; value: string; options: CookieOptions }) =>
            supabaseResponse.cookies.set(name, value, options)
          )
        },
      },
    }
  )

  // Refresh session — do not remove this line
  try {
    let { data: { user } } = await supabase.auth.getUser()

    // Auth gating: only redirect on real document navigations (never on RSC/SA),
    // otherwise Next can throw "unexpected response" for Flight streams.
    const accept = h.get('accept') ?? ''
    const secFetchDest = h.get('sec-fetch-dest') ?? ''
    const isDocNav =
      request.method === 'GET' &&
      (secFetchDest === 'document' || accept.includes('text/html'))

    const isProtected =
      p === '/atelier' || p.startsWith('/atelier/') ||
      p === '/hub' || p.startsWith('/hub/') ||
      p === '/galerie' || p.startsWith('/galerie/') ||
      p === '/collection' || p.startsWith('/collection/') ||
      p === '/maps' || p.startsWith('/maps/')

    const isAuthRoute =
      p === '/login' || p.startsWith('/login/') ||
      p === '/auth/callback' || p.startsWith('/auth/callback/')

    // Dev-only auto-login: env creds sign you in without OAuth.
    // - Protected URLs: session then continues to the page.
    // - /login: was never "protected", so previews/bookmarks hit the gate; redirect to ?next= or /hub.
    // NEVER triggers in production (env vars must be absent there). The one exception is the throwaway copy's finished
    // build (scripts/stress, `--prod`: Pem 02/12, tests in seconds instead of minutes): STRESS_COPY=1 AND a database on
    // this machine — the live site's database is never local, so this cannot fire there.
    const devAutoLoginReady =
      (process.env.NODE_ENV === 'development' || isLocalStressCopy()) &&
      Boolean(process.env.DEV_AUTO_LOGIN_EMAIL) &&
      Boolean(process.env.DEV_AUTO_LOGIN_PASSWORD)

    // After « Se déconnecter » (cookie set by AccountActions, browser session only): no auto-login, so another
    // account (an admin) can sign in on localhost.
    const skipDevAutoLogin = p === '/login/reset-password' || request.cookies.get('pem_signed_out')?.value === '1'
    const tryDevLoginHere =
      devAutoLoginReady &&
      !skipDevAutoLogin &&
      ((isProtected && !isAuthRoute) || p === '/login' || p.startsWith('/login/'))

    if (!user && isDocNav && tryDevLoginHere) {
      const { error: signInErr } = await supabase.auth.signInWithPassword({
        email: process.env.DEV_AUTO_LOGIN_EMAIL!,
        password: process.env.DEV_AUTO_LOGIN_PASSWORD!,
      })
      if (signInErr) {
        const safeMsg = signInErr.message.replace(
          /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g,
          '[email]',
        )
        console.error('[middleware] dev auto-login failed:', safeMsg)
      } else {
        const refreshed = await supabase.auth.getUser()
        user = refreshed.data.user
        if (user && (p === '/login' || p.startsWith('/login/'))) {
          const dest =
            safeRelativeNext(request.nextUrl.searchParams.get('next')) ?? '/hub'
          const redir = NextResponse.redirect(new URL(dest, requestPublicOrigin(request)))
          for (const c of supabaseResponse.cookies.getAll()) {
            redir.cookies.set(c.name, c.value)
          }
          return redir
        }
      }
    }

    if (!user && isDocNav && isProtected && !isAuthRoute) {
      const next = request.nextUrl.pathname + request.nextUrl.search
      const login = new URL('/login', requestPublicOrigin(request))
      login.searchParams.set('next', next)
      return NextResponse.redirect(login)
    }
  } catch (e) {
    console.error('[middleware] supabase.auth.getUser()', e)
  }

  return supabaseResponse
}

export const config = {
  matcher: [
    // Exclude all of `/_next/*` (not only `_next/static`) so dev chunks, CSS, Turbopack, etc.
    // never hit this middleware — avoids spurious 404s / broken RSC when new subpaths appear.
    '/((?!_next/|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
}
