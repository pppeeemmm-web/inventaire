/**
 * Kaizen #43 slice 2 (stream_private_media.sql §8): a voice note, photo or paper its author locked with a private
 * Journal line is « locked, not gone » (Pem 30/11). Others learn only that it is there, whose it is and where it is
 * filed — never its words, file or key. One read for every screen; the database decides who may learn of what.
 */
export type LockedMedia = {
  kind: 'voice' | 'photo' | 'document'
  id: string
  author: string
  created_at: string
  oeuvre_id: number | null
  contact_id: number | null
  concept_id: string | null
  folder: string | null
}

export type LockedMediaQuery = {
  voice?: string[]
  photo?: string[]
  document?: string[]
  oeuvre?: number
  contact?: number
  concept?: string
  folder?: string
  kinds?: Array<LockedMedia['kind']>
}

type Rpc = { rpc: (f: string, a: object) => PromiseLike<{ data: unknown; error: { message: string } | null }> }

/** Asks `locked_media` with the reader's own rights (browser or server client). No argument = every item locked by
 *  someone else that this reader could see before the lock. A failed read is an empty list (the screen goes on). */
export async function fetchLockedMedia(sb: unknown, q: LockedMediaQuery = {}): Promise<LockedMedia[]> {
  const args: Record<string, unknown> = {}
  if (q.voice?.length) args.p_voice = q.voice
  if (q.photo?.length) args.p_photo = q.photo
  if (q.document?.length) args.p_document = q.document
  if (q.oeuvre != null) args.p_oeuvre = q.oeuvre
  if (q.contact != null) args.p_contact = q.contact
  if (q.concept) args.p_concept = q.concept
  if (q.folder != null) args.p_folder = q.folder
  if (q.kinds?.length) args.p_kinds = q.kinds
  const { data, error } = await (sb as Rpc).rpc('locked_media', args)
  if (error || !Array.isArray(data)) return []
  return data as LockedMedia[]
}
