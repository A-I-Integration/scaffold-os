import { describe, it, expect } from 'vitest'
import { leseAbschnitt, setzeAbschnitt, gruppiereAbschnitte, gesamtStand, vorhandeneBauabschnitte } from '../aufmass-bauabschnitte'

const s2 = { laenge: '10', hoehe: '6', bauabschnittHaupt: 'BA 1', standHaupt: 'gruen', abschnitte: [{ name: 'Rückseite', bauabschnitt: 'ba 1', stand: 'gelb', laenge: '8' }, { name: 'Giebel', stand: 'unsinn' }, { name: 'Hof', bauabschnitt: 'BA 2', stand: 'gruen' }] }

describe('Bauabschnitt und Stand je Fassade', () => {
  it('liest Haupt- und weitere Fassaden; ohne oder mit beschädigter Angabe: kein Bauabschnitt, rot', () => {
    expect(leseAbschnitt(s2, 0)).toEqual({ bauabschnitt: 'BA 1', stand: 'gruen' })
    expect(leseAbschnitt(s2, 2)).toEqual({ bauabschnitt: '', stand: 'rot' })
    expect(leseAbschnitt(null, 0)).toEqual({ bauabschnitt: '', stand: 'rot' })
    expect(leseAbschnitt(s2, 9)).toEqual({ bauabschnitt: '', stand: 'rot' })
  })
  it('speichert, ohne andere Angaben anzufassen', () => {
    const r = setzeAbschnitt(s2, 1, { bauabschnitt: '  BA 3 ', stand: 'gruen' })
    if ('fehler' in r) throw new Error(r.fehler)
    expect((r.step2.abschnitte as Record<string, unknown>[])[0]).toEqual({ name: 'Rückseite', bauabschnitt: 'BA 3', stand: 'gruen', laenge: '8' })
    expect(r.step2.laenge).toBe('10')
    const h = setzeAbschnitt(s2, 0, { bauabschnitt: '', stand: 'gelb' })
    if ('fehler' in h) throw new Error(h.fehler)
    expect(h.step2.bauabschnittHaupt).toBe('')
    expect(h.step2.standHaupt).toBe('gelb')
    expect(h.step2.abschnitte).toBe(s2.abschnitte)
  })
  it('lehnt unbekannte Fassade und zu langen Namen ab; unbekannter Stand wird rot', () => {
    expect(setzeAbschnitt(s2, 7, { bauabschnitt: 'x', stand: 'rot' })).toEqual({ fehler: 'Diese Fassade gibt es nicht.' })
    expect('fehler' in setzeAbschnitt(s2, 0, { bauabschnitt: 'x'.repeat(41), stand: 'rot' })).toBe(true)
    const r = setzeAbschnitt(s2, 0, { bauabschnitt: 'A', stand: 'blau' })
    expect('step2' in r && r.step2.standHaupt).toBe('rot')
  })
  it('gruppiert nach Bauabschnitt (Groß/Klein egal), ohne Bauabschnitt zuletzt; Gruppenstand = schwächster', () => {
    expect(gruppiereAbschnitte(s2, 4)).toEqual([
      { name: 'BA 1', indizes: [0, 1], stand: 'gelb' },
      { name: 'BA 2', indizes: [3], stand: 'gruen' },
      { name: '', indizes: [2], stand: 'rot' },
    ])
    expect(gruppiereAbschnitte({}, 2)).toEqual([{ name: '', indizes: [0, 1], stand: 'rot' }])
    expect(vorhandeneBauabschnitte(s2, 4)).toEqual(['BA 1', 'BA 2'])
  })
  it('Gesamtstand', () => {
    expect(gesamtStand(['gruen', 'gruen'])).toBe('gruen')
    expect(gesamtStand(['gruen', 'rot', 'gelb'])).toBe('rot')
    expect(gesamtStand([])).toBe('rot')
  })
})
