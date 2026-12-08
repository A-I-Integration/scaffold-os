import { describe, it, expect } from 'vitest'
import { grundrissVorschau, uebernimmGrundriss } from '../aufmass-grundriss'

const g = { laenge: 18.4, breite: 8, hoehe: null, hoehe_geschaetzt: 6.5, traufhoehe: 5.8, dachform: 'Satteldach', hauseingaenge: 2, hindernisse: ['Erker', 'Unsinn'], garagen: true, durchfahrt: false }
const s2 = { laenge: '17', hoehe: '', breite: '', dachform: 'Flachdach', hindernisse: ['Kamin'], pinsHaupt: [{ id: 'p' }], abschnitte: [{ bezeichnung: 'Hof', laenge: '9', hoehe: '5' }] }

describe('Plan-/Bild-Auswertung in das Aufmaß übernehmen', () => {
  it('Vorschau: nur erkannte Felder, alter Stand daneben, geschätzte Höhe gekennzeichnet', () => {
    const v = grundrissVorschau(s2, g)
    expect(v.map((z) => z.feld)).toEqual(['laenge', 'hoehe', 'breite', 'traufhoehe', 'dachform', 'hauseingaenge', 'hindernisse', 'garagen'])
    expect(v[0]).toEqual({ feld: 'laenge', name: 'Länge Hauptfassade (m)', alt: '17', neu: '18,4' })
    expect(v[1]).toMatchObject({ name: 'Höhe (m), geschätzt', neu: '6,5', geschaetzt: true })
    expect(v[6]).toMatchObject({ alt: 'Kamin', neu: 'Erker' })
  })
  it('nur leere Felder: Vorhandenes bleibt, Hindernisse werden ergänzt, alles Übrige unberührt', () => {
    const r = uebernimmGrundriss(s2, g, false)
    expect(r.step2).toMatchObject({ laenge: '17', hoehe: '6.5', breite: '8', traufhoehe: '5.8', dachform: 'Flachdach', hauseingaenge: '2', hindernisse: ['Kamin', 'Erker'], garagen: true, hauptAusPlan: true })
    expect(r.step2.pinsHaupt).toBe(s2.pinsHaupt)
    expect(r.step2.abschnitte).toBe(s2.abschnitte)
    expect(r.step2.durchfahrt).toBeUndefined()
    expect(r.geaendert).toBe(6)
  })
  it('ersetzen: erkannte Werte gewinnen', () => {
    const r = uebernimmGrundriss(s2, g, true)
    expect(r.step2).toMatchObject({ laenge: '18.4', dachform: 'Satteldach', hindernisse: ['Erker'], hauptAusPlan: true })
  })
  it('nichts erkannt oder nichts zu ändern: keine Änderung, kein Kennzeichen', () => {
    expect(uebernimmGrundriss(s2, {}, true)).toEqual({ step2: s2, geaendert: 0 })
    expect(grundrissVorschau(s2, null)).toEqual([])
    const r = uebernimmGrundriss({ laenge: '18.4', hoehe: '6' }, { laenge: 18.4 }, true)
    expect(r.geaendert).toBe(0)
    expect(r.step2.hauptAusPlan).toBeUndefined()
  })
})
