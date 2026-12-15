// ============================================================
// SCAFFOLD OS – Positionstabelle der Rechnung mit Übertrag / Zwischensumme je Seite
//
// Spalten: Position | [Art.-Nr.] | Menge EH | Beschreibung | Einzelpreis | Gesamtpreis.
// Die Spalte „Art.-Nr.“ erscheint nur, wenn mindestens eine Position eine Artikelnummer hat.
// Jede Seite endet (außer der letzten) mit „Zwischensumme“ und „Seite n folgt“, die nächste beginnt mit „Übertrag“.
// Die Seitenaufteilung wird vorab aus gemessenen Zeilenhöhen berechnet (nicht aus dem Umbruch der Bibliothek), damit
// Übertrag und Zwischensumme exakt zu den Zeilen auf der Seite passen.
// ============================================================
import { jsPDF } from 'jspdf'
import autoTable from 'jspdf-autotable'
import { teileInSeiten, type LayoutZeile } from '@/lib/rechnung-layout'

const NAVY: [number, number, number] = [30, 58, 138]
const fmt = (n: number) => n.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const fmtMenge = (n: number) => n.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 3 })

type Spalte = { cellWidth: number | 'auto'; halign?: 'right' }
/** Spaltenbreiten; mit Artikelnummer-Spalte (Index 1) rutschen die übrigen um eins nach rechts. */
export function spaltenFuer(mitArtNr: boolean): Record<number, Spalte> {
  const basis: Spalte[] = [
    { cellWidth: 27 },
    { cellWidth: 30, halign: 'right' },
    { cellWidth: 'auto' },
    { cellWidth: 24, halign: 'right' },
    { cellWidth: 27, halign: 'right' },
  ]
  // Mit Nummer etwas schmaler: Position 22, Art.-Nr. 22, Menge 26 (die Beschreibung behält den Rest)
  if (mitArtNr) { basis[0] = { cellWidth: 22 }; basis[1] = { cellWidth: 26, halign: 'right' }; basis.splice(1, 0, { cellWidth: 22 }) }
  return Object.fromEntries(basis.map((b, i) => [i, b]))
}
const STIL = { fontSize: 8, cellPadding: { top: 1.7, bottom: 1.7, left: 1.5, right: 1.5 }, textColor: [15, 23, 42] as [number, number, number] }
const RAND = { left: 14, right: 14 }

type Zelle = string

/** Fügt bei eingeschalteter Artikelnummer-Spalte eine Zelle an Index 1 ein. */
function mitNr(zellen: Zelle[], nr: string, an: boolean): Zelle[] {
  return an ? [zellen[0], nr, ...zellen.slice(1)] : zellen
}

export function zeilenZellen(z: LayoutZeile, artNrSpalte = false): Zelle[] {
  if (z.typ === 'summe') return mitNr(['', '', z.text, '', fmt(z.gp ?? 0)], '', artNrSpalte)
  if (z.typ === 'titel') return mitNr([z.oz, '', z.text, '', ''], '', artNrSpalte)
  return mitNr([
    z.oz,
    z.menge != null ? `${fmtMenge(z.menge)} ${z.einheit}`.trim() : '',
    [z.text, ...z.detail].join('\n'),
    z.ep != null ? fmt(z.ep) : '',
    z.gp != null ? fmt(z.gp) : '',
  ], z.artnr ?? '', artNrSpalte)
}

/** Höhe jeder Zeile in mm, gemessen mit derselben Tabellenformatierung. */
function messeHoehen(zeilen: LayoutZeile[], artNrSpalte: boolean): number[] {
  const probe = new jsPDF()
  const spalten = spaltenFuer(artNrSpalte)
  return zeilen.map((z) => {
    autoTable(probe, { startY: 20, body: [zeilenZellen(z, artNrSpalte)], theme: 'plain', styles: STIL, columnStyles: spalten, margin: RAND, showHead: 'never' })
    return (probe as any).lastAutoTable.finalY - 20
  })
}

export interface TabellenOptionen {
  startY: number
  /** untere Grenze des Tabellenbereichs auf der Seite (mm); darunter stehen Fußzeile und „Seite n folgt“ */
  untenY?: number
  /** Kopfzeile der Folgeseiten, z. B. „2. Seite zur Rechnung 2611039 vom 26.11.2026“ */
  folgeSeitenTitel: (seite: number) => string
}

const ZEILE_SUMMEN = 7 // Platz für die Zeile „Zwischensumme“ am Seitenende
const ZEILE_UEBERTRAG = 7
const KOPF = 9

