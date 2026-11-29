import { describe, it, expect } from 'vitest'
import { makerZuGebaeude, pruefeMakerEingabe, makerGewicht, type MakerEingabe } from '../maker'
import { generateCADModel } from '@/lib/calculations/cad-engine'
import { STANDARD_SYSTEM_ID, findeSystem } from '@/lib/calculations/geruest-systeme'

const sys = findeSystem(STANDARD_SYSTEM_ID)!
const basis: MakerEingabe = { systemId: STANDARD_SYSTEM_ID, laengeM: 10, tiefeM: 8, hoeheM: 6, seiten: ['front', 'left'], breiteM: sys.rahmenBreitenM[0], treppe: true }

describe('Gerüst-Maker', () => {
  it('gültige Eingabe: keine Meldung, Modell mit Feldern nur an gewählten Seiten', () => {
    expect(pruefeMakerEingabe(basis)).toEqual([])
    const m = generateCADModel(makerZuGebaeude(basis), basis.systemId, basis.breiteM)
    expect(m.fieldCount).toBeGreaterThan(0)
    const seiten = new Set(m.fields.map((f) => f.side))
    expect([...seiten].sort()).toEqual(['front', 'left'])
  })
  it('weitere Seite → mehr Felder', () => {
    const a = generateCADModel(makerZuGebaeude(basis), basis.systemId, basis.breiteM).fieldCount
    const b = generateCADModel(makerZuGebaeude({ ...basis, seiten: ['front', 'left', 'back', 'right'] }), basis.systemId, basis.breiteM).fieldCount
    expect(b).toBeGreaterThan(a)
  })
  it('Treppe aus → keine Treppenbauteile', () => {
    const mit = generateCADModel(makerZuGebaeude(basis), basis.systemId, basis.breiteM).components3D.filter((c) => c.type === 'stair').length
    const ohne = generateCADModel(makerZuGebaeude({ ...basis, treppe: false }), basis.systemId, basis.breiteM).components3D.filter((c) => c.type === 'stair').length
    expect(mit).toBeGreaterThan(0)
    expect(ohne).toBe(0)
  })
  it('meldet unbrauchbare Eingaben', () => {
    expect(pruefeMakerEingabe({ ...basis, seiten: [] }).length).toBe(1)
    expect(pruefeMakerEingabe({ ...basis, hoeheM: 0 }).length).toBe(1)
    expect(pruefeMakerEingabe({ ...basis, laengeM: NaN }).length).toBe(1)
    expect(pruefeMakerEingabe({ ...basis, breiteM: 9.99 }).length).toBe(1)
    expect(pruefeMakerEingabe({ ...basis, systemId: 'gibt-es-nicht' }).length).toBeGreaterThan(0)
  })
  it('Gewicht: Positionen ohne Gewicht zählen nicht mit', () => {
    expect(makerGewicht([{ quantity: 2, weightKg: 10 }, { quantity: 5, weightKg: 0 }])).toEqual({ kg: 20, ohneGewicht: 1 })
  })
})
