import { describe, it, expect } from 'vitest'
import { generateCADModel, type BuildingParams } from '@/lib/calculations/cad-engine'
import { pruefeBefehl, planeBefehl } from '@/lib/cad/befehle'
import { planeGeruestBauen } from '@/lib/cad/geruest-text'

const haus: BuildingParams = { lengthM: 12, widthM: 8, heightM: 8, eavesHeightM: 8, roofHeightM: 0, roofForm: 'flachdach', floors: 2, floorHeightsM: [4, 4], windowCount: 0, doorCount: 0, balconyCount: 0 } as BuildingParams
const m = generateCADModel(haus, 'layher-allround')
const roh = (extra: Record<string, unknown> = {}) => ({ befehl: 'geruest_bauen', seite: 'vorne', felder: [{ laenge_m: 3, anzahl: 3 }, { laenge_m: 1, anzahl: 1 }], lagen: null, breite_m: null, anker: null, ...extra })

describe('Gerüst per Text', () => {
  it('liest Feldfolge in Reihenfolge des Satzes', () => {
    const p = pruefeBefehl(roh())
    expect(p.ok).toBe(true)
    if (p.ok && p.befehl.befehl === 'geruest_bauen') expect(p.befehl.gruppen).toEqual([{ laengeM: 3, anzahl: 3 }, { laengeM: 1, anzahl: 1 }])
  })
  it('lehnt unplausible Werte ab', () => {
    expect(pruefeBefehl(roh({ felder: [] })).ok).toBe(false)
    expect(pruefeBefehl(roh({ felder: [{ laenge_m: 9, anzahl: 1 }] })).ok).toBe(false)
    expect(pruefeBefehl(roh({ felder: [{ laenge_m: 3, anzahl: 0 }] })).ok).toBe(false)
    expect(pruefeBefehl(roh({ seite: 'oben' })).ok).toBe(false)
    expect(pruefeBefehl(roh({ lagen: 99 })).ok).toBe(false)
  })
  it('plant je Feld eine Platzierung mit genau den genannten Längen, nacheinander ohne Lücke', () => {
    const p = pruefeBefehl(roh()); if (!p.ok || p.befehl.befehl !== 'geruest_bauen') throw new Error('x')
    const plan = planeGeruestBauen(p.befehl, m)
    expect(plan.ok).toBe(true); if (!plan.ok) return
    expect(plan.aktion.felder.map((f) => f.feld?.feldlaengeM)).toEqual([3, 3, 3, 1])
    const xs = plan.aktion.felder.map((f) => f.positionX)
    expect(xs[1] - xs[0]).toBeCloseTo(3, 2); expect(xs[2] - xs[1]).toBeCloseTo(3, 2); expect(xs[3] - xs[2]).toBeCloseTo(2, 2)
    expect(plan.vorschau).toContain('3 × 3 m + 1 × 1 m = 10 m')
  })
  it('lehnt ab, wenn die Felder länger sind als die Seite', () => {
    const p = pruefeBefehl(roh({ felder: [{ laenge_m: 4, anzahl: 4 }] })); if (!p.ok || p.befehl.befehl !== 'geruest_bauen') throw new Error('x')
    const plan = planeGeruestBauen(p.befehl, m)
    expect(plan.ok).toBe(false)
  })
  it('setzt Anker nur am Anfang und Ende in jeder 2. Lage und benennt das als Annahme', () => {
    const p = pruefeBefehl(roh({ lagen: 4, anker: { anfang: true, ende: true } })); if (!p.ok || p.befehl.befehl !== 'geruest_bauen') throw new Error('x')
    const plan = planeGeruestBauen(p.befehl, m)
    expect(plan.ok).toBe(true); if (!plan.ok) return
    expect(plan.aktion.anker).toHaveLength(4)
    expect(plan.vorschau).toContain('Annahme')
    const x0 = plan.aktion.felder[0].positionX, x3 = plan.aktion.felder[3].positionX
    expect(plan.aktion.anker.filter((a) => Math.abs(a.positionX - x0) < 0.01)).toHaveLength(2)
    expect(plan.aktion.anker.filter((a) => Math.abs(a.positionX - x3) < 0.01)).toHaveLength(2)
  })
  it('läuft über planeBefehl wie die anderen Befehle und verlangt ein Modell', () => {
    const p = pruefeBefehl(roh()); if (!p.ok) throw new Error('x')
    const ok = planeBefehl(p.befehl, m as never, { auswahlIds: [], gebaeude: haus })
    expect(ok.ok).toBe(true)
    expect(planeBefehl(p.befehl, null, { auswahlIds: [], gebaeude: haus }).ok).toBe(false)
  })
})