/** Zeichnet die Tabelle ab startY; gibt die Y-Position unter der letzten Zeile zurück. */
export function zeichnePositionsTabelle(doc: jsPDF, zeilen: LayoutZeile[], opt: TabellenOptionen): number {
  const untenY = opt.untenY ?? 258
  const folgeStart = 34
  const artNr = zeilen.some((z) => z.typ === 'position' && !!z.artnr)
  const hoehen = messeHoehen(zeilen, artNr)
  const spalten = spaltenFuer(artNr)
  const textSpalte = artNr ? 3 : 2
  const preisAb = artNr ? 4 : 3
  const gesamtSpalte = artNr ? 5 : 4
  // Nicht-letzte Seiten brauchen Platz für die Zwischensumme; letzte nicht. Zuerst mit Reserve planen.
  const erste = untenY - opt.startY - KOPF - ZEILE_SUMMEN
  const folge = untenY - folgeStart - KOPF - ZEILE_SUMMEN - ZEILE_UEBERTRAG
  let seiten = teileInSeiten(hoehen, erste, folge, zeilen.map((z) => z.typ === 'titel'))
  // Auf der letzten Seite entfällt die Zwischensumme-Reserve: ggf. passt dann mehr auf die vorletzte Seite nicht – das ist unkritisch.

  let lfd = 0
  let y = opt.startY
  seiten.forEach((idx, s) => {
    const seitenNr = s + 1
    if (s > 0) {
      doc.addPage()
      doc.setFont('helvetica', 'bold'); doc.setFontSize(9); doc.setTextColor(15, 23, 42)
      doc.text(opt.folgeSeitenTitel(seitenNr), 14, 24)
      y = folgeStart
    }
    const letzte = s === seiten.length - 1
    const body: Zelle[][] = []
    if (s > 0) body.push(mitNr(['', '', 'Übertrag:', '', fmt(lfd)], '', artNr))
    idx.forEach((i) => { body.push(zeilenZellen(zeilen[i], artNr)); lfd = Math.round((lfd + zeilen[i].additiv) * 100) / 100 })
    if (!letzte) body.push(mitNr(['', '', 'Zwischensumme:', '', fmt(lfd)], '', artNr))
    const summenZeilen = new Set<number>()
    idx.forEach((i, k) => { if (zeilen[i].typ === 'summe') summenZeilen.add(k + (s > 0 ? 1 : 0)) })
    const titelZeilen = new Set<number>()
    idx.forEach((i, k) => { if (zeilen[i].typ === 'titel') titelZeilen.add(k + (s > 0 ? 1 : 0)) })
    const randZeilen = new Set<number>([...(s > 0 ? [0] : []), ...(!letzte ? [body.length - 1] : [])])
    autoTable(doc, {
      startY: y,
      head: [artNr ? ['Position', 'Art.-Nr.', 'Menge EH', 'Beschreibung', 'Einzelpreis €', 'Gesamtpreis €'] : ['Position', 'Menge EH', 'Beschreibung', 'Einzelpreis €', 'Gesamtpreis €']],
      body,
      theme: 'plain',
      styles: STIL,
      headStyles: { fontStyle: 'bold', textColor: [15, 23, 42], fontSize: 8 },
      columnStyles: spalten,
      margin: { ...RAND, top: folgeStart, bottom: 20 },
      didParseCell: (d) => {
        if (d.section === 'head' && d.column.index >= preisAb) d.cell.styles.halign = 'right'
        if (d.section === 'body' && (summenZeilen.has(d.row.index) || titelZeilen.has(d.row.index) || (!letzte && d.row.index === body.length - 1))) d.cell.styles.fontStyle = 'bold'
        if (d.section === 'body' && randZeilen.has(d.row.index) && d.column.index === textSpalte) d.cell.styles.halign = 'right'
      },
      didDrawCell: (d) => {
        if (d.section === 'head') {
          doc.setDrawColor(15, 23, 42); doc.setLineWidth(0.3)
          doc.line(d.cell.x, d.cell.y + d.cell.height, d.cell.x + d.cell.width, d.cell.y + d.cell.height)
        }
        if (d.section === 'body' && summenZeilen.has(d.row.index) && d.column.index === gesamtSpalte) {
          doc.setDrawColor(15, 23, 42); doc.setLineWidth(0.3)
          doc.line(d.cell.x, d.cell.y, d.cell.x + d.cell.width, d.cell.y)
        }
      },
    })
    y = (doc as any).lastAutoTable.finalY
    if (!letzte) {
      doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(71, 85, 105)
      doc.setDrawColor(148, 163, 184); doc.setLineWidth(0.2)
      doc.line(95, 267, 115, 267)
      doc.text(`Seite ${seitenNr + 1} folgt`, 105, 271, { align: 'center' })
    }
  })
  return y
}

export { NAVY }
