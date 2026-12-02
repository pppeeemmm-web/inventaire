/** Browser side of a long imported recording: PUT the file straight to R2 on a presigned URL, with progress.
 *  XHR, not fetch: `fetch` has no upload progress. Needs the CORS PUT rule on the paintings bucket. */
export function putToR2(url: string, blob: Blob, contentType: string, onPct: (pct: number) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open('PUT', url)
    xhr.setRequestHeader('Content-Type', contentType)
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && e.total > 0) onPct(Math.min(99, Math.floor((e.loaded / e.total) * 100)))
    }
    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error(`R2 PUT ${xhr.status}`)))
    xhr.onerror = () => reject(new Error('network error'))
    xhr.onabort = () => reject(new Error('aborted'))
    xhr.send(blob)
  })
}
