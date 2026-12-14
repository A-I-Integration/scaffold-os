import { jsPDF } from 'jspdf'
import autoTable from 'jspdf-autotable'
import { centZuEuro, faelligAm, verkaufSummen, type VerkaufPosition } from '@/lib/materialverkauf'

// ============================================================
// SCAFFOLD OS – Angebots-PDF für einen Materialverkauf
// Rein aus den übergebenen Daten. Absender ist das eigene Unternehmen (Firmenprofil), Positionen und Preise stammen aus dem Verkauf.
// Das Angebot bucht nichts aus dem Lager und erzeugt keine Rechnung.
// ============================================================

export interface MaterialAngebotEingabe {
  nummer: string
  datum: string // JJJJ-MM-TT
  gueltigBis: string // JJJJ-MM-TT
  kundeName: string
  kundeAdresse: string | null
  ansprechpartner: string | null
  taxRate: number
  positions: VerkaufPosition[]
  bemerkung: string | null
  lieferzeit?: string | null
  hinweise?: string | null
  firma: { company_name?: string | null; street?: string | null; zip?: string | null; city?: string | null } | null
}

const eur = (n: number) => n.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €'
const tag = (d: string) => (d ? new Date(d + 'T00:00:00').toLocaleDateString('de-DE') : '–')

/** Standard-Gültigkeit eines Materialangebots in Tagen (im Fenster änderbar). */
export const ANGEBOT_GUELTIG_TAGE = 14
export const standardGueltigBis = (datum: string) => faelligAm(datum, ANGEBOT_GUELTIG_TAGE)

/** Ersparnis in Cent: Listenpreis minus Einzelpreis, mal Menge, nur feste Positionen (keine Alternativen) mit Listenpreis. */
export function ersparnisGegenListenpreisCent(positions: VerkaufPosition[]): number {
  return positions
    .filter((p) => !p.alternativ && p.listenpreis !== undefined && Number.isFinite(p.menge))
    .reduce((a, p) => a + Math.round(p.menge * Math.round(p.listenpreis! * 100 + 1e-9)) - Math.round(p.menge * Math.round(p.einzelpreis * 100 + 1e-9)), 0)
}

