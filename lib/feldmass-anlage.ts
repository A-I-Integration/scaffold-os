// ============================================================
// SCAFFOLD OS – Aufmaß nach Feldmaß als Anlage der Rechnung (Abschlag, Teilabrechnung, Schlussrechnung)
//
// Verbindung Rechnung ↔ Feldmaß: Wird ein Zwischenaufmaß abgerechnet, hält es die Rechnungsnummer fest (rechnungNr) und trägt den
// Feldmaß-Stand (welche Felder stehen) bei sich. Die Rechnung findet ihre Anlage über die eigene Rechnungsnummer im Auftrag.
// Gezeigt wird je Rechnung der kumulierte Stand: bereits abgerechnete Felder, neu abgerechnete Felder (fett) und – nur wenn noch
// welche fehlen – noch nicht gestellte Felder. Gerechnet wird in lib/feldmass-stand.ts, hier wird nur gesetzt.
// ============================================================
import { jsPDF } from 'jspdf'
import { DUNKEL, GRAU_TEXT } from './aufmassblatt-pdf'
import { zeichneFeldmassStand } from './zwischenaufmass-pdf'
import { zwischenaufmassNr, type Zwischenaufmass } from './zwischenaufmass'
import type { ZusammenstellungKopf } from './aufmass-zusammenstellung-pdf'

export interface FeldmassAnlageDaten { z: Zwischenaufmass; liste: Zwischenaufmass[]; kopf: ZusammenstellungKopf }

/** Zwischenaufmaß mit Feldmaß-Stand, das mit dieser Rechnungsnummer abgerechnet wurde; null, wenn die Rechnung keins hat. */
export function feldmassZurRechnung(liste: Zwischenaufmass[] | null | undefined, rechnungNr: string | null | undefined): Zwischenaufmass | null {
  const nr = String(rechnungNr ?? '').trim()
  if (!nr || !Array.isArray(liste)) return null
  return liste.find((z) => !!z.feldmass && (z.rechnungNr ?? '').trim() === nr) ?? null
}

const datumDe = (iso: string) => { const d = new Date(iso + 'T12:00:00'); return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString('de-DE') }

export interface FeldmassAnlageOptionen {
  /** Name einer mit doc.addFont registrierten Schrift (eingebettet, für PDF/A); leer = Standardschrift */
  schrift?: string
  /** Wird vor dem ersten Zeichnen aufgerufen (Schrift registrieren) */
  vorbereiten?: (doc: jsPDF) => void
  /** An dieses Dokument hinten anhängen statt ein neues anzulegen */
  anhaengenAn?: jsPDF
}

/** Anlage „Aufmaß nach Feldmaß“ zur Rechnung (Hochformat, kumulierter Stand dieser Rechnung). */
export function erzeugeFeldmassAnlagePdf(d: FeldmassAnlageDaten, o: FeldmassAnlageOptionen = {}): jsPDF {
  const doc = o.anhaengenAn ?? new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' })
  if (o.anhaengenAn) doc.addPage('a4', 'portrait')
  o.vorbereiten?.(doc)
  const f = o.schrift || 'helvetica'
  const nr = zwischenaufmassNr(d.z)
  doc.setFont(f, 'bold'); doc.setFontSize(15); doc.setTextColor(...DUNKEL)
  doc.text('Aufmaß nach Feldmaß', 14, 20)
  doc.setFont(f, 'normal'); doc.setFontSize(9.5); doc.setTextColor(...GRAU_TEXT)
  const zeilen: string[] = []
  zeilen.push(`Anlage zur Rechnung ${d.kopf.rechnungNr || ''}${d.kopf.datum ? ` vom ${datumDe(d.kopf.datum)}` : ''}`.trim())
  zeilen.push(`Abrechnung ${nr} · Stand zum ${datumDe(d.z.stichtag)}${d.z.abschnitt ? ` · ${d.z.abschnitt}` : ''}`)
  if (d.kopf.bauvorhaben) zeilen.push(`Bauvorhaben: ${d.kopf.bauvorhaben}${d.kopf.baustellenAnschrift ? ` · ${d.kopf.baustellenAnschrift}` : ''}`)
  if (d.kopf.empfaenger) zeilen.push(`Auftraggeber: ${d.kopf.empfaenger}`)
  if (d.kopf.absender) zeilen.push(`Auftragnehmer: ${d.kopf.absender}`)
  const breite = doc.internal.pageSize.getWidth() - 28
  let y = 27
  for (const z of zeilen) { const t = doc.splitTextToSize(z, breite) as string[]; doc.text(t, 14, y); y += t.length * 4.6 }
  zeichneFeldmassStand(doc, d.z, d.liste, 'kumuliert', y + 6, f)
  return doc
}
