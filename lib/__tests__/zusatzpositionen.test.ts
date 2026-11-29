import { describe, it, expect } from 'vitest'
import { berechneAngebot, baueRechnungsPositionen, summeNetto, gueltigeZusatzpositionen, type RechnungsEingabe } from '../schlussrechnung'
import { angebotsRechnungPositionen } from '../aufmass-rechnung'

const basis = (zusatz?: any[], extra: any = {}): RechnungsEingabe => ({
  kiResult: { totalAreaM2: 100, suggestedPrice: 5000 }, preisModus: 'pauschale', pauschale: '5000', festpreisProM2: '',
  anpassungen: { zusatz, ...extra }, kranAktiv: false, kranTage: 1, kranTagessatz: 0,
})
const z = (bezeichnung: string, menge: string, einzelpreis: string, einheit = 'Stk') => ({ bezeichnung, einheit, menge, einzelpreis })

describe('Zusätzliche Positionen im Angebot und auf der Rechnung', () => {
  it('ohne Zusatzpositionen bleibt alles wie bisher', () => {
    expect(berechneAngebot(basis()).endpreis).toBe(5000)
    expect(baueRechnungsPositionen({ eingabe: basis(), basis: 'angebot' })).toHaveLength(1)
  })
  it('Toilette, Gitter und Werkzeug erhöhen den Endpreis und stehen als eigene Rechnungszeilen', () => {
    const e = basis([z('Baustellentoilette', '2', '45,50', 'Wo.'), z('Schutzgitter', '10', '12', 'Stk'), z('Werkzeug', '1', '80')])
    const b = berechneAngebot(e)
    expect(b.zusatzBetrag).toBe(91 + 120 + 80)
    expect(b.endpreis).toBe(5291)
    const pos = baueRechnungsPositionen({ eingabe: e, basis: 'angebot' })
    expect(pos.map((p) => p.bezeichnung)).toEqual(['Gerüstbau gemäß Angebot (Pauschale)', 'Baustellentoilette', 'Schutzgitter', 'Werkzeug'])
    expect(summeNetto(pos)).toBe(b.endpreis) // Rechnung = Angebot
  })
  it('unvollständige Zeilen zählen nicht (keine Bezeichnung, Menge 0, kein Preis)', () => {
    expect(gueltigeZusatzpositionen([z('', '1', '10'), z('A', '0', '10'), z('B', '1', ''), z('C', '1', '0')]).map((p) => p.bezeichnung)).toEqual(['C'])
  })
  it('Rabatt wird weiterhin vom Gesamtpreis inklusive Zusatzpositionen abgezogen', () => {
    const e = basis([z('Gitter', '1', '100')], { rabatt: { aktiv: true, betrag: '50' } })
    expect(berechneAngebot(e).endpreis).toBe(5050)
  })
  it('Rechnung aus gespeichertem Angebot (projects.data) enthält die Zusatzzeilen und stimmt mit dem Angebotspreis überein', () => {
    const data = { kiResult: { totalAreaM2: 100, suggestedPrice: 5000 }, preisModus: 'pauschale', pauschale: '5000', angebotAnpassungen: { zusatz: [z('Toilette', '1', '60')] } }
    const pos = angebotsRechnungPositionen(data, 0)
    expect(pos.some((p) => p.bezeichnung === 'Toilette')).toBe(true)
    expect(summeNetto(pos as any)).toBe(5060)
  })
})
