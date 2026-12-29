import { describe, it, expect } from 'vitest'
import { generateCADModel, type BuildingParams } from '@/lib/calculations/cad-engine'
import { buildTopologyGraph, pruefeKnotenIsolation } from '@/lib/calculations/topology-graph'

const basis = (extra: Partial<BuildingParams>): BuildingParams => ({
  lengthM: 13.78, widthM: 10.34, heightM: 6.94, eavesHeightM: 5.92, roofHeightM: 1, roofForm: 'satteldach', floors: 2, floorHeightsM: [],
  windowCount: 6, doorCount: 1, balconyCount: 0, overhangM: 0, setbackM: 0.3, sides: ['front', 'back', 'left', 'right'], ...extra,
} as BuildingParams)

const UMRISS = [{ x: 0, z: 0 }, { x: 13.78, z: 0 }, { x: 13.78, z: 8.84 }, { x: 10.67, z: 8.84 }, { x: 10.67, z: 10.34 }, { x: 6.31, z: 10.34 }, { x: 6.31, z: 8.84 }, { x: 0, z: 8.84 }]

describe('Knoten-Graph: gedrehte Querriegel', () => {
  it('Rechteck-Haus: auch an den Seiten links/rechts hängen alle Knoten an Querriegeln (früher 40 von 88 „isoliert“)', () => {
    const g = buildTopologyGraph(generateCADModel(basis({}), 'layher-allround'))
    expect(pruefeKnotenIsolation(g)).toHaveLength(0)
  })
  it('Haus mit Umriss: Knoten an gedrehten Kanten werden angebunden', () => {
    const g = buildTopologyGraph(generateCADModel(basis({ umriss: UMRISS }), 'layher-allround'))
    expect(pruefeKnotenIsolation(g).length).toBeLessThan(10)
  })
})
