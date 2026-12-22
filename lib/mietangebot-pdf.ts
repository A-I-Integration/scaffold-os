import { jsPDF } from 'jspdf'
import autoTable from 'jspdf-autotable'
import { centZuEuro, mietTage, mietWochen, positionNettoCent, tageFuerPosition, STANDARD_MIETSATZ, vermietungSummen, herstellerWertCent, wochenmieteJeEinheit, type VermietungPosition } from '@/lib/materialvermietung'
import { zeichneKopf, zeichneBriefkopf, schliesseDokumentAb, akzent, holeAktivesLayout, fussPlatzMm, haengeMietbedingungenAn } from '@/lib/dokument-layout-pdf'

// ============================================================
// SCAFFOLD OS – Mietangebot (PDF) zur Materialvermietung
// Positionen mit Art.-Nr., Stück und Kurztext, dazu der Mietzeitraum (von – bis) und die Wochen. Bei „% vom Listenpreis je Woche“
// stehen Listenpreis, Mietsatz und Miete je Woche in der Zeile; die Gesamtsumme gilt für den ganzen Zeitraum.
// Absender ist das eigene Unternehmen (Firmenprofil). Das Angebot bucht nichts aus dem Lager.
// ============================================================

const OBEN = 28

export interface MietangebotEingabe {
  nummer: string
  datum: string // JJJJ-MM-TT
  kundeName: string
  kundeAdresse: string | null
  ansprechpartner: string | null
  objekt: string | null
  mietbeginn: string
  mietende: string | null
  /** Mietbeginn noch offen: nur die Mietdauer in Wochen ist bekannt (mietbeginn/mietende dienen dann nur der Preisberechnung und werden nicht gedruckt) */
  mietdauerWochen?: number | null
  taxRate: number
  positions: VermietungPosition[]
  bemerkung: string | null
  firma: Record<string, unknown> | null
  /** „abholung“ (Kunde holt ab) oder „lieferung“ (wir liefern): steht im Angebot unter dem Mietzeitraum */
  uebergabe?: string | null
}

/** Einleitungstext oben im Mietangebot, vor den Positionen. */
export const EINLEITUNG_MIETANGEBOT = ['Sehr geehrte Damen und Herren,', 'vielen Dank für Ihre Anfrage. In der Anlage erhalten Sie unser Angebot für die Miete.']

/** Text zur Übergabe (Abholung oder Anlieferung) fürs Angebot; leer, wenn nichts gewählt ist. */
export function uebergabeText(u: string | null | undefined): string {
  if (u === 'lieferung') return 'Anlieferung durch uns'
  if (u === 'abholung') return 'Abholung durch den Kunden'
  return ''
}

/** Adresse in Zeilen: Straße, darunter PLZ und Ort (Trennung an Zeilenumbruch oder Komma). */
export function adresseZeilen(adresse: string | null | undefined): string[] {
  return (adresse || '').split('\n').flatMap((l) => (l.includes(',') ? l.split(/,\s*/) : [l])).map((l) => l.trim()).filter(Boolean)
}

const eur = (n: number) => n.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €'
const tag = (d: string) => (d ? new Date(d + 'T00:00:00').toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '–')
const zahl = (n: number, max = 3) => n.toLocaleString('de-DE', { maximumFractionDigits: max })

/** Text für die Zeile „Miete“ je Position: je Woche bzw. Einheit der Preisbasis. */
export function mietzeileText(p: VermietungPosition): { liste: string; satz: string; proWoche: string } {
  if (p.preismodell === 'listenanteil') {
    const satz = p.satz ?? STANDARD_MIETSATZ
    return { liste: eur(p.einzelpreis), satz: zahl(satz, 4) + ' %', proWoche: eur(Math.round(p.menge * wochenmieteJeEinheit(p.einzelpreis, satz) * 100 + 1e-9) / 100) }
  }
  const einheit = p.preismodell === 'woche' ? 'je Woche' : p.preismodell === 'monat' ? 'je Monat' : p.preismodell === 'tag' ? 'je Tag' : 'pauschal'
  return { liste: '', satz: '', proWoche: `${eur(p.einzelpreis)} ${einheit}` }
}

