import { describe, it, expect } from 'vitest'
import { generateCADModel, checkCollisions } from '../calculations/cad-engine'

describe('checkCollisions: keine falsche Feldaufteilungs-Meldung', () => {
  it('Rechteckhaus 13,78 × 10,34 m meldet kein FIELD_MISMATCH', () => {
    const b: any = { lengthM: 13.78, widthM: 10.34, heightM: 6.94, eavesHeightM: 5.92, roofHeightM: 1, roofForm: 'satteldach', floors: 2, windowCount: 6, doorCount: 1, setbackM: 0.3, sides: ['front', 'back', 'left', 'right'], overhangM: 0 }
    const m = generateCADModel(b, 'mj-gerust' as any)
    expect(checkCollisions(m).map((w) => w.code)).not.toContain('FIELD_MISMATCH')
  })
})
