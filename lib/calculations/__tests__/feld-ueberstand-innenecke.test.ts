// Passen die Systemfelder nicht genau auf eine Kante (kürzestes Feld länger als die Kante), steht die Reihe über.
// Der Überstand gehört zur freien Seite (Außenecke) und nie in eine Innenecke.
import { describe, it, expect } from 'vitest'
import { generateCADModel, type BuildingParams } from '../cad-engine'
import { normalisiereUmriss, zentriereUmriss, umrissKanten, umrissEcken, geruestEckpunkt } from '../cad-umriss'

const basis: BuildingParams = {
  lengthM: 13.78, widthM: 10.34, heightM: 6.94, eavesHeightM: 6.94, roofHeightM: 0, roofForm: 'flachdach',
  floors: 2, floorHeightsM: [3.5, 3.44], windowCount: 0, doorCount: 0, balconyCount: 0, overhangM: 0, setbackM: 0, sides: ['front'],
}
// Rechteck 13,78 × 8,7 mit 1,5 m tiefem Vorsprung (4,36 m breit) an der Rückseite
const vorsprung = [{ x: 3.11, z: -1.5 }, { x: 7.47, z: -1.5 }, { x: 7.47, z: 0 }, { x: 13.78, z: 0 }, { x: 13.78, z: 8.68 }, { x: 0, z: 8.84 }, { x: 0, z: 0 }, { x: 3.11, z: 0 }]
const lForm = [{ x: 0, z: 0 }, { x: 12, z: 0 }, { x: 12, z: 4 }, { x: 5, z: 4 }, { x: 5, z: 9 }, { x: 0, z: 9 }]

function pruefe(umriss: { x: number; z: number }[], systemId: string) {
  const m = generateCADModel({ ...basis, umriss } as BuildingParams, systemId)
  const k = umrissKanten(zentriereUmriss(normalisiereUmriss(umriss)))
  const e = umrissEcken(k)
  const n = k.length
  const ep = k.map((kk, i) => geruestEckpunkt(kk, k[(i + 1) % n], 0.3)!)
  const ergebnisse: { kante: number; ueberInnenecke: number; ueberStart: number; reihe: number }[] = []
  k.forEach((kk, i) => {
    const st = ep[(i - 1 + n) % n], en = ep[i]
    const reihe = m.fields.filter((f) => f.levelIndex === 0 && f.kante === i).sort((a, b) => a.index - b.index)
    if (!reihe.length) return
    const entlang = (x: number, z: number) => (x - st.x) * kk.u[0] + (z - st.z) * kk.u[1]
    const laenge = (en.x - st.x) * kk.u[0] + (en.z - st.z) * kk.u[1]
    const mitte = (f: typeof reihe[number]) => entlang(f.positionX, f.positionZ)
    const von = Math.min(...reihe.map((f) => mitte(f) - f.lengthM / 2))
    const bis = Math.max(...reihe.map((f) => mitte(f) + f.lengthM / 2))
    ergebnisse.push({ kante: i, ueberInnenecke: e[i].konvex ? 0 : bis - laenge, ueberStart: von < 0 ? -von : 0, reihe: reihe.length })
  })
  return { ergebnisse, k, e, n }
}

describe('Überstand der Feldreihe geht zur freien Seite', () => {
  for (const [name, umriss, sys] of [['Vorsprung, Uni-Connect (2,5/3,0/3,5 m)', vorsprung, 'mj-uniconnect'], ['L-Form, Uni-Connect', lForm, 'mj-uniconnect'], ['Vorsprung, Layher Allround', vorsprung, 'layher-allround']] as const) {
    it(`${name}: kein Feld ragt über eine Innenecke hinaus, wenn der Anfang eine Außenecke ist`, () => {
      const { ergebnisse, e, n } = pruefe(umriss as never, sys)
      expect(ergebnisse.length).toBeGreaterThan(0)
      for (const r of ergebnisse) {
        const endInnen = !e[r.kante].konvex
        const startAussen = e[(r.kante - 1 + n) % n].konvex
        if (endInnen && startAussen) expect(r.ueberInnenecke, `Kante ${r.kante + 1}`).toBeLessThanOrEqual(0.01)
      }
    })
  }

  it('kurze Seite am Vorsprung (1,5 m): das 2,5-m-Feld ragt nur zur Außenecke hinaus', () => {
    const { ergebnisse, e, n, k } = pruefe(vorsprung as never, 'mj-uniconnect')
    const kurze = ergebnisse.filter((r) => r.reihe === 1 && k[r.kante].laengeM < 2)
    expect(kurze.length).toBe(2)
    for (const r of kurze) {
      const endInnen = !e[r.kante].konvex, startAussen = e[(r.kante - 1 + n) % n].konvex
      if (endInnen && startAussen) expect(r.ueberInnenecke).toBeLessThanOrEqual(0.01)
    }
  })

  it('Rechteck bleibt unverändert: Reihen beginnen an der Ecke', () => {
    const rechteck = [{ x: 0, z: 0 }, { x: 10, z: 0 }, { x: 10, z: 8 }, { x: 0, z: 8 }]
    const { ergebnisse } = pruefe(rechteck as never, 'mj-uniconnect')
    for (const r of ergebnisse) expect(r.ueberStart).toBeLessThanOrEqual(0.01)
  })
})
