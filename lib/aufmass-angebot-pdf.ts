import { jsPDF } from 'jspdf'
import autoTable, { type CellDef, type RowInput } from 'jspdf-autotable'
import { zeichneKopf, schliesseDokumentAb, akzent } from './dokument-layout-pdf'
import type { AmAngebot } from './aufmass-kern'

// ============================================================
// SCAFFOLD OS – Angebot aus dem Leistungsverzeichnis des Aufmaßes (PDF, Hochformat)
//
// Je Position Ordnungszahl, Kurztext mit Langtext, LV-Menge, Einheit, Einheitspreis und Gesamtpreis; Titel gliedern
// und bekommen eine Zwischensumme. Positionen ohne LV-Menge stehen als Einheitspreis-Position ohne Gesamtpreis.
// Kopf und Fuß kommen aus dem Briefpapier der Firma (Dokumente); ohne Briefpapier ein schlichter Kopf.
// Die Umsatzsteuer wird bewusst nicht ausgerechnet: ob sie anfällt (z. B. Bauleistung an einen Bauunternehmer), entscheidet
// der Einzelfall – das Angebot nennt die Nettosumme und den Hinweis auf die gesetzliche Umsatzsteuer.
// Alle Werte kommen aus lib/aufmass-kern.ts (angebot); hier wird nichts gerechnet außer den Zwischensummen der Titel.
// ============================================================

export interface AngebotKopf {
  firma: Record<string, unknown> | null
  /** Empfänger: Name und Anschriftzeilen */
  empfaenger: string[]
  bauvorhaben: string
  baustellenAnschrift?: string
  angebotNr?: string
  /** ISO-Datum */
  datum: string
  projektnummer?: string
  kundennummer?: string
}

const zahl = (n: number, stellen: number) => n.toLocaleString('de-DE', { minimumFractionDigits: stellen, maximumFractionDigits: stellen })
const eur = (n: number) => zahl(n, 2)
const datumLang = (iso: string) => (/^\d{4}-\d{2}-\d{2}$/.test(iso) ? iso.split('-').reverse().join('.') : iso)
const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '')

export type AngebotPdfZeile =
  | { art: 'titel'; oz: string; text: string }
  | { art: 'position'; oz: string; kurztext: string; menge: string; einheit: string; ep: string; gp: string }
  | { art: 'langtext'; text: string }
  | { art: 'zwischensumme'; text: string; betrag: string }

/** Zeilen des Angebots in Druckreihenfolge (ohne Layout): Titel, Positionen mit Langtext, Zwischensumme je Titel der obersten Ebene. */
export function angebotPdfZeilen(a: AmAngebot): AngebotPdfZeile[] {
  const aus: AngebotPdfZeile[] = []
  let offen: { oz: string; text: string; summe: number; positionen: number } | null = null
  const schliesse = () => { if (offen && offen.positionen > 0) aus.push({ art: 'zwischensumme', text: `Summe ${offen.oz} ${offen.text}`.trim(), betrag: eur(offen.summe) }); offen = null }
  for (const z of a.zeilen) {
    if (z.art === 'titel') {
      // nur ein Titel der obersten Ebene (ohne Punkt in der OZ) beginnt einen neuen Summenblock
      if (!z.oz.includes('.')) { schliesse(); offen = { oz: z.oz, text: z.kurztext, summe: 0, positionen: 0 } }
      aus.push({ art: 'titel', oz: z.oz, text: z.kurztext })
      continue
    }
    aus.push({
      art: 'position', oz: z.oz, kurztext: z.kurztext,
      menge: z.menge !== null ? zahl(z.menge, 3) : '', einheit: z.einheit,
      ep: z.einheitspreis !== null ? eur(z.einheitspreis) : '', gp: z.gesamt !== null ? eur(z.gesamt) : z.einheitspreis !== null ? 'nur EP' : '',
    })
    if (z.langtext.trim()) aus.push({ art: 'langtext', text: z.langtext.trim() })
    if (offen && z.gesamt !== null) { offen.summe = Math.round((offen.summe + z.gesamt) * 100) / 100; offen.positionen++ } // Block nur mit Einheitspreisen: keine Zwischensumme 0,00
  }
  schliesse()
  return aus
}

