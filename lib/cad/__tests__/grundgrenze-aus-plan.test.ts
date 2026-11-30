import { describe, it, expect } from 'vitest'
import { grundgrenzeAusPlan, grenzFarbe, grenzHinweis, GERUEST_PLATZBEDARF_M } from '../grundgrenze-aus-plan'
import type { VektorFlaeche } from '../pdf-vektoren'
import type { PlanText } from '../grundriss-finden'

const MPP = 0.1 // 1 Punkt = 0,1 m (zum Rechnen einfach)
const linie = (fill: string, x1: number, y1: number, x2: number, y2: number): VektorFlaeche => ({ fill, linie: true, ringe: [[[x1, y1], [x2, y2]]], bbox: [Math.min(x1, x2), Math.min(y1, y2), Math.max(x1, x2), Math.max(y1, y2)] })
/** Strichpunktierte Linie: Striche von 6 Punkten mit 3 Punkten Lücke */
function gestrichelt(fill: string, x1: number, y1: number, x2: number, y2: number): VektorFlaeche[] {
  const len = Math.hypot(x2 - x1, y2 - y1), out: VektorFlaeche[] = []
  for (let s = 0; s < len; s += 9) { const e = Math.min(len, s + 6); out.push(linie(fill, x1 + ((x2 - x1) * s) / len, y1 + ((y2 - y1) * s) / len, x1 + ((x2 - x1) * e) / len, y1 + ((y2 - y1) * e) / len)) }
  return out
}
const GRUEN = '#008000'
// Haus 100×80 Punkte (10 × 8 m) bei (200,200)–(300,280); Grundstück 50 Punkte links, 30 oben, 40 rechts, 100 unten
const HAUS: [number, number, number, number] = [200, 200, 300, 280]
const GRENZE = [...gestrichelt(GRUEN, 150, 170, 340, 170), ...gestrichelt(GRUEN, 340, 170, 340, 380), ...gestrichelt(GRUEN, 340, 380, 150, 380), ...gestrichelt(GRUEN, 150, 380, 150, 170)]
const LEGENDE: PlanText[] = [{ s: 'Grundgrenze', x: 3109, y: 1069, h: 8 }]
const SWATCH = linie(GRUEN, 3040, 1066, 3096, 1066)

describe('grenzFarbe', () => {
  it('liest die Farbe aus dem Legendenmuster neben „Grundgrenze“', () => {
    expect(grenzFarbe(LEGENDE, [...GRENZE, SWATCH])).toBe(GRUEN)
  })
  it('ohne Legende keine Farbe (nicht raten)', () => { expect(grenzFarbe([], [...GRENZE, SWATCH])).toBeNull() })
  it('schwarze oder seltene Linien zählen nicht', () => {
    expect(grenzFarbe(LEGENDE, [linie('#000000', 3040, 1066, 3096, 1066), ...Array.from({ length: 30 }, () => linie('#000000', 0, 0, 10, 0))])).toBeNull()
    expect(grenzFarbe(LEGENDE, [linie('#ff00ff', 3040, 1066, 3096, 1066)])).toBeNull() // Farbe kommt sonst nirgends im Plan vor
  })
})

describe('grundgrenzeAusPlan', () => {
  const r = grundgrenzeAusPlan(LEGENDE, [...GRENZE, SWATCH], HAUS, MPP)!
  it('misst den Abstand jeder Seite zur Grenze, auch durch Lücken der Strichlinie', () => {
    expect(r.abstaende.oben!.minM).toBeCloseTo(3, 1)
    expect(r.abstaende.links!.minM).toBeCloseTo(5, 1)
    expect(r.abstaende.rechts!.minM).toBeCloseTo(4, 1)
    expect(r.abstaende.unten!.minM).toBeCloseTo(10, 1)
    expect(r.umschliesst).toBe(true)
  })
  it('nimmt die Grenze um das Haus, nicht die eines anderen Geschosses nebenan', () => {
    const fremd = [...gestrichelt(GRUEN, 1000, 170, 1190, 170), ...gestrichelt(GRUEN, 1190, 170, 1190, 380), ...gestrichelt(GRUEN, 1190, 380, 1000, 380), ...gestrichelt(GRUEN, 1000, 380, 1000, 170)]
    const x = grundgrenzeAusPlan(LEGENDE, [...GRENZE, ...fremd, SWATCH], HAUS, MPP)!
    expect(x.abstaende.rechts!.minM).toBeCloseTo(4, 1)
    expect(x.umschliesst).toBe(true)
  })
  it('offene Grenze (Seite fehlt) wird gemeldet', () => {
    const offen = [...gestrichelt(GRUEN, 150, 170, 340, 170), ...gestrichelt(GRUEN, 340, 170, 340, 380), ...gestrichelt(GRUEN, 150, 380, 150, 170)]
    const x = grundgrenzeAusPlan(LEGENDE, [...offen, SWATCH], HAUS, MPP)!
    expect(x.umschliesst).toBe(false)
    expect(x.abstaende.unten).toBeUndefined()
  })
  it('ohne Legende oder Linien nichts', () => {
    expect(grundgrenzeAusPlan([], [...GRENZE], HAUS, MPP)).toBeNull()
    expect(grundgrenzeAusPlan(LEGENDE, [SWATCH], HAUS, MPP)).toBeNull()
  })
})

describe('grenzHinweis', () => {
  const g = { farbe: GRUEN, teilstuecke: 100, umschliesst: true, abstaende: { oben: { minM: 0.8, typischM: 0.9 }, unten: { minM: 4.93, typischM: 5 }, links: { minM: 5.25, typischM: 5.3 }, rechts: { minM: 12.77, typischM: 12.8 } } }
  const seite = (k: 'oben' | 'unten' | 'links' | 'rechts') => ({ unten: 'front', oben: 'back', links: 'left', rechts: 'right' } as const)[k]
  it('nennt die Abstände je Gerüstseite und warnt, wo es eng wird', () => {
    const t = grenzHinweis(g, seite)
    expect(t).toContain('vorne 4,93 m'); expect(t).toContain('hinten 0,8 m'); expect(t).toContain('rechts 12,77 m')
    expect(t).toMatch(/Auf hinten ist weniger als 1,2 m Platz/)
    expect(t).not.toMatch(/Auf [^.]*vorne[^.]* weniger/)
  })
  it('keine Warnung, wenn überall genug Platz ist', () => {
    const t = grenzHinweis({ ...g, abstaende: { unten: { minM: 3, typischM: 3 } } }, seite)
    expect(t).not.toContain('Nachbargrundstück')
    expect(GERUEST_PLATZBEDARF_M).toBe(1.2)
  })
  it('weist auf eine nicht geschlossene Grenzlinie hin', () => { expect(grenzHinweis({ ...g, umschliesst: false }, seite)).toContain('nicht rundum geschlossen') })
})

describe('Grenzlinie für die 3D-Darstellung', () => {
  it('liefert die Teilstücke der gewählten Grenzlinie in Seiten-Punkten', () => {
    const r = grundgrenzeAusPlan(LEGENDE, [...GRENZE, SWATCH], HAUS, MPP)!
    expect(r.linienPt!.length).toBeGreaterThan(8)
    expect(r.linienPt!.length).toBeLessThanOrEqual(600)
    for (const q of r.linienPt!) { expect(q.x1).toBeGreaterThanOrEqual(149); expect(q.x2).toBeLessThanOrEqual(341) }
  })
})
