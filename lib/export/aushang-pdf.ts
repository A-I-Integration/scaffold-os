// ============================================================
// SCAFFOLD OS – Aushang „Gerüst freigegeben“ (A4 hoch, für den Gerüstzugang)
// Enthält nur, was der Betrieb bei der Freigabe angegeben hat. Kein Prüfprotokoll und kein Standsicherheitsnachweis.
// ============================================================

import { jsPDF } from 'jspdf'
import { pdfText } from './lastannahmen-pdf'

export interface AushangDaten {
  baustelle: string; adresse?: string | null; abschnitt: string
  flaechen?: string | null; verwendungszweck?: string | null; geplanteArbeiten?: string | null
  befaehigtePerson: string; freigegebenAm: string // z. B. „05.11.2026, 08:33 Uhr“
  firma?: string | null; telefon?: string | null
  qrDataUrl?: string | null; qrText?: string | null
}

export function erzeugeAushangPdf(d: AushangDaten): Uint8Array {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' })
  const B = 210, R = 15
  doc.setFillColor(26, 127, 60); doc.rect(0, 0, B, 42, 'F')
  doc.setTextColor(255, 255, 255); doc.setFont('helvetica', 'bold'); doc.setFontSize(30); doc.text('GERÜST FREIGEGEBEN', B / 2, 22, { align: 'center' })
  doc.setFontSize(13); doc.setFont('helvetica', 'normal'); doc.text('Freigegeben zur Nutzung', B / 2, 33, { align: 'center' })

  doc.setTextColor(29, 29, 31)
  let y = 58
  const zeile = (label: string, wert?: string | null) => {
    if (!wert) return
    doc.setFont('helvetica', 'bold'); doc.setFontSize(10); doc.setTextColor(110, 110, 115); doc.text(pdfText(label), R, y)
    doc.setFont('helvetica', 'normal'); doc.setFontSize(13); doc.setTextColor(29, 29, 31)
    const zeilen = doc.splitTextToSize(pdfText(wert), B - 2 * R) as string[]
    doc.text(zeilen, R, y + 6); y += 6 + zeilen.length * 6 + 5
  }
  zeile('Baustelle', d.baustelle)
  zeile('Adresse', d.adresse)
  zeile('Gerüstabschnitt', d.abschnitt)
  zeile('Eingerüstete Flächen', d.flaechen)
  zeile('Verwendungszweck', d.verwendungszweck)
  zeile('Geplante Arbeiten', d.geplanteArbeiten)
  doc.setDrawColor(200, 200, 205); doc.line(R, y, B - R, y); y += 8
  zeile('Freigegeben durch (befähigte Person)', d.befaehigtePerson)
  zeile('Freigegeben am', d.freigegebenAm)
  if (d.qrDataUrl) {
    doc.addImage(d.qrDataUrl, 'PNG', B - R - 45, 235, 45, 45)
    doc.setFontSize(8); doc.setTextColor(110, 110, 115)
    doc.text(pdfText(d.qrText || 'Unterlagen der Baustelle'), B - R - 22.5, 283, { align: 'center' })
  }
  if (d.firma) {
    doc.setFont('helvetica', 'normal'); doc.setFontSize(10); doc.setTextColor(60, 60, 65)
    doc.text(pdfText(d.firma), R, 270); if (d.telefon) doc.text(pdfText(d.telefon), R, 276)
  }
  return new Uint8Array(doc.output('arraybuffer'))
}
