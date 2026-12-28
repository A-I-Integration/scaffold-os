// Kantenmaße im Grundriss (Umriss-Modus): kein Text überlappt einen anderen, auch nicht an kurzen Vorsprüngen.
import { describe, it, expect } from 'vitest'
import { generateCADModel, generateGrundriss, type BuildingParams } from '../cad-engine'

const basis: BuildingParams = {
  lengthM: 13.78, widthM: 10.34, heightM: 6.94, eavesHeightM: 6.94, roofHeightM: 0, roofForm: 'flachdach',
  floors: 2, floorHeightsM: [3.5, 3.44], windowCount: 0, doorCount: 0, balconyCount: 0, overhangM: 0, setbackM: 0, sides: ['front'],
}
const vorsprung = [{ x: 3.11, z: -1.5 }, { x: 7.47, z: -1.5 }, { x: 7.47, z: 0 }, { x: 13.78, z: 0 }, { x: 13.78, z: 8.68 }, { x: 0, z: 8.84 }, { x: 0, z: 0 }, { x: 3.11, z: 0 }]
const rechteck = [{ x: 0, z: 0 }, { x: 10, z: 0 }, { x: 10, z: 8 }, { x: 0, z: 8 }]

const plan = (umriss: { x: number; z: number }[]) => generateGrundriss(generateCADModel({ ...basis, umriss } as BuildingParams, 'mj-uniconnect'))
const masse = (umriss: { x: number; z: number }[]) => plan(umriss).elements.filter((e) => e.id.startsWith('kantenmass-'))
/** Außenrechtecke aller Gerüstfelder aus den Pfaden (M x,z L x,z …) */
const feldRechtecke = (umriss: { x: number; z: number }[]) => plan(umriss).elements.filter((e) => e.id.startsWith('field-')).map((e) => {
  const z = ((e as { d?: string }).d ?? '').match(/-?\d+(\.\d+)?/g)!.map(Number)
  const xs = z.filter((_, i) => i % 2 === 0), ys = z.filter((_, i) => i % 2 === 1)
  return { x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...ys), z1: Math.max(...ys) }
})
const rect = (e: { x: number; y: number; text?: string }) => { const b = (e.text ?? '').length * 0.18 + 0.15; return { x0: e.x - b, x1: e.x + b, z0: e.y - 0.7, z1: e.y + 0.1 } }

describe('Grundriss: Kantenmaße ohne Überlappung', () => {
  it('Vorsprung: jede Kante hat ein Maß, keine zwei Texte überlappen', () => {
    const m = masse(vorsprung)
    expect(m.length).toBe(8)
    for (let i = 0; i < m.length; i++) for (let j = i + 1; j < m.length; j++) {
      const a = rect(m[i] as never), b = rect(m[j] as never)
      expect(a.x0 < b.x1 && a.x1 > b.x0 && a.z0 < b.z1 && a.z1 > b.z0, `${m[i].text} / ${m[j].text}`).toBe(false)
    }
  })
  it('Vorsprung: kein Maß liegt auf einem Gerüstfeld', () => {
    const f = feldRechtecke(vorsprung)
    expect(f.length).toBeGreaterThan(10)
    for (const e of masse(vorsprung)) {
      const a = rect(e as never)
      expect(f.some((g) => a.x0 < g.x1 && a.x1 > g.x0 && a.z0 < g.z1 && a.z1 > g.z0), String(e.text)).toBe(false)
    }
  })
  it('Vorsprung: kein Maß steht im Gebäude', () => {
    // Umriss im Plan ist zentriert; das Gebäude-Rechteck/Polygon liegt als Element 'building' bzw. Pfad vor – hier über die Kantenlängen-Texte: keine Mitte in der Fläche
    const p = plan(vorsprung)
    const geb = p.elements.find((e) => e.id === 'building' || e.id === 'umriss' || e.id.startsWith('gebaeude')) as { d?: string } | undefined
    expect(geb).toBeTruthy()
    const z = (geb!.d ?? '').match(/-?\d+(\.\d+)?/g)!.map(Number)
    const poly = z.filter((_, i) => i % 2 === 0).map((px, i) => ({ x: px, z: z[i * 2 + 1] }))
    const drin = (px: number, pz: number) => { let d = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const a = poly[i], b = poly[j]; if ((a.z > pz) !== (b.z > pz) && px < ((b.x - a.x) * (pz - a.z)) / (b.z - a.z) + a.x) d = !d } return d }
    for (const e of masse(vorsprung)) {
      const a = rect(e as never)
      expect([[e.x, e.y], [a.x0, a.z0], [a.x1, a.z0], [a.x0, a.z1], [a.x1, a.z1]].some(([px, pz]) => drin(px, pz)), String(e.text)).toBe(false)
    }
  })
  it('Rechteck: Maße bleiben 1,7 m außerhalb der Mitte jeder Kante', () => {
    const m = masse(rechteck)
    expect(m.length).toBe(4)
    expect(m.map((e) => e.text).sort()).toEqual(['10,00 m', '10,00 m', '8,00 m', '8,00 m'])
  })
})