export function erzeugeMietangebotPdf(e: MietangebotEingabe): jsPDF {
  const doc = new jsPDF()
  const w = doc.internal.pageSize.getWidth()
  const f = (e.firma || {}) as Record<string, string | null | undefined>
  const layout = holeAktivesLayout()
  const briefbogen = layout?.layout.kopf.variante === 'briefbogen'
  const tage = mietTage(e.mietbeginn, e.mietende)
  const beginnOffen = !!e.mietdauerWochen
  const zeitraum = beginnOffen ? 'Mietbeginn nach Absprache' : e.mietende ? `${tag(e.mietbeginn)} – ${tag(e.mietende)}` : `ab ${tag(e.mietbeginn)} (Ende offen)`
  const positionen = e.positions.filter((p) => p.menge > 0 && p.bezeichnung.trim())
  const s = vermietungSummen(positionen, tage, e.taxRate)

  let y = 85
  if (briefbogen) {
    zeichneKopf(doc, 'MIETANGEBOT', f, 'angebot', { brief: true })
    const adresse = adresseZeilen(e.kundeAdresse)
    const rechts = [[f.city, tag(e.datum)].filter(Boolean).join(', '), ...(e.ansprechpartner ? [`Ansprechpartner: ${e.ansprechpartner}`] : [])]
    y = zeichneBriefkopf(doc, f, { empfaenger: [e.kundeName, ...adresse], rechts, titel: [['Mietangebot:', e.nummer]] })
    doc.setTextColor(15, 23, 42); doc.setFont('helvetica', 'normal'); doc.setFontSize(9)
    y += 1
  } else {
    if (!zeichneKopf(doc, 'MIETANGEBOT', f, 'angebot')) {
      doc.setFillColor(30, 58, 138); doc.rect(0, 0, w, 35, 'F')
      doc.setTextColor(255, 255, 255); doc.setFont('helvetica', 'bold'); doc.setFontSize(18)
      doc.text(String(f.company_name || 'SCAFFOLD OS'), 14, 18)
      doc.setFontSize(20); doc.text('MIETANGEBOT', w - 14, 18, { align: 'right' })
    }
    const oben = 45
    doc.setFillColor(248, 250, 252); doc.rect(14, oben, 90, 30, 'F')
    doc.setTextColor(71, 85, 105); doc.setFontSize(8); doc.setFont('helvetica', 'bold'); doc.text('ANGEBOT FÜR', 18, oben + 6)
    doc.setFont('helvetica', 'normal'); doc.setTextColor(15, 23, 42); doc.setFontSize(9)
    doc.text(e.kundeName, 18, oben + 14)
    adresseZeilen(e.kundeAdresse).slice(0, 3).forEach((l, i) => doc.text(l, 18, oben + 20 + i * 4.5))
    doc.setFillColor(248, 250, 252); doc.rect(108, oben, 88, 30, 'F')
    doc.setTextColor(71, 85, 105); doc.setFontSize(8); doc.setFont('helvetica', 'bold'); doc.text('ANGEBOTSDATEN', 112, oben + 6)
    doc.setFont('helvetica', 'normal'); doc.setTextColor(15, 23, 42); doc.setFontSize(9)
    doc.text(`Angebots-Nr.: ${e.nummer}`, 112, oben + 14)
    doc.text(`Datum: ${tag(e.datum)}`, 112, oben + 20)
    if (e.ansprechpartner) doc.text(`Ansprechpartner: ${e.ansprechpartner}`, 112, oben + 26)
  }

  doc.setFontSize(9); doc.setTextColor(15, 23, 42)
  // Einleitung vor den Positionen
  doc.text(EINLEITUNG_MIETANGEBOT[0], 14, y); y += 6
  const einl = doc.splitTextToSize(EINLEITUNG_MIETANGEBOT[1], w - 28); doc.text(einl, 14, y); y += einl.length * 4.5 + 4
  if (e.objekt) { doc.setFont('helvetica', 'bold'); doc.text(`Objekt: ${e.objekt}`, 14, y); doc.setFont('helvetica', 'normal'); y += 6 }
  // Positionen mit demselben Mietzeitraum bilden einen Block (Reihenfolge wie eingegeben). Gibt es nur einen, bleibt das Angebot wie bisher.
  const eff = (p: VermietungPosition) => (p.von ? { von: p.von, bis: p.bis || null } : { von: e.mietbeginn, bis: e.mietende })
  const bloecke: VermietungPosition[][] = []
  for (const p of positionen) {
    const z0 = eff(p)
    const gefunden = bloecke.find((bl) => { const z1 = eff(bl[0]); return z1.von === z0.von && z1.bis === z0.bis })
    if (gefunden) gefunden.push(p); else bloecke.push([p])
  }
  const mehrere = bloecke.length > 1
  const wochenText = (t: number | null) => (t === null ? '' : ` (${mietWochen(t)} ${mietWochen(t) === 1 ? 'Woche' : 'Wochen'}, jede angefangene Woche zählt voll)`)
  // Unterer Rand: mindestens wie bisher, bei langer Fußzeile (mehrere Bankverbindungen) entsprechend mehr – sonst läuft die Tabelle in die Fußzeile
  const randUnten = layout ? Math.max(briefbogen ? 34 : 28, fussPlatzMm(doc, f)) : 0
  const untenTabelle = layout ? doc.internal.pageSize.getHeight() - randUnten : 250
  if (!mehrere) { doc.text(`Mietzeitraum: ${zeitraum}${wochenText(tage)}`, 14, y); y += 6 }
  if (uebergabeText(e.uebergabe)) { doc.text(`Übergabe: ${uebergabeText(e.uebergabe)}`, 14, y); y += 6 }

  const mitListe = positionen.some((p) => p.preismodell === 'listenanteil')
  const gesamt = (p: VermietungPosition) => { const n = positionNettoCent(p, tageFuerPosition(p, tage)); return n === null ? 'offen' : eur(centZuEuro(n)) }
  let nr = 0
  bloecke.forEach((bp, bi) => {
    if (mehrere) {
      const z0 = eff(bp[0]); const t0 = mietTage(z0.von, z0.bis)
      if (y > untenTabelle - 40) { doc.addPage(); y = layout ? OBEN : 20 }
      doc.setFont('helvetica', 'bold'); doc.setFontSize(9); doc.setTextColor(15, 23, 42)
      doc.text(`Mietzeitraum ${bi + 1}: ${beginnOffen && !bp[0].von ? 'Mietbeginn nach Absprache' : z0.bis ? `${tag(z0.von)} – ${tag(z0.bis)}` : `ab ${tag(z0.von)} (Ende offen)`}${wochenText(t0)}`, 14, y)
      doc.setFont('helvetica', 'normal'); y += 2
    }
    autoTable(doc, {
      startY: y + 2,
      head: [mitListe ? ['Pos.', 'Art.-Nr.', 'Stück', 'Bezeichnung', 'Listenpreis', 'Satz je Woche', 'Miete je Woche', 'Gesamt'] : ['Pos.', 'Art.-Nr.', 'Stück', 'Bezeichnung', 'Miete', 'Gesamt']],
      body: bp.map((p) => {
        const m = mietzeileText(p)
        const basis = [String(++nr), p.sku || '', zahl(p.menge), p.bezeichnung]
        return mitListe ? [...basis, m.liste, m.satz, m.proWoche, gesamt(p)] : [...basis, m.proWoche, gesamt(p)]
      }),
      headStyles: { fillColor: akzent() },
      styles: { fontSize: 8.5 },
      rowPageBreak: 'avoid',
      ...(layout ? { margin: { top: OBEN, bottom: randUnten } } : {}),
      didParseCell: (d) => { if (d.section === 'head' && d.column.index >= 4) d.cell.styles.halign = 'right'; if (d.section === 'head' && d.column.index === 2) d.cell.styles.halign = 'right' },
      columnStyles: mitListe
        ? { 0: { cellWidth: 10 }, 1: { cellWidth: 22 }, 2: { halign: 'right', cellWidth: 14 }, 4: { halign: 'right', cellWidth: 22 }, 5: { halign: 'right', cellWidth: 18 }, 6: { halign: 'right', cellWidth: 24 }, 7: { halign: 'right', cellWidth: 24 } }
        : { 0: { cellWidth: 10 }, 1: { cellWidth: 24 }, 2: { halign: 'right', cellWidth: 16 }, 4: { halign: 'right', cellWidth: 34 }, 5: { halign: 'right', cellWidth: 28 } },
    })
    y = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y + 20) + (mehrere ? 8 : 0)
  })
  let z = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y + 20) + 8
  const unten = layout ? doc.internal.pageSize.getHeight() - randUnten : 250
  const neueSeite = () => { doc.addPage(); z = layout ? OBEN : 20 }
  if (z > unten - 30) neueSeite()
  doc.setFontSize(9); doc.setTextColor(15, 23, 42); doc.setFont('helvetica', 'normal')
  if (s.offenePositionen > 0) { doc.text(doc.splitTextToSize('Ohne festes Mietende kann die Summe noch nicht berechnet werden.', w - 28), 14, z); z += 8 }
  doc.text('Netto', w - 60, z); doc.text(eur(centZuEuro(s.nettoCent)), w - 14, z, { align: 'right' }); z += 6
  doc.text(`USt ${e.taxRate} %`, w - 60, z); doc.text(eur(centZuEuro(s.ustCent)), w - 14, z, { align: 'right' }); z += 6
  doc.setFont('helvetica', 'bold')
  doc.text('Gesamt brutto', w - 60, z); doc.text(eur(centZuEuro(s.bruttoCent)), w - 14, z, { align: 'right' }); z += 10
  doc.setFont('helvetica', 'normal')
  // Wert des Materials nach Herstellerpreisliste: der Kunde sieht, welchen Wert er insgesamt mietet
  const herstellerWert = herstellerWertCent(positionen)
  if (mitListe && herstellerWert > 0) {
    if (z > unten - 8) neueSeite()
    doc.setFontSize(9); doc.setTextColor(71, 85, 105)
    doc.text('Warenwert nach Herstellerpreisliste (netto, Stück × Listenpreis)', 14, z); doc.text(eur(centZuEuro(herstellerWert)), w - 14, z, { align: 'right' }); z += 8
    doc.setTextColor(15, 23, 42)
  }
  if (e.bemerkung) { const t = doc.splitTextToSize(e.bemerkung, w - 28); if (z + t.length * 4.5 > unten) neueSeite(); doc.text(t, 14, z); z += t.length * 4.5 + 4 }
  if (z > unten) neueSeite()
  doc.setFontSize(8); doc.setTextColor(100, 116, 139)
  doc.text('Ein Angebot ist keine Rechnung.', 14, z)
  if (layout) haengeMietbedingungenAn(doc, layout.layout.mietbedingungen.text, layout.layout.farbe, OBEN, doc.internal.pageSize.getHeight() - randUnten)
  if (layout) {
    const seiten = doc.getNumberOfPages()
    for (let n = 2; n <= seiten; n++) {
      doc.setPage(n); doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(100, 116, 139)
      doc.text(`${n}. Seite zum Mietangebot ${e.nummer} vom ${tag(e.datum)}`, 14, 16); doc.setDrawColor(226, 232, 240); doc.line(14, 19, w - 14, 19)
    }
    schliesseDokumentAb(doc, 'angebot', f, { folgeTitel: (n) => `${n}. Seite zum Mietangebot ${e.nummer} vom ${tag(e.datum)}` })
  }
  return doc
}
