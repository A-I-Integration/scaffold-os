import { describe, it, expect } from 'vitest'
import { generateCADModel, fuesseUeberSpindelweg, SPINDEL_80_WEG_M, type BuildingParams, type ScaffoldField } from '../cad-engine'

const feld = (id: string, fuss: ScaffoldField['fuss'], kante = 0, index = 0): ScaffoldField => ({ id, index, lengthM: 2.5, widthM: 0.73, positionX: 0, positionY: 0, positionZ: 0, side: 'front', levelIndex: 0, isCorner: false, kante, yaw: 0, fuss } as ScaffoldField)
const t = (stielM: number, spindelM: number) => ({ stielM, spindelM, spindel80: spindelM > 0.41 })

describe('Füße über dem Spindelweg', () => {
  it('zählt je Ständer und nennt die Felder mit dem größten Auszug zuerst (Werte wie am gemeldeten Modell)', () => {
    const r = fuesseUeberSpindelweg([
      feld('a', { ...t(1.5, 0.81), von: t(1.5, 0.81), bis: t(1.5, 0.44), vonAussen: t(1.5, 0.81), bisAussen: t(1.5, 0.44) }, 1, 3),
      feld('b', { ...t(1.5, 1.38), von: t(1.5, 1.38), bis: t(0.5, 0.42), vonAussen: t(1.5, 1.5), bisAussen: t(0.5, 0.42) }, 7, 17),
      feld('c', { ...t(0.5, 0.3), von: t(0.5, 0.3), bis: t(0.5, 0.55) }, 2, 0), // genau am Grenzwert: zulässig
      feld('d', undefined),
    ])
    expect(r.fuesse).toBe(4)
    expect(r.felder.map((f) => f.id)).toEqual(['b', 'a'])
    expect(r.felder[0].maxSpindelM).toBeCloseTo(1.5, 6)
    expect(r.maxLueckeM).toBeCloseTo(3, 6)
  })

  it('ohne Einzelangaben zählt der Fuß des Feldes', () => {
    expect(fuesseUeberSpindelweg([feld('x', t(1.5, 0.9))]).fuesse).toBe(1)
    expect(fuesseUeberSpindelweg([feld('y', t(1.5, 0.4))]).fuesse).toBe(0)
    expect(SPINDEL_80_WEG_M).toBe(0.55)
  })

  const umriss = [{ x: 0, z: 0 }, { x: 13.78, z: 0 }, { x: 13.78, z: 8.68 }, { x: 9.42, z: 8.68 }, { x: 9.42, z: 10.18 }, { x: 3.11, z: 10.18 }, { x: 3.11, z: 8.84 }, { x: 0, z: 8.84 }]
  const basis: BuildingParams = {
    lengthM: 13.78, widthM: 10.34, heightM: 6.94, eavesHeightM: 6.94, roofHeightM: 0, roofForm: 'flachdach',
    floors: 2, floorHeightsM: [3.5, 3.44], windowCount: 0, doorCount: 0, balconyCount: 0, overhangM: 0, setbackM: 0,
    sides: ['front', 'back', 'left', 'right'], umriss,
  }

  it('Umriss-Gebäude am steilen Hang: Regelprüfung meldet schwebende Ständer als Fehler', () => {
    // Rückseite 6 m tiefer als die Vorderseite: an den Seitenwänden fällt das Gelände innerhalb einzelner Felder stärker als Stiel + Spindel
    const steil = generateCADModel({ ...basis, geruestOptionen: { gelaendeSeiteM: { front: 0, back: -6, left: 0, right: 0 } } } as BuildingParams, 'layher-allround')
    const im = fuesseUeberSpindelweg(steil.fields)
    expect(im.fuesse).toBeGreaterThan(0)
    const meldung = steil.warnings.find((w) => w.code === 'HANG_FUSS_SCHWEBT')!
    expect(meldung).toBeDefined()
    expect(meldung.type).toBe('error')
    expect(meldung.message).toContain(`${im.fuesse} Ständer an ${im.felder.length} Feld(ern)`)
    expect(meldung.message).toContain(`Kante ${(im.felder[0].kante ?? 0) + 1} Feld ${im.felder[0].index + 1}`)
    expect(meldung.fieldId).toBe(im.felder[0].id)
  })

  it('Umriss-Gebäude am flachen Hang: Füße reichen, keine Meldung', () => {
    const flach = generateCADModel({ ...basis, geruestOptionen: { gelaendeSeiteM: { front: 0, back: -4, left: 0, right: -4 } } } as BuildingParams, 'layher-allround')
    expect(flach.fields.some((f) => f.fuss)).toBe(true)
    expect(fuesseUeberSpindelweg(flach.fields).fuesse).toBe(0)
    expect(flach.warnings.some((w) => w.code === 'HANG_FUSS_SCHWEBT')).toBe(false)
  })

  it('ebenes Gelände: keine Meldung', () => {
    const eben = generateCADModel(basis, 'layher-allround')
    expect(eben.warnings.some((w) => w.code === 'HANG_FUSS_SCHWEBT')).toBe(false)
  })
})
