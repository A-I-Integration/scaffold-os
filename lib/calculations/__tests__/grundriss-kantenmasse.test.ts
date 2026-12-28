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
const rect = (e: { x: number; y: number; text?: string }) => { const b = (e.text ?? '').length * 0.075 + 0.1; return { x0: e.x - b, x1: e.x + b, z0: e.y - 0.5, z1: e.y + 0.1 } }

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
  it('Rechteck: Maße bleiben 1,7 m außerhalb der Mitte jeder Kante', () => {
    const m = masse(rechteck)
    expect(m.length).toBe(4)
    expect(m.map((e) => e.text).sort()).toEqual(['10,00 m', '10,00 m', '8,00 m', '8,00 m'])
  })
})
