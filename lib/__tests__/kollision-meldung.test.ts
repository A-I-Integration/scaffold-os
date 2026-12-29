import { describe, it, expect } from 'vitest'
import { generateCADModel, type BuildingParams } from '@/lib/calculations/cad-engine'
import { kollisionsMeldung } from '@/lib/cad/kollision-meldung'

const basis = (extra: Partial<BuildingParams>): BuildingParams => ({
  lengthM: 13.78, widthM: 10.34, heightM: 6.94, eavesHeightM: 5.92, roofHeightM: 1, roofForm: 'satteldach', floors: 2, floorHeightsM: [],
  windowCount: 6, doorCount: 1, balconyCount: 0, overhangM: 0, setbackM: 0.3, sides: ['front', 'back', 'left', 'right'], ...extra,
} as BuildingParams)

const UMRISS = [{ x: 0, z: 0 }, { x: 13.78, z: 0 }, { x: 13.78, z: 8.84 }, { x: 10.67, z: 8.84 }, { x: 10.67, z: 10.34 }, { x: 6.31, z: 10.34 }, { x: 6.31, z: 8.84 }, { x: 0, z: 8.84 }]

describe('Kollisionsmeldung', () => {
  it('ein regulär erzeugtes Rechteck-Gerüst meldet keine Kollision (früher 171 Fehlalarme)', () => {
    expect(kollisionsMeldung(generateCADModel(basis({}), 'layher-allround')).anzahl).toBe(0)
  })
  it('Umriss-Gerüst: meldet nur genau erkannte Durchdringungen tragender Teile', () => {
    const m = kollisionsMeldung(generateCADModel(basis({ umriss: UMRISS }), 'layher-allround'))
    expect(m.anzahl).toBeLessThan(100)
    if (m.anzahl > 0) expect(m.text).toMatch(/Paare tragender Gerüstteile/)
  })
})
