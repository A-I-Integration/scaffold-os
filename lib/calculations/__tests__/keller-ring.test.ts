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

// Echte Kontur aus dem Plan (Leithner, Hang): Das Untergeschoss liegt mit mehreren Kanten innerhalb des Erdgeschoss-Grundrisses (Innenhof, zurückgesetzte Wände);
// nur der vorstehende Block vorne links ragt darüber hinaus. Kanten innerhalb des Grundrisses sind von außen nicht erreichbar und bekommen keinen Ring.
describe('Keller-Ring mit der echten Kontur (Untergeschoss teilweise innerhalb des Erdgeschosses)', () => {
  const ug = [{x:-8.26,z:-6.91},{x:-4.3,z:-6.91},{x:-4.3,z:-5.41},{x:1.85,z:-5.41},{x:1.85,z:-5.16},{x:-1.65,z:-5.16},{x:-1.65,z:0.4},{x:1.85,z:0.4},{x:1.85,z:3.03},{x:-2.38,z:3.03},{x:-2.38,z:4.35},{x:-4.3,z:4.35},{x:-4.3,z:7.11},{x:-11.03,z:7.11},{x:-11.03,z:3.03},{x:-11.36,z:3.03},{x:-11.36,z:-5.41},{x:-8.26,z:-5.41}]
  const prof = (a: number[][]) => a.map(([posM, hoeheM]) => ({ posM, hoeheM }))
  const front = prof([[0.98,-1.02],[1.96,-0.88],[2.95,-0.73],[3.93,-0.59],[4.91,-0.44],[5.89,-0.29],[6.87,-0.15],[7.86,-0.09],[8.84,-0.08],[9.82,-0.08],[10.8,-0.07],[11.78,-0.06],[12.76,-0.06],[13.75,0.43]])
  const back = prof([[0,-2.45],[1.01,-2.28],[2.02,-2.1],[3.04,-1.92],[4.05,-1.74],[5.06,-1.56],[6.07,-1.38],[7.08,-1.2],[8.09,-1.02],[9.1,-0.84],[10.11,-0.66],[11.12,-0.48],[12.13,-0.3],[13.14,0.39]])
  const echt: BuildingParams = { ...haus(false), overhangM: 0, geruestOptionen: { pultNiedrigeSeite: 'front', gelaendeProfilM: { front, back } } as never, untergeschoss: ug }
  const m = generateCADModel(echt, 'mj-uniconnect')
  const ring = m.fields.filter((f) => f.id.startsWith('ub-'))
  it('nur Kanten außerhalb des Erdgeschoss-Grundrisses werden berücksichtigt (5 von 18), keine Felder im Gebäude', () => {
    expect(m.warnings.find((w) => w.code === 'KELLER_RING')?.message).toMatch(/um 5 Außenwand/)
    ring.forEach((f) => expect(imPolygon(f.positionX, f.positionZ, m.building.umriss!)).toBe(false))
  })
  it('der Ring entsteht nur dort, wo der Block mindestens eine Lage über dem Gelände steht; ohne Treppe', () => {
    expect(ring.length).toBeGreaterThan(0)
    expect(ring.length).toBeLessThanOrEqual(4)
    expect(m.components3D.some((c) => c.id.startsWith('ub-') && /stair|treppe/i.test(`${c.type}${c.name}`))).toBe(false)
  })
})
