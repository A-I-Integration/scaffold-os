import { describe, it, expect } from 'vitest'
import { vereinigeGeschosse, fangeKoordinaten, gleicheUmrisse } from '../geschoss-umriss'
import { kantenHoehenAusGeschossen } from '../kanten-hoehen-aus-geschossen'

const rect = (x0: number, z0: number, x1: number, z1: number) => [{ x: x0, z: z0 }, { x: x1, z: z0 }, { x: x1, z: z1 }, { x: x0, z: z1 }]

describe('vereinigeGeschosse', () => {
  it('ein Rechteck bleibt ein Rechteck mit einer Höhe', () => {
    const r = vereinigeGeschosse([{ name: 'EG', obenM: 3, umriss: rect(0, 0, 10, 8) }])
    expect(r.ok).toBe(true)
    if (r.ok) { expect(r.umriss).toHaveLength(4); expect(r.kantenHoeheM.every((h) => h === 3)).toBe(true) }
  })
  it('EG breiter als OG: Kanten des Anbaus niedriger, Hauptbau hoch, Fläche stimmt', () => {
    const r = vereinigeGeschosse([
      { name: 'EG', obenM: 3, umriss: rect(0, 0, 14, 8) },
      { name: 'OG', obenM: 6, umriss: rect(0, 0, 10, 8) },
    ])
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.hoechsteM).toBe(6)
    expect(r.umriss).toHaveLength(6) // Rechteck mit Stufe: 4 Ecken + 2 durch die Höhenstufe
    expect(new Set(r.kantenHoeheM)).toEqual(new Set([3, 6]))
    let fl = 0
    r.umriss.forEach((a, i) => { const b = r.umriss[(i + 1) % r.umriss.length]; fl += a.x * b.z - b.x * a.z })
    expect(Math.abs(fl / 2)).toBeCloseTo(14 * 8, 5)
  })
  it('Garage im UG ragt vor: bekommt ihre eigene Höhe', () => {
    const r = vereinigeGeschosse([
      { name: 'UG', obenM: 2.7, umriss: [...rect(0, 0, 10, 8), ] },
      { name: 'Garage', obenM: 2.7, umriss: rect(0, 8, 6, 13) },
      { name: 'EG', obenM: 5.8, umriss: rect(0, 0, 10, 8) },
    ])
    expect(r.ok).toBe(true)
    if (r.ok) { expect(r.umriss).toHaveLength(7) // L-Form (6 Ecken) + 1 Punkt, wo sich die Höhe an der geraden Außenkante ändert
      expect(r.hoechsteM).toBe(5.8) }
  })
  it('schräge Kante: Fehlertext statt falschem Ergebnis', () => {
    const r = vereinigeGeschosse([{ name: 'X', obenM: 3, umriss: [{ x: 0, z: 0 }, { x: 10, z: 0 }, { x: 5, z: 6 }] }])
    expect(r.ok).toBe(false)
  })
})

// Echte Werte aus dem Einreichplan (Vektor-Import): EG und OG, Kanten um bis zu 8 cm schief, OG um 3,6 m kürzer (Terrasse OG)
const PLAN_EG = [{ x: -8.54, z: -7.11 }, { x: -4.18, z: -7.11 }, { x: -4.18, z: -5.61 }, { x: 2.13, z: -5.53 }, { x: 2.13, z: 3.15 }, { x: -11.65, z: 3.23 }, { x: -11.65, z: -5.61 }, { x: -8.54, z: -5.61 }]
const PLAN_OG = [{ x: -8.54, z: -7.11 }, { x: -4.15, z: -7.11 }, { x: -4.15, z: -5.61 }, { x: -1.51, z: -5.61 }, { x: -1.51, z: 3.23 }, { x: -11.65, z: 3.23 }, { x: -11.65, z: -5.61 }, { x: -8.54, z: -5.61 }]

describe('Plan mit leicht schiefen Linien und Rücksprung (Terrasse OG)', () => {
  const geschosse = [{ name: 'EG', obenM: 2.95, umriss: PLAN_EG }, { name: 'OG', obenM: 5.92, umriss: PLAN_OG }]
  it('wird trotz 8 cm Abweichung vereinigt und an der Stufe geteilt', () => {
    const r = vereinigeGeschosse(geschosse)
    expect(r.ok).toBe(true)
    if (!r.ok) return
    // 8 Ecken des EG + 2 Teilungspunkte, wo das OG endet (Nord- und Südkante)
    expect(r.umriss).toHaveLength(10)
    expect(r.hinweise.join(' ')).toMatch(/cm/)
    // jede Kante ist achsparallel
    r.umriss.forEach((a, i) => { const b = r.umriss[(i + 1) % r.umriss.length]; expect(Math.abs(a.x - b.x) < 0.005 || Math.abs(a.z - b.z) < 0.005).toBe(true) })
  })
  it('Terrassenseite endet am Erdgeschoss, die Wände unter dem OG gehen bis zur Gebäudehöhe', () => {
    const r = vereinigeGeschosse(geschosse)
    if (!r.ok) throw new Error(r.fehler)
    const h = kantenHoehenAusGeschossen(r.umriss, geschosse, 6.94)!
    expect(h).not.toBeNull()
    r.umriss.forEach((a, i) => {
      const b = r.umriss[(i + 1) % r.umriss.length]
      const mx = (a.x + b.x) / 2
      // alles östlich der Stufe (x > -1,51) liegt nur unter dem Erdgeschoss
      if (mx > -1.4) expect(h[i]).toBe(2.95)
      else expect(h[i]).toBe(6.94)
    })
  })
  it('Echte Schrägen (mehr als 12 cm Versatz) bleiben ein Fehler', () => {
    const r = vereinigeGeschosse([{ name: 'X', obenM: 3, umriss: [{ x: 0, z: 0 }, { x: 10, z: 0 }, { x: 10, z: 8 }, { x: 0, z: 8.5 }] }])
    expect(r.ok).toBe(false)
  })
})

describe('fangeKoordinaten', () => {
  it('der Wert des zuerst genannten Geschosses gilt', () => {
    const { geschosse, maxVerschiebungM } = fangeKoordinaten([
      { name: 'EG', obenM: 3, umriss: [{ x: 0, z: 0 }, { x: 10, z: 0 }, { x: 10, z: 8 }] },
      { name: 'OG', obenM: 6, umriss: [{ x: 0.05, z: 0 }, { x: 9.95, z: 0 }, { x: 9.95, z: 8 }] },
    ])
    expect(geschosse[1].umriss.map((q) => q.x)).toEqual([0, 10, 10])
    expect(maxVerschiebungM).toBeCloseTo(0.05, 5)
  })
  it('weit auseinanderliegende Linien bleiben getrennt', () => {
    const { geschosse } = fangeKoordinaten([{ name: 'A', obenM: 3, umriss: [{ x: 0, z: 0 }, { x: 0.2, z: 0 }, { x: 0.2, z: 5 }] }])
    expect(geschosse[0].umriss.map((q) => q.x)).toEqual([0, 0.2, 0.2])
  })
})

describe('gleicheUmrisse', () => {
  it('gleich innerhalb von 15 cm, sonst nicht', () => {
    expect(gleicheUmrisse(PLAN_EG, PLAN_EG.map((q) => ({ x: q.x + 0.1, z: q.z })))).toBe(true)
    expect(gleicheUmrisse(PLAN_EG, PLAN_OG)).toBe(false)
    expect(gleicheUmrisse(PLAN_EG, PLAN_EG.slice(1))).toBe(false)
  })
})
