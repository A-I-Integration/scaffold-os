import { jsPDF } from 'jspdf'
import autoTable from 'jspdf-autotable'
import { zeichneKopf, zeichneBriefkopf, schliesseDokumentAb, akzent, holeAktivesLayout, fussPlatzMm } from '@/lib/dokument-layout-pdf'
import { IST_LABEL, PROTOKOLL_NAME, ZUSTAND_LABEL, abweichungen, type Pruefung, type PruefPhase } from '@/lib/miet-pruefung'

// ============================================================
// SCAFFOLD OS – Protokoll zur Übergabe bzw. Rückgabe von Mietmaterial (PDF): Materialliste mit Soll/Ist, Zustand,
// Abweichungen, Bemerkung, Prüfer. Die Fotos bleiben in der App; das Protokoll nennt ihre Anzahl.
// ============================================================

export interface PruefprotokollEingabe {
  phase: PruefPhase
  nummer: string
  kundeName: string
  kundeAdresse: string | null
  pruefung: Pruefung
  firma: Record<string, unknown> | null
}

const tag = (d: string) => (d ? new Date(d + 'T00:00:00').toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '–')
const adresseZeilen = (a: string | null): string[] => (a || '').split('\n').flatMap((l) => (l.includes(',') ? l.split(/,\s*/) : [l])).map((l) => l.trim()).filter(Boolean)
const zahl = (n: number) => n.toLocaleString('de-DE', { maximumFractionDigits: 3 })

export function erzeugePruefprotokollPdf(e: PruefprotokollEingabe): jsPDF {
  const doc = new jsPDF()
  const w = doc.internal.pageSize.getWidth()
  const f = (e.firma || {}) as Record<string, string | null | undefined>
  const layout = holeAktivesLayout()
  const titel = `${PROTOKOLL_NAME[e.phase].toUpperCase()} MIETMATERIAL`
  const adresse = adresseZeilen(e.kundeAdresse)
  let y = 85
  if (layout?.layout.kopf.variante === 'briefbogen') {
    zeichneKopf(doc, titel, f, 'lieferschein', { brief: true })
    y = zeichneBriefkopf(doc, f, { empfaenger: [e.kundeName, ...adresse], rechts: [tag(e.pruefung.datum)], titel: [[`${PROTOKOLL_NAME[e.phase]}:`, e.nummer]] }) + 1
  } else {
    if (!zeichneKopf(doc, titel, f, 'lieferschein')) {
      doc.setFillColor(30, 58, 138); doc.rect(0, 0, w, 35, 'F')
      doc.setTextColor(255, 255, 255); doc.setFont('helvetica', 'bold'); doc.setFontSize(16)
      doc.text(String(f.company_name || 'SCAFFOLD OS'), 14, 18); doc.setFontSize(12); doc.text(titel, w - 14, 18, { align: 'right' })
    }
    doc.setTextColor(15, 23, 42); doc.setFont('helvetica', 'normal'); doc.setFontSize(9)
    doc.text(e.kundeName, 14, 48); adresse.slice(0, 3).forEach((l, i) => doc.text(l, 14, 53 + i * 4.5))
    doc.text(`Vermietung: ${e.nummer}`, 120, 48); doc.text(`Datum: ${tag(e.pruefung.datum)}`, 120, 53)
    y = 72
  }
  doc.setFontSize(9); doc.setTextColor(15, 23, 42); doc.setFont('helvetica', 'normal')
  doc.text(`Geprüft von: ${e.pruefung.geprueft_von || '–'}`, 14, y); y += 6
  const randUnten = layout ? Math.max(28, fussPlatzMm(doc, f)) : 20
  autoTable(doc, {
    startY: y + 2,
    head: [['Pos.', 'Bezeichnung', 'Soll', IST_LABEL[e.phase], 'Zustand', 'Notiz']],
    body: e.pruefung.zeilen.map((z) => [String(z.pos), z.bezeichnung, `${zahl(z.soll)} ${z.einheit}`, z.ist === null ? 'offen' : `${zahl(z.ist)} ${z.einheit}`, ZUSTAND_LABEL[z.zustand], z.notiz]),
    headStyles: { fillColor: akzent() },
    styles: { fontSize: 8.5 },
    rowPageBreak: 'avoid',
    columnStyles: { 0: { cellWidth: 10 }, 2: { halign: 'right', cellWidth: 24 }, 3: { halign: 'right', cellWidth: 24 }, 4: { cellWidth: 26 } },
    margin: { top: 28, bottom: randUnten },
  })
  let z = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y + 20) + 8
  const unten = doc.internal.pageSize.getHeight() - randUnten
  const zeilen = (t: string[], fett = false) => {
    doc.setFont('helvetica', fett ? 'bold' : 'normal'); doc.setFontSize(9); doc.setTextColor(15, 23, 42)
    const umg: string[] = t.flatMap((l) => doc.splitTextToSize(l, w - 28))
    if (z + umg.length * 4.5 > unten) { doc.addPage(); z = 28 }
    doc.text(umg, 14, z); z += umg.length * 4.5 + 3
  }
  const abw = abweichungen(e.pruefung)
  zeilen([abw.length ? 'Abweichungen' : 'Keine Abweichungen: alle Positionen vollständig und in Ordnung.'], true)
  if (abw.length) zeilen(abw.map((a) => `• ${a}`))
  if (e.pruefung.bemerkung) { zeilen(['Bemerkung'], true); zeilen([e.pruefung.bemerkung]) }
  zeilen([`Fotos in der App hinterlegt: ${e.pruefung.fotos.length}`])
  if (z + 24 > unten) { doc.addPage(); z = 28 }
  z += 10
  doc.setDrawColor(100, 116, 139); doc.line(14, z, 84, z); doc.line(110, z, 180, z)
  doc.setFontSize(8); doc.setTextColor(100, 116, 139)
  doc.text(e.phase === 'uebergabe' ? 'Übergeber' : 'Rücknahme durch uns', 14, z + 4); doc.text(e.phase === 'uebergabe' ? 'Übernehmer (Mieter)' : 'Rückgabe durch Mieter', 110, z + 4)
  if (layout) schliesseDokumentAb(doc, 'lieferschein', f, { folgeTitel: (n) => `${n}. Seite zum ${PROTOKOLL_NAME[e.phase]} ${e.nummer} vom ${tag(e.pruefung.datum)}` })
  return doc
}
