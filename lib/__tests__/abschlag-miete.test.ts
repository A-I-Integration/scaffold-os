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
