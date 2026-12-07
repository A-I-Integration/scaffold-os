import { describe, it, expect } from 'vitest'
import { festPunkt } from '../fest-position'

const FENSTER = { breite: 1500, hoehe: 800 }
const MENUE = { breite: 190, hoehe: 250 }

describe('Menü an der Maus unter CSS-Zoom', () => {
  it('ohne Zoom steht das Menü am Mauspunkt', () => {
    expect(festPunkt(500, 300, 1, FENSTER, MENUE)).toEqual({ left: 500, top: 300 })
  })
  it('bei Zoom 1,15 wird geteilt: gezeichnet wird left × Zoom = Mauspunkt', () => {
    const p = festPunkt(575, 345, 1.15, FENSTER, MENUE)
    expect(p).toEqual({ left: 500, top: 300 })
    expect(p.left * 1.15).toBeCloseTo(575, 6)
  })
  it('am rechten und unteren Rand bleibt das Menü ganz im Fenster', () => {
    const p = festPunkt(1490, 790, 1.15, FENSTER, MENUE)
    expect((p.left + MENUE.breite) * 1.15).toBeLessThanOrEqual(1500)
    expect((p.top + MENUE.hoehe) * 1.15).toBeLessThanOrEqual(800)
  })
  it('nie links oder oben aus dem Fenster, auch wenn das Menü größer als das Fenster ist', () => {
    expect(festPunkt(-20, -5, 1.15, FENSTER, MENUE)).toEqual({ left: 8, top: 8 })
    expect(festPunkt(100, 700, 1, { breite: 150, hoehe: 100 }, MENUE)).toEqual({ left: 8, top: 8 })
  })
  it('unsinniger Zoom zählt als 1', () => {
    for (const z of [0, -1, NaN, Infinity]) expect(festPunkt(500, 300, z, FENSTER, MENUE)).toEqual({ left: 500, top: 300 })
  })
})
