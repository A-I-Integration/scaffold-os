import { describe, it, expect } from 'vitest'
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { AUFMASS } from './aufmass-beispiel'
import { berechneAufmass } from '../aufmass-kern'
import { erzeugeZusammenstellungPdf, faktorText, zusammenstellungZeilen, type ZsZeile } from '../aufmass-zusammenstellung-pdf'

const ergebnis = berechneAufmass(AUFMASS, { abrechnungsende: '2027-01-31' })
const zeilen = zusammenstellungZeilen(ergebnis)
const von = <A extends ZsZeile['art']>(art: A) => zeilen.filter((z): z is Extract<ZsZeile, { art: A }> => z.art === art)
const mass = (k: string) => von('mass').find((z) => z.kennung === k)!
const miete = (k: string) => von('miete').find((z) => z.kennung === k)!
const KOPF = { absender: 'Muster Gerüstbau GmbH · Musterstraße 1 · 12345 Musterstadt', empfaenger: 'Beispiel Bau GmbH · Beispielweg 10 · 54321 Beispielort', bauvorhaben: 'Sanierung Schulgebäude', datum: '2026-09-17' }

describe('Zusammenstellung: Übersicht der Montagen und Demontagen', () => {
  it('beginnt mit dem Abrechnungsende und listet je Bereich Aufbauten neben Abbauten', () => {
    expect(zeilen[0]).toMatchObject({ art: 'uebersichtKopf', text: 'Aufstellung bis Abrechnungsende: 31.01.27', ereignis: { kuerzel: 'A', symbol: 'ende', kw: '04.KW-So-27' } })
    const u = von('uebersicht')
    expect(u[0]).toMatchObject({ nr: '1', bezeichnung: 'Bereich West', montage: { titel: 'Erstaufbau', datum: '26.09.25', ereignis: { kuerzel: 'E', symbol: 'auf', kw: '39.KW-Fr-25' } }, demontage: { titel: '1. Teilabbau', datum: '04.12.25' } })
    expect(u[1]).toMatchObject({ nr: '', bezeichnung: '', montage: { titel: '2. Teilaufbau' }, demontage: { titel: '2. Teilabbau' } })
    const tunnel = u.filter((x) => x.montage?.datum === '09.10.25' || x.demontage?.titel === 'Schlussabbau')
    expect(tunnel[1]).toMatchObject({ montage: null, demontage: { titel: 'Schlussabbau', ereignis: { kuerzel: 'S', symbol: 'ab' } } })
  })
})

describe('Zusammenstellung: Positionen', () => {
  it('Reihenfolge je Position: Kopf mit Langtext, Bereich, Zeilen, Summe', () => {
    const i = zeilen.findIndex((z) => z.art === 'position' && z.oz === '1.1.1')
    expect(zeilen[i]).toMatchObject({ kurztext: 'Fassadengerüst' })
    expect((zeilen[i] as Extract<ZsZeile, { art: 'position' }>).langtext).toMatch(/Grundvorhaltezeit 8 Wochen/)
    expect(zeilen[i + 1]).toMatchObject({ art: 'bereich', nr: '1', bezeichnung: 'Bereich West' })
    expect(zeilen[i + 2]).toMatchObject({ art: 'mass', kennung: 'G0010' })
    expect(zeilen[i + 3]).toMatchObject({ art: 'mass', kennung: 'G0830', beginn: 'Teilabbau' })
    const s = zeilen.find((z) => z.art === 'summe' && z.oz === '1.1.1')
    expect(s).toMatchObject({ abgebaut: '722,040 m²', menge: '1.912,700 m²' })
  })
  it('Maßzeile: Ereignisse, Maße wie erfasst, abgebaut und Menge mit Einheit', () => {
    expect(mass('G0010')).toMatchObject({ beginn: { kuerzel: 'E', symbol: 'auf', kw: '39.KW-Fr-25' }, ende: { kuerzel: '3', symbol: 'ab', kw: '18.KW-Di-26' }, anzahl: '', laenge: '9,50', hoehe: '16,20', abgebaut: '121,500 m²', menge: '153,900 m²' })
    expect(mass('G0020')).toMatchObject({ ende: 'steht', laenge: '62', hoehe: '16,2', abgebaut: '', menge: '1.004,400 m²' })
    expect(mass('G0830')).toMatchObject({ beginn: 'Teilabbau', ende: { kuerzel: '2' }, abgebaut: '32,400 m²', menge: '' })
    expect(mass('G0050')).toMatchObject({ anzahl: '-1', menge: '-7,500 m²' })
    expect(mass('G0430')).toMatchObject({ hoehe: '2,65+2,5+2,65', menge: '253,500 m²', ende: { kuerzel: 'S' } })
  })
  it('Mietzeile: Beginn nach der Grundvorhaltezeit, Ende, Mietzeit, Basismenge, Menge in m²Wo', () => {
    expect(miete('G0010M')).toMatchObject({ beginn: { kuerzel: 'E', symbol: 'miete', kw: '47.KW-Sa-25' }, ende: { kuerzel: '3', symbol: 'ab', kw: '18.KW-Di-26' }, vorlaeufig: false, mietzeit: '23,000 Wo', basismenge: '121,500', menge: '2.794,500 m²Wo' })
    expect(miete('G2400M')).toMatchObject({ mietzeit: '2,000 Wo', menge: '30,000 mWo' })
  })
  it('vorläufig: als Ende steht der letzte Tag der letzten vollen Mietwoche', () => {
    // 21.11.25 + 62 Wochen − 1 Tag = 28.01.27
    expect(miete('G0020M')).toMatchObject({ vorlaeufig: true, ende: { kuerzel: 'A', symbol: 'ende', kw: '04.KW-Fr-27' }, mietzeit: '62,000 Wo', menge: '59.761,800 m²Wo' })
  })
  it('Titel werden gedruckt, Positionen ohne Zeile zum Stichtag nicht, eine einzelne Zeile bekommt keine Summe', () => {
    expect(von('titel')).toEqual([{ art: 'titel', oz: '1', text: 'Allgemeines' }])
    const frueh = zusammenstellungZeilen(berechneAufmass(AUFMASS, { abrechnungsende: '2025-10-01' }))
    expect(frueh.filter((z) => z.art === 'position').map((z) => (z as { oz: string }).oz)).toEqual(['1.1.1']) // noch keine Miete, kein Tunnel
    expect(zeilen.some((z) => z.art === 'summe' && z.oz === '2.1.1')).toBe(false)
    expect(zeilen.some((z) => z.art === 'summe' && z.oz === '1.5.20')).toBe(false)
  })
  it('Faktoren werden gezeigt, wie sie erfasst sind', () => {
    expect(faktorText('9.5')).toBe('9,5')
    expect(faktorText('2*9,0')).toBe('2*9,0')
    expect(faktorText(16.2)).toBe('16,2')
    expect(faktorText(-1)).toBe('-1')
    expect(faktorText('')).toBe('')
    expect(faktorText(null)).toBe('')
  })
})

