import { describe, it, expect } from 'vitest'
import { bepreisteZulagen, teileZulagen, umlageJeM2 } from '@/lib/zulagen-umlage'
import { berechneAngebot, summeNetto } from '@/lib/schlussrechnung'
import { angebotsRechnungPositionen, geruestPositionen } from '@/lib/aufmass-rechnung'
import { kundenAufstellung } from '@/lib/aufmass-kundenaufstellung'

const abschnitte = [{ bezeichnung: 'Nord', areaM2: 120.5 }, { bezeichnung: 'Süd', areaM2: 80.25 }, { bezeichnung: 'Ost', areaM2: 33.33 }]
const gesamtM2 = 234.08
const data = (zulagen: unknown[], extra: Record<string, unknown> = {}) => ({
  preisModus: 'festpreis', festpreisProM2: '12,50',
  kiResult: { totalAreaM2: gesamtM2, suggestedPrice: 0, sectionBreakdown: abschnitte },
  angebotAnpassungen: { zulagen }, ...extra,
})
const ZUL = [{ bezeichnung: 'Konsole', einheit: 'Stk', menge: '4', einzelpreis: '35', zeigen: false }, { bezeichnung: 'Netz', einheit: 'lfm', menge: '20', einzelpreis: '2,5', zeigen: false }]

describe('Zulagen mit Preis', () => {
  it('Zulagen ohne Preis ändern nichts', () => {
    expect(bepreisteZulagen([{ bezeichnung: 'Treppenturm', einheit: 'Stk', menge: '1' }])).toEqual([])
  })
  it('teilt in intern und gezeigt', () => {
    const t = teileZulagen([...ZUL, { bezeichnung: 'Schutzdach', einheit: 'Stk', menge: '1', einzelpreis: '100', zeigen: true }])
    expect(t.summeIntern).toBe(190)
    expect(t.summeSichtbar).toBe(100)
  })
  it('legt auf alle Fassaden denselben Preis je m² mit 2 Nachkommastellen um', () => {
    const u = umlageJeM2({ basis: 2926, aufschlag: 190, abschnitte })!
    expect(new Set(u.zeilen.map((z) => z.einzelpreis)).size).toBe(1)
    expect(String(u.epProM2)).toMatch(/^\d+(\.\d{1,2})?$/)
    expect(u.summe).toBeCloseTo(u.zeilen.reduce((s, z) => s + z.menge * z.einzelpreis, 0), 2)
    expect(Math.abs(u.summe - 3116)).toBeLessThan(1.2) // Rundung des m²-Preises
  })
})

describe('Angebot und Rechnung mit internen Zulagen', () => {
  const rechnung = (zul: unknown[]) => angebotsRechnungPositionen(data(zul), 850)
  it('Kunde sieht nur m²-Zeilen, keine Zulagen-Bezeichnung, gleicher m²-Preis', () => {
    const pos = rechnung(ZUL)
    expect(pos.every((p) => p.einheit === 'm²')).toBe(true)
    expect(pos.map((p) => p.bezeichnung).join('|')).not.toMatch(/Konsole|Netz/)
    expect(new Set(pos.map((p) => p.einzelpreis)).size).toBe(1)
    expect(pos.every((p) => Number.isInteger(Math.round(p.einzelpreis * 100)))).toBe(true)
  })
  it('Summe der Rechnung = Angebotsbasis inkl. Zulagen (cent-genau)', () => {
    const e = { kiResult: data(ZUL).kiResult, preisModus: 'festpreis' as const, festpreisProM2: '12,50', anpassungen: { zulagen: ZUL }, kranAktiv: false, kranTage: 1, kranTagessatz: 850 }
    const b = berechneAngebot(e)
    expect(summeNetto(angebotsRechnungPositionen(data(ZUL), 850))).toBeCloseTo(b.endpreis, 2)
    expect(b.zulagenIntern).toBeGreaterThan(189)
    expect(b.endpreis).toBeGreaterThan(b.grundpreis + 189)
  })
  it('ohne Zulagen bleibt alles wie bisher', () => {
    const pos = rechnung([])
    expect(summeNetto(pos)).toBeCloseTo(12.5 * gesamtM2, 2)
  })
  it('gezeigte Zulage steht als eigene Zeile, und der m²-Preis bleibt der Grundpreis', () => {
    const pos = rechnung([{ ...ZUL[0], zeigen: true }])
    expect(pos.some((p) => /Konsole/.test(p.bezeichnung) && p.einheit === 'Stk' && p.menge === 4 && p.einzelpreis === 35)).toBe(true)
    expect(pos.filter((p) => p.einheit === 'm²').every((p) => p.einzelpreis === 12.5)).toBe(true)
  })
  it('Kundenaufstellung fürs Angebot: nur m²-Zeilen mit einheitlichem Preis', () => {
    const e = { kiResult: data(ZUL).kiResult, preisModus: 'festpreis' as const, festpreisProM2: '12,50', anpassungen: { zulagen: ZUL }, kranAktiv: false, kranTage: 1, kranTagessatz: 850 }
    const b = berechneAngebot(e)
    const a = kundenAufstellung({ basis: b.basis, flaecheM2: gesamtM2, preisModus: 'festpreis', festpreisProM2: '12,50', abschnitte, einheitlichJeM2: b.zulagenIntern > 0 })
    expect(a.zeilen.every((z) => z.einheit === 'm²')).toBe(true)
    expect(a.summe).toBeCloseTo(b.basis, 2)
  })
  it('geruestPositionen fällt bei Abweichung auf die alte Aufteilung zurück', () => {
    const pos = geruestPositionen({ basis: 1000, flaecheM2: 100, abschnitte: [{ bezeichnung: 'A', areaM2: 60 }, { bezeichnung: 'B', areaM2: 40 }], pauschaleText: 'x', einheitlichJeM2: true })
    expect(summeNetto(pos)).toBe(1000)
  })
})
