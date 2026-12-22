// ============================================================
// SCAFFOLD OS – Auftragsbestätigung (AB) als PDF
//
// Aufbau: Kopf (Dokumenten-Maker), Anschrift, Datum und Sachbearbeiter-Zeilen, Nummernblock (mit Bestellnummer, wenn vorhanden),
// Anrede, Einleitung, Positionen, Summen, wahlweise „Abzüglich Rechnungen“ und „Rechnungs- und Zahlungsaufstellung“,
// Zahlungsziel, Schlusstext, Hinweistexte, hervorgehobener Satz, Unterschriftszeile, Grußformel, Hinweiszeile.
// Alle Texte und Schalter kommen aus der Belegvorlage (lib/belegvorlage-maker.ts); Zahlen und Namen aus dem Auftrag.
// ============================================================

import { anschriftZeilen, sachbearbeiterZeilen } from '@/lib/anschrift-zeilen'
import { jsPDF } from 'jspdf'
import autoTable from 'jspdf-autotable'
import { zeichneKopf, schliesseDokumentAb, akzent, holeAktivesLayout, haengeMietbedingungenAn } from './dokument-layout-pdf'
import { zeichneKopfName } from './invoice-pdf'
import { setzeEin, type Belegvorlage } from './belegvorlage-maker'
import { briefanrede } from './briefanrede'

export interface AbPosition {
  beschreibung: string; menge: number; einheit: string; einzelpreisEur: number; gesamtpreisEur: number
  /** Nummer im Dokument (bei Titeln „1.1“); ohne Angabe zählt die Zeile durch („1.0“, „2.0“ …) */
  nr?: string
  /** Titelzeile (nur Überschrift) oder Summenzeile am Titelende (Betrag in gesamtpreisEur) */
  zeile?: 'titel' | 'summe'
  /** Eventualposition: nur der Einzelpreis steht im Dokument, der Gesamtpreis bleibt leer (zählt nicht in die Summe) */
  eventual?: boolean
}
export interface AbRechnung { nummer: string; datum: string; netto: number; ust: number; brutto: number; bezahlt: number; offen: number }
export interface AbDaten {
  abNummer: string
  bestellnummer: string | null
  kundenNr: string | null
  objekt: string | null
  datum: string
  kundenname: string
  ansprechpartner: string | null
  /** Kundenfeld „Anrede“ (Herr, Frau, Familie, Firma …); steuert die Briefanrede */
  anrede?: string | null
  kundentyp?: string | null
  kundenadresse: string[]
  positionen: AbPosition[]
  nettoEur: number
  ustSatz: number
  ustEur: number
  bruttoEur: number
  /** Optional: Auf-/Abschlag vor bzw. nach Steuer in EUR (Abschlag negativ). Ohne Wert erscheinen die Zeilen nicht. */
  aufAbschlagVorEur?: number | null
  aufAbschlagNachEur?: number | null
  zahlungsziel: string | null
  rechnungen: AbRechnung[]
  firma: Record<string, any>
  vorlage: Belegvorlage
  /** Mietbedingungen (Einstellungen → Dokumente) auf eigenen Seiten hinter der Auftragsbestätigung */
  mietbedingungen?: boolean
}

const eur = (n: number) => n.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const menge = (n: number) => n.toLocaleString('de-DE', { maximumFractionDigits: 2 })
const tag = (iso: string) => (/^\d{4}-\d{2}-\d{2}/.test(iso) ? iso.slice(0, 10).split('-').reverse().join('.') : '—')
const L = 20, R = 190, BREITE = R - L, UNTEN = 262

