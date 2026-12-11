import { describe, it, expect } from 'vitest'
import { zuruecksetzenGesperrt, zurueckgesetzteDaten } from '../aufmass-zuruecksetzen'

const voll = {
  step1: { name: 'Butzweiler', customerId: 'k1', adresse: 'Hauptstr. 1', baustelle: 'Haus A', land: 'Deutschland', projektart: 'gebaeude', ansprechpartnerName: 'Frau X', projektbeginn: '2027-01-10', projektende: '2027-02-10', gewerke: ['WDVS/Fassade'], dauer: '6', notizen: 'alt', lvPositionen: [{ a: 1 }] },
  step2: { laenge: '12', hoehe: '6' }, step3: { geruesttyp: 'Fassadengerüst' }, step4: { a: 1 }, step5: { rahmen: '4' }, step6: { x: 1 },
  kiResult: { total: 100 }, materialList: [1], angebotAnpassungen: [1], angebotsStatus: 'entwurf', pauschale: 5, lidarMeasurements: { a: 1 },
  bauvorhabenNr: 'BV-1', angebotNr: 'A-1', vorhaltung: { x: 1 }, aufmassStand: { y: 1 }, entwurf: false,
}

describe('zurueckgesetzteDaten', () => {
  const neu = zurueckgesetzteDaten(voll)
  it('behält Kunde, Baustelle und Termine', () => {
    expect(neu.step1).toEqual({ name: 'Butzweiler', customerId: 'k1', adresse: 'Hauptstr. 1', baustelle: 'Haus A', land: 'Deutschland', projektart: 'gebaeude', ansprechpartnerName: 'Frau X', projektbeginn: '2027-01-10', projektende: '2027-02-10' })
  })
  it('leert Schritt 2 bis 6, Berechnung und Angebotsstand', () => {
    for (const k of ['step2', 'step3', 'step4', 'step5', 'step6', 'kiResult', 'materialList', 'angebotAnpassungen', 'angebotsStatus', 'pauschale', 'lidarMeasurements']) expect(neu).not.toHaveProperty(k)
  })
  it('lässt Nummern und fremde Daten unberührt', () => {
    expect(neu.bauvorhabenNr).toBe('BV-1'); expect(neu.angebotNr).toBe('A-1'); expect(neu.vorhaltung).toEqual({ x: 1 }); expect(neu.aufmassStand).toEqual({ y: 1 }); expect(neu.entwurf).toBe(false)
  })
  it('verändert die Eingabe nicht', () => { expect(voll.step2).toEqual({ laenge: '12', hoehe: '6' }) })
  it('kommt mit leeren oder kaputten Daten klar', () => {
    expect(zurueckgesetzteDaten(null)).toEqual({ step1: {} })
    expect(zurueckgesetzteDaten('x')).toEqual({ step1: {} })
  })
})

describe('zuruecksetzenGesperrt', () => {
  it('erlaubt ein normales Aufmaß', () => { expect(zuruecksetzenGesperrt({ status: 'active', data: voll })).toBeNull() })
  it('sperrt abgeschlossene Projekte', () => { expect(zuruecksetzenGesperrt({ status: 'completed', data: voll })).toMatch(/abgeschlossen/) })
  it.each(['versendet', 'angenommen'])('sperrt Angebot %s', (s) => { expect(zuruecksetzenGesperrt({ status: 'active', data: { ...voll, angebotsStatus: s } })).toMatch(/Angebot/) })
  it.each([['zwischenaufmasse', [{}]], ['nachtraege', [{}]], ['positionsEreignisse', { a: [1] }], ['vorhaltePerioden', [{}]], ['lagerAutomatikErgebnis', { ok: true }]])('sperrt bei %s', (k, v) => {
    expect(zuruecksetzenGesperrt({ status: 'active', data: { ...voll, [k]: v } })).not.toBeNull()
  })
  it('leere Listen sperren nicht', () => { expect(zuruecksetzenGesperrt({ status: 'active', data: { ...voll, zwischenaufmasse: [], nachtraege: [] } })).toBeNull() })
})
