import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { leseDxfUmriss, blattTitelArt, teileBlatt, ansichtMass, hoeheAusAnsichten } from '../dxf-umriss'
import type { Punkt2 } from '../grundriss-erkennung'

const BLATT = readFileSync(join(process.cwd(), 'lib/cad/__tests__/daten/blatt-grundriss-ansichten-12x8x6.dxf'), 'utf8')
const rechteck = (x: number, y: number, b: number, h: number): Punkt2[] => [[x, y], [x, y + h], [x + b, y + h], [x + b, y]]

describe('Titel einer Darstellung', () => {
  it('erkennt Grundriss, Ansicht und Schnitt, mit und ohne Nummer', () => {
    expect(['1. GRUNDRISS', 'Grundriss EG', 'Draufsicht'].map(blattTitelArt)).toEqual(['grundriss', 'grundriss', 'grundriss'])
    expect(['2. VORDERANSICHT', 'Ansicht Nord', 'Schnitt A-A', '3) Seitenansicht'].map(blattTitelArt)).toEqual(['ansicht', 'ansicht', 'ansicht', 'ansicht'])
  })
  it('Verweise, Hinweissätze und Maßtexte sind keine Titel', () => {
    for (const t of ['Tuerposition siehe Vorderansicht', 'Hinweis: Oeffnungen im Grundriss nur schematisch markiert.', 'Fenster im Grundriss', '12.000', 'GRUNDDATEN', '']) expect(blattTitelArt(t), t).toBeNull()
  })
})

describe('Blatt mit Grundriss und Ansichten', () => {
  const titel = [{ text: 'Grundriss', x: 0, y: 8.8 }, { text: 'Vorderansicht', x: 16, y: 8.8 }, { text: 'Seitenansicht', x: 16, y: -2.2 }]
  const figuren = [rechteck(0, 0, 12, 8), rechteck(16, 0, 12, 6), rechteck(16, -11, 8, 6), rechteck(18, 1.2, 1.2, 1.4)]
  it('jede Figur gehört zum nächstgelegenen Titel; Fenster in der Ansicht zählen zur Ansicht', () => {
    const b = teileBlatt(figuren, titel)!
    expect(b.grundriss).toEqual([figuren[0]])
    expect(b.ansichten).toHaveLength(3)
  })
  it('ohne beide Arten von Titeln bleibt alles wie bisher (null)', () => {
    expect(teileBlatt(figuren, [])).toBeNull()
    expect(teileBlatt(figuren, [titel[0]])).toBeNull()
    expect(teileBlatt(figuren, titel.slice(1))).toBeNull()
  })
  it('Wandhöhe einer Ansicht: Rechteck = volle Höhe, Giebel = Traufe', () => {
    expect(ansichtMass(rechteck(0, 0, 12, 6), 1)).toEqual({ breiteM: 12, wandhoeheM: 6, gesamtM: 6 })
    const giebel: Punkt2[] = [[0, 0], [0, 5.5], [4, 8.2], [8, 5.5], [8, 0]]
    expect(ansichtMass(giebel, 1)).toEqual({ breiteM: 8, wandhoeheM: 5.5, gesamtM: 8.2 })
  })
  it('nur Ansichten, deren Breite zum Grundriss passt; mehrere Ansichten: kleinste Wandhöhe, First wird genannt', () => {
    expect(hoeheAusAnsichten([rechteck(0, 0, 12, 6), rechteck(0, 0, 8, 6)], 1, 12, 8)).toEqual({ hoeheM: 6, firstM: null, anzahl: 2, uneinig: false })
    expect(hoeheAusAnsichten([rechteck(0, 0, 5, 6)], 1, 12, 8)).toBeNull()
    const giebel: Punkt2[] = [[0, 0], [0, 5.5], [4, 8.2], [8, 5.5], [8, 0]]
    expect(hoeheAusAnsichten([rechteck(0, 0, 12, 8.2), giebel], 1, 12, 8)).toEqual({ hoeheM: 5.5, firstM: 8.2, anzahl: 2, uneinig: true })
  })
  it('Zeichnungseinheit Millimeter wird umgerechnet', () => {
    expect(hoeheAusAnsichten([rechteck(16000, 0, 12000, 6000)], 0.001, 12, 8)?.hoeheM).toBe(6)
  })
})

describe('Testblatt 12 × 8 × 6 m (Grundriss, Vorderansicht, Seitenansicht, Maßketten)', () => {
  const e = leseDxfUmriss(BLATT)
  it('der Umriss ist das Rechteck des Grundrisses, nicht eine Figur aus Maßlinien oder Ansichten', () => {
    if (!e.ok) throw new Error(e.hinweise.join(' '))
    expect([e.form, e.laengeM, e.breiteM, e.flaecheM2, e.figuren]).toEqual(['rechteck', 12, 8, 96, 1])
    expect(e.ebenen).toEqual({ verwendet: ['GEOMETRIE'], ignoriert: ['OEFFNUNGEN', 'MASSE', 'DACH'], modus: 'wand-ebenen' })
    expect(e.teile).toHaveLength(1)
  })
  it('die Wandhöhe ist als Vorschlag gekennzeichnet; Text („Wandhoehe 6.000 mm“) und Ansichten stimmen überein', () => {
    if (!e.ok) throw new Error('nicht gelesen')
    expect(e.teile![0].hoeheM).toBe(6)
    expect(e.teile![0].hinweis).toBe('Höhe aus der Beschriftung im Plan (Traufhöhe) – bitte prüfen')
    expect(e.ansicht).toEqual({ wandhoeheM: 6, firstM: null })
    expect(e.hinweise.join(' ')).toContain('für den Umriss wurde nur der Grundriss verwendet')
    expect(e.hinweise.join(' ')).not.toContain('Ebenennamen sind nicht eindeutig')
  })
})

