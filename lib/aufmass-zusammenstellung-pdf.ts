import { jsPDF } from 'jspdf'
import { plusTage } from './vorhaltung'
import { datumKurz, faktor, kwText, type AmEreignisText, type AmMietZeile, type AmPositionErgebnis, type AmZeileErgebnis, type AufmassErgebnis } from './aufmass-kern'

// ============================================================
// SCAFFOLD OS – Zusammenstellung zum Aufmaß (PDF, Querformat)
//
// Anlage zur Rechnung: je LV-Position die Maßzeilen (Kennung, Bezeichnung, Beginn | Ende, Anzahl, Länge, Höhe, abgebaut, Menge)
// und in der Vorhalteposition die zugehörigen Mietzeilen (Beginn | Ende, Mietzeit, Basismenge, Menge).
// Seite 1 beginnt mit der Übersicht der Montagen und Demontagen je Aufmaßbereich.
// Alle Werte kommen aus lib/aufmass-kern.ts – hier wird nichts gerechnet, nur gesetzt.
// Die Zeilen (zusammenstellungZeilen) sind vom Zeichnen getrennt, damit sie prüfbar sind.
// ============================================================

export interface ZusammenstellungKopf {
  /** Absenderzeile: Firma · Straße · PLZ Ort */
  absender: string
  /** Empfängerzeile: Kunde · Straße · PLZ Ort */
  empfaenger: string
  bauvorhaben: string
  baustellenAnschrift?: string
  leistungsverzeichnis?: string
  /** Rechnungsnummer; leer = Probedruck */
  rechnungNr?: string
  /** ISO-Datum des Dokuments */
  datum: string
  projektnummer?: string
  kundennummer?: string
  /** laufende Nummer der Abrechnung (1 = erste Abschlagsrechnung); leer = nicht gezeigt */
  lfdNr?: number
}

export interface ZusammenstellungOptionen {
  /** Name einer mit doc.addFont registrierten Schrift (eingebettet, für PDF/A); leer = Standardschrift */
  schrift?: string
  /** Wird vor dem Zeichnen aufgerufen, z. B. um eine Schrift im Dokument zu registrieren */
  vorbereiten?: (doc: jsPDF) => void
  /** In ein bestehendes Dokument zeichnen (z. B. hinter die Rechnung): die Zusammenstellung beginnt auf einer neuen Querformat-Seite */
  anhaengenAn?: jsPDF
}

const zahl = (n: number, stellen = 3) => n.toLocaleString('de-DE', { minimumFractionDigits: stellen, maximumFractionDigits: stellen })
/** Faktor so zeigen, wie er erfasst wurde (Rechnung bleibt sichtbar); Zahlen deutsch, ganze Zahlen ohne Nachkommastellen. */
export function faktorText(v: string | number | null | undefined): string {
  if (v === null || v === undefined || v === '') return ''
  if (typeof v === 'string') return Number.isNaN(faktor(v) ?? 0) ? v.trim() : v.trim().replace(/\./g, ',')
  return Number.isInteger(v) ? String(v) : v.toLocaleString('de-DE', { maximumFractionDigits: 3 })
}

export type ZsSymbol = 'auf' | 'ab' | 'miete' | 'ende'
export interface ZsEreignis { kuerzel: string; symbol: ZsSymbol; kw: string }
export type ZsZeile =
  | { art: 'uebersichtKopf'; text: string; ereignis: ZsEreignis | null }
  | { art: 'uebersicht'; nr: string; bezeichnung: string; montage: { titel: string; ereignis: ZsEreignis; datum: string } | null; demontage: { titel: string; ereignis: ZsEreignis; datum: string } | null }
  | { art: 'titel'; oz: string; text: string }
  | { art: 'position'; oz: string; kurztext: string; langtext: string }
  | { art: 'bereich'; nr: string; bezeichnung: string }
  | { art: 'mass'; kennung: string; bezeichnung: string; beginn: ZsEreignis | 'Teilabbau' | null; ende: ZsEreignis | 'steht' | null; anzahl: string; laenge: string; hoehe: string; abgebaut: string; menge: string }
  | { art: 'miete'; kennung: string; bezeichnung: string; beginn: ZsEreignis; ende: ZsEreignis; vorlaeufig: boolean; mietzeit: string; basismenge: string; menge: string }
  | { art: 'summe'; oz: string; abgebaut: string; menge: string }

const er = (e: AmEreignisText, symbol: ZsSymbol): ZsEreignis => ({ kuerzel: e.kuerzel, symbol, kw: e.kw })

