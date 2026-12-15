import { describe, it, expect } from 'vitest'
import { jsPDF } from 'jspdf'
import { parseRich, ohneFormat, umschliesse, fuegeEin, umbrechen, zeichneZeile } from '@/lib/rich-text'
import { erzeugeFreiesAngebotPdf } from '@/lib/freies-angebot-pdf'

describe('Markierungen lesen', () => {
  it('Text ohne Markierung bleibt ein Abschnitt', () => {
    expect(parseRich('Hallo Welt')).toEqual([{ text: 'Hallo Welt' }])
  })
  it('fett, kursiv, unterstrichen, Farbe und Verschachtelung', () => {
    const s = parseRich('a [b]fett [i]und kursiv[/i][/b] [u]unter[/u] [rot]rot[/rot] z')
    expect(s.find((x) => x.text === 'fett ')).toMatchObject({ b: true })
    expect(s.find((x) => x.text === 'und kursiv')).toMatchObject({ b: true, i: true })
    expect(s.find((x) => x.text === 'unter')).toMatchObject({ u: true })
    expect(s.find((x) => x.text === 'rot')).toMatchObject({ farbe: 'rot' })
    expect(s[s.length - 1]).toEqual({ text: ' z' })
  })
  it('nicht geschlossene und überzählige Markierungen schaden nicht', () => {
    expect(parseRich('[b]offen')).toEqual([{ text: 'offen', b: true }])
    expect(parseRich('zu[/b] viel')).toEqual([{ text: 'zu' }, { text: ' viel' }])
  })
  it('ohneFormat entfernt nur bekannte Markierungen', () => {
    expect(ohneFormat('[b]F[/b] und [rot]R[/rot] [x]bleibt[/x]')).toBe('F und R [x]bleibt[/x]')
  })
})

describe('Knöpfe in der Maske', () => {
  it('umschließt die Auswahl', () => {
    const r = umschliesse('Ein Test hier', 4, 8, 'b')
    expect(r.text).toBe('Ein [b]Test[/b] hier')
    expect(r.text.slice(r.start, r.ende)).toBe('Test')
  })
  it('ohne Auswahl: leeres Paar, Cursor dazwischen', () => {
    const r = umschliesse('abc', 3, 3, 'rot')
    expect(r.text).toBe('abc[rot][/rot]')
    expect(r.start).toBe(r.ende)
    expect(r.text.slice(0, r.start)).toBe('abc[rot]')
  })
  it('Baustein einfügen: Absatzabstand je nach Umgebung', () => {
    expect(fuegeEin('', 0, 'Baustein').text).toBe('Baustein')
    expect(fuegeEin('Anfang', 6, 'Baustein').text).toBe('Anfang\n\nBaustein')
    expect(fuegeEin('Anfang\nEnde', 6, 'Baustein').text).toBe('Anfang\n\nBaustein\n\nEnde')
    const r = fuegeEin('Anfang', 6, 'B')
    expect(r.cursor).toBe(r.text.length)
  })
})

describe('PDF', () => {
  it('bricht um, hält die Breite ein und trägt die Formate', () => {
    const doc = new jsPDF(); doc.setFontSize(9.5)
    const zeilen = umbrechen(doc, 'Die m²-Angaben sind [b]ca.-Angaben[/b]. Ein genaues Aufmaß erfolgt vor Ort, welches zur Abrechnung dient [i](lt. neuer ATV 18451)[/i] und das ist ein ziemlich langer Satz zum Umbrechen.', 60)
    expect(zeilen.length).toBeGreaterThan(2)
    for (const z of zeilen) {
      let w = 0
      for (const s of z) { doc.setFont('helvetica', s.b ? 'bold' : s.i ? 'italic' : 'normal'); w += doc.getTextWidth(s.text) }
      expect(w).toBeLessThanOrEqual(60.5)
    }
    expect(zeilen.flat().some((s) => s.b)).toBe(true)
    expect(zeilen.flat().some((s) => s.i)).toBe(true)
  })
  it('Zeilenumbruch und Leerzeile bleiben erhalten; langes Wort wird getrennt', () => {
    const doc = new jsPDF(); doc.setFontSize(9.5)
    const z = umbrechen(doc, 'eins\n\nzwei', 100)
    expect(z.map((l) => l.map((s) => s.text).join(''))).toEqual(['eins', '', 'zwei'])
    const lang = umbrechen(doc, 'X'.repeat(200), 50)
    expect(lang.length).toBeGreaterThan(1)
  })
  it('zeichnen stellt Schrift und Farbe wieder her', () => {
    const doc = new jsPDF()
    const z = umbrechen(doc, '[rot][u]rot unter[/u][/rot] normal', 100)
    zeichneZeile(doc, z[0], 14, 20)
    expect(doc.getFont().fontStyle).toBe('normal')
  })
  const angebot = (einleitung: string, schluss: string) => ({
    nummer: 'AN26/0001', datum: '2026-12-15', gueltigBis: null, objekt: 'Test', kundeName: 'Test GmbH', kundeAnschrift: ['Weg 1'], kundennummer: null,
    sachbearbeiter: null, einleitung, zahlungsbedingung: null, schlusstext: schluss, ustSatz: 19, positionen: [], firma: {},
  }) as never
  it('Freies Angebot: Text mit Markierungen erzeugt ein PDF ohne sichtbare Markierungen', () => {
    const doc = erzeugeFreiesAngebotPdf(angebot('Hallo [b]fett[/b]', 'Schluss [rot]rot[/rot]\n\n[u]unter[/u]'))
    const inhalt = Array.from({ length: doc.getNumberOfPages() }, (_, i) => String(doc.internal.pages[i + 1])).join(' ')
    expect(inhalt).not.toContain('[b]')
    expect(inhalt).not.toContain('[rot]')
    expect(inhalt).toContain('fett')
  })
})
