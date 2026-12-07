import { describe, it, expect } from 'vitest'
import { schnittMarken, versatzAusSchnittMarken, type Rahmen } from '../geschoss-ausrichtung'
import { planImportAus } from '../plan-import'
import type { GefundenerGrundriss, PlanText } from '../grundriss-finden'

const T = (s: string, x: number, y: number): PlanText => ({ s, x, y, h: 8, w: 20 })

// Erfundenes Blatt 1:100: Erdgeschoss 14 × 9 m, Obergeschoss 10 × 9 m bündig an der linken Wand (rechts Dachterrasse).
// 1 m = 28,35 Punkte. Die Schnittlinie A liegt in beiden Grundrissen 5 m rechts der linken Wand.
const PT = 72 / 0.0254 / 100
const eg: Rahmen = [1000, 1500, 1000 + 14 * PT, 1500 + 9 * PT]
const og: Rahmen = [2000, 1500, 2000 + 10 * PT, 1500 + 9 * PT]
const texte: PlanText[] = [
  T('03 A', 1000 + 5 * PT, 1500 - 8 * PT), T('03 A', 1000 + 5 * PT, 1500 + 9 * PT + 4 * PT),
  T('03 A', 2000 + 5 * PT, 1500 - 3 * PT), T('03 A', 2000 + 5 * PT, 1500 + 9 * PT + 3 * PT),
  T('03 B', 1000 - 3 * PT, 1500 + 4 * PT), T('03 B', 1000 + 14 * PT + 2 * PT, 1500 + 4 * PT),
  T('03 B', 2000 - 2 * PT, 1500 + 4 * PT), T('03 B', 2000 + 10 * PT + 4 * PT, 1500 + 4 * PT),
  T('M', 1100, 1900), T('ERDGESCHOSS', 1100, 1880), T('8,84', 1200, 1490),
]
const rechteck = (r: Rahmen) => [{ x: r[0], y: r[1] }, { x: r[2], y: r[1] }, { x: r[2], y: r[3] }, { x: r[0], y: r[3] }]
const grundriss = (titel: string, ebene: number, r: Rahmen): GefundenerGrundriss => ({ titel, ebene, kontur: rechteck(r), farbe: '#000000', breiteM: (r[2] - r[0]) / PT, tiefeM: (r[3] - r[1]) / PT, flaecheM2: ((r[2] - r[0]) / PT) * ((r[3] - r[1]) / PT) })

describe('Geschosse über Schnittmarken ausrichten', () => {
  it('findet je Grundriss die Markenpaare, auch wenn eine Marke weit über dem Grundriss steht', () => {
    const m = schnittMarken(texte, eg)
    expect(m.senkrecht.get('03 A')).toBeCloseTo(1000 + 5 * PT, 3)
    expect(m.waagerecht.get('03 B')).toBeCloseTo(1500 + 4 * PT, 3)
    expect(m.senkrecht.has('M')).toBe(false)
    // Marken des Nachbar-Grundrisses greifen nicht
    expect(schnittMarken(texte, og).senkrecht.get('03 A')).toBeCloseTo(2000 + 5 * PT, 3)
  })

  it('Versatz legt die Marken übereinander; ohne gemeinsame Marke kein Versatz', () => {
    const v = versatzAusSchnittMarken({ rahmen: eg, marken: schnittMarken(texte, eg) }, { rahmen: og, marken: schnittMarken(texte, og) })
    expect(v.dxPt).toBeCloseTo(-1000, 3)
    expect(v.dyPt).toBeCloseTo(0, 3)
    const ohne = versatzAusSchnittMarken({ rahmen: eg, marken: schnittMarken([], eg) }, { rahmen: og, marken: schnittMarken(texte, og) })
    expect(ohne.dxPt).toBeUndefined()
    expect(ohne.dyPt).toBeUndefined()
  })

  it('ein Versatz, der das Geschoss weit neben das Hauptgeschoss schöbe, wird verworfen', () => {
    const falsch = [T('03 A', 1000 + 5 * PT, 1400), T('03 A', 1000 + 5 * PT, 1800), T('03 A', 2000 + 290, 1400), T('03 A', 2000 + 290, 1800)]
    const weit: Rahmen = [2000, 1500, 2300, 1755]
    const v = versatzAusSchnittMarken({ rahmen: [1000, 1500, 1100, 1755], marken: schnittMarken(falsch, [1000, 1500, 1100, 1755]) }, { rahmen: weit, marken: schnittMarken(falsch, weit) })
    expect(v.dxPt).toBeUndefined()
  })

  it('Plan-Import: Obergeschoss liegt bündig an der linken Wand, der Rücksprung nur rechts (vorher mittig mit 2 m je Seite)', () => {
    const r = planImportAus('blatt.pdf', 100, [grundriss('ERDGESCHOSS', 0, eg), grundriss('1. OBERGESCHOSS', 1, og)], texte)!
    const x = (ebene: number) => { const u = r.geschosse.find((g) => g.ebene === ebene)!.umriss!; return [Math.min(...u.map((p) => p.x)), Math.max(...u.map((p) => p.x))] }
    const [eg0, eg1] = x(0), [og0, og1] = x(1)
    expect(og0).toBeCloseTo(eg0, 1) // links bündig
    expect(eg1 - og1).toBeCloseTo(4, 1) // 4 m Rücksprung rechts
  })

  it('Plan-Import ohne Schnittmarken: wie bisher mittig', () => {
    const r = planImportAus('blatt.pdf', 100, [grundriss('ERDGESCHOSS', 0, eg), grundriss('1. OBERGESCHOSS', 1, og)], [])!
    const x = (ebene: number) => { const u = r.geschosse.find((g) => g.ebene === ebene)!.umriss!; return [Math.min(...u.map((p) => p.x)), Math.max(...u.map((p) => p.x))] }
    const [eg0, eg1] = x(0), [og0, og1] = x(1)
    expect(og0 - eg0).toBeCloseTo(2, 1)
    expect(eg1 - og1).toBeCloseTo(2, 1)
  })
})
