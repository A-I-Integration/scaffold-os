import { umbrechen, zeichneZeile, type RichZeile } from '@/lib/rich-text'
import { jsPDF } from 'jspdf'
import autoTable from 'jspdf-autotable'
import { EVENTUAL_TEXT, MENGEN_CA_TEXT, eur, rechne, type FreiePosition, mietdauerText } from '@/lib/freies-angebot'
import { zeichneKopf, zeichneBriefkopf, schliesseDokumentAb, akzent, holeAktivesLayout, haengeMietbedingungenAn } from '@/lib/dokument-layout-pdf'
import { zeichneKopfName } from '@/lib/invoice-pdf'

// ============================================================
// SCAFFOLD OS – Freies Angebot als PDF auf eigenem Papier (Firmenprofil und Dokumenten-Layout, im Browser erzeugt).
// Aufbau: Anschrift, Angebotsdaten, Objekt, Einleitung, Positionen, Summen, Zahlungsbedingung, Schlusstext.
// Lange Texte (Bedingungen) laufen über mehrere Seiten. Jede Folgeseite beginnt mit „2. Seite zum Angebot … vom …“,
// jede Seite trägt „Seite X von Y“.
// ============================================================

export interface FreiesAngebotPdfEingabe {
  nummer: string
  datum: string // JJJJ-MM-TT
  gueltigBis: string | null
  kundeName: string
  kundeAnschrift: string[]
  kundennummer: string | null
  objekt: string | null
  sachbearbeiter: string | null
  einleitung: string | null
  positionen: FreiePosition[]
  /** Mengen sind ca.-Angaben: Hinweis unter der Summe */
  mengenCa?: boolean
  /** Mietbedingungen (Einstellungen → Dokumente) auf eigenen Seiten hinter dem Angebot */
  mietbedingungen?: boolean
  ustSatz: number
  zahlungsbedingung: string | null
  schlusstext: string | null
  firma: Record<string, unknown> | null
}
const tag = (d: string) => `${d.slice(8, 10)}.${d.slice(5, 7)}.${d.slice(0, 4)}`
const mengeText = (m: number) => m.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 3 })

/** Beginn des Inhalts auf Folgeseiten (darüber steht die Kopfzeile der Folgeseite) */
const OBEN = 28

