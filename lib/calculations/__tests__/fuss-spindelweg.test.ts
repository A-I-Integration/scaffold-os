import { describe, it, expect } from 'vitest'
import { generateCADModel, fuesseUeberSpindelweg, SPINDEL_80_WEG_M, type BuildingParams, type ScaffoldField } from '../cad-engine'
import { ausgleichAchse, ausgleichHoeheM } from '../abtreppung'
import { findeSystem } from '../geruest-systeme'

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

  it('Ständerachse: zu große Lücke bekommt einen Zusatzrahmen, der Rest Stiel und Spindel (Werte wie am gemeldeten Modell)', () => {
    const sys = findeSystem('layher-allround')!
    const raster = sys.rasterHoeheM
    const a = ausgleichAchse(2.88, 3.0, sys)!
    expect(a.innen.rahmenM).toBeCloseTo(raster, 6)
    expect(a.aussen.rahmenM).toBeCloseTo(raster, 6)
    expect(ausgleichHoeheM(a.innen)).toBeCloseTo(2.88, 2) // Gesamthöhe bleibt die Lücke
    expect(ausgleichHoeheM(a.aussen)).toBeCloseTo(3.0, 2)
    expect(a.innen.spindelM).toBeLessThanOrEqual(0.55)
    expect(a.aussen.spindelM).toBeLessThanOrEqual(0.55)
    // normale Lücke: kein Zusatzrahmen
    const n = ausgleichAchse(0.92, 0.92, sys)!
    expect(n.innen.rahmenM).toBeUndefined()
    expect(ausgleichHoeheM(n.innen)).toBeCloseTo(0.92, 2)
    // innen zu wenig Platz für einen Rahmen: kein Zusatzrahmen (stünde innen im Boden) – der äußere Fuß bleibt für die Prüfung zu lang
    const g = ausgleichAchse(raster - 0.4, raster + 0.9, sys)!
    expect(g.innen.rahmenM).toBeUndefined()
    expect(g.aussen.rahmenM).toBeUndefined()
    expect(g.aussen.spindelM).toBeGreaterThan(0.55)
  })

  it('Umriss-Gebäude am steilen Hang: Zusatzrahmen statt überlanger Spindeln, mit Hinweis auf Aussteifung und Einzelnachweis', () => {
    // Rückseite 6 m tiefer als die Vorderseite: an den Seitenwänden fällt das Gelände innerhalb einzelner Felder stärker als Stiel + Spindel
    const steil = generateCADModel({ ...basis, geruestOptionen: { gelaendeSeiteM: { front: 0, back: -6, left: 0, right: 0 } } } as BuildingParams, 'layher-allround')
    const mitRahmen = steil.fields.filter((f) => [f.fuss?.von, f.fuss?.bis].some((t) => (t?.rahmenM ?? 0) > 0))
    expect(mitRahmen.length).toBeGreaterThan(0)
    const hinweis = steil.warnings.find((w) => w.code === 'HANG_ZUSATZRAHMEN')!
    expect(hinweis).toBeDefined()
    expect(hinweis.type).toBe('warning')
    expect(hinweis.message).toContain('Einzelnachweis')
    expect(hinweis.message).toContain('Horizontalstrebe')
    // Bauteile: je Achse mit Zusatzrahmen genau ein Rahmen-Bauteil; Fußplatte liegt um die Gesamthöhe unter der Rahmenunterkante
    const zr = steil.components3D.filter((c) => c.id.startsWith('zusatzrahmen-'))
    expect(zr.length).toBeGreaterThan(0)
    zr.forEach((c) => { expect(c.type).toBe('frame'); expect(c.scale[1]).toBeGreaterThan(1.9) })
    const f = mitRahmen[0]
    const lage = steil.levels.find((l) => l.fields.some((x) => x.id === f.id))!
    const teil = ((f.fuss!.von?.rahmenM ?? 0) > 0 ? f.fuss!.von : f.fuss!.bis)!
    const platten = steil.components3D.filter((c) => c.id.startsWith(`spindel-${f.id}-`) && !c.id.endsWith('-aussen'))
    expect(platten.some((p) => Math.abs(p.position[1] - (lage.bottomY - ausgleichHoeheM(teil) - 0.02)) < 0.011)).toBe(true)
    // Prüfung: was mit Zusatzrahmen lösbar ist, steht nicht mehr als schwebend in der Liste; Rest wird weiter gemeldet
    const im = fuesseUeberSpindelweg(steil.fields)
    expect(steil.warnings.some((w) => w.code === 'HANG_FUSS_SCHWEBT')).toBe(im.fuesse > 0)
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
