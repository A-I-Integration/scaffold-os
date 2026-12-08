import { describe, it, expect } from 'vitest'
import { baueScaffoldInput, mapGewerkeZuTrade, mapGefahren, eingabeFingerabdruck, kalkulationVeraltet } from '../aufmass-scaffold-input'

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

describe('Ist die Kalkulation veraltet?', () => {
  const s1 = { name: 'Ahaus Bau', adresse: 'Markt 5', gewerke: ['Maler'], dauer: '4' }
  const s2 = { laenge: '18.4', hoehe: '6.5' }
  const stand = eingabeFingerabdruck(baueScaffoldInput(s1, s2, {}, {}))
  it('passt: gleiche Angaben; Kunde, Adresse und Hinweise spielen keine Rolle', () => {
    expect(kalkulationVeraltet({ step1: s1, step2: s2, kiResult: { eingabeStand: stand } })).toBe(false)
    expect(kalkulationVeraltet({ step1: { ...s1, name: 'Anderer Name', adresse: 'woanders' }, step2: s2, step4: { zusaetzliche_hinweise: 'Achtung' }, kiResult: { eingabeStand: stand } })).toBe(false)
  })
  it('veraltet: Maß, weiterer Abschnitt, Gerüst oder Sicherheit geändert', () => {
    expect(kalkulationVeraltet({ step1: s1, step2: { ...s2, laenge: '19' }, kiResult: { eingabeStand: stand } })).toBe(true)
    expect(kalkulationVeraltet({ step1: s1, step2: { ...s2, abschnitte: [{ laenge: '5', hoehe: '4' }] }, kiResult: { eingabeStand: stand } })).toBe(true)
    expect(kalkulationVeraltet({ step1: s1, step2: s2, step3: { geruesttyp: 'fahr' }, kiResult: { eingabeStand: stand } })).toBe(true)
    expect(kalkulationVeraltet({ step1: s1, step2: s2, step4: { windzone: '3' }, kiResult: { eingabeStand: stand } })).toBe(true)
  })
  it('Angaben, die nicht in die Berechnung gehen, lösen nichts aus (Bauabschnitt, Ampel, Pins, Notiz)', () => {
    expect(kalkulationVeraltet({ step1: s1, step2: { ...s2, bauabschnittHaupt: 'BA 1', standHaupt: 'gruen', pinsHaupt: [{ id: 'p', x: 1, y: 1 }], notizHaupt: 'x' }, kiResult: { eingabeStand: stand } })).toBe(false)
  })
  it('nicht feststellbar: keine Berechnung oder ältere ohne Stand', () => {
    expect(kalkulationVeraltet({ step1: s1, step2: s2 })).toBeNull()
    expect(kalkulationVeraltet({ step1: s1, step2: s2, kiResult: { totalAreaM2: 100 } })).toBeNull()
    expect(kalkulationVeraltet(null)).toBeNull()
  })
})
