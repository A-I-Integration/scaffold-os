import { describe, it, expect } from 'vitest'
import { baueScaffoldInput, mapGewerkeZuTrade, mapGefahren } from '../aufmass-scaffold-input'

describe('Eingabe der Materialberechnung aus den Schritt-Daten', () => {
  const s1 = { name: 'Ahaus Bau', adresse: 'Markt 5', gewerke: ['Maler'], dauer: '4' }
  it('einfache Fassade: Maße, Gewerk und Standardwerte', () => {
    const p = baueScaffoldInput(s1, { laenge: '18.4', hoehe: '6.5', dachform: 'Satteldach', fassade: 'WDVS' }, {}, {})
    expect(p).toMatchObject({ customer: 'Ahaus Bau', address: 'Markt 5', trade: 'allgemein', lengthM: 18.4, heightM: 6.5, roofForm: 'satteldach', facadeType: 'wdvs', fieldLengthM: 2.07, windZone: 1, sections: undefined })
  })
  it('weitere Abschnitte werden zu Sektionen; Abschnitte ohne Maße fallen weg', () => {
    const p = baueScaffoldInput(s1, { laenge: '10', hoehe: '6', abschnitte: [{ bezeichnung: 'Hof', laenge: '8', hoehe: '5' }, { bezeichnung: 'leer', laenge: '', hoehe: '5' }] }, {}, {})
    expect(p.sections).toEqual([{ bezeichnung: 'Abschnitt 1', lengthM: 10, heightM: 6 }, { bezeichnung: 'Hof', lengthM: 8, heightM: 5, scaffoldType: undefined }])
  })
  it('ohne Maße: Länge und Höhe 0 (die Oberfläche lehnt die Berechnung dann ab)', () => {
    const p = baueScaffoldInput({}, {}, {}, {})
    expect(p.lengthM).toBe(0)
    expect(p.heightM).toBe(0)
  })
  it('Gewerk und Gefahren', () => {
    expect(mapGewerkeZuTrade(['Maler', 'Dach'])).toBe('dach')
    expect(mapGewerkeZuTrade(['Putz', 'Dach'])).toBe('fassade')
    expect(mapGefahren({ bahnstrecke: true, glasfassade: true })).toEqual(['bahnstrecke', 'glasfassade'])
  })
})
