import { jsPDF } from 'jspdf'
import autoTable, { type CellDef } from 'jspdf-autotable'
import { NAVY, GRAU_TEXT, DUNKEL, seitenFuss } from './aufmassblatt-pdf'
import { anzeigeZeilen, fmtDatum, fmtMasse, summen, type Massenermittlung } from './massenermittlung'

// ============================================================
// SCAFFOLD OS – Massenermittlung als PDF (Querformat)
//
// Gleiche Struktur wie in der Tabelle: Teilkopf, Positionszeilen mit Maßen, Teilsumme je Gruppe,
// am Ende Gesamtsummen. Zu jeder Zeile Aufbau, Mietbeginn, Mietende, Dauer, Wochen und Mietmassen.
// Alle Werte kommen aus lib/massenermittlung.ts (keine zweite Rechnung).
// ============================================================

export interface MassenermittlungPdfInput {
  me: Massenermittlung
  /** Projektbezeichnung / Bauvorhaben für den Kopf (optional) */
  projekt?: string
  datum?: Date
  firma?: { name?: string; street?: string; zip?: string; city?: string } | null
}

const zahl = (n: number | null, stellen = 2) => (n == null || n === 0 ? '' : fmtMasse(n, stellen))

/** Tabellenzeilen des PDFs (ohne Layout), getrennt von der Zeichnung, damit sie testbar sind. */
export function massenermittlungPdfZeilen(me: Massenermittlung): string[][] {
  const aus: string[][] = []
  for (const a of anzeigeZeilen(me)) {
    if (a.art === 'TK') {
      aus.push([String(a.nr), [a.zeile.bauteil, a.zeile.text].filter(Boolean).join(' – '), '', '', '', '', '', '', '', '', '', '', '', '', ''])
    } else if (a.art === 'POS') {
      const z = a.zeile
      const m = a.miete
      aus.push([
        String(a.nr), z.text, z.achsen, z.baufortschritt,
        zahl(z.stueck, 0), zahl(z.laenge), zahl(z.tiefe), zahl(z.hoehe), a.masse ? fmtMasse(a.masse) : '',
        fmtDatum(z.aufbau), m ? fmtDatum(m.beginn) : '', m ? fmtDatum(m.ende) : '',
        m ? fmtMasse(m.dauerWochen) : '', m ? String(m.wochen) : '', m ? fmtMasse(m.mietmassen) : '',
      ])
    } else {
      aus.push([String(a.nr), `Teilsumme ${a.titel}`, '', '', '', '', '', '', fmtMasse(a.masse), '', '', '', '', '', fmtMasse(a.mietmassen)])
    }
  }
  return aus
}

export function erzeugeMassenermittlungPdf(input: MassenermittlungPdfInput): jsPDF {
  const { me } = input
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' })
  const k = me.kopf
  const s = summen(me)

  doc.setFont('helvetica', 'bold'); doc.setFontSize(14); doc.setTextColor(...NAVY)
  doc.text('Massenermittlung', 14, 15)
  doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.setTextColor(...GRAU_TEXT)
  const datum = (input.datum ?? new Date()).toLocaleDateString('de-DE')
  doc.text(`Stand ${datum}`, doc.internal.pageSize.getWidth() - 14, 15, { align: 'right' })
  const kopfZeilen = [
    input.projekt ? `Bauvorhaben: ${input.projekt}` : '',
    [k.grundposition ? `Grundposition ${k.grundposition}` : '', k.mietposition ? `Mietposition ${k.mietposition}` : '', `Grundvorhaltung ${k.grundvorhaltungWochen} Wochen`].filter(Boolean).join('  ·  '),
    [k.mieteEndeVorlaeufig ? `Mietende vorläufig ${fmtDatum(k.mieteEndeVorlaeufig)}` : '', k.mieteEndeEndgueltig ? `Mietende endgültig ${fmtDatum(k.mieteEndeEndgueltig)}` : ''].filter(Boolean).join('  ·  '),
  ].filter(Boolean)
  kopfZeilen.forEach((t, i) => doc.text(t, 14, 21 + i * 4.5))

  const r = (t: string): CellDef => ({ content: t, styles: { halign: 'right' } })
  const zeilen = massenermittlungPdfZeilen(me)
  const arten = anzeigeZeilen(me).map((a) => a.art)

  autoTable(doc, {
    startY: 21 + kopfZeilen.length * 4.5 + 2,
    margin: { left: 14, right: 14, bottom: 18 },
    head: [['Nr.', 'Text', 'Achsen', 'Baufortschr.', 'Stück', 'Länge', 'Tiefe', 'Höhe', 'Masse', 'Aufbau', 'Mietbeginn', 'Mietende', 'Dauer Wo.', 'Wochen', 'Mietmassen']],
    body: zeilen.map((z, i) => z.map((t, c) => (c >= 4 && c <= 8) || c >= 12 ? r(t) : t)),
    theme: 'grid',
    styles: { font: 'helvetica', fontSize: 7.5, cellPadding: 1.1, lineColor: [203, 213, 225], lineWidth: 0.15, textColor: DUNKEL, overflow: 'linebreak' },
    headStyles: { fillColor: NAVY, textColor: 255, fontStyle: 'bold', halign: 'center' },
    columnStyles: { 0: { cellWidth: 12 }, 1: { cellWidth: 62 }, 2: { cellWidth: 20 }, 3: { cellWidth: 22 } },
    didParseCell: (d) => {
      if (d.section !== 'body') return
      const art = arten[d.row.index]
      if (art === 'TK') { d.cell.styles.fillColor = [226, 232, 240]; d.cell.styles.fontStyle = 'bold' }
      if (art === 'TS') { d.cell.styles.fillColor = [241, 245, 249]; d.cell.styles.fontStyle = 'bold' }
    },
    didDrawPage: () => { /* Fuß folgt nach dem Zeichnen aller Seiten */ },
  })

  const letzteY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 40
  let y = letzteY + 6
  if (y > doc.internal.pageSize.getHeight() - 40) { doc.addPage(); y = 20 }
  doc.setFont('helvetica', 'bold'); doc.setFontSize(9); doc.setTextColor(...DUNKEL)
  doc.text('Summen', 14, y)
  doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5)
  const sum: [string, string][] = [
    ['Positionen', String(s.positionen)],
    ['Masse Aufbau', fmtMasse(s.aufbau)],
    ['Masse Abbau', fmtMasse(s.abbau)],
    ['Masse gesamt', fmtMasse(s.gesamt)],
    ['Mietmassen gesamt', fmtMasse(s.mietmassen)],
  ]
  sum.forEach(([l, v], i) => { doc.text(l, 14, y + 5 + i * 4.5); doc.text(v, 70, y + 5 + i * 4.5, { align: 'right' }) })

  seitenFuss(doc, input.firma ?? null)
  return doc
}
