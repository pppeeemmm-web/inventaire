import { requireSession } from '@/lib/require-session'
import { AtelierSWRegistrar } from '@/lib/sw-install/AtelierSWRegistrar'
import { InternalSessionChrome } from '@/components/shared/InternalSessionChrome'
import { HubOnTop } from '@/components/hub/HubOnTop'

export default async function HubLayout({ children }: { children: React.ReactNode }) {
  await requireSession()
  return (
    <InternalSessionChrome>
      <AtelierSWRegistrar />
      {/* F6: a work or a person opened from the phone comes on top; nothing loaded until a tap. */}
      <HubOnTop>{children}</HubOnTop>
    </InternalSessionChrome>
  )
}
