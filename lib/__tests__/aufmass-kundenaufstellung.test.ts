import { describe, it, expect } from 'vitest'
import { angebotAnsicht, kundenAufstellung, geruestZeilen, sammelText } from '@/lib/aufmass-kundenaufstellung'

const vier = [
  { bezeichnung: 'Hauptfassade', areaM2: 119.6 }, { bezeichnung: 'Rückseite', areaM2: 119.6 },
  { bezeichnung: 'Linke Seite', areaM2: 58.5 }, { bezeichnung: 'Rechte Seite', areaM2: 58.5 },
]

describe('Darstellung im Angebot', () => {
  it('Vorgabe ist die Leistung nach Fassaden – auch für alte Aufträge ohne Angabe', () => {
    expect([undefined, null, {}, { angebotAnsicht: 'fassaden' }, { angebotAnsicht: 'xyz' }].map(angebotAnsicht)).toEqual(Array(5).fill('fassaden'))
    expect(angebotAnsicht({ angebotAnsicht: 'material' })).toBe('material')
  })
})

describe('Aufstellung für den Kunden nach Fassaden', () => {
  it('KI-Preis: Aufteilung nach Flächenanteil, Summe ist exakt der Gerüstpreis', () => {
    const a = kundenAufstellung({ basis: 10000, flaecheM2: 356.2, preisModus: 'ki', festpreisProM2: '', abschnitte: vier })
    expect(a.aufgeteilt).toBe(true)
    expect(a.zeilen.map((z) => z.leistung)).toEqual(['Gerüst Hauptfassade (119,60 m²)', 'Gerüst Rückseite (119,60 m²)', 'Gerüst Linke Seite (58,50 m²)', 'Gerüst Rechte Seite (58,50 m²)'])
    expect(a.zeilen.map((z) => z.gesamt)).toEqual([3357.66, 3357.66, 1642.34, 1642.34])
    expect(a.summe).toBe(10000)
  })
  it('Festpreis je m²: Fläche × Preis je Fassade', () => {
    const a = kundenAufstellung({ basis: 3562, flaecheM2: 356.2, preisModus: 'festpreis', festpreisProM2: '10,00', abschnitte: vier })
    expect(a.zeilen[0]).toMatchObject({ leistung: 'Gerüst Hauptfassade', menge: 119.6, einheit: 'm²', einzelpreis: 10, gesamt: 1196 })
    expect(a.summe).toBe(3562)
  })
  it('eine Fassade oder keine Flächen: eine Sammelposition mit dem ganzen Preis', () => {
    const a = kundenAufstellung({ basis: 4200, flaecheM2: 119.6, preisModus: 'ki', festpreisProM2: '', abschnitte: undefined })
    expect(a).toMatchObject({ aufgeteilt: false, summe: 4200 })
    expect(a.zeilen[0].leistung).toBe('Gerüstbau gemäß Angebot (Material, Arbeit, Transport)')
    expect(kundenAufstellung({ basis: 5000, flaecheM2: null, preisModus: 'pauschale', festpreisProM2: '', abschnitte: [vier[0]] }).zeilen[0].leistung).toBe('Gerüstbau gemäß Angebot (Pauschale)')
  })
  it('Angebot und Rechnung bilden dieselben Positionen', () => {
    const e = { basis: 10000, flaecheM2: 356.2, preisModus: 'ki' as const, festpreisProM2: '', abschnitte: vier }
    expect(kundenAufstellung(e).zeilen.map((z) => [z.leistung, z.gesamt])).toEqual(geruestZeilen(e).map((p) => [p.bezeichnung, Math.round(p.menge * p.einzelpreis * 100) / 100]))
  })
  it('Sammeltext nennt bei Festpreis Fläche und Preis', () => {
    expect(sammelText('festpreis', 356.2, '10.50')).toBe('Gerüstbau gemäß Angebot (356.2 m² × 10,50 €/m²)')
  })
})