function massZeile(z: AmZeileErgebnis, einheit: string): ZsZeile {
  const mitEinheit = (n: number) => `${zahl(n)} ${einheit}`.trim()
  return {
    art: 'mass', kennung: z.zeile.kennung, bezeichnung: z.zeile.bezeichnung,
    beginn: z.teilabbau ? 'Teilabbau' : z.beginn ? er(z.beginn, 'auf') : null,
    ende: z.ende ? er(z.ende, 'ab') : z.beginn && z.zeile.aufbauEreignisId && !z.teilabbau ? 'steht' : null,
    anzahl: faktorText(z.zeile.anzahl), laenge: faktorText(z.zeile.laenge), hoehe: faktorText(z.zeile.hoehe),
    abgebaut: z.abgebaut !== 0 ? mitEinheit(z.abgebaut) : '',
    menge: z.teilabbau ? '' : mitEinheit(z.menge),
  }
}
function mietZeile(m: AmMietZeile, einheit: string): ZsZeile {
  // Anzeige wie auf Gerüstbau-Abrechnungen üblich: Der Aufbautag zählt noch zur Grundvorhaltezeit, gezeigt wird als Mietbeginn
  // der erste Tag danach. Gerechnet wird unverändert (Wochen und Mengen kommen aus dem Kern), nur die Anzeige verschiebt sich um einen Tag.
  const beginnTag = plusTage(m.beginn, 1)
  // vorläufig: gezeigt wird der letzte Tag der letzten vollen Mietwoche ab dem angezeigten Beginn, nicht das Abrechnungsende selbst
  const endeTag = m.vorlaeufig ? plusTage(beginnTag, m.wochen * 7 - 1) : m.ende
  return {
    art: 'miete', kennung: m.kennung, bezeichnung: m.bezeichnung,
    beginn: { kuerzel: m.beginnKuerzel, symbol: 'miete', kw: kwText(beginnTag) },
    ende: { kuerzel: m.endeKuerzel, symbol: m.vorlaeufig ? 'ende' : 'ab', kw: kwText(endeTag) },
    vorlaeufig: m.vorlaeufig, mietzeit: `${zahl(m.wochen)} Wo`, basismenge: zahl(m.basismenge), menge: `${zahl(m.menge)} ${einheit}`.trim(),
  }
}

/** Alle Zeilen der Zusammenstellung in Druckreihenfolge (ohne Layout). */
export function zusammenstellungZeilen(e: AufmassErgebnis): ZsZeile[] {
  const aus: ZsZeile[] = []
  aus.push({ art: 'uebersichtKopf', text: e.abrechnungsende ? `Aufstellung bis Abrechnungsende: ${datumKurz(e.abrechnungsende)}` : 'Aufstellung ohne Abrechnungsende', ereignis: e.abrechnungsende ? { kuerzel: 'A', symbol: 'ende', kw: kwText(e.abrechnungsende) } : null })
  for (const b of e.bereiche) {
    const n = Math.max(b.aufbauten.length, b.abbauten.length, 1)
    for (let i = 0; i < n; i++) {
      const a = b.aufbauten[i], d = b.abbauten[i]
      aus.push({
        art: 'uebersicht', nr: i === 0 ? String(b.bereich.nr) : '', bezeichnung: i === 0 ? b.bereich.bezeichnung : '',
        montage: a ? { titel: a.titel, ereignis: er(a, 'auf'), datum: datumKurz(a.datum) } : null,
        demontage: d ? { titel: d.titel, ereignis: er(d, 'ab'), datum: datumKurz(d.datum) } : null,
      })
    }
  }
  const bereichVon = new Map(e.bereiche.map((b) => [b.bereich.id, b.bereich]))
  const bereichsKopf = (id: string): ZsZeile => { const b = bereichVon.get(id); return { art: 'bereich', nr: b ? String(b.nr) : '', bezeichnung: b?.bezeichnung ?? '' } }
  for (const p of e.positionen) {
    if (p.position.art === 'titel') { aus.push({ art: 'titel', oz: p.position.oz, text: p.position.kurztext }); continue }
    const zeilen = p.position.art === 'miete' ? p.mietZeilen.length : p.zeilen.length
    if (zeilen === 0) continue // Position ohne Aufmaß zum Stichtag: nicht drucken
    aus.push({ art: 'position', oz: p.position.oz, kurztext: p.position.kurztext, langtext: p.position.langtext ?? '' })
    let bereich = ''
    const wechsel = (id: string) => { if (id !== bereich) { bereich = id; aus.push(bereichsKopf(id)) } }
    if (p.position.art === 'miete') for (const m of p.mietZeilen) { wechsel(m.bereichId); aus.push(mietZeile(m, p.einheit)) }
    else for (const z of p.zeilen) { wechsel(z.zeile.bereichId); aus.push(massZeile(z, p.einheit)) }
    if (zeilen > 1) aus.push(summenZeile(p))
  }
  return aus
}
function summenZeile(p: AmPositionErgebnis): ZsZeile {
  return { art: 'summe', oz: p.position.oz, abgebaut: p.position.art === 'miete' ? '' : `${zahl(p.summeAbgebaut)} ${p.einheit}`.trim(), menge: `${zahl(p.summeMenge)} ${p.einheit}`.trim() }
}

