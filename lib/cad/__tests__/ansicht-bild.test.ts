import { describe, it, expect } from 'vitest'
import { ansichtDateiname, aufnahmePixelVerhaeltnis, BILD_ZIELBREITE_PX, BILD_MAX_KANTE_PX } from '../ansicht-bild'
describe('ansichtDateiname', () => {
  it('Modus und Datum im Namen', () => {
    expect(ansichtDateiname('praesentation', new Date(2026, 9, 3))).toBe('CAD-Ansicht-Praesentation-2026-10-03.png')
    expect(ansichtDateiname('real', new Date(2026, 0, 15))).toBe('CAD-Ansicht-Real-2026-01-15.png')
    expect(ansichtDateiname('bauteil', new Date(2026, 11, 31))).toBe('CAD-Ansicht-Nach-Bauteil-2026-12-31.png')
  })
})

describe('aufnahmePixelVerhaeltnis', () => {
  it('normale Ansicht: Bild wird auf die Zielbreite hochgerechnet', () => {
    const v = aufnahmePixelVerhaeltnis(1280, 600, 1)
    expect(Math.round(1280 * v)).toBe(BILD_ZIELBREITE_PX)
    expect(600 * v).toBeLessThanOrEqual(BILD_MAX_KANTE_PX)
  })
  it('hohe, schmale Ansicht: keine Kante über der Obergrenze', () => {
    const v = aufnahmePixelVerhaeltnis(500, 1400, 2)
    expect(500 * v).toBeLessThanOrEqual(BILD_MAX_KANTE_PX + 0.001)
    expect(1400 * v).toBeLessThanOrEqual(BILD_MAX_KANTE_PX + 0.001)
  })
  it('sehr breite Ansicht mit hohem Pixelverhältnis: nie unschärfer als die Anzeige, aber innerhalb der Obergrenze', () => {
    expect(aufnahmePixelVerhaeltnis(2000, 900, 2)).toBeCloseTo(2, 5) // 4000 px breit ist schon mehr als das Ziel
    expect(aufnahmePixelVerhaeltnis(3000, 900, 2) * 3000).toBeLessThanOrEqual(BILD_MAX_KANTE_PX + 0.001)
  })
  it('ungültige Größe: aktuelles Verhältnis bleibt', () => {
    expect(aufnahmePixelVerhaeltnis(0, 600, 1.5)).toBe(1.5)
    expect(aufnahmePixelVerhaeltnis(800, 0, 0)).toBe(1)
  })
})
