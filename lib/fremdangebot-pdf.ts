import { jsPDF } from 'jspdf'
import autoTable from 'jspdf-autotable'
import { berechneAngebot } from '@/lib/fremdangebot'
import type { FremdHinweis, FremdPosition } from '@/lib/fremdangebot-lesen'
import { zeichneKopf, schliesseDokumentAb, akzent } from '@/lib/dokument-layout-pdf'
import { zeichneKopfName } from '@/lib/invoice-pdf'

// ============================================================
// SCAFFOLD OS – Angebot auf eigenem Papier, aus dem eingelesenen Angebot eines Nachunternehmers
// Absender ist ausschließlich das eigene Unternehmen (Firmenprofil und Dokumenten-Layout). Die Funktion bekommt nur Positionen, Texte
// und Hinweise; Name, Nummern und Kopfdaten des Nachunternehmers kennt sie nicht und druckt sie nie. Preise sind Verkaufspreise
// (Einkaufspreis plus Aufschlag); der Einkaufspreis steht nirgends im Dokument.
// ============================================================

export interface FremdAngebotPdfEingabe {
  nummer: string | null
  datum: string // JJJJ-MM-TT
  gueltigBis: string | null
  kundeName: string
  kundeAdresse: string | null
  baustelle: string | null
  bezeichnung: string
  positionen: FremdPosition[]
  allgemeinProzent: number
  hinweise: FremdHinweis[]
  zahlungsbedingung: string | null
  ustSatz: number
  firma: Record<string, unknown> | null
}

const eur = (cent: number) => (cent / 100).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €'
const tag = (d: string) => new Date(d + 'T00:00:00').toLocaleDateString('de-DE')
const mengeText = (m: number) => m.toLocaleString('de-DE', { maximumFractionDigits: 3 })