// ─── Zeichnen ─────────────────────────────────────────────────────────────
const RAND = 15
const X = { pos: RAND, kennung: 40, text: 43, ende: 76, anzahl: 128, laenge: 170, hoehe: 201, abgebaut: 243, menge: 282 }
const SCHWARZ: [number, number, number] = [20, 20, 20]
const GRAU: [number, number, number] = [110, 110, 110]
const LINIE: [number, number, number] = [170, 170, 170]

/** Kleines Dreieck als Ereigniszeichen (die Standardschrift im PDF hat diese Zeichen nicht). Liefert die Breite. */
function zeichneSymbol(doc: jsPDF, s: ZsSymbol, x: number, grundlinie: number, h: number): number {
  const b = h * 0.9, oben = grundlinie - h, mitte = grundlinie - h / 2
  if (s === 'auf') doc.triangle(x, grundlinie, x + b, grundlinie, x + b / 2, oben, 'F')
  else if (s === 'ab') doc.triangle(x, oben, x + b, oben, x + b / 2, grundlinie, 'F')
  else if (s === 'miete') doc.triangle(x, oben, x, grundlinie, x + b, mitte, 'F')
  else doc.triangle(x + b, oben, x + b, grundlinie, x, mitte, 'F')
  return b
}
/** „E.▲ 39.KW-Fr-25“ ab x; liefert das Ende in x. */
function zeichneEreignis(doc: jsPDF, e: ZsEreignis, x: number, y: number, vor = ''): number {
  const start = `${vor}${e.kuerzel}.`
  doc.text(start, x, y)
  let cx = x + doc.getTextWidth(start) + 0.4
  cx += zeichneSymbol(doc, e.symbol, cx, y - 0.25, doc.getFontSize() * 0.19) + 0.8
  doc.text(e.kw, cx, y)
  return cx + doc.getTextWidth(e.kw)
}

/** Längster Langtext, der auf Fortsetzungsseiten wiederholt wird (Zeilen). Auf der ersten Seite steht er immer vollständig. */
export const FORTSETZUNG_MAX_ZEILEN = 25

