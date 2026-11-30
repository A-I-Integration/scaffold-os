import { describe, it, expect } from 'vitest'
import { rundFigur, pruefeRundFigur, RUND_FIGUR_START } from '../rund-figur'
import { pruefeUmriss, umrissBox } from '@/lib/calculations/cad-umriss'

describe('Rund-Figur für den Zeichner', () => {
  it('Kreis: Kantenzahl = Eckenzahl, gültiger Umriss, Maße = Durchmesser', () => {
    const f = rundFigur({ ...RUND_FIGUR_START, breiteM: 10, kanten: 16 })!
    expect(f.length).toBe(16)
    expect(pruefeUmriss(f)).toEqual([])
    expect(umrissBox(f).lengthM).toBeCloseTo(10, 1)
  })
  it('Vorn rund: Breite × (gerade + Radius), gültig', () => {
    const f = rundFigur({ art: 'vornrund', breiteM: 8, geradeM: 6, kanten: 8 })!
    expect(f.length).toBe(11)
    expect(pruefeUmriss(f)).toEqual([])
    const b = umrissBox(f)
    expect([Math.round(b.lengthM * 100) / 100, Math.round(b.widthM * 100) / 100]).toEqual([8, 10])
  })
  it('Versatz verschiebt nur nach rechts', () => {
    const a = rundFigur({ ...RUND_FIGUR_START })!, b = rundFigur({ ...RUND_FIGUR_START, versatzX: 12 })!
    expect(b.map((p) => p.x)).toEqual(a.map((p) => Math.round((p.x + 12) * 100) / 100))
    expect(b.map((p) => p.z)).toEqual(a.map((p) => p.z))
  })
  it('meldet ungültige Werte, liefert dann keine Figur', () => {
    expect(pruefeRundFigur({ ...RUND_FIGUR_START, breiteM: 1 })).toMatch(/Durchmesser/)
    expect(pruefeRundFigur({ ...RUND_FIGUR_START, kanten: 3 })).toMatch(/Kanten/)
    expect(pruefeRundFigur({ art: 'vornrund', breiteM: 8, geradeM: 0, kanten: 8 })).toMatch(/Tiefe/)
    expect(rundFigur({ ...RUND_FIGUR_START, breiteM: NaN })).toBeNull()
  })
})
