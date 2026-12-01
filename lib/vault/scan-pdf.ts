import 'server-only'

// The PDF of a page-scan, made on request (docs/archive/design/2026-11-30/ScanAvif.scope.md decision 3): one A4 page per
// picture, as the scan door made it before the pages became AVIF images. A picture wider than tall gets a landscape
// page, so its text is never laid on its side. pdfkit takes JPEG / PNG only: an AVIF page is decoded to JPEG first.
import sharp from 'sharp'

export async function buildScanPdf(pages: Buffer[]): Promise<Buffer> {
  const jpegs: Array<{ jpeg: Buffer; landscape: boolean }> = []
  for (const page of pages) {
    const { data, info } = await sharp(page).jpeg({ quality: 90 }).toBuffer({ resolveWithObject: true })
    jpegs.push({ jpeg: data, landscape: info.width > info.height })
  }
  const PDFDocument = (await import('pdfkit')).default
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 36, autoFirstPage: false })
    const chunks: Buffer[] = []
    doc.on('data', (c: Buffer) => chunks.push(c))
    doc.on('end', () => resolve(Buffer.concat(chunks)))
    doc.on('error', reject)
    for (const page of jpegs) {
      doc.addPage({ size: 'A4', margin: 36, layout: page.landscape ? 'landscape' : 'portrait' })
      doc.image(page.jpeg, 36, 36, { fit: page.landscape ? [770, 523] : [523, 770], align: 'center', valign: 'center' })
    }
    doc.end()
  })
}
