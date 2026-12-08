import { describe, it, expect } from 'vitest'
import { blattAus } from '../aufmass-blatt'
import { abschnitteAusSchritt2, berechneAufmass } from '../aufmassblatt-pdf'

const s2 = { laenge: '14,5', hoehe: '10,2', bauabschnittHaupt: 'BA 1', abschnitte: [{ bezeichnung: 'Rückseite', laenge: '', hoehe: '6' }, { bezeichnung: 'Giebel', laenge: '2', hoehe: '4', bauabschnitt: 'ba 1' }, { bezeichnung: 'Hof', laenge: '8', hoehe: '5' }] }

describe('Aufmaßblatt im Cockpit', () => {
  it('Formel Länge × Höhe = Fläche, Gesamtfläche wie im Aufmaßblatt-PDF', () => {
    const b = blattAus(s2, ['Hauptfassade'])
    expect(b.zeilen[0].formel).toBe('14,50 m × 10,20 m = 147,90 m²')
    expect(b.zeilen[0].bezeichnung).toBe('Hauptfassade')
    expect(b.gesamtM2).toBe(berechneAufmass(abschnitteAusSchritt2(s2)).gesamtM2)
    expect(b.gesamtM2).toBe(197.9)
  })
  it('Fassaden ohne Maße fehlen; die Zuordnung zur Fassade stimmt trotzdem', () => {
    const b = blattAus(s2)
    expect(b.zeilen.map((z) => z.fassade)).toEqual([0, 2, 3])
    expect(b.zeilen.map((z) => z.bezeichnung)).toEqual(['Abschnitt 1', 'Giebel', 'Hof'])
  })
  it('Mindestlänge wird angesetzt und genannt', () => {
    const z = blattAus(s2).zeilen[1]
    expect(z.formel).toBe('2,50 m × 4,00 m = 10,00 m²')
    expect(z.hinweis).toContain('Gemessen 2,00 m')
  })
  it('Summen je Bauabschnitt (Groß/Klein egal), ohne Bauabschnitt keine Zeile', () => {
    expect(blattAus(s2).jeBauabschnitt).toEqual([{ name: 'BA 1', flaecheM2: 157.9 }])
    expect(blattAus({ laenge: '10', hoehe: '2' }).jeBauabschnitt).toEqual([])
  })
  it('leere oder beschädigte Daten: leeres Blatt', () => {
    expect(blattAus(null)).toEqual({ zeilen: [], gesamtM2: 0, jeBauabschnitt: [] })
  })
})