export function erzeugeAufmassAngebotPdf(a: AmAngebot, kopf: AngebotKopf): jsPDF {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' })
  const B = doc.internal.pageSize.getWidth()
  const cs = kopf.firma ?? {}
  const farbe = akzent()
  const eigenesLayout = zeichneKopf(doc, 'ANGEBOT', cs, 'angebot')
  if (!eigenesLayout) {
    doc.setFont('helvetica', 'bold'); doc.setFontSize(20); doc.setTextColor(20, 20, 20); doc.text('ANGEBOT', B - 14, 20, { align: 'right' })
    doc.setFontSize(12); doc.text(str(cs.company_name), 14, 20)
    doc.setDrawColor(...farbe); doc.setLineWidth(0.6); doc.line(14, 33, B - 14, 33); doc.setLineWidth(0.2)
  }

  // Anschriftfeld links, Angaben rechts
  doc.setFont('helvetica', 'normal'); doc.setFontSize(7); doc.setTextColor(110, 110, 110)
  const absender = [str(cs.company_name), str(cs.street), [str(cs.zip), str(cs.city)].filter(Boolean).join(' ')].filter(Boolean).join(' · ')
  if (absender) doc.text(absender, 14, 47)
  doc.setFontSize(10.5); doc.setTextColor(20, 20, 20)
  kopf.empfaenger.filter(Boolean).slice(0, 6).forEach((t, i) => doc.text(t, 14, 54 + i * 5))
  doc.setFontSize(9)
  const paare: [string, string][] = [['Datum', datumLang(kopf.datum)]]
  if (kopf.angebotNr) paare.unshift(['Angebots-Nr.', kopf.angebotNr])
  if (kopf.projektnummer) paare.push(['Projektnummer', kopf.projektnummer])
  if (kopf.kundennummer) paare.push(['Kundennummer', kopf.kundennummer])
  paare.forEach(([l, v], i) => { doc.setTextColor(110, 110, 110); doc.text(l, 135, 54 + i * 5); doc.setTextColor(20, 20, 20); doc.text(v, B - 14, 54 + i * 5, { align: 'right' }) })

  let y = 92
  doc.setFont('helvetica', 'bold'); doc.setFontSize(11); doc.text('Bauvorhaben:', 14, y)
  const bv = doc.splitTextToSize(kopf.bauvorhaben || '–', B - 28 - 30) as string[]
  doc.text(bv, 44, y); y += bv.length * 5
  doc.setFont('helvetica', 'normal'); doc.setFontSize(9)
  if (kopf.baustellenAnschrift) { doc.text('Baustelle:', 14, y); doc.text(kopf.baustellenAnschrift, 44, y); y += 5 }
  y += 3
  doc.text('Wir bieten Ihnen die nachstehenden Leistungen wie folgt an:', 14, y); y += 5

  const r = (t: string, fett = false): CellDef => ({ content: t, styles: { halign: 'right', ...(fett ? { fontStyle: 'bold' } : {}) } })
  const zeilen = angebotPdfZeilen(a)
  const body: RowInput[] = zeilen.map((z): RowInput => {
    if (z.art === 'titel') return [{ content: z.oz, styles: { fontStyle: 'bold', fillColor: [236, 239, 242] } }, { content: z.text, colSpan: 5, styles: { fontStyle: 'bold', fillColor: [236, 239, 242] } }]
    if (z.art === 'langtext') return ['', { content: z.text, colSpan: 5, styles: { fontSize: 7.5, textColor: [80, 80, 80], cellPadding: { top: 0, right: 30, bottom: 2.2, left: 1.5 } } }]
    if (z.art === 'zwischensumme') return [{ content: z.text, colSpan: 5, styles: { halign: 'right', fontStyle: 'bold' } }, r(z.betrag, true)]
    return [{ content: z.oz, styles: { fontStyle: 'bold' } }, { content: z.kurztext, styles: { fontStyle: 'bold' } }, r(z.menge), z.einheit, r(z.ep), r(z.gp)]
  })
  autoTable(doc, {
    startY: y,
    margin: { left: 14, right: 14, top: 18, bottom: 30 },
    head: [['Pos.', 'Leistung', { content: 'Menge', styles: { halign: 'right' } }, 'Einh.', { content: 'EP netto €', styles: { halign: 'right' } }, { content: 'GP netto €', styles: { halign: 'right' } }]],
    body,
    theme: 'plain',
    styles: { font: 'helvetica', fontSize: 8.5, cellPadding: { top: 1.6, right: 1.5, bottom: 1.2, left: 1.5 }, textColor: [20, 20, 20], overflow: 'linebreak', valign: 'top' },
    headStyles: { fillColor: farbe, textColor: 255, fontStyle: 'bold' },
    columnStyles: { 0: { cellWidth: 17 }, 2: { cellWidth: 24 }, 3: { cellWidth: 16 }, 4: { cellWidth: 23 }, 5: { cellWidth: 26 } },
    rowPageBreak: 'avoid',
    didDrawCell: (d) => {
      // feine Linie über jeder Position und über der Zwischensumme
      const art = d.section === 'body' ? zeilen[d.row.index]?.art : null
      if ((art === 'position' || art === 'zwischensumme') && d.column.index === 0) {
        doc.setDrawColor(200, 200, 200); doc.setLineWidth(0.1); doc.line(14, d.cell.y, B - 14, d.cell.y)
      }
    },
  })

  y = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y) + 6
  if (y > 240) { doc.addPage(); y = 25 }
  doc.setDrawColor(20, 20, 20); doc.setLineWidth(0.3); doc.line(110, y - 3, B - 14, y - 3)
  doc.setFont('helvetica', 'bold'); doc.setFontSize(11); doc.setTextColor(20, 20, 20)
  doc.text('Angebotssumme netto', 110, y + 2); doc.text(`${eur(a.netto)} €`, B - 14, y + 2, { align: 'right' })
  doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.setTextColor(80, 80, 80)
  doc.text('zuzüglich der gesetzlichen Umsatzsteuer', B - 14, y + 7, { align: 'right' })
  y += 16
  const schluss = ['Abrechnung nach Aufmaß zu den genannten Einheitspreisen.']
  if (a.nurEinheitspreis.length) schluss.push('Positionen mit dem Vermerk „nur EP“ werden nach tatsächlicher Menge abgerechnet und sind in der Angebotssumme nicht enthalten.')
  doc.setTextColor(20, 20, 20); doc.setFontSize(9)
  for (const t of schluss) { const z = doc.splitTextToSize(t, B - 28) as string[]; doc.text(z, 14, y); y += z.length * 4.5 }

  if (!schliesseDokumentAb(doc, 'angebot', cs)) {
    const n = doc.getNumberOfPages()
    for (let i = 1; i <= n; i++) { doc.setPage(i); doc.setFontSize(7); doc.setTextColor(110, 110, 110); if (n > 1) doc.text(`Seite ${i} von ${n}`, B - 14, 290, { align: 'right' }) }
  }
  return doc
}
