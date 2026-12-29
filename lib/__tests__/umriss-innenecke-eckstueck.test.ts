import { describe, it, expect } from 'vitest'
import { generateCADModel, generateScaffoldComponents, type BuildingParams } from '@/lib/calculations/cad-engine'
import { pruefeGeruestUntereinander } from '@/lib/cad/kollision'

const basis = (extra: Partial<BuildingParams>): BuildingParams => ({
  lengthM: 13.78, widthM: 10.34, heightM: 6.94, eavesHeightM: 5.92, roofHeightM: 1, roofForm: 'satteldach', floors: 2, floorHeightsM: [],
  windowCount: 6, doorCount: 1, balconyCount: 0, overhangM: 0, setbackM: 0.3, sides: ['front', 'back', 'left', 'right'], ...extra,
} as BuildingParams)

const UMRISS = [{ x: 0, z: 0 }, { x: 13.78, z: 0 }, { x: 13.78, z: 8.84 }, { x: 10.67, z: 8.84 }, { x: 10.67, z: 10.34 }, { x: 6.31, z: 10.34 }, { x: 6.31, z: 8.84 }, { x: 0, z: 8.84 }]
const L_FORM = [{ x: 0, z: 0 }, { x: 12, z: 0 }, { x: 12, z: 5 }, { x: 5, z: 5 }, { x: 5, z: 10 }, { x: 0, z: 10 }]

describe('Innenecke im Umriss: Eckstück statt Überlappung', () => {
  for (const [name, umriss, innen] of [['Haus mit Vorsprung', UMRISS, 2], ['L-Form', L_FORM, 1]] as const) {
    it(`${name}: ${innen} Eckstück(e) je Lage, keine Durchdringung (auch nicht an den Außenecken)`, () => {
      const m = generateCADModel(basis({ umriss: [...umriss] }), 'layher-allround')
      const teile = generateScaffoldComponents(m)
      const eck = teile.filter((c) => c.id.startsWith('corner-innen-') && c.id.endsWith('-deck'))
      expect(eck.length).toBe(innen * m.levelCount)
      expect(m.warnings.some((w) => w.code === 'UMRISS_INNENECKE_ECKSTUECK')).toBe(true)
      expect(m.warnings.some((w) => w.code === 'UMRISS_INNENECKE')).toBe(false)
      // An der Innenecke darf nichts kollidieren
      const k = pruefeGeruestUntereinander(m.components3D).kollisionen
      expect(k.filter((x) => x.id.includes('corner-innen') || (x.mitId ?? '').includes('corner-innen')).length).toBe(0)
      // Auch an den Außenecken kollidiert der Eckbelag nicht mehr mit einem Passfeld-Überstand
      expect(k.length).toBe(0)
    })
  }
})
