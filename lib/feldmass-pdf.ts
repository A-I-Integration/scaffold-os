import { jsPDF } from 'jspdf'
import autoTable from 'jspdf-autotable'
import { DUNKEL, GRAU_TEXT, NAVY, fmt, seitenFuss, type AufmassblattInput } from '@/lib/aufmassblatt-pdf'
import { berechneFeldmass, type Feldmass, type FeldmassErgebnis } from '@/lib/feldmass'

// ============================================================
// SCAFFOLD OS – Aufmaß nach Feldmaß (PDF)
//
// Je Seite jedes Feld einzeln: Feldbreite × Höhe = Fläche, Summe je Seite, Konsolen in lfm, Gesamtfläche.
// `zeichneFeldmassTabellen` zeichnet nur die Tabellen in ein vorhandenes Dokument (für Angebot und Rechnung als Anlage),
// `erzeugeFeldmassPdf` macht daraus ein eigenes Blatt mit Kopf, Datum/Ort und Unterschriftsfeldern.
// Gerechnet wird in lib/feldmass.ts – hier wird nichts gerechnet, nur gesetzt.
// ============================================================

export interface FeldmassPdfInput {
  kunde: string
  adresse: string
  system?: string
  datum?: Date
  feldmass: Feldmass
  firma?: AufmassblattInput['firma']
  unterschriftDataUrl?: string | null
}

const HINWEIS = (zuschlag: string) =>
  `Fläche je Feld = Feldbreite × Höhe (auf 2 Nachkommastellen gerundet). Die Höhe gilt bis zum obersten Belag zuzüglich ${zuschlag || '2,00'} m. ` +
  'Welche Maße vertraglich abgerechnet werden, richtet sich nach der Vereinbarung mit dem Auftraggeber.'

/** Zeichnet die Tabellen je Seite und die Gesamtsumme ab `startY`; Rückgabe: Y-Position unter der letzten Tabelle. */
export function zeichneFeldmassTabellen(doc: jsPDF, e: FeldmassErgebnis, startY: number, zuschlagText = '2,00'): number {
  const w = doc.internal.pageSize.getWidth()
  let y = startY
  for (const s of e.seiten) {
    if (y > 235) { doc.addPage(); y = 24 }
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(11)
    doc.setTextColor(...DUNKEL)
    doc.text(s.name, 14, y)
    autoTable(doc, {
      startY: y + 2,
      head: [['Feld', 'Breite (m)', 'Höhe (m)', 'Fläche (m²)']],
      body: [
        ...s.zeilen.map((z) => [String(z.nr), fmt(z.breiteM), fmt(z.hoeheM), fmt(z.flaecheM2)]),
        ['', '', `Summe ${s.name}`, fmt(s.summeM2)],
      ],
      theme: 'plain',
      margin: { left: 14, right: 14 },
      styles: { fontSize: 10, cellPadding: { top: 2.2, bottom: 2.2, left: 3, right: 3 }, textColor: DUNKEL },
      headStyles: { fillColor: NAVY, textColor: 255, fontStyle: 'bold', fontSize: 9 },
      alternateRowStyles: { fillColor: [248, 250, 252] },
      columnStyles: { 0: { cellWidth: 16, halign: 'center' }, 1: { halign: 'right' }, 2: { halign: 'right' }, 3: { halign: 'right', fontStyle: 'bold' } },
      didParseCell: (d) => {
        if (d.section === 'head' && d.column.index >= 1) d.cell.styles.halign = 'right'
        if (d.section === 'body' && d.row.index === s.zeilen.length) { d.cell.styles.fontStyle = 'bold'; d.cell.styles.fillColor = [219, 234, 254] }
      },
    })
    y = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y) + 3
    if (s.konsolen.length > 0) {
      autoTable(doc, {
        startY: y,
        head: [['Konsolen', 'Anzahl', 'Breite (m)', 'Länge (lfm)']],
        body: [...s.konsolen.map((k) => [k.bezeichnung, String(k.anzahl).replace('.', ','), fmt(k.breiteM), fmt(k.lfm)]), ['', '', 'Summe Konsolen', fmt(s.konsolenLfm)]],
        theme: 'plain',
        margin: { left: 14, right: 14 },
        styles: { fontSize: 9.5, cellPadding: { top: 2, bottom: 2, left: 3, right: 3 }, textColor: DUNKEL },
        headStyles: { fillColor: GRAU_TEXT, textColor: 255, fontStyle: 'bold', fontSize: 9 },
        columnStyles: { 1: { halign: 'right', cellWidth: 22 }, 2: { halign: 'right' }, 3: { halign: 'right', fontStyle: 'bold' } },
        didParseCell: (d) => {
          if (d.section === 'head' && d.column.index >= 1) d.cell.styles.halign = 'right'
          if (d.section === 'body' && d.row.index === s.konsolen.length) d.cell.styles.fontStyle = 'bold'
        },
      })
      y = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y) + 3
    }
    y += 5
  }
  if (y > 255) { doc.addPage(); y = 24 }
  autoTable(doc, {
    startY: y,
    body: [
      ['Gesamtfläche', `${fmt(e.gesamtM2)} m²`],
      ...(e.konsolenLfm > 0 ? [['Konsolen gesamt', `${fmt(e.konsolenLfm)} lfm`]] : []),
    ],
    theme: 'plain',
    margin: { left: 14, right: 14 },
    styles: { fontSize: 11, cellPadding: 3, textColor: DUNKEL, fontStyle: 'bold', fillColor: [219, 234, 254] },
    columnStyles: { 1: { halign: 'right' } },
  })
  y = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y) + 6
  doc.setFont('helvetica', 'italic')
  doc.setFontSize(8)
  doc.setTextColor(...GRAU_TEXT)
  const zeilen = doc.splitTextToSize(HINWEIS(zuschlagText), w - 28)
  doc.text(zeilen, 14, y)
  return y + zeilen.length * 4 + 4
}

