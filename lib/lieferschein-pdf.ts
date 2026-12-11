// ============================================================
// SCAFFOLD OS – Lieferschein als PDF
//
// Aufbau wie Angebot und Rechnung (Briefbogen des Dokumenten-Makers): Logo, Absenderzeile, Anschrift links, Ort/Datum und
// Sachbearbeiter-Zeilen rechts, „Lieferschein:“ und „Leistung:“, Einleitung, Materialliste, Hinweise, Unterschriftsfeld.
// Alle Texte kommen aus der Belegvorlage „Lieferschein“ (lib/belegvorlage-maker.ts); Menge und Material aus dem Auftrag.
// Vorher im Browser `stelleLayoutSicher()` aufrufen, damit Logo und Briefpapier gelten.
// ============================================================

import { jsPDF } from 'jspdf'
import autoTable from 'jspdf-autotable'
import { zeichneKopf, zeichneBriefkopf, schliesseDokumentAb } from './dokument-layout-pdf'
import { setzeEin, vorlageFuer, type Belegvorlage } from './belegvorlage-maker'
import type { DeliveryNote } from './invoice-pdf'

const tag = (iso: string | null | undefined) => (iso && /^\d{4}-\d{2}-\d{2}/.test(iso) ? iso.slice(0, 10).split('-').reverse().join('.') : '')
const menge = (n: unknown) => Number(n).toLocaleString('de-DE', { maximumFractionDigits: 3 })
const L = 14
const UNTEN = 258

export interface LieferscheinPdfOptionen {
  /** Vorlage statt der im Firmen-Snapshot des Lieferscheins (z. B. für die Vorschau mit dem Stand im Formular) */
  vorlage?: Belegvorlage
  /** Firmendaten statt des Snapshots */
  firma?: Record<string, unknown>
  /** Statt „Gerüstaufbau/-abbau“ (z. B. „Materialvermietung“) */
  leistung?: string
  /** Statt des Standardtexts der Einleitung */
  einleitung?: string
  /** Teileliste mit Art.-Nr. und Gewicht statt der einfachen Materialliste (ohne Preise) */
  teileliste?: { pos: number; menge: number; einheit: string; artikelnr: string; bezeichnung: string; gewichtKg: number | null }[]
  /** Kopfzeilen über der Teileliste (z. B. Projekt, Höhen) */
  teilelisteKopf?: string[]
}

