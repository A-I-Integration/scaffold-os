import { jsPDF } from 'jspdf'
import { datumDe, type Besichtigung } from './besichtigung'

// Besichtigungsprotokoll als PDF (Kopf wie bei Nachträgen, Fotos bereits verkleinert als Data-URL).

export interface BesichtigungPdfFoto { dataUrl: string; breitePx: number; hoehePx: number; text: string }
export interface BesichtigungPdfInput {
  protokoll: Besichtigung
  kunde: string
  adresse?: string
  projektName?: string
  firma?: { name?: string | null; street?: string | null; zip?: string | null; city?: string | null } | null
  fotos?: BesichtigungPdfFoto[]
}

const NAVY: [number, number, number] = [30, 58, 138]
const GRAU: [number, number, number] = [71, 85, 105]
const DUNKEL: [number, number, number] = [15, 23, 42]

export function erzeugeBesichtigungPdf(input: BesichtigungPdfInput): jsPDF {
  const b = input.protokoll
  const doc = new jsPDF()
  const w = doc.internal.pageSize.getWidth()
  const h = doc.internal.pageSize.getHeight()
  const firmenname = String(input.firma?.name || '').trim()

  doc.setFillColor(...NAVY); doc.rect(0, 0, w, 32, 'F')
  doc.setTextColor(255, 255, 255); doc.setFont('helvetica', 'bold'); doc.setFontSize(firmenname ? 15 : 18)
  doc.text(firmenname || 'SCAFFOLD OS', 14, 15)
  if (input.firma) {
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8)
    doc.text(String(input.firma.street || ''), 14, 21.5)
    doc.text([input.firma.zip, input.firma.city].filter(Boolean).join(' '), 14, 26)
  }
  doc.setFont('helvetica', 'bold'); doc.setFontSize(18)
  doc.text('BESICHTIGUNGSPROTOKOLL', w - 14, 15, { align: 'right' })
  doc.setFont('helvetica', 'normal'); doc.setFontSize(9)
  doc.text(datumDe(b.datum), w - 14, 22, { align: 'right' })

  let y = 44
  const neueSeiteWenn = (platz: number) => { if (y + platz > h - 20) { doc.addPage(); y = 20 } }
  const zeile = (label: string, wert: string) => {
    doc.setFont('helvetica', 'bold'); doc.setFontSize(9); doc.setTextColor(...GRAU)
    doc.text(label, 14, y)
    doc.setFont('helvetica', 'normal'); doc.setTextColor(...DUNKEL)
    const teile = doc.splitTextToSize(wert || '–', w - 14 - 52)
    doc.text(teile, 52, y)
    y += Math.max(1, teile.length) * 5 + 2
  }
  zeile('Kunde', input.kunde)
  if (input.adresse) zeile('Objekt', input.adresse)
  if (input.projektName) zeile('Anfrage', input.projektName)
  zeile('Datum', datumDe(b.datum))
  if (b.ort) zeile('Ort / Bereich', b.ort)
  if (b.anwesende) zeile('Anwesend', b.anwesende)
  if (b.von) zeile('Erfasst von', b.von)

  const abschnitt = (titel: string) => {
    neueSeiteWenn(20)
    y += 4
    doc.setFont('helvetica', 'bold'); doc.setFontSize(11); doc.setTextColor(...NAVY)
    doc.text(titel, 14, y); y += 7
    doc.setFont('helvetica', 'normal'); doc.setFontSize(10); doc.setTextColor(...DUNKEL)
  }

  if (b.masse.length) {
    abschnitt('Maße')
    for (const m of b.masse) {
      neueSeiteWenn(7)
      doc.text(m.bezeichnung || '–', 14, y)
      doc.text([m.wert, m.einheit].filter(Boolean).join(' ') || '–', w - 14, y, { align: 'right' })
      doc.setDrawColor(226, 232, 240); doc.line(14, y + 1.8, w - 14, y + 1.8)
      y += 6.5
    }
  }
  if (b.hinweise) {
    abschnitt('Hinweise')
    for (const t of doc.splitTextToSize(b.hinweise, w - 28) as string[]) { neueSeiteWenn(6); doc.text(t, 14, y); y += 5 }
  }

  const fotos = input.fotos ?? []
  if (fotos.length) {
    abschnitt('Fotos')
    const boxB = (w - 28 - 6) / 2
    const boxH = 62
    const zeileH = boxH + 12
    for (let i = 0; i < fotos.length; i += 2) {
      neueSeiteWenn(zeileH)
      for (let s = 0; s < 2 && i + s < fotos.length; s++) {
        const f = fotos[i + s]
        const faktor = Math.min(boxB / f.breitePx, boxH / f.hoehePx)
        const x = 14 + s * (boxB + 6)
        try { doc.addImage(f.dataUrl, 'JPEG', x, y, f.breitePx * faktor, f.hoehePx * faktor) } catch { /* defektes Bild überspringen */ }
        if (f.text) {
          doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(...GRAU)
          doc.text((doc.splitTextToSize(f.text, boxB) as string[]).slice(0, 2), x, y + boxH + 4)
        }
      }
      y += zeileH
    }
  }

  const seiten = doc.getNumberOfPages()
  const fuss = [firmenname, input.firma?.street, [input.firma?.zip, input.firma?.city].filter(Boolean).join(' ')].filter(Boolean).join(' · ')
  for (let i = 1; i <= seiten; i++) {
    doc.setPage(i)
    doc.setDrawColor(203, 213, 225); doc.setLineWidth(0.3); doc.line(14, h - 14, w - 14, h - 14)
    doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5); doc.setTextColor(...GRAU)
    doc.text(fuss, 14, h - 9)
    doc.text(`Seite ${i} von ${seiten}`, w - 14, h - 9, { align: 'right' })
  }
  return doc
}