export function erzeugeFeldmassPdf(input: FeldmassPdfInput): jsPDF {
  const e = berechneFeldmass(input.feldmass)
  const doc = new jsPDF()
  const w = doc.internal.pageSize.getWidth()
  const datum = (input.datum ?? new Date()).toLocaleDateString('de-DE')
  const firmenname = String(input.firma?.name || '').trim()

  doc.setFillColor(...NAVY)
  doc.rect(0, 0, w, 32, 'F')
  doc.setTextColor(255, 255, 255)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(firmenname ? 15 : 18)
  doc.text(firmenname || 'SCAFFOLD OS', 14, 15)
  if (input.firma) {
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(8)
    doc.text(String(input.firma.street || ''), 14, 21.5)
    doc.text([input.firma.zip, input.firma.city].filter(Boolean).join(' '), 14, 26)
  }
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(22)
  doc.text('AUFMASS', w - 14, 15, { align: 'right' })
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(9)
  doc.text(`Feldmaß · ${datum}`, w - 14, 22, { align: 'right' })

  doc.setTextColor(...DUNKEL)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(9)
  doc.text('AUFTRAGGEBER / BAUSTELLE', 14, 42)
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(10)
  doc.text(doc.splitTextToSize(input.kunde || '–', w - 28)[0] ?? '–', 14, 48)
  doc.text(doc.splitTextToSize(input.adresse || '–', w - 28)[0] ?? '–', 14, 53.5)
  if (input.system) doc.text(`System: ${input.system}`, 14, 59)

  let y = zeichneFeldmassTabellen(doc, e, 68, input.feldmass.hoehenZuschlagM)

  // Datum/Ort und Unterschriftsfelder
  if (y > 240) { doc.addPage(); y = 30 }
  y += 14
  doc.setDrawColor(148, 163, 184)
  doc.setLineWidth(0.3)
  doc.line(14, y, 84, y)
  doc.line(w - 84, y, w - 14, y)
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(8)
  doc.setTextColor(...GRAU_TEXT)
  doc.text('Auftragnehmer', 14, y + 4)
  doc.text('Auftraggeber', w - 84, y + 4)
  if (input.unterschriftDataUrl) {
    try { doc.addImage(input.unterschriftDataUrl, 'PNG', 14, y - 16, 40, 14) } catch { /* Unterschrift ist optional */ }
  }
  seitenFuss(doc, input.firma ?? null)
  return doc
}
