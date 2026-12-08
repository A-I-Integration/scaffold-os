import { describe, it, expect } from 'vitest'
import { kalkulationAus } from '../aufmass-kalkulation'
import { angebotNettoAusProjekt } from '../auftragsstand'

describe('Kalkulation im Aufmaß-Cockpit', () => {
  it('ohne Berechnung, Festpreis oder Pauschale: keine Zeilen, keine erfundene Summe', () => {
    expect(kalkulationAus({ step1: { name: 'A' } }, 850)).toEqual({ vorhanden: false, zeilen: [], netto: 0 })
    expect(kalkulationAus(null, 850).vorhanden).toBe(false)
  })
  it('Pauschale mit Kran und Mietverlängerung: Zeilen mit Menge × Einzelpreis, Summe wie im Angebot', () => {
    const data = { preisModus: 'pauschale', pauschale: '10000', step4: { kranErforderlich: true }, step1: { dauer: '2' }, angebotAnpassungen: { miete: { aktiv: true, wochen: '4', preisProWoche: '120' } } }
    const k = kalkulationAus(data, 850)
    expect(k.vorhanden).toBe(true)
    expect(k.netto).toBe(angebotNettoAusProjekt(data, 850))
    expect(k.netto).toBe(12180)
    expect(k.zeilen).toHaveLength(3)
    for (const z of k.zeilen) expect(z.gesamt).toBeCloseTo(z.menge * z.einzelpreis, 2)
    expect(Math.round(k.zeilen.reduce((s, z) => s + z.gesamt, 0) * 100) / 100).toBe(k.netto)
  })
})