export function erzeugeFremdAngebotPdf(e: FremdAngebotPdfEingabe): jsPDF {
  const doc = new jsPDF()
  const B = doc.internal.pageSize.getWidth()
  const cs = (e.firma || {}) as Record<string, string | null | undefined>
  const eigenesLayout = zeichneKopf(doc, 'ANGEBOT', cs, 'angebot')
  if (!eigenesLayout) {
    doc.setFillColor(30, 58, 138); doc.rect(0, 0, B, 35, 'F')
    doc.setTextColor(255, 255, 255)
    zeichneKopfName(doc, cs.company_name, 'ANGEBOT', 22)
    doc.setFont('helvetica', 'bold'); doc.setFontSize(22); doc.text('ANGEBOT', B - 14, 18, { align: 'right' })
    doc.setFont('helvetica', 'normal')
  }
  const absender = [cs.company_name, [cs.street, [cs.zip, cs.city].filter(Boolean).join(' ')].filter(Boolean).join(', ')].filter(Boolean).join(' • ')
  if (absender) { doc.setTextColor(100, 116, 139); doc.setFontSize(7); doc.text(absender, 14, 40) }

  let y = 45
  const box = (x: number, w: number, titel: string, zeilen: string[]) => {
    doc.setFillColor(248, 250, 252); doc.rect(x, y, w, 32, 'F')
    doc.setTextColor(71, 85, 105); doc.setFontSize(8); doc.setFont('helvetica', 'bold'); doc.text(titel, x + 4, y + 6)
    doc.setFont('helvetica', 'normal'); doc.setTextColor(15, 23, 42); doc.setFontSize(9)
    let z = y + 13
    for (const t of zeilen.flatMap((l) => doc.splitTextToSize(l, w - 8) as string[]).slice(0, 4)) { doc.text(t, x + 4, z); z += 5 }
  }
  box(14, 90, 'ANGEBOT FÜR', [e.kundeName, ...(e.kundeAdresse ? [e.kundeAdresse] : [])])
  box(108, 88, 'ANGEBOTSDATEN', [...(e.nummer ? [`Angebots-Nr.: ${e.nummer}`] : []), `Datum: ${tag(e.datum)}`, ...(e.gueltigBis ? [`Gültig bis: ${tag(e.gueltigBis)}`] : [])])
  y += 38
  doc.setTextColor(15, 23, 42); doc.setFont('helvetica', 'bold'); doc.setFontSize(10)
  doc.text(e.bezeichnung, 14, y); y += 5
  doc.setFont('helvetica', 'normal'); doc.setFontSize(9)
  if (e.baustelle) { doc.text(doc.splitTextToSize(`Baustelle: ${e.baustelle}`, B - 28), 14, y); y += 6 }

  const s = berechneAngebot(e.positionen, e.allgemeinProzent, e.ustSatz)
  const body: unknown[][] = []
  e.positionen.forEach((p, i) => {
    if (p.ueberschrift) body.push([{ content: p.ueberschrift, colSpan: 6, styles: { fontStyle: 'bold', fillColor: [241, 245, 249], textColor: [15, 23, 42] } }])
    const z = s.zeilen[i]
    body.push([p.pos, p.text, mengeText(p.menge), p.einheit, eur(z.vkEpCent), z.eventual ? 'Eventual' : eur(z.vkGesamtCent ?? 0)])
  })
  const akz = akzent()
  autoTable(doc, {
    startY: y + 2,
    head: [['Pos.', 'Bezeichnung', 'Menge', 'Einh.', 'Einzelpreis', 'Gesamt']],
    body: body as never,
    headStyles: { fillColor: akz },
    styles: { fontSize: 8.5, cellPadding: 2, overflow: 'linebreak' },
    columnStyles: { 0: { cellWidth: 12 }, 1: { cellWidth: 'auto' }, 2: { halign: 'right', cellWidth: 17 }, 3: { cellWidth: 14 }, 4: { halign: 'right', cellWidth: 26 }, 5: { halign: 'right', cellWidth: 26 } },
  })
  let z = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y + 20) + 8
  const platz = (h: number) => { if (z + h > 270) { doc.addPage(); z = 20 } }

  platz(34)
  doc.setTextColor(15, 23, 42); doc.setFontSize(9); doc.setFont('helvetica', 'normal')
  doc.text('Netto', B - 74, z); doc.text(eur(s.vkNettoCent), B - 14, z, { align: 'right' }); z += 6
  doc.text(`USt ${e.ustSatz} %`, B - 74, z); doc.text(eur(s.ustCent), B - 14, z, { align: 'right' }); z += 6
  doc.setFont('helvetica', 'bold'); doc.text('Gesamt brutto', B - 74, z); doc.text(eur(s.bruttoCent), B - 14, z, { align: 'right' }); z += 7
  doc.setFont('helvetica', 'normal')
  if (e.positionen.some((p) => p.eventual)) { doc.setFontSize(8); doc.setTextColor(100, 116, 139); doc.text('Eventualpositionen sind in der Angebotssumme nicht enthalten und werden nur bei Bedarf berechnet.', 14, z); z += 7 }
  doc.setTextColor(15, 23, 42); doc.setFontSize(9)
  if (e.zahlungsbedingung) { platz(10); doc.text(doc.splitTextToSize(`Zahlungsbedingung: ${e.zahlungsbedingung}`, B - 28), 14, z); z += 10 }

  if (e.hinweise.length) {
    for (const h of e.hinweise) {
      const zeilen = doc.splitTextToSize(h.art === 'punkt' ? `•  ${h.text}` : h.text, B - (h.art === 'punkt' ? 36 : 28)) as string[]
      platz(zeilen.length * 4.2 + (h.art === 'ueberschrift' ? 8 : 2))
      if (h.art === 'ueberschrift') { z += 3; doc.setFont('helvetica', 'bold') } else doc.setFont('helvetica', 'normal')
      doc.setFontSize(8.5)
      doc.text(zeilen, h.art === 'punkt' ? 18 : 14, z)
      z += zeilen.length * 4.2 + 1.5
    }
  }
  schliesseDokumentAb(doc, 'angebot', cs)
  return doc
}
