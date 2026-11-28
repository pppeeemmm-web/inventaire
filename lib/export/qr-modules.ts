import QRCode from 'qrcode'

/** QR modules (error correction M) with a 1-module quiet zone inside the square — the label's own white padding
 *  adds the rest. Drawn as vector in PDFs and HTML so it prints sharp. Shared by work and place labels. */
export function qrModules(text: string): { n: number; dark: (r: number, c: number) => boolean } {
  const m = QRCode.create(text, { errorCorrectionLevel: 'M' }).modules
  return { n: m.size + 2, dark: (r, c) => r >= 1 && c >= 1 && r <= m.size && c <= m.size && m.get(r - 1, c - 1) === 1 }
}