export function generateLieferscheinPDF(ln: DeliveryNote, opt: LieferscheinPdfOptionen = {}): jsPDF {
  const doc = new jsPDF('p', 'mm', 'a4')
  const B = doc.internal.pageSize.getWidth()
  const cs = (opt.firma ?? ln.company_snapshot ?? {}) as Record<string, string>
  const v = opt.vorlage ?? vorlageFuer('lieferschein', cs)
  const werte = {
    kunde: ln.customer_name, anrede: '', bestellnummer: '', ab_nummer: '', kundennummer: '', datum: tag(ln.performed_date),
    projekt: '', objekt: '', sachbearbeiter: String(cs.ansprechpartner || ''), firmenname: String(cs.company_name || ''), zahlungsziel: '',
  }
  const t = (x: string) => setzeEin(x, werte).trim()
  const leistung = opt.leistung ?? (ln.type === 'aufbau' ? 'Gerüstaufbau' : 'Gerüstabbau')

  // Kopf: Logo bzw. Briefkopf des Dokumenten-Makers; ohne eigenes Layout der bisherige blaue Kopf
  if (!zeichneKopf(doc, 'LIEFERSCHEIN', cs, 'lieferschein', { brief: true })) {
    doc.setFillColor(30, 58, 138); doc.rect(0, 0, B, 35, 'F')
    doc.setTextColor(255, 255, 255); doc.setFont('helvetica', 'bold'); doc.setFontSize(20)
    doc.text('LIEFERSCHEIN', B - 14, 18, { align: 'right' })
    doc.setFont('helvetica', 'normal')
  }
  const rechts = [
    [cs.city, tag(ln.performed_date)].filter(Boolean).join(', '),
    ...t(v.sachbearbeiter).split('\n').map((z) => z.trim()).filter(Boolean),
  ]
  const anschrift = [ln.customer_name, ...String(ln.customer_address || '').split('\n').map((z) => z.trim()).filter(Boolean)]
  let y = zeichneBriefkopf(doc, cs, { empfaenger: anschrift, rechts, titel: [['Lieferschein:', ln.ls_number], ['Leistung:', leistung]] })

  doc.setTextColor(15, 23, 42)
  const absatz = (text: string, o: { fett?: boolean; farbe?: [number, number, number] } = {}) => {
    if (!text) return
    for (const zeile of doc.splitTextToSize(text, B - 2 * L) as string[]) {
      if (y > UNTEN) { doc.addPage(); y = 28 }
      doc.setFont('helvetica', o.fett ? 'bold' : 'normal'); doc.setFontSize(9.5); doc.setTextColor(...(o.farbe ?? [15, 23, 42]))
      doc.text(zeile, L, y); y += 4.6
    }
    y += 2.5
  }

  absatz(opt.einleitung ?? (t(v.einleitung) || `Hiermit wird bestätigt: Das Gerüst wurde ${ln.type === 'aufbau' ? 'aufgebaut' : 'abgebaut'}.`))

  if (opt.teileliste?.length) {
    for (const k of opt.teilelisteKopf ?? []) absatz(k, { fett: true })
    const summeKg = opt.teileliste.reduce((s, p) => s + (p.gewichtKg ?? 0), 0)
    autoTable(doc, {
      startY: y, theme: 'plain', margin: { left: L, right: L, top: 28, bottom: 34 },
      head: [['Pos.', 'Menge', 'EH', 'Art.-Nr.', 'Bezeichnung', 'Gewicht [kg]']],
      body: opt.teileliste.map((p) => [`${p.pos}.`, menge(p.menge), p.einheit, p.artikelnr, p.bezeichnung, p.gewichtKg === null ? '' : p.gewichtKg.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })]),
      foot: [['', '', '', '', 'Gesamtgewicht', `${summeKg.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} kg`]],
      headStyles: { fontSize: 9, fontStyle: 'bold', textColor: [0, 0, 0], lineWidth: { bottom: 0.6 }, lineColor: [0, 0, 0] },
      footStyles: { fontSize: 9, fontStyle: 'bold', textColor: [0, 0, 0], fillColor: [255, 255, 255], lineWidth: { top: 0.6 }, lineColor: [0, 0, 0] },
      styles: { fontSize: 9, textColor: [15, 23, 42], cellPadding: 1.6 },
      columnStyles: { 0: { cellWidth: 12 }, 1: { cellWidth: 16, halign: 'right' }, 2: { cellWidth: 12 }, 3: { cellWidth: 24 }, 5: { cellWidth: 28, halign: 'right' } },
      didParseCell: (c) => { if ((c.section === 'head' || c.section === 'foot') && (c.column.index === 1 || c.column.index === 5)) c.cell.styles.halign = 'right' },
    })
    y = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y) + 8
  }

  if (ln.materials?.length && !opt.teileliste?.length) {
    autoTable(doc, {
      startY: y, theme: 'plain', margin: { left: L, right: L, top: 28, bottom: 34 },
      head: [['Pos.', 'Menge', 'EH', 'Material']],
      body: ln.materials.map((m, i) => [`${i + 1}.`, menge(m.quantity), m.unit, m.name]),
      headStyles: { fontSize: 9, fontStyle: 'bold', textColor: [0, 0, 0], lineWidth: { bottom: 0.6 }, lineColor: [0, 0, 0] },
      styles: { fontSize: 9, textColor: [15, 23, 42], cellPadding: 1.6 },
      columnStyles: { 0: { cellWidth: 14 }, 1: { cellWidth: 22, halign: 'right' }, 2: { cellWidth: 18 } },
      didParseCell: (c) => { if (c.section === 'head' && c.column.index === 1) c.cell.styles.halign = 'right' },
    })
    y = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y) + 8
  }

  if (ln.notes) absatz(`Bemerkung: ${ln.notes}`)
  absatz(t(v.schluss))
  for (const h of v.hinweise) {
    if (h.titel) absatz(t(h.titel), { fett: true })
    absatz(t(h.text))
  }
  if (v.hervorgehoben) absatz(t(v.hervorgehoben), { fett: true, farbe: [200, 0, 0] })

  // Empfangsbestätigung mit Unterschrift (ein Lieferschein wird immer bestätigt)
  if (y + 42 > UNTEN) { doc.addPage(); y = 28 }
  y += 6
  if (ln.signature_data_url) {
    try { doc.addImage(ln.signature_data_url, 'PNG', L, y, 60, 24) } catch { /* Bild optional */ }
  }
  doc.setDrawColor(100, 116, 139); doc.setLineWidth(0.2); doc.line(L, y + 26, L + 80, y + 26)
  doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(100, 116, 139)
  doc.text(ln.signed_by_name ? `Empfang bestätigt: ${ln.signed_by_name}` : 'Unterschrift Kunde / Bauleiter', L, y + 31)
  if (ln.signature_data_url) doc.text(`Datum: ${tag(ln.signed_at || ln.performed_date)}`, L + 90, y + 31)
  y += 40
  absatz(t(v.fusshinweis))

  // Kopfzeile der Folgeseiten
  const seiten = doc.getNumberOfPages()
  for (let n = 2; n <= seiten; n++) {
    doc.setPage(n); doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(15, 23, 42)
    doc.text(`${n}. Seite zum Lieferschein ${ln.ls_number} vom ${tag(ln.performed_date)}`, L, 16)
  }
  if (!schliesseDokumentAb(doc, 'lieferschein', cs, { folgeTitel: (n) => `${n}. Seite zum Lieferschein ${ln.ls_number} vom ${tag(ln.performed_date)}` })) {
    for (let n = 1; n <= seiten; n++) { doc.setPage(n); doc.setFontSize(7); doc.setTextColor(110, 110, 110); doc.text(`Seite ${n} von ${seiten}`, B - 14, 290, { align: 'right' }) }
  }
  return doc
}