export function erzeugeZusammenstellungPdf(e: AufmassErgebnis, kopf: ZusammenstellungKopf, optionen: ZusammenstellungOptionen = {}): jsPDF {
  const doc = optionen.anhaengenAn ?? new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' })
  // Hinter einer Rechnung: eigene Seiten im Querformat, Seitenzahlen „x von n“ zählen nur die Zusammenstellung
  const ersteSeite = optionen.anhaengenAn ? doc.getNumberOfPages() + 1 : 1
  if (optionen.anhaengenAn) doc.addPage('a4', 'landscape')
  optionen.vorbereiten?.(doc)
  const schriftName = optionen.schrift || 'helvetica'
  const breite = doc.internal.pageSize.getWidth(), hoehe = doc.internal.pageSize.getHeight()
  const unten = hoehe - 14
  const textBreite = X.menge - X.text
  let y = 0
  let offenePosition: { oz: string; kurztext: string; lang: string[] } | null = null
  let uebersicht = true

  const schrift = (stil: 'normal' | 'bold' | 'italic', groesse: number, farbe = SCHWARZ) => { doc.setFont(schriftName, stil); doc.setFontSize(groesse); doc.setTextColor(...farbe); doc.setFillColor(...farbe) }
  const linie = (yy: number, staerke = 0.2, farbe = SCHWARZ) => { doc.setDrawColor(...farbe); doc.setLineWidth(staerke); doc.line(RAND, yy, X.menge, yy) }

  const seitenKopf = () => {
    schrift('normal', 9); doc.text(kopf.absender, RAND, 17)
    doc.text(kopf.empfaenger, RAND, 26)
    schrift('bold', 9); doc.text('Bauvorhaben:', RAND, 34); doc.text(kopf.bauvorhaben, RAND + 25, 34, { maxWidth: 190 })
    schrift('normal', 9)
    let ky = 38.5
    if (kopf.baustellenAnschrift && doc.getCurrentPageInfo().pageNumber === ersteSeite) { doc.text('Baustelle:', RAND, ky); doc.text(kopf.baustellenAnschrift, RAND + 25, ky); ky += 4.5 }
    if (kopf.leistungsverzeichnis) { doc.text('Leistungsverz.:', RAND, ky); doc.text(kopf.leistungsverzeichnis, RAND + 25, ky) }
    const rx = 232
    schrift('bold', 13); doc.text('Zusammenstellung', rx, 17)
    schrift('normal', 9)
    const paare: [string, string][] = [['zu Rech.-Nr.:', kopf.rechnungNr || 'Probedruck'], ['Seite:', ''], ['Datum:', datumLang(kopf.datum)]]
    if (kopf.projektnummer) paare.push(['Projektnummer:', kopf.projektnummer])
    if (kopf.kundennummer) paare.push(['Kundennummer:', kopf.kundennummer])
    if (kopf.lfdNr && kopf.lfdNr > 0) paare.push(['Abrechnung Nr.:', String(kopf.lfdNr)])
    paare.forEach(([l, v], i) => { doc.text(l, rx, 22 + i * 4.3); doc.text(v, rx + 28, 22 + i * 4.3) })
    y = 54
    schrift('normal', 8)
    if (uebersicht) {
      doc.text('Nummer', RAND, y); doc.text('Aufmaßbezeichnung', X.text - 13, y); doc.text('Montagen', 120, y); doc.text('Demontagen', 200, y)
      linie(y + 1.6); y += 6.5
    } else {
      doc.text('Position', RAND, y); doc.text('Beginn', X.text, y); doc.text('| Ende', X.ende, y)
      doc.text('Anzahl', X.anzahl, y, { align: 'right' }); doc.text('Länge', X.laenge, y, { align: 'right' }); doc.text('Höhe', X.hoehe, y, { align: 'right' })
      doc.text('Menge Einh.', X.menge, y, { align: 'right' })
      schrift('italic', 8); doc.text('abgebaut', X.abgebaut, y, { align: 'right' }); doc.text('Maß', RAND + 14, y + 3.6)
      schrift('normal', 8); doc.text('Mietzeit', X.hoehe, y + 3.6, { align: 'right' }); doc.text('Basismenge', X.abgebaut, y + 3.6, { align: 'right' })
      linie(y + 5.2, 0.35); y += 9.5
      if (offenePosition) {
        // Fortsetzungsseite: Position wie auf der ersten Seite wiederholen, mit Langtext (höchstens FORTSETZUNG_MAX_ZEILEN Zeilen, damit das Maß noch Platz hat)
        schrift('bold', 8.5); doc.text(offenePosition.oz, RAND, y); doc.text(offenePosition.kurztext, X.text, y, { maxWidth: textBreite }); y += 4.6
        schrift('normal', 8)
        const lang = offenePosition.lang
        const sichtbar = lang.length > FORTSETZUNG_MAX_ZEILEN ? [...lang.slice(0, FORTSETZUNG_MAX_ZEILEN - 1), `${lang[FORTSETZUNG_MAX_ZEILEN - 1]} …`] : lang
        for (const t of sichtbar) { doc.text(t, X.text, y); y += 3.7 }
        y += sichtbar.length ? 2.3 : 1.4
      }
    }
  }
  const neueSeite = () => { doc.addPage('a4', 'landscape'); seitenKopf() }
  const platz = (mm: number) => { if (y + mm > unten) neueSeite() }

  seitenKopf()
  for (const z of zusammenstellungZeilen(e)) {
    if (uebersicht && z.art !== 'uebersicht' && z.art !== 'uebersichtKopf') { uebersicht = false; neueSeite() }
    switch (z.art) {
      case 'uebersichtKopf': {
        schrift('bold', 8.5); doc.text(z.text, X.text - 13, y)
        if (z.ereignis) { const x0 = X.text - 13 + doc.getTextWidth(z.text) + 3; doc.text('=', x0, y); zeichneEreignis(doc, z.ereignis, x0 + 3.5, y) }
        y += 6
        break
      }
      case 'uebersicht': {
        platz(4.4)
        if (z.nr) { y += 1.2; platz(4.4); schrift('bold', 8.5); doc.text(z.nr, RAND, y); doc.text(z.bezeichnung, X.text - 13, y, { maxWidth: 85 }) }
        schrift('normal', 8.5)
        const spalte = (s: typeof z.montage, x: number) => { if (!s) return; doc.text(`${s.titel}:`, x, y); const x1 = zeichneEreignis(doc, s.ereignis, x + 27, y); doc.text(`${s.datum}`, x1 + 3, y) }
        spalte(z.montage, 120); spalte(z.demontage, 200)
        y += 4.4
        break
      }
      case 'titel': {
        platz(16); y += 2
        schrift('bold', 9); doc.text(z.oz, RAND, y); doc.text(z.text, X.text, y, { maxWidth: textBreite })
        y += 6; offenePosition = null
        break
      }
      case 'position': {
        schrift('normal', 8)
        const lang = z.langtext ? (doc.splitTextToSize(z.langtext, textBreite - 25) as string[]) : []
        platz(6 + lang.length * 3.7 + 14) // Kopf nie ohne mindestens eine Zeile am Seitenende
        y += 1.5; linie(y - 4.2, 0.15, LINIE)
        schrift('bold', 8.5); doc.text(z.oz, RAND, y); doc.text(z.kurztext, X.text, y, { maxWidth: textBreite })
        y += 4.6
        schrift('normal', 8)
        for (const t of lang) { platz(3.7); doc.text(t, X.text, y); y += 3.7 }
        if (lang.length) y += 1.5
        offenePosition = { oz: z.oz, kurztext: z.kurztext, lang }
        break
      }
      case 'bereich': {
        platz(13)
        schrift('italic', 7, GRAU); doc.text(z.nr, RAND, y)
        schrift('italic', 8.5); doc.text(z.bezeichnung, X.text, y)
        y += 4.4
        break
      }
      case 'mass':
      case 'miete': {
        platz(8.6)
        doc.setDrawColor(...LINIE); doc.setLineWidth(0.1); doc.setLineDashPattern([0.4, 0.4], 0); doc.line(X.kennung - 12, y - 3.3, X.menge, y - 3.3); doc.setLineDashPattern([], 0)
        schrift('italic', 6.5, GRAU); doc.text(z.kennung, X.kennung, y, { align: 'right' })
        schrift('italic', 8.5); doc.text(z.bezeichnung, X.text, y, { maxWidth: textBreite })
        y += 4
        schrift('normal', 8)
        if (z.art === 'mass') {
          if (z.beginn === 'Teilabbau') doc.text('Teilabbau', X.text, y)
          else if (z.beginn) zeichneEreignis(doc, z.beginn, X.text, y)
          if (z.ende === 'steht') doc.text('| ***', X.ende, y)
          else if (z.ende) zeichneEreignis(doc, z.ende, X.ende, y, '| ')
          doc.text(z.anzahl, X.anzahl, y, { align: 'right' }); doc.text(z.laenge, X.laenge, y, { align: 'right' }); doc.text(z.hoehe, X.hoehe, y, { align: 'right' })
          doc.text(z.abgebaut, X.abgebaut, y, { align: 'right' }); doc.text(z.menge, X.menge, y, { align: 'right' })
        } else {
          zeichneEreignis(doc, z.beginn, X.text, y)
          zeichneEreignis(doc, z.ende, X.ende, y, '| ')
          if (z.vorlaeufig) doc.text('vorläufig', X.anzahl, y, { align: 'right' })
          doc.text(z.mietzeit, X.hoehe, y, { align: 'right' }); doc.text(z.basismenge, X.abgebaut, y, { align: 'right' }); doc.text(z.menge, X.menge, y, { align: 'right' })
        }
        y += 4.6
        break
      }
      case 'summe': {
        platz(7)
        linie(y - 3.2, 0.2)
        schrift('bold', 8.5); doc.text(`Summe ${z.oz}`, X.text, y + 0.6)
        doc.text(z.abgebaut, X.abgebaut, y + 0.6, { align: 'right' }); doc.text(z.menge, X.menge, y + 0.6, { align: 'right' })
        y += 7.5
        break
      }
    }
  }

  // Unterschriften
  platz(26); y += 16
  schrift('normal', 8)
  doc.setDrawColor(...SCHWARZ); doc.setLineWidth(0.2)
  const felder: [string, number, number][] = [['Auftraggeber oder Bevollmächtigter', RAND, 90], ['Datum', 125, 45], ['Auftragnehmer', 192, 90]]
  for (const [t, x, b] of felder) { doc.line(x, y, x + b, y); doc.text(t, x, y + 4) }

  // Seitenzahl „x von n“ in jeden Kopf
  const n = doc.getNumberOfPages() - ersteSeite + 1
  for (let i = 1; i <= n; i++) { doc.setPage(ersteSeite + i - 1); schrift('normal', 9); doc.text(`${i} von ${n}`, 232 + 28, 26.3) }
  void breite
  return doc
}

const datumLang = (iso: string) => (/^\d{4}-\d{2}-\d{2}$/.test(iso) ? iso.split('-').reverse().join('.') : iso)
