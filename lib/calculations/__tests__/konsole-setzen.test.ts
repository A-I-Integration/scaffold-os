// Konsole von Hand setzen: wählbare Länge entlang der Wand, Drehung parallel zur Fassade (Rechteck und Umriss), Länge bleibt in der Projektdatei erhalten.
import { describe, it, expect } from 'vitest'
import { generateCADModel, addManualPlacement, feldRahmen, type BuildingParams, type ManualPlacement } from '@/lib/calculations/cad-engine'
import { platzierungAusTreffer } from '@/lib/calculations/cad-platzierung'
import { leseHandarbeit } from '@/lib/cad/projektdatei'

const basis = (o: Partial<BuildingParams>) => ({ lengthM: 12, widthM: 9, heightM: 8, floors: 2, floorHeightsM: [], windowCount: 0, doorCount: 0, balconyCount: 0, overhangM: 0.3, setbackM: 0, roofForm: 'flachdach', sides: { front: true, back: true, left: true, right: true }, ...o }) as unknown as BuildingParams
const formen: [string, BuildingParams][] = [
  ['Rechteck', basis({})],
  ['Umriss (L-Form)', basis({ umriss: [{ x: 0, z: 0 }, { x: 12, z: 0 }, { x: 12, z: 9 }, { x: 6, z: 9 }, { x: 6, z: 12 }, { x: 0, z: 12 }] })],
]
const norm = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))

describe('Konsole – Länge', () => {
  const m = generateCADModel(basis({}), 'layher-allround')
  const bauen = (laengeM?: number) => {
    const pl = { id: 'manual-console-t', ...platzierungAusTreffer(m, 'console', [1, 3, 1], 'front', 1), ...(laengeM ? { laengeM } : {}) } as ManualPlacement
    const kopie = JSON.parse(JSON.stringify(m))
    const n0 = kopie.components3D.length
    return addManualPlacement(kopie, pl).components3D.slice(n0).find((x) => x.id === 'manual-console-t')!
  }
  it('ohne Angabe 0,73 m wie bisher', () => {
    const c = bauen()
    expect(c.scale[0]).toBe(0.73)
    expect(c.name).toBe('Konsole 0,73m (manuell)')
  })
  it('gewählte Länge bestimmt Maß und Name', () => {
    const c = bauen(1.5)
    expect(c.scale[0]).toBe(1.5)
    expect(c.scale[2]).toBe(0.3)
    expect(c.name).toBe('Konsole 1,5m (manuell)')
  })
})

for (const [name, b] of formen) {
  describe(`Konsole setzen – ${name}`, () => {
    const m = generateCADModel(b, 'layher-allround')
    const felder = m.fields.filter((f) => f.levelIndex === 1 && !f.isCorner)
    it('liegt parallel zur Fassade des getroffenen Feldes, auch ohne Seite/Lage', () => {
      expect(felder.length).toBeGreaterThan(0)
      for (const f of felder) {
        for (const ohne of [false, true]) {
          const klick: [number, number, number] = [f.positionX, f.positionY + 1, f.positionZ]
          const pl = platzierungAusTreffer(m, 'console', klick, ohne ? ('' as ManualPlacement['side']) : f.side, ohne ? -1 : f.levelIndex)
          const kopie = JSON.parse(JSON.stringify(m))
          const n0 = kopie.components3D.length
          const c = addManualPlacement(kopie, { id: 'manual-console-t', ...pl, laengeM: 1.2 } as ManualPlacement).components3D.slice(n0).find((x) => x.id === 'manual-console-t')!
          const rf = feldRahmen(f, m.building)
          // Länge der Konsole (lokale x-Achse) liegt entlang der Fassade; bei Rechteck-Seiten links/rechts fehlt die Kantendrehung, dort kommt die 90°-Drehung aus der Seite
          const d = Math.abs(norm(c.rotation[1] - rf.yaw)) % Math.PI
          const soll = (f.side === 'left' || f.side === 'right') && f.kante === undefined ? Math.PI / 2 : 0
          expect(Math.min(Math.abs(d - soll), Math.abs(d - soll - Math.PI), Math.abs(d - soll + Math.PI)) < 0.01, `${f.id} ${ohne ? 'ohne' : 'mit'} Seite/Lage: Drehung ${d.toFixed(3)}, soll ${soll.toFixed(3)}`).toBe(true)
        }
      }
    })
  })
}

describe('Konsole – Projektdatei', () => {
  const roh = (laengeM: unknown) => ({ platzierungen: [{ id: 'k1', type: 'console', positionX: 1, positionY: 2, positionZ: 3, side: 'front', levelIndex: 1, ...(laengeM === undefined ? {} : { laengeM }) }] })
  it('Länge bleibt erhalten', () => {
    const v: string[] = []
    expect(leseHandarbeit(roh(1.46), v)!.platzierungen[0].laengeM).toBe(1.46)
    expect(v).toEqual([])
  })
  it('ohne Länge unverändert, unsinnige Länge wird verworfen', () => {
    const v: string[] = []
    expect(leseHandarbeit(roh(undefined), v)!.platzierungen[0].laengeM).toBeUndefined()
    const v2: string[] = []
    expect(leseHandarbeit(roh(99), v2)?.platzierungen ?? []).toHaveLength(0)
    expect(v2.length).toBeGreaterThan(0)
  })
})
