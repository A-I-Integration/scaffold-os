import { jsPDF } from 'jspdf'
import autoTable from 'jspdf-autotable'
import { nettoSumme, type RweZeile, type RweZettel } from '@/lib/rwe'

// ============================================================
// SCAFFOLD OS – RWE-Erfassungsblatt als PDF (internes Arbeitsblatt zum Abtippen in iSES und OPTIMUS)
// Reihenfolge und Felder wie das iSES-Blatt: Pos., Leistungsnr., Leistungstext, Menge, ME, Einzelpreis, Wert.
// ============================================================

export interface RweBlattKopf { ses_nr?: string | null; bestellposition?: string | null; werk?: string | null; zeitraum_von?: string | null; zeitraum_bis?: string | null; kontierung?: string | null }

const eur = (n: number) => n.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const zahl = (n: number) => n.toLocaleString('de-DE', { maximumFractionDigits: 2 })
const de = (d?: string | null) => (d ? d.slice(0, 10).split('-').reverse().join('.') : '')

export function erzeugeErfassungsblatt(kopf: RweBlattKopf, zeilen: RweZeile[], zettel: RweZettel[]): jsPDF {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' })
  doc.setFont('helvetica', 'bold'); doc.setFontSize(16); doc.text('RWE Erfassungsblatt', 15, 18)
  doc.setFont('helvetica', 'normal'); doc.setFontSize(10)
  const zeitraum = [de(kopf.zeitraum_von), de(kopf.zeitraum_bis)].filter(Boolean).join(' bis ')
  const k: [string, string][] = [
    ['SES-Nr.', kopf.ses_nr || ''], ['Bestellposition', kopf.bestellposition || ''], ['Werk', kopf.werk || ''],
    ['Zeitraum', zeitraum], ['Kontierung', kopf.kontierung || ''],
  ]
  let y = 26
  for (const [l, w] of k) { doc.setFont('helvetica', 'bold'); doc.text(l, 15, y); doc.setFont('helvetica', 'normal'); doc.text(w || '-', 55, y); y += 5.5 }
  autoTable(doc, {
    startY: y + 3,
    head: [['Pos.', 'iSES-Leistungsnr.', 'Leistungstext', 'Menge', 'ME', 'Einzelpreis', 'Wert']],
    body: zeilen.map((z) => [String(z.pos), z.ises_nr, z.leistungstext, zahl(z.menge), z.einheit, eur(z.einzelpreis), eur(z.wert)]),
    foot: [['', '', 'Nettowert (EUR)', '', '', '', eur(nettoSumme(zeilen))]],
    styles: { font: 'helvetica', fontSize: 9, cellPadding: 1.8 },
    headStyles: { fillColor: [10, 15, 30], textColor: 255 },
    footStyles: { fillColor: [232, 239, 255], textColor: [10, 15, 30], fontStyle: 'bold' },
    columnStyles: { 3: { halign: 'right' }, 5: { halign: 'right' }, 6: { halign: 'right' } },
    margin: { left: 15, right: 15 },
  })
  if (zettel.length) {
    autoTable(doc, {
      startY: (doc as any).lastAutoTable.finalY + 8,
      head: [['Regiezettel Datum', 'Mitarbeiter', 'Stunden', 'An-/Abfahrten']],
      body: zettel.map((r) => [de(r.datum), r.mitarbeiter || '', zahl(Number(r.stunden) || 0), zahl(Number(r.anfahrten) || 0)]),
      styles: { font: 'helvetica', fontSize: 9, cellPadding: 1.6 },
      headStyles: { fillColor: [0, 85, 255], textColor: 255 },
      columnStyles: { 2: { halign: 'right' }, 3: { halign: 'right' } },
      margin: { left: 15, right: 15 },
    })
  }
  return doc
}