export function erzeugeFreiesAngebotPdf(e: FreiesAngebotPdfEingabe): jsPDF {
  const doc = new jsPDF()
  const B = doc.internal.pageSize.getWidth()
  const cs = (e.firma || {}) as Record<string, string | null | undefined>
  const briefbogen = holeAktivesLayout()?.layout.kopf.variante === 'briefbogen'
  let y: number
  if (briefbogen) {
    // Briefbogen: Logo oben, darunter Absenderzeile, Anschrift links, Ort/Datum und Sachbearbeiter rechts, dann „Angebot:“ und „Objekt:“
    zeichneKopf(doc, 'ANGEBOT', cs, 'angebot', { brief: true })
    const ortDatum = [cs.city, tag(e.datum)].filter(Boolean).join(', ')
    const rechtsZeilen = [
      ortDatum,
      ...(e.kundennummer ? [`Kundennummer: ${e.kundennummer}`] : []),
      ...(e.gueltigBis ? [`Gültig bis: ${tag(e.gueltigBis)}`] : []),
      ...(e.sachbearbeiter || '').split('\n').map((t) => t.trim()).filter(Boolean),
    ]
    const titel: [string, string][] = [['Angebot:', e.nummer]]
    if (e.objekt) titel.push(['Objekt:', e.objekt])
    y = zeichneBriefkopf(doc, cs, { empfaenger: [e.kundeName, ...e.kundeAnschrift], rechts: rechtsZeilen, titel })
    doc.setTextColor(15, 23, 42); doc.setFont('helvetica', 'normal'); doc.setFontSize(9.5)
    if (e.einleitung) { const z = umbrechen(doc, e.einleitung, B - 28); z.forEach((zeile, k) => zeichneZeile(doc, zeile, 14, y + k * 4.6)); y += z.length * 4.6 }
  } else {
  if (!zeichneKopf(doc, 'ANGEBOT', cs, 'angebot')) {
    doc.setFillColor(30, 58, 138); doc.rect(0, 0, B, 35, 'F')
    doc.setTextColor(255, 255, 255)
    zeichneKopfName(doc, cs.company_name, 'ANGEBOT', 22)
    doc.setFont('helvetica', 'bold'); doc.setFontSize(22); doc.text('ANGEBOT', B - 14, 18, { align: 'right' })
    doc.setFont('helvetica', 'normal')
  }
  const absender = [cs.company_name, [cs.street, [cs.zip, cs.city].filter(Boolean).join(' ')].filter(Boolean).join(', ')].filter(Boolean).join(' • ')
  if (absender) { doc.setTextColor(100, 116, 139); doc.setFontSize(7); doc.text(absender, 14, 40) }

  y = 45
  doc.setFontSize(9)
  const links = [e.kundeName, ...e.kundeAnschrift].flatMap((l) => doc.splitTextToSize(l, 82) as string[]).slice(0, 8)
  const rechts = [
    `Angebots-Nr.: ${e.nummer}`, `Datum: ${tag(e.datum)}`, ...(e.gueltigBis ? [`Gültig bis: ${tag(e.gueltigBis)}`] : []), ...(e.kundennummer ? [`Kundennummer: ${e.kundennummer}`] : []),
    ...(e.sachbearbeiter || '').split('\n').map((s) => s.trim()).filter(Boolean),
  ].flatMap((l) => doc.splitTextToSize(l, 80) as string[]).slice(0, 10)
  // beide Kästen gleich hoch, so hoch wie der längere Inhalt
  const hoehe = Math.max(32, 14 + Math.max(links.length, rechts.length) * 4.6)
  const box = (x: number, w: number, titel: string, zeilen: string[]) => {
    doc.setFillColor(248, 250, 252); doc.rect(x, y, w, hoehe, 'F')
    doc.setTextColor(71, 85, 105); doc.setFontSize(8); doc.setFont('helvetica', 'bold'); doc.text(titel, x + 4, y + 6)
    doc.setFont('helvetica', 'normal'); doc.setTextColor(15, 23, 42); doc.setFontSize(9)
    zeilen.forEach((t, i) => doc.text(t, x + 4, y + 12 + i * 4.6))
  }
  box(14, 90, 'ANGEBOT FÜR', links)
  box(108, 88, 'ANGEBOTSDATEN', rechts)
  y += hoehe + 8
  doc.setTextColor(15, 23, 42); doc.setFont('helvetica', 'bold'); doc.setFontSize(11)
  doc.text(`Angebot: ${e.nummer}`, 14, y); y += 6
  doc.setFontSize(9.5)
  if (e.objekt) { const z = doc.splitTextToSize(`Objekt: ${e.objekt}`, B - 28) as string[]; doc.text(z, 14, y); y += z.length * 4.6 + 2 }
  doc.setFont('helvetica', 'normal'); doc.setFontSize(9.5)
  if (e.einleitung) { const z = umbrechen(doc, e.einleitung, B - 28); y += 2; z.forEach((zeile, k) => zeichneZeile(doc, zeile, 14, y + k * 4.6)); y += z.length * 4.6 }
  }

  const s = rechne(e.positionen, e.ustSatz)
  const mitTitel = e.positionen.some((p) => p.titel)
  const GRAU: [number, number, number] = [236, 239, 242]
  // Zeilen der Tabelle in Druckreihenfolge: Titelzeile, Positionen, am Titelende „Summe …“
  type Zelle = string | { content: string; colSpan?: number; styles?: Record<string, unknown> }
  const body: Zelle[][] = []
  const summenZeile = (t: { nr: string; text: string; summeCent: number }): Zelle[] => [
    { content: `Summe ${t.text}`, colSpan: 5, styles: { fontStyle: 'bold', halign: 'right', fillColor: GRAU } },
    { content: eur(t.summeCent), styles: { fontStyle: 'bold', halign: 'right', fillColor: GRAU } },
  ]
  // Positionstexte mit Markierungen ([b], [i], [u], Farben): selbst umbrechen (Zellhöhe) und in didDrawCell selbst zeichnen
  const TAGS = /\[\/?(b|i|u|rot|blau|gruen|orange)\]/
  const nrB = mitTitel ? 14 : 12
  const richZellen = new Map<string, RichZeile[]>()
  const richInhalt = (zeile: number, spalte: number, text: string, breite: number): string => {
    if (!TAGS.test(text)) return text
    const zeilen = umbrechen(doc, text, breite - 4)
    doc.setFont('helvetica', 'normal')
    richZellen.set(`${zeile}:${spalte}`, zeilen)
    return zeilen.map(() => ' ').join('\n')
  }
  const BESCHR_B = B - 28 - (nrB + 18 + 17 + 26 + 27)
  let titelNr = -1
  e.positionen.forEach((p, i) => {
    const z = s.zeilen[i]
    if (p.titel) {
      if (titelNr >= 0) body.push(summenZeile(s.titel[titelNr]))
      titelNr += 1
      body.push([{ content: z.nr, styles: { fontStyle: 'bold', fillColor: GRAU } }, { content: p.text, colSpan: 5, styles: { fontStyle: 'bold', halign: 'left', fillColor: GRAU } }])
      return
    }
    if (p.hinweis) { body.push([{ content: '', styles: {} }, { content: richInhalt(body.length, 1, p.text, B - 28 - nrB), colSpan: 5, styles: { halign: 'left', fontStyle: 'italic' } }]); return }
    const md = mietdauerText(p)
    const beschreibung = `${p.eventual ? `${EVENTUAL_TEXT}\n${p.text}` : p.text}${md ? `\n${md}` : ''}`
    body.push([z.nr, mengeText(p.menge), p.einheit, richInhalt(body.length, 3, beschreibung, BESCHR_B), eur(z.epCent), z.gesamtCent === null ? 'nur EP' : eur(z.gesamtCent)])
  })
  if (titelNr >= 0) body.push(summenZeile(s.titel[titelNr]))
  autoTable(doc, {
    startY: y + 3,
    head: [['Pos.', 'Menge', 'EH', 'Beschreibung', 'Einzelpreis €', 'Gesamtpreis €']],
    body,
    headStyles: { fillColor: akzent() },
    styles: { fontSize: 9, cellPadding: 2, overflow: 'linebreak', valign: 'top' },
    columnStyles: { 0: { cellWidth: mitTitel ? 14 : 12 }, 1: { halign: 'right', cellWidth: 18 }, 2: { cellWidth: 17 }, 3: { cellWidth: 'auto' }, 4: { halign: 'right', cellWidth: 26 }, 5: { halign: 'right', cellWidth: 27 } },
    margin: { top: OBEN, bottom: briefbogen ? 34 : 28 },
    didDrawCell: (d) => {
      if (d.section !== 'body') return
      const zeilen = richZellen.get(`${d.row.index}:${d.column.index}`)
      if (!zeilen) return
      const h = d.cell.styles.fontSize * 0.3528 * 1.15
      doc.setFontSize(d.cell.styles.fontSize)
      zeilen.forEach((zl, k) => zeichneZeile(doc, zl, d.cell.x + 2, d.cell.y + 2 + h * (k + 0.8)))
    },
  })
  let z = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y + 20) + 8
  const platz = (h: number) => { if (z + h > (briefbogen ? 262 : 268)) { doc.addPage(); z = OBEN } }

  // Titelzusammenstellung: ab zwei Titeln stehen alle Titelsummen untereinander vor den Gesamtsummen
  if (s.titel.length >= 2) {
    platz(14 + s.titel.length * 6)
    doc.setTextColor(15, 23, 42); doc.setFontSize(9.5); doc.setFont('helvetica', 'bold')
    doc.text('Titelzusammenstellung', 14, z); z += 6
    doc.setFont('helvetica', 'normal')
    for (const t of s.titel) { platz(6); doc.text(`Summe ${t.text}`, 14, z); doc.text(eur(t.summeCent), B - 14, z, { align: 'right' }); z += 6 }
    z += 4
  }
  platz(30)
  doc.setTextColor(15, 23, 42); doc.setFontSize(9.5); doc.setFont('helvetica', 'normal')
  doc.text('Nettosumme EUR', B - 84, z); doc.text(eur(s.nettoCent), B - 14, z, { align: 'right' }); z += 6
  doc.text(`USt. ${s.ustSatz.toLocaleString('de-DE')} % EUR`, B - 84, z); doc.text(eur(s.ustCent), B - 14, z, { align: 'right' }); z += 6
  doc.setFont('helvetica', 'bold'); doc.text('Bruttosumme EUR', B - 84, z); doc.text(eur(s.bruttoCent), B - 14, z, { align: 'right' }); z += 8
  doc.setFont('helvetica', 'normal')
  if (e.positionen.some((p) => p.eventual)) {
    platz(8); doc.setFontSize(8); doc.setTextColor(100, 116, 139)
    doc.text('Positionen „nur EP“ kommen nur bei Bedarf zur Ausführung und sind in der Angebotssumme nicht enthalten.', 14, z); z += 7
  }
  if (e.mengenCa) {
    doc.setFontSize(9); doc.setTextColor(15, 23, 42)
    for (const zeile of doc.splitTextToSize(MENGEN_CA_TEXT, B - 28) as string[]) { platz(5); doc.text(zeile, 14, z); z += 4.6 }
    z += 3
  }
  doc.setTextColor(15, 23, 42); doc.setFontSize(9.5)
  for (const text of [e.zahlungsbedingung, e.schlusstext]) {
    if (!text?.trim()) continue
    // Markierungen ([b], [i], [u], Farben) können über Absätze gehen: erst umbrechen, dann Absätze (Leerzeilen) als Abstand setzen
    // lange Texte (AGB) laufen zeilenweise über die Seiten
    for (const zeile of umbrechen(doc, text.trim(), B - 28)) {
      if (!zeile.length) { z += 2.5; continue }
      platz(5); zeichneZeile(doc, zeile, 14, z); z += 4.6
    }
    z += 2.5
  }
  // Kopfzeile der Folgeseiten und Seitenzahl. Druckt das Dokumenten-Layout die Seitenzahl selbst (unten rechts), steht sie nur dort.
  if (e.mietbedingungen) { const l = holeAktivesLayout(); if (l) haengeMietbedingungenAn(doc, l.layout.mietbedingungen.text, l.layout.farbe, OBEN, doc.internal.pageSize.getHeight() - (briefbogen ? 34 : 28)) }
  const seiten = doc.getNumberOfPages()
  const layoutZaehlt = briefbogen || !!holeAktivesLayout()?.layout.fuss.seitenzahl && seiten > 1
  for (let n = 1; n <= seiten; n++) {
    doc.setPage(n)
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(100, 116, 139)
    if (n > 1) { doc.text(`${n}. Seite zum Angebot ${e.nummer} vom ${tag(e.datum)}`, 14, 16); doc.setDrawColor(226, 232, 240); doc.line(14, 19, B - 14, 19) }
    if (!layoutZaehlt) doc.text(`Seite ${n} von ${seiten}`, B - 14, n > 1 ? 16 : 40, { align: 'right' })
  }
  schliesseDokumentAb(doc, 'angebot', cs, { folgeTitel: (n) => `${n}. Seite zum Angebot ${e.nummer} vom ${tag(e.datum)}` })
  return doc
}
