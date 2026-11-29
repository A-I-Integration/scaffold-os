// Zweiter Ring um den Keller-/Garagenblock, der über das Erdgeschoss hinausragt (Hang): vom Gelände bis zur Oberkante des Blocks (±0,00)
import { describe, it, expect } from 'vitest'
import { generateCADModel, type BuildingParams } from '@/lib/calculations/cad-engine'
import { pruefeModell3D } from '@/lib/cad/datenqualitaet'

const umriss = [
  { x: -8.54, z: -7.11 }, { x: -4.18, z: -7.11 }, { x: -4.18, z: -5.61 }, { x: 2.13, z: -5.53 },
  { x: 2.13, z: 3.15 }, { x: -11.65, z: 3.23 }, { x: -11.65, z: -5.61 }, { x: -8.54, z: -5.61 },
]
// Keller: Erdgeschoss-Grundriss, vorne (z+) um 4,4 m erweitert
const keller = [{ x: -11.65, z: -5.61 }, { x: 2.13, z: -5.53 }, { x: 2.13, z: 7.63 }, { x: -11.65, z: 7.63 }]
const haus = (mitKeller: boolean, hang = true): BuildingParams => ({
  lengthM: 13.78, widthM: 10.34, heightM: 6.94, eavesHeightM: 5.92, roofHeightM: 1.02, roofForm: 'pultdach', floors: 3, floorHeightsM: [],
  windowCount: 0, doorCount: 0, balconyCount: 0, overhangM: 0.3, setbackM: 0, sides: ['front', 'back', 'left', 'right'], umriss,
  geruestOptionen: hang ? { gelaendeEckenM: { fl: -2.95, fr: 0, bl: -2.95, br: 0 }, pultNiedrigeSeite: 'right' } : { pultNiedrigeSeite: 'right' },
  ...(mitKeller ? { untergeschoss: keller } : {}),
})
const imPolygon = (x: number, z: number, poly: { x: number; z: number }[]) => {
  let drin = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j]
    if ((a.z > z) !== (b.z > z) && x < ((b.x - a.x) * (z - a.z)) / (b.z - a.z) + a.x) drin = !drin
  }
  return drin
}
describe('Keller-Ring (Hang, Keller ragt über das Erdgeschoss hinaus)', () => {
  const ohne = generateCADModel(haus(false), 'mj-uniconnect')
  const mit = generateCADModel(haus(true), 'mj-uniconnect')
  const ring = mit.fields.filter((f) => f.id.startsWith('ub-'))
  it('zusätzliche Felder mit Kennung und Warnung KELLER_RING; Hauptgerüst behält seine Lagen', () => {
    expect(ring.length).toBeGreaterThan(0)
    expect(mit.warnings.some((w) => w.code === 'KELLER_RING')).toBe(true)
    expect(mit.fields.length - ring.length).toBeLessThanOrEqual(ohne.fields.length)
    expect(mit.levels.slice(0, ohne.levels.length).map((l) => l.topY)).toEqual(ohne.levels.map((l) => l.topY))
  })
  it('der Ring steht außerhalb des Blocks und beginnt am Gelände, nicht auf dem Dach', () => {
    const zentriert = (() => { const m = mit.building.untergeschossKoerper!; return m })()
    ring.forEach((f) => expect(imPolygon(f.positionX, f.positionZ, zentriert)).toBe(false))
    const unterste = Math.min(...mit.levels.filter((l) => l.fields.some((f) => f.id.startsWith('ub-'))).map((l) => l.bottomY))
    expect(unterste).toBeLessThan(-0.9)
  })
  it('oberster Belag des Rings liegt höchstens 1,1 m über der Blockoberkante (±0,00)', () => {
    const top = Math.max(...mit.levels.filter((l) => l.fields.some((f) => f.id.startsWith('ub-'))).map((l) => l.topY).filter((t) => t < 3))
    expect(top).toBeLessThanOrEqual(1.1)
  })
  it('Prüfung: der Ring löst keine neuen Befunde aus und keine roten', () => {
    const codes = (m: typeof mit) => pruefeModell3D(m).befunde.map((x) => x.code)
    expect(codes(mit).filter((c) => !codes(ohne).includes(c))).toEqual([])
    expect(pruefeModell3D(mit).befunde.filter((x) => x.ampel === 'rot')).toEqual([])
  })
  it('ohne Hang oder ohne Keller kein Ring', () => {
    expect(generateCADModel(haus(true, false), 'mj-uniconnect').warnings.some((w) => w.code === 'KELLER_RING')).toBe(false)
    expect(ohne.warnings.some((w) => w.code === 'KELLER_RING')).toBe(false)
  })
})
