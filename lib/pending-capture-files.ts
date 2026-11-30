/**
 * Pictures on their way to the document screen (`DOC_CAPTURE_HREF`): picked in the phone capture box (📄, the iPhone's
 * own chooser) or dropped together on the desk Journal (several pages = one document). Held in memory across the in-app
 * navigation, taken once by `CaptureDocClient`. Nothing is saved here; a full page load simply finds none and the
 * document screen opens empty.
 */
export const DOC_CAPTURE_HREF = '/atelier/capture?mode=doc'

let pending: File[] = []

export function setPendingCaptureFiles(files: File[]): void {
  pending = files
}

export function takePendingCaptureFiles(): File[] {
  const out = pending
  pending = []
  return out
}
