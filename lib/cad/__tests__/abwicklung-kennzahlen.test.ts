import { describe, it, expect } from 'vitest'
import { abwicklungAusPunkten, geruestLaengeM, kennzahlenAus, punkteAusDreiecken, type AbwicklungSeite } from '@/lib/cad/abwicklung'

const wand = (nr: number, von: [number, number], bis: [number, number], hoehe: number, hauptbau = true): AbwicklungSeite => {
  const l = Math.hypot(bis[0] - von[0], bis[1] - von[1])
  return { nr, laengeM: l, hoeheMaxM: hoehe, hoeheMittelM: hoehe, flaecheM2: l * hoehe, abdeckungProzent: 100, fussMinM: 0, obenMittelM: hoehe, obenMaxM: hoehe, hauptbau, von, bis }
}

/** Quader L × B × H (Y oben, Meter) als 12 Dreiecke, Boden offen (nur Wände + Dach) */
function quader(L: number, B: number, H: number): Float32Array {
  const x = L / 2, z = B / 2
  const p: [number, number, number][] = [[-x, 0, -z], [x, 0, -z], [x, H, -z], [-x, H, -z], [-x, 0, z], [x, 0, z], [x, H, z], [-x, H, z]]
  const f = [[0, 1, 2], [0, 2, 3], [4, 6, 5], [4, 7, 6], [0, 7, 4], [0, 3, 7], [1, 5, 6], [1, 6, 2], [3, 2, 6], [3, 6, 7]]
  return Float32Array.from(f.flatMap((t) => t.flatMap((i) => p[i])))
}

describe('Technisch längste Abwicklung (zusammenhängende Gerüstzüge)', () => {
  it('geschlossener Umlauf: ein Zug mit 4 Ecken, Gerüstlänge = Wandlänge + 2 × Abstand je Ecke', () => {
    const w = [wand(1, [0, 0], [18, 0], 7), wand(2, [18, 0], [18, 12], 10), wand(3, [18, 12], [0, 12], 7), wand(4, [0, 12], [0, 0], 10)]
    const k = kennzahlenAus(w)!
    expect(k.zuege).toHaveLength(1)
    expect(k.laengsterZug.waende).toEqual([1, 2, 3, 4])
    expect(k.laengsterZug.laengeM).toBe(60)
    expect(k.laengsterZug.ecken).toBe(4)
    expect(k.laengsterZug.geschlossen).toBe(true)
    expect(k.hoeheMaxM).toBe(10)
    expect(geruestLaengeM(k.laengsterZug, 0.3)).toBeCloseTo(62.4)
  })
  it('getrennte Mauer zählt nicht zur längsten Abwicklung, aber zur Gesamtabwicklung', () => {
    const w = [wand(1, [0, 0], [18, 0], 7), wand(2, [18, 0], [18, 12], 7), wand(3, [18, 12], [0, 12], 7), wand(4, [0, 12], [0, 0], 7), wand(5, [30, 0], [30, 25], 3, false)]
    const k = kennzahlenAus(w)!
    expect(k.zuege).toHaveLength(2)
    expect(k.laengsterZug.waende).toEqual([1, 2, 3, 4])
    expect(k.laengsterZug.laengeM).toBe(60)
    expect(k.gesamtLaengeM).toBe(85)
    expect(k.groessterZug.waende).toEqual([1, 2, 3, 4])
    // nur Wand 5 gewählt → sie ist der einzige Zug
    expect(kennzahlenAus(w, new Set([5]))!.laengsterZug.waende).toEqual([5])
    expect(kennzahlenAus(w, new Set())).toBeNull()
  })
  it('offener Winkel (zwei Seiten eingerüstet): 1 Ecke, nicht geschlossen; die längste Wand allein ist kürzer als der Zug', () => {
    const w = [wand(1, [0, 0], [18, 0], 7), wand(2, [18, 0], [18, 12], 7), wand(7, [40, 40], [59, 40], 7)]
    const k = kennzahlenAus(w)!
    expect(k.laengsterZug.waende).toEqual([1, 2])
    expect(k.laengsterZug.ecken).toBe(1)
    expect(k.laengsterZug.geschlossen).toBe(false)
    expect(geruestLaengeM(k.laengsterZug, 0.5)).toBe(31)
  })
  it('Dreiecke eines Quaders (Y oben) werden zu Punkten mit Z oben abgetastet, Abwicklung findet die 4 Wände', () => {
    const p = punkteAusDreiecken(quader(20, 10, 6), 'y')
    expect(p.length / 3).toBeGreaterThan(5000)
    let zmax = -1; for (let i = 2; i < p.length; i += 3) zmax = Math.max(zmax, p[i])
    expect(zmax).toBeCloseTo(6, 1)
    const r = abwicklungAusPunkten(p, { einheit: 'm' })
    if ('fehler' in r) throw new Error(r.fehler)
    const haupt = r.seiten.filter((s) => s.hauptbau)
    expect(haupt).toHaveLength(4)
    const k = kennzahlenAus(r.seiten, new Set(haupt.map((s) => s.nr)))!
    expect(k.laengsterZug.laengeM).toBeGreaterThan(57); expect(k.laengsterZug.laengeM).toBeLessThan(63)
    expect(k.hoeheMaxM).toBeGreaterThan(5.5); expect(k.hoeheMaxM).toBeLessThan(6.5)
    expect(k.laengsterZug.geschlossen).toBe(true)
  })
  it('Punktzahl bleibt unter der Obergrenze', () => {
    expect(punkteAusDreiecken(quader(200, 100, 60), 'y', 20000).length / 3).toBeLessThanOrEqual(20000)
  })
})
