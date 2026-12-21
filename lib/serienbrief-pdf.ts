import { jsPDF } from 'jspdf'

// Ein Brief je Seite (bei langem Text mehrere Seiten). Schlicht gehalten: Firma oben, Datum, Betreff, Text.
export interface BriefEingabe { betreff: string; text: string }

export function baueSerienbriefPdf(briefe: BriefEingabe[], firma: { name: string; ort: string }, datum: string): jsPDF {
  const doc = new jsPDF()
  const w = doc.internal.pageSize.getWidth()
  const h = doc.internal.pageSize.getHeight()
  briefe.forEach((b, i) => {
    if (i > 0) doc.addPage()
    doc.setTextColor(15, 23, 42)
    doc.setFont('helvetica', 'bold'); doc.setFontSize(14)
    if (firma.name) doc.text(firma.name, 20, 22)
    doc.setFont('helvetica', 'normal'); doc.setFontSize(10)
    doc.text([firma.ort, datum].filter(Boolean).join(', '), w - 20, 22, { align: 'right' })
    doc.setDrawColor(203, 213, 225); doc.line(20, 27, w - 20, 27)
    let y = 42
    doc.setFont('helvetica', 'bold'); doc.setFontSize(12)
    const kopf = doc.splitTextToSize(b.betreff, w - 40)
    doc.text(kopf, 20, y); y += kopf.length * 6 + 6
    doc.setFont('helvetica', 'normal'); doc.setFontSize(11)
    for (const zeile of doc.splitTextToSize(b.text, w - 40) as string[]) {
      if (y > h - 25) { doc.addPage(); y = 25 }
      doc.text(zeile, 20, y); y += 5.6
    }
  })
  return doc
}
