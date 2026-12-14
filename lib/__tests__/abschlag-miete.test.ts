import { describe, expect, it } from 'vitest'
import { berechneProzentAbschlag, istMietPosition } from '../abschlag-miete'

const leistung = [
  { bezeichnung: 'Fassadengerüst 1.000 m²', menge: 1000, einzelpreis: 10 },
  { bezeichnung: 'Mietverlängerung 4 Wo. à 250 €', menge: 1, einzelpreis: 1000 },
]
describe('Abschlag mit Miete zu 100 %', () => {
  it('erkennt Mietpositionen', () => {
    expect(istMietPosition(leistung[1])).toBe(true)
    expect(istMietPosition(leistung[0])).toBe(false)
  })
  it('65 % nur auf die Leistung, Miete voll als eigene Zeile', () => {
    const e = berechneProzentAbschlag(leistung, 65, true)
    expect(e.mieteGetrennt).toBe(true)
    expect(e.abschlagNetto).toBe(7500)          // 65 % von 10.000 + 1.000 Miete
    expect(e.positionen.map((p) => p.einzelpreis)).toEqual([6500, 1000])
    expect(e.positionen[0].bezeichnung).toContain('ohne Miete')
    expect(e.positionen[1].bezeichnung).toBe('Miete (100 %)')
  })
  it('ohne die Option gilt der Prozentsatz für die ganze Leistung', () => {
    const e = berechneProzentAbschlag(leistung, 65, false)
    expect(e.mieteGetrennt).toBe(false)
    expect(e.abschlagNetto).toBe(7150)          // 65 % von 11.000
    expect(e.positionen).toHaveLength(1)
    expect(e.positionen[0].bezeichnung).toContain('Gesamtleistung')
  })
  it('ohne Mietposition wie bisher; ohne Prozent keine Position', () => {
    const e = berechneProzentAbschlag([leistung[0]], 30, true)
    expect(e.mieteGetrennt).toBe(false)
    expect(e.abschlagNetto).toBe(3000)
    expect(berechneProzentAbschlag(leistung, 0, true).positionen).toEqual([])
    expect(berechneProzentAbschlag(leistung, NaN, true).abschlagNetto).toBe(0)
  })
  it('Prozent mit Nachkommastellen und manuell frei wählbar', () => {
    expect(berechneProzentAbschlag(leistung, 62.5, true).abschlagNetto).toBe(7250)
    expect(berechneProzentAbschlag(leistung, 100, true).abschlagNetto).toBe(11000)
  })
})

describe('Abschlag als „Aufmaß“ in m²', () => {
  const m2Leistung = [
    { bezeichnung: 'Gerüst Nord', menge: 100, einzelpreis: 12.5, einheit: 'm²' },
    { bezeichnung: 'Gerüst Süd', menge: 50, einzelpreis: 12.5, einheit: 'm²' },
    { bezeichnung: 'Kran', menge: 1, einzelpreis: 400, einheit: 'Pauschale' },
    { bezeichnung: 'Mietverlängerung 2 Wo.', menge: 1, einzelpreis: 300, einheit: 'Pauschale' },
  ]
  it('alle m² × 65 % vom Preis, Miete zu 100 %, Rest als Pauschale', () => {
    const e = berechneProzentAbschlag(m2Leistung, 65, true)
    expect(e.positionen[0]).toMatchObject({ bezeichnung: 'Aufmaß Gerüstbau (Abschlag 65 %)', menge: 150, einheit: 'm²', einzelpreis: 8.13 })
    expect(e.positionen.map((p) => p.bezeichnung)).toContain('Miete (100 %)')
    expect(e.abschlagNetto).toBeCloseTo(150 * 8.13 + 260 + 300, 2) // 65 % von Kran = 260
  })
  it('Pauschalzeile mit bekannter Gesamtfläche wird ebenfalls zum Aufmaß in m²', () => {
    const e = berechneProzentAbschlag([{ bezeichnung: 'Gerüstbau gemäß Angebot', menge: 1, einzelpreis: 1875, einheit: 'Pauschale' }], 65, true, 150)
    expect(e.positionen).toHaveLength(1)
    expect(e.positionen[0]).toMatchObject({ menge: 150, einheit: 'm²', einzelpreis: 8.13 })
  })
  it('ohne m² und ohne Fläche bleibt die Pauschale wie bisher', () => {
    const e = berechneProzentAbschlag([{ bezeichnung: 'Gerüstbau gemäß Angebot', menge: 1, einzelpreis: 1000, einheit: 'Pauschale' }], 65, true)
    expect(e.positionen[0].einheit).toBe('Pauschale')
  })
})