describe('Zusammenstellung: PDF', () => {
  it('entsteht im Querformat mit Übersicht auf Seite 1 und den Positionen ab Seite 2', () => {
    const doc = erzeugeZusammenstellungPdf(ergebnis, KOPF)
    expect(doc.getNumberOfPages()).toBeGreaterThanOrEqual(3)
    expect(doc.internal.pageSize.getWidth()).toBeGreaterThan(doc.internal.pageSize.getHeight())
    expect(doc.output('arraybuffer').byteLength).toBeGreaterThan(5000)
  })
  it('leeres Aufmaß ergibt ein gültiges Blatt', () => {
    const doc = erzeugeZusammenstellungPdf(berechneAufmass({ bereiche: [], ereignisse: [], positionen: [], zeilen: [] }), KOPF)
    expect(doc.getNumberOfPages()).toBeGreaterThanOrEqual(1)
  })
  it('lange Aufmaße brechen um, ohne Zeilen zu verlieren', () => {
    const viele = { ...AUFMASS, zeilen: [...AUFMASS.zeilen, ...Array.from({ length: 120 }, (_, i) => ({ id: `V${i}`, kennung: `V${String(i).padStart(4, '0')}`, positionId: 'p111', bereichId: 'b1', bezeichnung: `Achse ${i}`, laenge: 10, hoehe: 2, aufbauEreignisId: 'a1-E' }))] }
    const e = berechneAufmass(viele, { abrechnungsende: '2027-01-31' })
    expect(zusammenstellungZeilen(e).filter((z) => z.art === 'mass').length).toBe(zeilen.filter((z) => z.art === 'mass').length + 120)
    expect(erzeugeZusammenstellungPdf(e, KOPF).getNumberOfPages()).toBeGreaterThan(8)
  })
  it('Fortsetzungsseiten wiederholen Position mit Langtext (nicht nur „Fortsetzung“)', () => {
    const viele = { ...AUFMASS, zeilen: [...AUFMASS.zeilen, ...Array.from({ length: 120 }, (_, i) => ({ id: `V${i}`, kennung: `V${String(i).padStart(4, '0')}`, positionId: 'p111', bereichId: 'b1', bezeichnung: `Achse ${i}`, laenge: 10, hoehe: 2, aufbauEreignisId: 'a1-E' }))] }
    const doc = erzeugeZusammenstellungPdf(berechneAufmass(viele, { abrechnungsende: '2027-01-31' }), KOPF)
    const f = join(mkdtempSync(join(tmpdir(), 'zs-')), 'z.pdf')
    writeFileSync(f, Buffer.from(doc.output('arraybuffer')))
    if (spawnSync('pdftotext', ['-v']).error) return
    const text = execFileSync('pdftotext', ['-layout', f, '-']).toString()
    const seiten = text.split('\f')
    const mitLangtext = seiten.filter((t) => /Grundvorhaltezeit 8 Wochen/.test(t)).length
    expect(mitLangtext).toBeGreaterThan(1)
    expect(text).not.toContain('(Fortsetzung)')
  })
})

describe('Zusammenstellung hinter eine bestehende Rechnung (Hochformat) hängen', () => {
  it('neue Querformat-Seiten, Rechnungsseite bleibt, Seitenzahlen zählen nur die Anlage', async () => {
    const { jsPDF } = await import('jspdf')
    const rechnung = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' })
    rechnung.text('Rechnung', 20, 20)
    const vorher = rechnung.getNumberOfPages()
    const doc = erzeugeZusammenstellungPdf(ergebnis, KOPF, { anhaengenAn: rechnung })
    expect(doc).toBe(rechnung)
    expect(doc.getNumberOfPages()).toBeGreaterThan(vorher + 1)
    doc.setPage(1); expect(doc.internal.pageSize.getWidth()).toBeLessThan(doc.internal.pageSize.getHeight())
    doc.setPage(vorher + 1); expect(doc.internal.pageSize.getWidth()).toBeGreaterThan(doc.internal.pageSize.getHeight())
    const einzeln = erzeugeZusammenstellungPdf(ergebnis, KOPF)
    expect(doc.getNumberOfPages() - vorher).toBe(einzeln.getNumberOfPages())
  })
})
