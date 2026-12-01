import { describe, it, expect } from 'vitest'
import { bereinigeLvPositionen, hatLvPreise, lvUebersicht, lagerPreisProM2 } from '../lv-preise'
import { berechneAngebot, baueRechnungsPositionen, eingabeAusProjektData, summeNetto } from '../schlussrechnung'

const LV = [
  { nr: '02.01.0020', text: 'Fassadengerüst LK 4', menge: 1000, einheit: 'm²', einzelpreis: 12.5 },
  { nr: '02.01.0030', text: 'Stahlbelag', menge: 14, einheit: 'Stk', einzelpreis: 97.8 },
  { nr: '02.01.0040', text: 'Dachfanggerüst', menge: 200, einheit: 'm²', einzelpreis: null },
  { nr: '01.01.0050', text: 'Statik', menge: 1, einheit: 'psch', einzelpreis: null },
]
const KI = { suggestedPrice: 9000, totalAreaM2: 600 } // Lager-Kalkulation: 15 €/m²

describe('LV-Preise: Lager überschreibt nie', () => {
  it('Position mit LV-Preis: Menge × LV-EP, auch wenn die Lager-Kalkulation einen anderen m²-Preis hat', () => {
    const u = lvUebersicht(LV, KI)
    expect(u.zeilen[0]).toMatchObject({ quelle: 'lv', ep: 12.5, gesamt: 12500 })
    expect(u.zeilen[1]).toMatchObject({ quelle: 'lv', ep: 97.8, gesamt: 1369.2 })
  })
  it('ohne LV-Preis: m²-Position aus Lager-Kalkulation (15 €/m²), andere bleiben offen und zählen nicht', () => {
    const u = lvUebersicht(LV, KI)
    expect(u.zeilen[2]).toMatchObject({ quelle: 'lager', ep: 15, gesamt: 3000 })
    expect(u.zeilen[3]).toMatchObject({ quelle: 'offen', ep: null, gesamt: 0 })
    expect(u.summe).toBe(16869.2)
    expect([u.nLv, u.nLager, u.nOffen]).toEqual([2, 1, 1])
  })
  it('ohne Lager-Kalkulation (Button noch nicht benutzt): m²-Position ohne LV-Preis bleibt offen, LV-Summe unverändert', () => {
    const u = lvUebersicht(LV, null)
    expect(u.zeilen[2].quelle).toBe('offen')
    expect(u.summe).toBe(13869.2)
  })
  it('hatLvPreise nur bei mindestens einem Preis > 0', () => {
    expect(hatLvPreise(LV)).toBe(true)
    expect(hatLvPreise(LV.map((p) => ({ ...p, einzelpreis: null })))).toBe(false)
    expect(hatLvPreise([{ ...LV[0], einzelpreis: 0 }])).toBe(false)
    expect(hatLvPreise(undefined)).toBe(false)
  })
  it('lagerPreisProM2 braucht Preis und Fläche', () => {
    expect(lagerPreisProM2(KI)).toBe(15)
    expect(lagerPreisProM2({ suggestedPrice: 9000 })).toBeNull()
    expect(lagerPreisProM2(null)).toBeNull()
  })
  it('bereinigeLvPositionen verwirft Müll und negative/ungültige Preise', () => {
    const r = bereinigeLvPositionen([{ nr: '1', text: 'a', menge: 2, einheit: 'm', einzelpreis: -5 }, { nr: '', text: '', menge: 3 }, { nr: '2', text: 'b', menge: 0 }, null, 'x', { nr: '3', text: 'c', menge: '4', einzelpreis: '10.5' }])
    expect(r).toEqual([{ nr: '1', text: 'a', menge: 2, einheit: 'm', einzelpreis: null }, { nr: '3', text: 'c', menge: 4, einheit: 'Stk', einzelpreis: 10.5 }])
    expect(bereinigeLvPositionen('kaputt')).toEqual([])
  })
})

describe('Angebot im Modus „lv“', () => {
  const eingabe = { kiResult: KI, preisModus: 'lv' as const, lvPositionen: LV, festpreisProM2: '', anpassungen: {}, kranAktiv: false, kranTage: 1, kranTagessatz: 850 }
  it('Basis = LV-Summe, nicht der Lager-Angebotspreis', () => {
    const a = berechneAngebot(eingabe)
    expect(a.basis).toBe(16869.2)
    expect(a.endpreis).toBe(16869.2)
  })
  it('Rechnungspositionen: je LV-Position mit Preis eine Zeile, Summe = Endpreis, offene fehlen', () => {
    const pos = baueRechnungsPositionen({ eingabe, basis: 'angebot' })
    expect(pos.map((p) => p.bezeichnung)).toEqual(['02.01.0020 Fassadengerüst LK 4', '02.01.0030 Stahlbelag', '02.01.0040 Dachfanggerüst'])
    expect(summeNetto(pos)).toBe(berechneAngebot(eingabe).endpreis)
  })
  it('Zuschläge (Zusatzposition, Rabatt) wirken wie in den anderen Modi', () => {
    const a = berechneAngebot({ ...eingabe, anpassungen: { rabatt: { aktiv: true, betrag: '869,20' } } })
    expect(a.endpreis).toBe(16000)
  })
  it('aus gespeicherten Projektdaten: Modus und LV-Positionen aus step1', () => {
    const e = eingabeAusProjektData({ preisModus: 'lv', kiResult: KI, step1: { lvPositionen: LV } }, 850)
    expect(e.preisModus).toBe('lv')
    expect(berechneAngebot(e).basis).toBe(16869.2)
  })
  it('andere Modi bleiben unverändert', () => {
    expect(berechneAngebot({ ...eingabe, preisModus: 'ki' }).basis).toBe(9000)
    expect(berechneAngebot({ ...eingabe, preisModus: 'pauschale', pauschale: '5.000,00' }).basis).toBe(5000)
  })
})

import { angebotsRechnungPositionen } from '../aufmass-rechnung'
describe('Rechnung aus Angebot im Modus „lv“', () => {
  it('keine doppelten Positionen, Summe = Endpreis', () => {
    const data = { preisModus: 'lv', kiResult: KI, step1: { lvPositionen: LV } }
    const pos = angebotsRechnungPositionen(data, 850)
    expect(pos).toHaveLength(3)
    const summe = Math.round(pos.reduce((a, p) => a + p.menge * p.einzelpreis, 0) * 100) / 100
    expect(summe).toBe(16869.2)
  })
})
