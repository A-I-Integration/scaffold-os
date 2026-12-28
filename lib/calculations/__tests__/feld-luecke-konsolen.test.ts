import { describe, it, expect } from 'vitest'
import { calculateFieldDivision, generateCADModel, type BuildingParams } from '../cad-engine'
import { GERUEST_SYSTEME } from '../geruest-systeme'
import { rechteckUmriss } from '../cad-umriss'

const system = GERUEST_SYSTEME.find((s) => s.id === 'mj-uniconnect')!

describe('Große Passfeld-Überstände: ein Feld, Restlücke mit Konsolen und Rohren', () => {
  it('Wand 3,88 m: ein 3,5-m-Feld und 0,38 m Lücke statt 2 × 2,5 m (1,12 m Überstand)', () => {
    const d = calculateFieldDivision(3.88, system)
    expect(d.distribution).toEqual([3.5])
    expect(d.fields).toBe(1)
    expect(d.passfeld).toBeUndefined()
    expect(d.luecke?.lueckeM).toBeCloseTo(0.38, 2)
  })
  it('kleine Überstände bleiben beim Passfeld-Paar (Wand 9,44 m, 6,31 m)', () => {
    for (const l of [9.44, 6.31, 14.38]) {
      const d = calculateFieldDivision(l, system)
      expect(d.luecke).toBeUndefined()
      expect(d.passfeld).toBeDefined()
    }
  })
  it('Wände, die aufgehen, bleiben unverändert', () => {
    const d = calculateFieldDivision(6, system)
    expect(d.distribution).toEqual([3, 3])
    expect(d.luecke).toBeUndefined()
  })
  it('exakt (Nachbargerüst): keine Lücke, Verhalten unverändert', () => {
    expect(calculateFieldDivision(3.88, system, undefined, true).luecke).toBeUndefined()
  })
  it('Umriss-Modell meldet die Lücke als Warnung mit Konsolen und Rohren (irgendeine Seitenlänge im Bereich 3–4,5 m)', () => {
    let gefunden: { type: string; message: string } | undefined
    for (let l = 3; l <= 4.5 && !gefunden; l += 0.01) {
      const b = { lengthM: l, widthM: 8, heightM: 6, eavesHeightM: 6, roofHeightM: 0, roofForm: 'flachdach', floors: 2, floorHeightsM: [3, 3], windowCount: 0, doorCount: 0, balconyCount: 0, overhangM: 0, setbackM: 0, sides: ['front'], umriss: rechteckUmriss(l, 8) } as BuildingParams
      gefunden = generateCADModel(b, 'mj-uniconnect').warnings.find((x) => x.code === 'PASSFELD_LUECKE')
    }
    expect(gefunden?.type).toBe('warning')
    expect(gefunden?.message).toContain('Konsolen und Rohren')
  })
})