describe('Musterhaus 12,50 × 9,00 m mit Satteldach (Vorführdatei)', () => {
  const e = leseDxfUmriss(readFileSync(join(process.cwd(), 'lib/cad/__tests__/daten/musterhaus-12-50x9-00.dxf'), 'utf8'))
  it('wird ohne Rückfragen gelesen: Rechteck, Traufhöhe aus der Beschriftung, Satteldach, First im Text', () => {
    if (!e.ok) throw new Error(e.hinweise.join(' '))
    expect([e.form, e.laengeM, e.breiteM, e.figuren]).toEqual(['rechteck', 12.5, 9, 1])
    expect(e.teile![0].hoeheM).toBe(6)
    expect(e.textAngaben).toMatchObject({ traufhoeheM: 6, hoeheM: 9.4, dachform: 'Satteldach' })
    expect(e.hinweise).toEqual(['Auf dem Blatt stehen Grundriss und weitere Darstellungen (Ansicht/Schnitt); für den Umriss wurde nur der Grundriss verwendet.'])
  })
})

describe('Ansichten liefern auch den First', () => {
  it('Musterhaus: Wandhöhe 6,00 und First 9,40 aus Trauf- und Giebelansicht', () => {
    const e = leseDxfUmriss(readFileSync(join(process.cwd(), 'lib/cad/__tests__/daten/musterhaus-12-50x9-00.dxf'), 'utf8'))
    expect(e.ok && e.ansicht).toEqual({ wandhoeheM: 6, firstM: 9.4 })
  })
  it('Testblatt mit Flachdach: kein First', () => {
    const e = leseDxfUmriss(BLATT)
    expect(e.ok && e.ansicht).toEqual({ wandhoeheM: 6, firstM: null })
  })
})

import { wandhoeheAusMillimetern, zaehlwerteAusText } from '../dxf-umriss'
describe('Angaben aus dem Plantext', () => {
  it('Wandhöhe in Millimetern: der Punkt ist das Tausenderzeichen', () => {
    expect(wandhoeheAusMillimetern('Aussenmasse 12.000 x 8.000 mm | Wandhoehe 6.000 mm | Flachdach')).toBe(6)
    expect(wandhoeheAusMillimetern('Traufhöhe: 5850 mm')).toBe(5.85)
    expect(wandhoeheAusMillimetern('Wandhöhe 6,00 m')).toBeNull()
    expect(wandhoeheAusMillimetern('Wandhoehe 600 mm')).toBeNull()
    expect(wandhoeheAusMillimetern('Fensterhoehe 1.400 mm')).toBeNull()
  })
  it('Gesamtzahlen nur, wenn sie ausdrücklich dastehen', () => {
    expect(zaehlwerteAusText('Geschosse: 2\nFenster: 16, Tueren: 1')).toEqual({ geschosse: 2, fenster: 16, tueren: 1 })
    expect(zaehlwerteAusText('Gebaeude: Einfamilienhaus, 2 Vollgeschosse')).toEqual({ geschosse: 2 })
  })
  it('Angaben je Seite werden nicht als Gesamtzahl gelesen', () => {
    expect(zaehlwerteAusText('Vorderseite: 3 Fenster 1.200 x 1.400 mm, 1 Tuer 1.000 x 2.100 mm\nSeite: 2 Fenster 1.200 x 1.400 mm')).toEqual({})
    expect(zaehlwerteAusText('3 Fenster 1.200 x 1.400 mm; 1 Tuer 1.000 x 2.100 mm')).toEqual({})
  })
  it('Musterhaus: 2 Geschosse, 16 Fenster, 1 Tür; Testblatt: Wandhöhe aus dem Text, keine Gesamtzahlen', () => {
    const m = leseDxfUmriss(readFileSync(join(process.cwd(), 'lib/cad/__tests__/daten/musterhaus-12-50x9-00.dxf'), 'utf8'))
    expect(m.ok && m.textAngaben).toMatchObject({ geschosse: 2, fenster: 16, tueren: 1 })
    const b = leseDxfUmriss(BLATT)
    if (!b.ok) throw new Error('nicht gelesen')
    expect(b.textAngaben.traufhoeheM).toBe(6)
    expect(b.textAngaben.geschosse).toBeUndefined()
    expect(b.teile![0]).toMatchObject({ hoeheM: 6, hinweis: 'Höhe aus der Beschriftung im Plan (Traufhöhe) – bitte prüfen' })
  })
})
