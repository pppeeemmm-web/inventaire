'use server'

// The public enquiry form's door (BuildingPrinciples 2): the only writer of a public `inquiry` row.
// Checks what the browser could skip — lengths, email shape, a known category, ids of the right form — then writes
// with the service role: the browser roles hold no INSERT on `inquiry` (supabase/sql/inquiry_door_only.sql).
// The kit token stays empty here (kit enquiries go through app/c/[token]/actions.ts).

import { createServiceClient } from '@/lib/supabase/server'
import { logError } from '@/lib/error-reporter/server'
import { isEnquiryCategory } from '@/lib/enquiry-categories'
import { ENQUIRY_MAX } from '@/lib/enquiry-limits'

export type EnquiryResult = { ok: true } | { error: 'empty' | 'email' | 'too_long' | 'category' | 'failed' }

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export async function sendEnquiry(input: {
  name: string
  email: string
  message: string
  category: string
  /** `?oeuvre_id=` of the page, as typed in the address; ignored when not a number. */
  oeuvreId?: string | null
  /** `?order=` of the page (a `work_order` id); ignored when not a uuid. */
  orderId?: string | null
}): Promise<EnquiryResult> {
  const name = String(input?.name ?? '').trim()
  const email = String(input?.email ?? '').trim()
  const message = String(input?.message ?? '').trim()
  const category = String(input?.category ?? '')
  if (!name || !email || !message) return { error: 'empty' }
  if (name.length > ENQUIRY_MAX.name || email.length > ENQUIRY_MAX.email || message.length > ENQUIRY_MAX.message) return { error: 'too_long' }
  if (!EMAIL_RE.test(email)) return { error: 'email' }
  if (!isEnquiryCategory(category)) return { error: 'category' }

  const row: Record<string, unknown> = { name, email, message, category, status: 'open' }
  const oeuvre = String(input?.oeuvreId ?? '')
  if (/^\d{1,9}$/.test(oeuvre)) row.oeuvre_id = Number(oeuvre)
  const order = String(input?.orderId ?? '')
  if (UUID_RE.test(order)) row.work_order_id = order

  const sb = createServiceClient()
  const { error } = await sb.from('inquiry').insert([row])
  if (error) {
    await logError('Public enquiry not saved', error, { source: 'enquiry.sendEnquiry', metadata: { category } })
    return { error: 'failed' }
  }
  return { ok: true }
}
