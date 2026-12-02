import { Suspense } from 'react'
import { getSessionUserDisplay } from '@/lib/session-user'
import { LoggedInBar } from '@/components/shared/LoggedInBar'
import { PhoneReviewFab } from '@/components/shared/PhoneReviewFab'
import { VoiceRecoveryOffer } from '@/components/shared/VoiceRecoveryOffer'

/**
 * Protected internal shell — floating signed-in hint only.
 * The pill streams in after the first byte (R2 speed, PhoneToday.notes.md): its name needs two more
 * Supabase reads, about 0.4 s from the server, and it is fixed-position so nothing moves when it lands.
 * The session check itself stays in each layout's `requireSession()`, before anything is sent.
 */
export function InternalSessionChrome({ children }: { children: React.ReactNode }) {
  return (
    <>
      <Suspense fallback={null}>
        <SessionPill />
      </Suspense>
      {children}
      {/* « ⚑ » on every phone screen: a bug or an idea without leaving the screen (ReviewTool.md step 5). */}
      <PhoneReviewFab />
      {/* A voice note cut mid-recording is offered as soon as the app opens again (T-192). */}
      <VoiceRecoveryOffer />
    </>
  )
}

async function SessionPill() {
  const { displayName, fullName } = await getSessionUserDisplay()
  return <LoggedInBar displayName={displayName} fullName={fullName} />
}
