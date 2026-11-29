/**
 * Pictures picked in the phone capture box (📄, the iPhone's own chooser) on their way to the document screen
 * (`/atelier/capture?mode=doc`): held in memory across the in-app navigation, taken once by `CaptureDocClient`.
 * Nothing is saved here; a full page load simply finds none and the document screen opens empty.
 */
let pending: File[] = []

export function setPendingCaptureFiles(files: File[]): void {
  pending = files
}

export function takePendingCaptureFiles(): File[] {
  const out = pending
  pending = []
  return out
}
