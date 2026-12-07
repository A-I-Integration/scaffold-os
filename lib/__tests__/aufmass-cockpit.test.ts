import { describe, it, expect } from 'vitest'
import { cockpitAus, mass } from '../aufmass-cockpit'

const VOLL = {
  name: 'Bau GmbH', adresse: 'Am Hafen 3',
  data: {
    step1: { name: 'Bau GmbH', adresse: 'Am Hafen 3, 48691 Vreden', projektart: 'gebaeude' },
    step2: { laenge: '18,40', hoehe: '6,50', abschnitte: [{ bezeichnung: 'Südfassade', laenge: '18.4', hoehe: 6.5 }, { bezeichnung: 'Ostfassade', laenge: '', hoehe: '' }, { bezeichnung: '', laenge: '9', hoehe: '' }] },
    step3: { geruesttyp: 'fassade' },
    step4: { ankerung: 'fassade' },
    step5: { liefertermin: '' },
  },
}

describe('Maß aus einem Formularfeld', () => {
  it('Komma oder Punkt; leer, 0 und Unlesbares zählen nicht', () => {
    expect(['18,40', '18.4', 6.5, ' 9 '].map(mass)).toEqual([18.4, 18.4, 6.5, 9])
    expect(['', '0', 'abc', '12 m', null, undefined, -3, NaN].map(mass)).toEqual([null, null, null, null, null, null, null, null])
  })
})

describe('Aufmaß-Cockpit', () => {
  const c = cockpitAus(VOLL)
  it('Fassaden: Hauptfassade und Abschnitte als Karten, erfasst = Länge und Höhe eingetragen', () => {
    expect(c.fassaden.map((f) => [f.name, f.erfasst, f.fehlt, f.flaecheM2])).toEqual([
      ['Hauptfassade', true, '', 119.6],
      ['Südfassade', true, '', 119.6],
      ['Ostfassade', false, 'Maße fehlen', null],
      ['Abschnitt 4', false, 'Höhe fehlt', null],
    ])
    expect([c.erfasst, c.fassaden.length, c.flaecheM2]).toEqual([2, 4, 239.2])
  })
  it('Schritte: erledigt nur, was wirklich eingetragen ist; der erste offene ist der nächste', () => {
    expect(c.schritte.map((s) => [s.name, s.fertig])).toEqual([['Projekt', true], ['Gebäude', false], ['Gerüst', true], ['Sicherheit', true], ['Material', false], ['Planung', false]])
    expect(c.fertig).toBe(3)
    expect(c.naechster).toMatchObject({ nr: 2, name: 'Gebäude', stand: '2 von 4 ohne Maß' })
    expect(c.schritte[0].stand).toBe('Bau GmbH · Am Hafen 3, 48691 Vreden')
  })
  it('alles erledigt: kein nächster Schritt', () => {
    const fertig = cockpitAus({ data: { ...VOLL.data, step2: { laenge: '10', hoehe: '5', abschnitte: [] }, step5: { liefertermin: '2026-03-02' }, materialList: [{ artikel: 'x' }] } })
    expect(fertig.fertig).toBe(6)
    expect(fertig.naechster).toBeNull()
    expect(fertig.schritte[1].stand).toBe('1 Fassade, 50 m²')
  })
  it('neues oder leeres Aufmaß: nichts erfunden, alles offen', () => {
    const leer = cockpitAus({ name: 'Nur Name', data: null })
    expect([leer.projekt, leer.adresse, leer.fertig, leer.erfasst, leer.flaecheM2]).toEqual(['Nur Name', '', 0, 0, null])
    expect(leer.fassaden).toEqual([{ name: 'Hauptfassade', laengeM: null, hoeheM: null, flaecheM2: null, erfasst: false, fehlt: 'Maße fehlen' }])
    expect(leer.naechster?.stand).toBe('Adresse fehlt')
  })
  it('beschädigte Daten führen nie zu einem Fehler', () => {
    for (const data of ['x', 5, [], { step2: 'x' }, { step2: { abschnitte: 'x' } }, { step2: { abschnitte: [null, 3] } }, { step1: [] }]) expect(() => cockpitAus({ data })).not.toThrow()
  })
  it('Brücke: Felder mit Spannweite und Breite statt Fassaden', () => {
    const b = cockpitAus({ data: { step1: { name: 'Stadt', adresse: 'Brücke', projektart: 'bruecke' }, step2: { bruecke: { spannweiten: [{ bezeichnung: 'Feld 1', spannweiteM: '24', breiteM: '8' }, { bezeichnung: '', spannweiteM: '', breiteM: '8' }] } } } })
    expect(b.art).toBe('bruecke')
    expect(b.fassaden.map((f) => [f.name, f.erfasst, f.fehlt])).toEqual([['Feld 1', true, ''], ['Feld 2', false, 'Spannweite fehlt']])
    expect(b.flaecheM2).toBe(192)
  })
})

import { mitAbgeleitetenSchritten } from '../aufmass-cockpit'
describe('Aufträge aus dem CAD', () => {
  const ki = { building: { lengthM: 13.8, widthM: 8.85, heightM: 6.94, eavesHeightM: 5.9, roofForm: 'satteldach' }, systemId: 'mj-uniconnect' }
  it('ohne gespeichertes Schritt 2 gelten die Maße des CAD-Gebäudes – wie im Assistenten', () => {
    const c = cockpitAus({ data: { step1: { name: 'A', adresse: 'B' }, kiResult: ki } })
    expect(c.fassaden[0]).toMatchObject({ erfasst: true, laengeM: 13.8, hoeheM: 6.94 })
    expect(c.schritte[2]).toMatchObject({ fertig: true, stand: 'Gerüsttyp: fassade' })
  })
  it('vorhandene Schritte werden nie überschrieben', () => {
    const d = mitAbgeleitetenSchritten({ step2: { laenge: '5', hoehe: '3' }, step3: { geruesttyp: 'raum' }, kiResult: ki })
    expect(d.step2).toEqual({ laenge: '5', hoehe: '3' })
    expect(d.step3).toEqual({ geruesttyp: 'raum' })
    expect(mitAbgeleitetenSchritten({ step2: { laenge: '5', hoehe: '3' }, kiResult: ki }).step2).toEqual({ laenge: '5', hoehe: '3' })
  })
})
