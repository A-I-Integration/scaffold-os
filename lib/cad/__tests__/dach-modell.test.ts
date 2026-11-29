import { describe, it, expect } from 'vitest'
import { dachModellAus, dachHoeheAn, dachkanteAnWand } from '@/lib/cad/dach-modell'

// Umriss des Beispielplans (13,78 × 10,34 m); Traufe 5,92, First 6,94, niedrige Seite Süden = Plan unten = front (+z)
const rect = [{ x: -6.89, z: -5.17 }, { x: 6.89, z: -5.17 }, { x: 6.89, z: 5.17 }, { x: -6.89, z: 5.17 }]
const m = dachModellAus('pultdach', 5.92, 6.94, 'front', rect)

describe('Dachmodell (Pultdach)', () => {
  it('niedrige Seite = Traufe, hohe Seite = First, dazwischen linear', () => {
    expect(dachHoeheAn(m, 0, 5.17)).toBeCloseTo(5.92, 6)
    expect(dachHoeheAn(m, 0, -5.17)).toBeCloseTo(6.94, 6)
    expect(dachHoeheAn(m, 0, 0)).toBeCloseTo(6.43, 6)
  })
  it('Wände: Südwand Traufe, Nordwand First, Seitenwände steigen von der Traufe zum First', () => {
    const [a, b, c, d] = rect
    expect(dachkanteAnWand(m, c, d).tiefsteM).toBeCloseTo(5.92, 6) // Süd
    expect(dachkanteAnWand(m, a, b).tiefsteM).toBeCloseTo(6.94, 6) // Nord
    const ost = dachkanteAnWand(m, b, c)
    expect(ost.tiefsteM).toBeCloseTo(5.92, 6)
    expect(ost.hoechsteM).toBeCloseTo(6.94, 6)
  })
  it('jede niedrige Seite spiegelt richtig', () => {
    const w = (s: 'front' | 'back' | 'left' | 'right') => dachModellAus('pultdach', 4, 6, s, rect)
    expect(dachHoeheAn(w('back'), 0, -5.17)).toBeCloseTo(4, 6)
    expect(dachHoeheAn(w('right'), 6.89, 0)).toBeCloseTo(4, 6)
    expect(dachHoeheAn(w('left'), -6.89, 0)).toBeCloseTo(4, 6)
    expect(dachHoeheAn(w('left'), 6.89, 0)).toBeCloseTo(6, 6)
  })
  it('ohne bekannte niedrige Seite und bei anderen Dachformen überall die Traufe (vorsichtig)', () => {
    expect(dachHoeheAn(dachModellAus('pultdach', 4, 6, null, rect), 0, -5.17)).toBe(4)
    expect(dachHoeheAn(dachModellAus('satteldach', 4, 6, 'front', rect), 0, -5.17)).toBe(4)
  })
})
