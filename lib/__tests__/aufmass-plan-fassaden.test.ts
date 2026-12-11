import { describe, it, expect } from 'vitest'
import { fassadenAusUmriss, uebernimmFassaden } from '@/lib/aufmass-plan-fassaden'

// Umriss eines Mehrfamilienhauses in Metern (z nach unten im Plan), Westseite offen: letzte Kante ist die Hilfslinie
const umriss = [
  { x: 16.94, z: 23.22 }, { x: 16.94, z: 22.84 }, { x: 20.37, z: 21.07 }, { x: 50.08, z: 21.07 }, { x: 50.08, z: 27.8 }, { x: 54.06, z: 27.8 },
  { x: 54.06, z: 36.25 }, { x: 53.78, z: 36.25 }, { x: 53.78, z: 36.75 }, { x: 50.08, z: 36.75 }, { x: 50.08, z: 40.99 }, { x: 40.4, z: 40.99 },
  { x: 40.4, z: 40.49 }, { x: 20.37, z: 40.49 }, { x: 20.37, z: 37.45 }, { x: 19.44, z: 35.69 }, { x: 19.44, z: 35.5 },
]

describe('Fassadenseiten aus dem Umriss eines PDF-Plans', () => {
  it('legt je Außenkante eine Fassade an, die längste als Hauptfassade', () => {
    const r = fassadenAusUmriss(umriss, { offen: true })
    expect(r.fassaden[0]).toMatchObject({ name: 'Hauptfassade (Seite oben im Plan 1)', laengeM: 29.71, hoeheM: null })
    const laengen = r.fassaden.map((f) => f.laengeM)
    expect(r.fassaden).toHaveLength(11)
    for (const erwartet of [29.71, 3.86, 6.73, 3.98, 8.45, 3.7, 4.24, 9.68, 20.03, 3.04, 1.99]) expect(laengen).toContain(erwartet)
  })
  it('kurze Versprünge werden gezählt statt als Fassade angelegt; die offene Seite ist keine Fassade', () => {
    const r = fassadenAusUmriss(umriss, { offen: true })
    expect(r.offeneSeite).toBe(true)
    expect(r.versprunge).toBe(5)
    expect(r.fassaden.every((f) => f.laengeM >= 1)).toBe(true)
    // die Hilfslinie über die Westseite (rund 12,8 m) ist nicht dabei
    expect(r.fassaden.some((f) => Math.abs(f.laengeM - 12.8) < 0.3)).toBe(false)
  })
  it('benennt nach der Lage im Plan und zählt gleiche Lagen durch', () => {
    const namen = fassadenAusUmriss(umriss, { offen: true }).fassaden.map((f) => f.name)
    expect(namen).toContain('Fassade Seite rechts im Plan 1')
    expect(namen).toContain('Fassade Seite rechts im Plan 2')
    expect(namen.some((x) => x.includes('schräge Seite'))).toBe(true)
  })
  it('ein einfaches Rechteck ergibt vier Seiten, unabhängig vom Umlaufsinn', () => {
    const rechteck = [{ x: 0, z: 0 }, { x: 12, z: 0 }, { x: 12, z: 8 }, { x: 0, z: 8 }]
    for (const u of [rechteck, [...rechteck].reverse()]) {
      const r = fassadenAusUmriss(u)
      expect(r.fassaden.map((f) => f.laengeM).sort((a, b) => a - b)).toEqual([8, 8, 12, 12])
      // jede Lage genau einmal; welche der beiden langen Seiten Hauptfassade wird, hängt vom Startpunkt ab
      expect(r.fassaden.map((f) => f.name.replace(/^Hauptfassade \((.*)\)$/, '$1').replace(/^Fassade /, '')).sort()).toEqual(['Seite links im Plan', 'Seite oben im Plan', 'Seite rechts im Plan', 'Seite unten im Plan'])
      expect(r.fassaden[0].name.startsWith('Hauptfassade (')).toBe(true)
      expect(r.umfangM).toBe(40)
    }
  })
  it('übernimmt die Fassaden ins Aufmaß; eine eingetragene Höhe bleibt als Vorgabe, die übrigen Angaben bleiben', () => {
    const r = fassadenAusUmriss([{ x: 0, z: 0 }, { x: 12, z: 0 }, { x: 12, z: 8 }, { x: 0, z: 8 }])
    const u = uebernimmFassaden({ laenge: '5', hoehe: '7,50', dachform: 'Flachdach', abschnitte: [{ bezeichnung: 'alt' }] }, r.fassaden)!
    expect(u.fassaden).toBe(4)
    expect(u.step2).toMatchObject({ laenge: '12,00', hoehe: '7,50', hauptAusPlan: true, dachform: 'Flachdach' })
    expect((u.step2.abschnitte as { laenge: string; hoehe: string; ausPlan: boolean }[]).map((a) => [a.laenge, a.hoehe, a.ausPlan])).toEqual([['8,00', '7,50', true], ['12,00', '7,50', true], ['8,00', '7,50', true]])
  })
  it('ohne Umriss gibt es nichts zu übernehmen', () => {
    expect(fassadenAusUmriss(undefined).fassaden).toEqual([])
    expect(uebernimmFassaden({}, [])).toBeNull()
  })
})

describe('Wandhöhe für alle Fassaden bei der Übernahme', () => {
  const r = fassadenAusUmriss([{ x: 0, z: 0 }, { x: 12, z: 0 }, { x: 12, z: 8 }, { x: 0, z: 8 }])
  it('trägt die Höhe bei allen Fassaden ein und geht einer schon eingetragenen Höhe vor', () => {
    const u = uebernimmFassaden({ hoehe: '7,50' }, r.fassaden, 9.5)!
    expect(u.step2.hoehe).toBe('9,50')
    expect((u.step2.abschnitte as { hoehe: string }[]).every((a) => a.hoehe === '9,50')).toBe(true)
  })
  it('ohne Angabe bleibt die Höhe offen; eine ungültige Angabe zählt nicht', () => {
    expect(uebernimmFassaden({}, r.fassaden)!.step2.hoehe).toBe('')
    expect(uebernimmFassaden({}, r.fassaden, -3)!.step2.hoehe).toBe('')
  })
})
