// ============================================================
// SCAFFOLD OS – Materialliste eines Einsatzes (A4 hoch): Artikel und Menge aus dem Materialplan der Disposition.
// Nichts wird ergänzt oder geschätzt.
// ============================================================

import { jsPDF } from 'jspdf'
import { pdfText } from './lastannahmen-pdf'

export interface MaterialKopf { baustelle: string; adresse?: string | null; datum: string; art: string }

export function erzeugeMaterialliste(zeilen: { name: string; menge: number }[], kopf: MaterialKopf): Uint8Array {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' })
  const R = 15, B = 210, H = 297
  const kopfzeile = () => {
    doc.setFillColor(51, 65, 85); doc.rect(0, 0, B, 16, 'F')
    doc.setTextColor(255, 255, 255); doc.setFont('helvetica', 'bold'); doc.setFontSize(13); doc.text('Materialliste', R, 10.5)
    doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.text(pdfText(`${kopf.art} · ${kopf.datum}`), B - R, 10.5, { align: 'right' })
    doc.setFillColor(232, 89, 12); doc.rect(0, 16, B, 1.2, 'F')
  }
  kopfzeile()
  doc.setTextColor(29, 29, 31); doc.setFont('helvetica', 'bold'); doc.setFontSize(14); doc.text(pdfText(kopf.baustelle), R, 28)
  doc.setFont('helvetica', 'normal'); doc.setFontSize(10)
  if (kopf.adresse) doc.text(pdfText(kopf.adresse), R, 34)
  let y = 46
  doc.setFont('helvetica', 'bold'); doc.setFontSize(10); doc.text('Artikel', R, y); doc.text('Menge', B - R, y, { align: 'right' })
  doc.setDrawColor(150, 150, 155); doc.line(R, y + 2, B - R, y + 2)
  y += 9; doc.setFont('helvetica', 'normal')
  for (const z of zeilen) {
    if (y > H - 20) { doc.addPage(); kopfzeile(); y = 28 }
    doc.text(pdfText(z.name), R, y, { maxWidth: B - 2 * R - 25 }); doc.text(String(z.menge), B - R, y, { align: 'right' })
    doc.setDrawColor(225, 225, 228); doc.line(R, y + 2, B - R, y + 2)
    y += 8
  }
  return new Uint8Array(doc.output('arraybuffer'))
}
