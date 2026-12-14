// Browser-seitig: Seitentext einer Leistungsverzeichnis-PDF holen. Hat die PDF eine Textebene, wird sie direkt gelesen; ein Scan
// (nur Bilder) wird Seite für Seite per Texterkennung (Tesseract, Dateien von der eigenen Seite) gelesen. Die Datei verlässt das Gerät nicht.

export const LV_MAX_SEITEN = 40
export const LV_MAX_BYTES = 25 * 1024 * 1024

export interface LvDateiText { seiten: string[]; ocr: boolean; gekuerzt: boolean }

export async function leseLvDatei(datei: File, fortschritt?: (t: string) => void): Promise<LvDateiText> {
  if (!/\.pdf$/i.test(datei.name)) throw new Error('Bitte eine PDF-Datei wählen.')
  if (datei.size > LV_MAX_BYTES) throw new Error('Die Datei ist größer als 25 MB.')
  fortschritt?.('PDF wird gelesen …')
  const pdfjs = await import('pdfjs-dist')
  pdfjs.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).toString()
  const dok = await pdfjs.getDocument({ data: new Uint8Array(await datei.arrayBuffer()) }).promise
  const anzahl = Math.min(dok.numPages, LV_MAX_SEITEN)
  const gekuerzt = dok.numPages > LV_MAX_SEITEN
  const texte: string[] = []
  for (let n = 1; n <= anzahl; n++) {
    const inhalt = await (await dok.getPage(n)).getTextContent()
    const zeilen = new Map<number, { x: number; s: string }[]>()
    for (const it of inhalt.items as { str?: string; transform: number[] }[]) {
      if (typeof it.str !== 'string' || !it.str.trim()) continue
      const y = Math.round(it.transform[5] / 3)
      const l = zeilen.get(y) || []
      l.push({ x: it.transform[4], s: it.str })
      zeilen.set(y, l)
    }
    texte.push([...zeilen.entries()].sort((a, b) => b[0] - a[0]).map(([, l]) => l.sort((a, b) => a.x - b.x).map((t) => t.s).join(' ')).join('\n'))
  }
  if (texte.join('').replace(/\s/g, '').length >= 30 * anzahl) return { seiten: texte, ocr: false, gekuerzt }

  // Scan ohne Textebene: jede Seite als Bild darstellen und erkennen
  const { createWorker } = await import('tesseract.js')
  const w = await createWorker('deu', 1, { workerPath: '/tesseract/worker.min.js', corePath: '/tesseract', langPath: '/tesseract/lang', gzip: true, workerBlobURL: false })
  try {
    const seiten: string[] = []
    for (let n = 1; n <= anzahl; n++) {
      fortschritt?.(`Texterkennung Seite ${n} von ${anzahl} …`)
      const seite = await dok.getPage(n)
      const vp = seite.getViewport({ scale: 2.5 })
      const canvas = document.createElement('canvas')
      canvas.width = Math.ceil(vp.width); canvas.height = Math.ceil(vp.height)
      await seite.render({ canvasContext: canvas.getContext('2d')!, viewport: vp, canvas }).promise
      seiten.push((await w.recognize(canvas)).data.text)
      canvas.width = 0; canvas.height = 0
    }
    return { seiten, ocr: true, gekuerzt }
  } finally { await w.terminate().catch(() => undefined) }
}
