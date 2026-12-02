'use client'

import dynamic from 'next/dynamic'
import { useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import { JOURNAL_DAYS_CHANGED_EVENT } from '@/lib/journal/entry-saved-event'
import { MIN_AUDIO_BYTES, findRecoverable } from '@/lib/voice/recovery-store'

const VoiceNoteSheet = dynamic(() => import('@/components/shared/VoiceNoteSheet').then((m) => m.VoiceNoteSheet), { ssr: false })

/**
 * A voice note cut mid-recording (app killed, dead battery) is offered the moment the app opens again, on whatever
 * screen it opens — not only when the voice button is tapped again (Pem's iPhone check 02/12: he reopened the app,
 * read the Journal day and saw nothing; the offer was waiting behind the voice button). Mounted once for every
 * signed-in screen (`InternalSessionChrome`), phone and desk: one read of the phone's own store when the page loads,
 * nothing from the server. The sheet itself shows the offer (play back, save as a note, throw away) and never starts
 * the microphone here.
 */
export function VoiceRecoveryOffer() {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  useEffect(() => {
    let cancelled = false
    void findRecoverable({ minBytes: MIN_AUDIO_BYTES })
      .catch(() => null)
      .then((found) => {
        if (!cancelled && found) setOpen(true)
      })
    return () => {
      cancelled = true
    }
  }, [])
  if (!open) return null
  return (
    <VoiceNoteSheet
      open
      recoverOnly
      oeuvreOptions={[]}
      onClose={() => setOpen(false)}
      onSaved={() => {
        // The Journal stream under the offer reads its days again (its own event); server-rendered pages refresh.
        window.dispatchEvent(new CustomEvent(JOURNAL_DAYS_CHANGED_EVENT))
        if (navigator.onLine !== false) router.refresh()
      }}
    />
  )
}