/** Baut die Auftragsbestätigung. Vorher im Browser `stelleLayoutSicher()` aufrufen, damit Logo und Briefpapier gelten. */
export function generateAbPdf(d: AbDaten): jsPDF {
  const doc = new jsPDF('p', 'mm', 'a4')
  const cs = d.firma || {}
  const firmenname = String(cs.company_name || '').trim()
  const v = d.vorlage
  const anredeZeile = briefanrede({ anrede: d.anrede, ansprechpartner: d.ansprechpartner, name: d.kundenname, kundentyp: d.kundentyp })
  const werte = {
    kunde: d.kundenname, anrede: anredeZeile, bestellnummer: d.bestellnummer || '', ab_nummer: d.abNummer, kundennummer: d.kundenNr || '',
    datum: tag(d.datum), projekt: d.objekt || '', objekt: d.objekt || '', sachbearbeiter: String(cs.ansprechpartner || ''), firmenname, zahlungsziel: d.zahlungsziel || '',
  }
  const t = (s: string) => setzeEin(s, werte).trim()

  if (!zeichneKopf(doc, 'AUFTRAGSBESTÄTIGUNG', cs, 'auftragsbestaetigung')) {
    doc.setFillColor(30, 58, 138); doc.rect(0, 0, 210, 35, 'F')
    zeichneKopfName(doc, cs.company_name, 'AUFTRAGSBESTÄTIGUNG', 16)
    doc.setFontSize(16); doc.text('AUFTRAGSBESTÄTIGUNG', 196, 18, { align: 'right' })
  }

  let y = 46
  const neueSeite = () => {
    doc.addPage(); y = 20
    doc.setFont('helvetica', 'bold'); doc.setFontSize(9); doc.setTextColor(0, 0, 0)
    doc.text(`${doc.getNumberOfPages()}. Seite zur Auftragsbestätigung ${d.abNummer} vom ${tag(d.datum)}`, L, y); y += 12
  }
  const platz = (hoehe: number) => { if (y + hoehe > UNTEN) neueSeite() }
  /** Fließtext mit Seitenumbruch; Absätze durch Leerzeilen getrennt. */
  const absatz = (text: string, o: { fett?: boolean; kursiv?: boolean; farbe?: [number, number, number]; groesse?: number; unterstrichen?: boolean } = {}) => {
    if (!text) return
    const groesse = o.groesse ?? 10, zh = groesse * 0.45
    doc.setFont('helvetica', o.fett && o.kursiv ? 'bolditalic' : o.fett ? 'bold' : o.kursiv ? 'italic' : 'normal'); doc.setFontSize(groesse); doc.setTextColor(...(o.farbe ?? [0, 0, 0]))
    for (const zeile of doc.splitTextToSize(text, BREITE) as string[]) {
      platz(zh)
      // nach einem Seitenumbruch setzt neueSeite() die Schrift um – hier wieder herstellen
      doc.setFont('helvetica', o.fett && o.kursiv ? 'bolditalic' : o.fett ? 'bold' : o.kursiv ? 'italic' : 'normal'); doc.setFontSize(groesse); doc.setTextColor(...(o.farbe ?? [0, 0, 0]))
      doc.text(zeile, L, y)
      if (o.unterstrichen && zeile.trim()) doc.line(L, y + 0.8, L + doc.getTextWidth(zeile), y + 0.8)
      y += zh
    }
    y += 3
  }

  // Absenderzeile + Anschrift
  const absender = [firmenname, cs.street, [cs.zip, cs.city].filter(Boolean).join(' ')].filter(Boolean).join(' - ')
  doc.setFont('helvetica', 'normal'); doc.setFontSize(7); doc.setTextColor(90, 90, 90)
  if (absender) { doc.text(absender, L, y); doc.line(L, y + 0.8, L + doc.getTextWidth(absender), y + 0.8) }
  doc.setFontSize(10); doc.setTextColor(0, 0, 0)
  const anschrift = [d.kundenname, d.ansprechpartner && d.ansprechpartner !== d.kundenname ? d.ansprechpartner : '', ...d.kundenadresse].filter(Boolean) as string[]
  anschriftZeilen(anschrift).slice(0, 7).forEach((z, i) => doc.text(z, L, y + 8 + i * 4.6))

  // Ort, Datum und Sachbearbeiter-Zeilen rechts
  doc.text([cs.city, tag(d.datum)].filter(Boolean).join(', '), 150, y + 8)
  doc.setFontSize(8)
  sachbearbeiterZeilen(t(v.sachbearbeiter).split('\n')).slice(0, 8).forEach((z, i) => doc.text(z, 150, y + 16 + i * 3.6))

  // Nummernblock
  y += 42
  doc.setFont('helvetica', 'bold'); doc.setFontSize(10)
  const kopfZeile = (label: string, wert: string | null) => { if (!wert) return; doc.text(label, L, y); doc.text(doc.splitTextToSize(wert, 120)[0], 62, y); y += 5 }
  kopfZeile('Auftragsbestätigung:', d.abNummer); y += 3
  kopfZeile('Kunden-Nr.:', d.kundenNr)
  kopfZeile('Objekt:', d.objekt)
  kopfZeile('Bestellnummer:', d.bestellnummer)
  y += 5

  absatz(`${anredeZeile},`)
  absatz(t(v.einleitung))
  y += 1

  // Positionen
  const farbe = akzent()
  autoTable(doc, {
    startY: y, margin: { left: L, right: 210 - R, bottom: 297 - UNTEN }, theme: 'plain',
    head: [['Position', 'Menge', 'EH', 'Beschreibung', 'Einzelpreis €', 'Gesamtpreis €']],
    body: d.positionen.map((p, i) => {
      if (p.zeile === 'titel') return [{ content: p.nr || '', styles: { fontStyle: 'bold' } }, { content: p.beschreibung, colSpan: 5, styles: { fontStyle: 'bold', halign: 'left' } }]
      if (p.zeile === 'summe') return [{ content: p.beschreibung, colSpan: 5, styles: { fontStyle: 'bold', halign: 'right' } }, { content: eur(p.gesamtpreisEur), styles: { fontStyle: 'bold', halign: 'right' } }]
      return [p.nr || `${i + 1}.0`, menge(p.menge), p.einheit, p.beschreibung, eur(p.einzelpreisEur), p.eventual ? 'nur EP' : eur(p.gesamtpreisEur)]
    }),
    headStyles: { fontSize: 9, fontStyle: 'bold', textColor: [0, 0, 0], lineWidth: { bottom: 0.6 }, lineColor: [0, 0, 0] },
    bodyStyles: { fontSize: 9, textColor: [0, 0, 0] },
    columnStyles: { 0: { cellWidth: 17 }, 1: { cellWidth: 17, halign: 'right' }, 2: { cellWidth: 14 }, 4: { cellWidth: 27, halign: 'right' }, 5: { cellWidth: 28, halign: 'right' } },
  })
  y = (doc as any).lastAutoTable.finalY + 2

  // Summen
  const summe = (label: string, betrag: number, fett = false, linie = false) => {
    platz(6)
    doc.setFont('helvetica', fett ? 'bold' : 'normal'); doc.setFontSize(9.5); doc.setTextColor(0, 0, 0)
    doc.text(label, L, y + 4); doc.text('EUR', 158, y + 4, { align: 'right' }); doc.text(eur(betrag), R, y + 4, { align: 'right' })
    if (linie) { doc.setLineWidth(0.4); doc.line(150, y + 5.4, R, y + 5.4); doc.setLineWidth(0.2) }
    y += 5.2
  }
  platz(34)
  doc.setLineWidth(0.6); doc.line(L, y, R, y); doc.setLineWidth(0.2)
  const vor = d.aufAbschlagVorEur || 0
  const nach = d.aufAbschlagNachEur || 0
  const netto = Math.round((d.nettoEur + vor) * 100) / 100
  const ust = vor ? Math.round(netto * d.ustSatz) / 100 : d.ustEur
  const brutto = vor ? Math.round((netto + ust) * 100) / 100 : d.bruttoEur
  summe('Nettosumme', d.nettoEur, true)
  if (vor) { summe('Auf-/Abschläge vor Steuer', vor); summe('Projektsumme netto', netto) }
  summe(`USt. ${menge(d.ustSatz)}%`, ust, true, true)
  summe('Bruttosumme inkl. USt.', brutto)
  if (nach) summe('Auf-/Abschläge nach Steuer', nach)
  summe('Bruttosumme', Math.round((brutto + nach) * 100) / 100, true, true)
  y += 6

  // Rechnungen des Auftrags
  const rot: [number, number, number] = [200, 0, 0]
  const tabelle = (titel: string, head: string[], body: string[][], fuss: string[]) => {
    platz(24)
    autoTable(doc, {
      startY: y, margin: { left: L, right: 210 - R, bottom: 297 - UNTEN }, theme: 'grid',
      head: [[{ content: titel, colSpan: head.length, styles: { halign: 'left' } }], head], body, foot: [fuss],
      styles: { fontSize: 8.5, textColor: [0, 0, 0], lineColor: [0, 0, 0], lineWidth: 0.2, cellPadding: 1.2 },
      headStyles: { fillColor: [255, 255, 255], fontStyle: 'bold' }, footStyles: { fillColor: [255, 255, 255], textColor: rot, fontStyle: 'bold' },
      didParseCell: (c) => { if (c.column.index > 0 && c.row.index >= 0 && !(c.section === 'head' && c.row.index === 0)) c.cell.styles.halign = 'right' },
    })
    y = (doc as any).lastAutoTable.finalY + 6
  }
  const e = (n: number) => `${eur(n)} EUR`
  const sum = (f: (r: AbRechnung) => number) => d.rechnungen.reduce((s, r) => s + f(r), 0)
  if (v.schalter.abzueglichRechnungen && d.rechnungen.length) {
    tabelle('Abzüglich Rechnungen', ['', 'Datum', 'Netto', 'USt.', 'Brutto'],
      d.rechnungen.map((r) => [r.nummer, tag(r.datum), e(r.netto), e(r.ust), e(r.brutto)]),
      ['Summen', '', e(sum((r) => r.netto)), e(sum((r) => r.ust)), e(sum((r) => r.brutto))])
  }
  if (v.schalter.zahlungsaufstellung && d.rechnungen.length) {
    tabelle('Rechnungs- und Zahlungsaufstellung', ['Vorgang', 'Datum', 'Brutto', 'Gebucht', 'Enth. USt.', 'Offen'],
      d.rechnungen.map((r) => [r.nummer, tag(r.datum), e(r.brutto), e(r.bezahlt), e(r.ust), e(r.offen)]),
      ['Summen/zu zahlender Betrag', '', e(sum((r) => r.brutto)), e(sum((r) => r.bezahlt)), e(sum((r) => r.ust)), e(sum((r) => r.offen))])
  }

  if (d.zahlungsziel) absatz(`Zahlungsziel: ${d.zahlungsziel}`)
  absatz(t(v.schluss))
  for (const h of v.hinweise) {
    if (h.titel) { platz(14); absatz(t(h.titel), { fett: true, kursiv: true, unterstrichen: true }) }
    absatz(t(h.text))
  }
  if (v.hervorgehoben) { y += 3; absatz(t(v.hervorgehoben), { fett: true, farbe: rot }) }

  if (v.schalter.unterschrift) {
    platz(22); y += 10
    doc.setFont('helvetica', 'normal'); doc.setFontSize(10); doc.setTextColor(0, 0, 0)
    doc.text('Ort:________________   Datum:___________', L, y); doc.line(112, y, 162, y); doc.text('Unterschrift Auftraggeber', 112, y + 4.5)
    y += 14
  }
  platz(22); y += 4
  doc.setFont('helvetica', 'normal'); doc.setFontSize(10); doc.setTextColor(0, 0, 0)
  doc.text('Mit freundlichen Grüßen', L, y); y += 8
  if (firmenname) { doc.text(firmenname, L, y); y += 8 }
  absatz(t(v.fusshinweis))

  if (d.mietbedingungen) { const l = holeAktivesLayout(); if (l) haengeMietbedingungenAn(doc, l.layout.mietbedingungen.text, l.layout.farbe, 28, 297 - 28) }
  if (!schliesseDokumentAb(doc, 'auftragsbestaetigung', cs)) {
    const seiten = doc.getNumberOfPages()
    for (let i = 1; i <= seiten; i++) { doc.setPage(i); doc.setFont('helvetica', 'normal'); doc.setFontSize(7); doc.setTextColor(110, 110, 110); doc.text(`Seite ${i} von ${seiten}`, R, 290, { align: 'right' }) }
  }
  return doc
}