export function erzeugeMaterialAngebotPdf(e: MaterialAngebotEingabe): jsPDF {
  const doc = new jsPDF()
  const w = doc.internal.pageSize.getWidth()
  const f = e.firma || {}
  const absender = [f.company_name, [f.street, [f.zip, f.city].filter(Boolean).join(' ')].filter(Boolean).join(', ')].filter(Boolean).join(' • ')

  doc.setFillColor(30, 58, 138); doc.rect(0, 0, w, 35, 'F')
  doc.setTextColor(255, 255, 255); doc.setFont('helvetica', 'bold'); doc.setFontSize(18)
  doc.text(f.company_name || 'SCAFFOLD OS', 14, 18)
  doc.setFontSize(22); doc.text('ANGEBOT', w - 14, 18, { align: 'right' })
  doc.setFontSize(9); doc.setFont('helvetica', 'normal'); doc.text('Materialverkauf', w - 14, 26, { align: 'right' })
  if (absender) { doc.setTextColor(100, 116, 139); doc.setFontSize(7); doc.text(absender, 14, 40) }

  let y = 45
  doc.setFillColor(248, 250, 252); doc.rect(14, y, 90, 30, 'F')
  doc.setTextColor(71, 85, 105); doc.setFontSize(8); doc.setFont('helvetica', 'bold'); doc.text('ANGEBOT FÜR', 18, y + 6)
  doc.setFont('helvetica', 'normal'); doc.setTextColor(15, 23, 42); doc.setFontSize(9)
  doc.text(e.kundeName, 18, y + 14)
  if (e.kundeAdresse) doc.text(doc.splitTextToSize(e.kundeAdresse, 80), 18, y + 20)
  doc.setFillColor(248, 250, 252); doc.rect(108, y, 88, 30, 'F')
  doc.setTextColor(71, 85, 105); doc.setFontSize(8); doc.setFont('helvetica', 'bold'); doc.text('ANGEBOTSDATEN', 112, y + 6)
  doc.setFont('helvetica', 'normal'); doc.setTextColor(15, 23, 42); doc.setFontSize(9)
  doc.text(`Angebots-Nr.: ${e.nummer}`, 112, y + 14)
  doc.text(`Datum: ${tag(e.datum)}`, 112, y + 20)
  doc.text(`Gültig bis: ${tag(e.gueltigBis)}`, 112, y + 26)

  y = 85
  if (e.ansprechpartner) { doc.setFontSize(9); doc.text(`Ansprechpartner: ${e.ansprechpartner}`, 14, y); y += 6 }

  const s = verkaufSummen(e.positions, e.taxRate)
  // Mit Listenpreis und Nachlass, sobald mindestens eine Position beides hat (Material mit Herstellerpreisliste). Einkaufspreise erscheinen nie.
  const mitNachlass = e.positions.some((p) => p.listenpreis !== undefined && p.nachlass !== undefined)
  const prozent = (n: number) => n.toLocaleString('de-DE', { maximumFractionDigits: 2 }) + ' %'
  const gesamt = (p: VerkaufPosition) => eur(centZuEuro(Math.round(p.menge * Math.round(p.einzelpreis * 100 + 1e-9))))
  const mengeText = (m: number) => m.toLocaleString('de-DE', { maximumFractionDigits: 3 })
  // Nummerierung: feste Positionen 1, 2, 3 …; Alternativen „Alt. 1“, „Alt. 2“ …
  let fest = 0, alt = 0
  // Positionen aus einem Herstellerangebot behalten dessen Nummer (auch Unterpositionen wie 10.1), damit das Angebot 1:1 dem Herstellerangebot entspricht
  const nummern = e.positions.map((p) => (p.alternativ ? `Alt. ${++alt}` : (++fest, p.hersteller_pos || String(fest))))
  autoTable(doc, {
    startY: y + 2,
    head: [mitNachlass ? ['Pos.', 'Bezeichnung', 'Menge', 'Einheit', 'Listenpreis', 'Nachlass', 'Einzelpreis', 'Gesamt'] : ['Pos.', 'Bezeichnung', 'Menge', 'Einheit', 'Einzelpreis', 'Gesamt']],
    body: e.positions.flatMap((p, i) => {
      const text = `${p.alternativ ? 'Alternativ: ' : ''}${p.sku && p.ohne_lager ? p.sku + ' ' : ''}${p.bezeichnung}${p.beschreibung ? '\n' + p.beschreibung : ''}`
      const nr = nummern[i]
      const gesamtText = p.alternativ ? `(${gesamt(p)})` : gesamt(p)
      const haupt = mitNachlass
        ? [nr, text, mengeText(p.menge), p.einheit, p.listenpreis !== undefined ? eur(p.listenpreis) : '', p.nachlass !== undefined ? prozent(p.nachlass) : '', eur(p.einzelpreis), gesamtText]
        : [nr, text, mengeText(p.menge), p.einheit, eur(p.einzelpreis), gesamtText]
      // Unterpositionen wie im Herstellerangebot: Nummer, Bezeichnung, Menge, ohne eigenen Preis
      const unter = (p.unterpositionen ?? []).map((u) => {
        const ut = `${u.sku ? u.sku + ' ' : ''}${u.bezeichnung}${u.beschreibung ? '\n' + u.beschreibung : ''}`
        const grau = { textColor: [71, 85, 105] as [number, number, number], fontSize: 8 }
        const z = (c: string) => ({ content: c, styles: grau })
        return mitNachlass
          ? [z(u.pos), z(ut), z(mengeText(u.menge)), z(u.einheit), z(''), z(''), z(''), z('')]
          : [z(u.pos), z(ut), z(mengeText(u.menge)), z(u.einheit), z(''), z('')]
      })
      return [haupt, ...unter]
    }),
    headStyles: { fillColor: [30, 58, 138] },
    styles: { fontSize: 9 },
    // Spaltenköpfe der Zahlenspalten rechtsbündig wie die Werte darunter
    didParseCell: (d) => { if (d.section === 'head' && (mitNachlass ? [2, 4, 5, 6, 7] : [2, 4, 5]).includes(d.column.index)) d.cell.styles.halign = 'right' },
    columnStyles: mitNachlass
      ? { 0: { cellWidth: 12 }, 2: { halign: 'right', cellWidth: 14 }, 3: { cellWidth: 15 }, 4: { halign: 'right', cellWidth: 25 }, 5: { halign: 'right', cellWidth: 20 }, 6: { halign: 'right', cellWidth: 25 }, 7: { halign: 'right', cellWidth: 26 } }
      : { 0: { cellWidth: 16 }, 2: { halign: 'right' }, 4: { halign: 'right' }, 5: { halign: 'right', cellWidth: 28 } },
  })
  const nachTabelle = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y + 20
  let z = nachTabelle + 8
  doc.setFontSize(9)
  const ersparnisCent = mitNachlass ? ersparnisGegenListenpreisCent(e.positions) : 0
  if (ersparnisCent > 0) {
    doc.setFont('helvetica', 'bold'); doc.setTextColor(22, 101, 52)
    doc.text('Ihre Ersparnis gegenüber dem Listenpreis', w - 60, z, { align: 'right' }); doc.text(eur(centZuEuro(ersparnisCent)), w - 14, z, { align: 'right' }); z += 8
    doc.setFont('helvetica', 'normal'); doc.setTextColor(0, 0, 0)
  }
  doc.text('Netto', w - 60, z); doc.text(eur(centZuEuro(s.nettoCent)), w - 14, z, { align: 'right' }); z += 6
  doc.text(`USt ${e.taxRate} %`, w - 60, z); doc.text(eur(centZuEuro(s.ustCent)), w - 14, z, { align: 'right' }); z += 6
  doc.setFont('helvetica', 'bold')
  doc.text('Gesamt brutto', w - 60, z); doc.text(eur(centZuEuro(s.bruttoCent)), w - 14, z, { align: 'right' }); z += 10
  doc.setFont('helvetica', 'normal')
  if (z > 250) { doc.addPage(); z = 20 }
  if (alt > 0) { doc.setFontSize(8); doc.setTextColor(71, 85, 105); doc.text(doc.splitTextToSize('Alternativpositionen sind Varianten zur Auswahl. Sie sind in der Summe nicht enthalten.', w - 28), 14, z); z += 8; doc.setTextColor(0, 0, 0) }
  const infos = [e.lieferzeit ? `Lieferzeit: ${e.lieferzeit}` : '', e.hinweise || ''].filter(Boolean).join('\n')
  if (infos) { doc.setFontSize(9); const zeilenInfo = doc.splitTextToSize(infos, w - 28); if (z + zeilenInfo.length * 4.5 > 280) { doc.addPage(); z = 20 } doc.text(zeilenInfo, 14, z); z += zeilenInfo.length * 4.5 + 4 }
  if (e.bemerkung) { doc.setFontSize(9); doc.text(doc.splitTextToSize(e.bemerkung, w - 28), 14, z); z += 10 }
  doc.setFontSize(8); doc.setTextColor(100, 116, 139)
  const nurOhneLager = e.positions.length > 0 && e.positions.every((p) => p.ohne_lager)
  doc.text(nurOhneLager ? 'Ein Angebot ist keine Rechnung.' : 'Ein Angebot ist keine Rechnung. Das Material wird erst mit der Rechnung aus dem Lager ausgebucht.', 14, z)
  return doc
}
