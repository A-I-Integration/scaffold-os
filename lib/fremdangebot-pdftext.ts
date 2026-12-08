import { zeilenAusItems, type PdfZeile } from '@/lib/fremdangebot-lesen'

// Browser-seitig: die Textzeilen einer PDF mit ihrer Lage holen (pdf.js, wie beim Planimport). Die Datei verlässt dabei das Gerät nicht.
export async function holePdfZeilen(datei: File, maxSeiten = 20): Promise<PdfZeile[][]> {
  const pdfjs = await import('pdfjs-dist')
  pdfjs.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).toString()
  const dok = await pdfjs.getDocument({ data: new Uint8Array(await datei.arrayBuffer()) }).promise
  const seiten: PdfZeile[][] = []
  for (let n = 1; n <= Math.min(dok.numPages, maxSeiten); n++) {
    const inhalt = await (await dok.getPage(n)).getTextContent()
    seiten.push(zeilenAusItems(inhalt.items as unknown as { str: string; transform: number[] }[]))
  }
  return seiten
}
