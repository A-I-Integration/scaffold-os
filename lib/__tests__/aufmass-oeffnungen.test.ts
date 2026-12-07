import { describe, it, expect } from 'vitest'
import { leseOeffnungen, setzeOeffnung, entferneOeffnung, neueOeffnung, pruefeOeffnung, rasteAbstand, massKette, type Oeffnung } from '../aufmass-oeffnungen'
import { entferneFassade } from '../aufmass-fassaden'

const F = (id: string, abstandM: number, o: Partial<Oeffnung> = {}): Oeffnung => ({ id, art: 'fenster', breiteM: 1.2, hoeheM: 1.4, abstandM, bruestungM: 0.9, ...o })
const S2 = { laenge: '12', hoehe: '6', dachform: 'Satteldach', abschnitte: [{ bezeichnung: 'Rückseite', laenge: '12', hoehe: '6' }, { bezeichnung: 'Links', laenge: '8', hoehe: '6' }] }

describe('Öffnungen einer Fassade speichern und lesen', () => {
  it('Hauptfassade und Abschnitt getrennt; alles andere bleibt; Reihenfolge von links nach rechts', () => {
    let r = setzeOeffnung(S2, 0, F('b', 5), 12, 6); if ('fehler' in r) throw new Error(r.fehler)
    r = setzeOeffnung(r.step2, 0, F('a', 1.9), 12, 6); if ('fehler' in r) throw new Error(r.fehler)
    r = setzeOeffnung(r.step2, 2, F('t', 3, { art: 'tuer', breiteM: 1, hoeheM: 2.1, bruestungM: 0 }), 8, 6); if ('fehler' in r) throw new Error(r.fehler)
    expect(leseOeffnungen(r.step2, 0).map((o) => o.id)).toEqual(['a', 'b'])
    expect(leseOeffnungen(r.step2, 1)).toEqual([])
    expect(leseOeffnungen(r.step2, 2)).toEqual([{ id: 't', art: 'tuer', breiteM: 1, hoeheM: 2.1, abstandM: 3, bruestungM: 0 }])
    expect(r.step2).toMatchObject({ laenge: '12', hoehe: '6', dachform: 'Satteldach' })
    expect((r.step2.oeffnungenHaupt as unknown[])[0]).toEqual({ id: 'a', art: 'fenster', breite: '1,20', hoehe: '1,40', abstand: '1,90', bruestung: '0,90' })
  })
  it('ändern nach id, entfernen; wird die Fassade entfernt, gehen ihre Öffnungen mit', () => {
    let r = setzeOeffnung(S2, 2, F('a', 1), 8, 6); if ('fehler' in r) throw new Error(r.fehler)
    r = setzeOeffnung(r.step2, 2, F('a', 2.5, { breiteM: 2 }), 8, 6); if ('fehler' in r) throw new Error(r.fehler)
    expect(leseOeffnungen(r.step2, 2)).toEqual([F('a', 2.5, { breiteM: 2 })])
    const weg = entferneFassade(r.step2, 1); if ('fehler' in weg) throw new Error(weg.fehler)
    expect(leseOeffnungen(weg.step2, 1)).toEqual([F('a', 2.5, { breiteM: 2 })])
    const leer = entferneOeffnung(weg.step2, 1, 'a'); if ('fehler' in leer) throw new Error(leer.fehler)
    expect(leseOeffnungen(leer.step2, 1)).toEqual([])
  })
  it('beschädigte Einträge fallen weg, nie ein Fehler', () => {
    expect(leseOeffnungen({ oeffnungenHaupt: [null, { id: 'x' }, { id: 'y', breite: 'a', hoehe: '1', abstand: '0', bruestung: '0' }, { id: 'z', breite: '1', hoehe: '1', abstand: '0', bruestung: '0' }] }, 0).map((o) => o.id)).toEqual(['z'])
    for (const s of [null, 'x', { abschnitte: 'x' }]) expect(leseOeffnungen(s, 1)).toEqual([])
  })
})

describe('Öffnung muss in die Fassade passen', () => {
  it('ragt rechts oder oben hinaus, ist zu klein oder negativ: Satz mit dem Grund; sonst null', () => {
    expect(pruefeOeffnung(F('a', 1), 12, 6)).toBeNull()
    expect(pruefeOeffnung(F('a', 11), 12, 6)).toBe('Das Fenster ragt rechts über die Fassade hinaus (12,20 m bei 12,00 m Länge).')
    expect(pruefeOeffnung(F('a', 1, { art: 'tuer', hoeheM: 2.1, bruestungM: 4.5 }), 12, 6)).toBe('Die Tür ragt oben über die Fassade hinaus (6,60 m bei 6,00 m Höhe).')
    expect(pruefeOeffnung(F('a', 1, { breiteM: 0.1 }), 12, 6)).toContain('kleiner als 30 cm')
    expect(pruefeOeffnung(F('a', -1), 12, 6)).toContain('nicht negativ')
    expect(setzeOeffnung(S2, 0, F('a', 11), 12, 6)).toEqual({ fehler: 'Das Fenster ragt rechts über die Fassade hinaus (12,20 m bei 12,00 m Länge).' })
  })
})

describe('Neue Öffnung an der ersten freien Stelle', () => {
  it('erste: 0,50 m vom Rand; weitere: 0,50 m rechts der letzten; Tür steht auf dem Boden', () => {
    const a = neueOeffnung([], 'fenster', 12, 6, 'a')!
    expect(a).toEqual(F('a', 0.5))
    expect(neueOeffnung([a], 'tuer', 12, 6, 't')).toEqual({ id: 't', art: 'tuer', breiteM: 1, hoeheM: 2.1, abstandM: 2.2, bruestungM: 0 })
  })
  it('kein Platz mehr: null statt einer überlappenden Öffnung', () => {
    expect(neueOeffnung([F('a', 0.5), F('b', 2.2)], 'fenster', 4, 6, 'c')).toBeNull()
    expect(neueOeffnung([], 'fenster', 0.2, 6, 'c')).toBeNull()
  })
})

describe('Ziehen und Maßkette', () => {
  it('Abstand rastet auf 5 cm und bleibt in der Fassade', () => {
    expect([rasteAbstand(1.23, 1.2, 12), rasteAbstand(-0.4, 1.2, 12), rasteAbstand(11.7, 1.2, 12)]).toEqual([1.25, 0, 10.8])
  })
  it('Maßkette: Wand, Öffnung, Wand … die Stücke ergeben die Fassadenlänge', () => {
    const k = massKette([F('b', 5), F('a', 1.9)], 12)
    expect(k).toEqual([{ vonM: 0, bisM: 1.9, oeffnung: false }, { vonM: 1.9, bisM: 3.1, oeffnung: true }, { vonM: 3.1, bisM: 5, oeffnung: false }, { vonM: 5, bisM: 6.2, oeffnung: true }, { vonM: 6.2, bisM: 12, oeffnung: false }])
    expect(k.reduce((s, x) => s + (x.bisM - x.vonM), 0)).toBeCloseTo(12, 6)
  })
  it('übereinanderliegende Fenster (zwei Geschosse) zählen in der Kette als ein Stück; ohne Öffnungen ein Stück', () => {
    expect(massKette([F('a', 2), F('b', 2, { bruestungM: 3.7 })], 12).filter((x) => x.oeffnung)).toEqual([{ vonM: 2, bisM: 3.2, oeffnung: true }])
    expect(massKette([], 12)).toEqual([{ vonM: 0, bisM: 12, oeffnung: false }])
  })
})

import { ueberlappen } from '../aufmass-oeffnungen'
describe('Öffnungen dürfen sich nicht überdecken', () => {
  it('überdecken, berühren, übereinander', () => {
    expect(ueberlappen(F('a', 1), F('b', 2))).toBe(true)
    expect(ueberlappen(F('a', 1), F('b', 2.2))).toBe(false)
    expect(ueberlappen(F('a', 1), F('b', 1, { bruestungM: 3.7 }))).toBe(false)
  })
  it('ändern oder anlegen auf einer belegten Stelle wird mit Begründung abgelehnt; die Öffnung selbst zählt nicht', () => {
    let r = setzeOeffnung(S2, 0, F('t', 2.2, { art: 'tuer', breiteM: 1, hoeheM: 2.1, bruestungM: 0 }), 12, 6); if ('fehler' in r) throw new Error(r.fehler)
    expect(setzeOeffnung(r.step2, 0, F('a', 3), 12, 6)).toEqual({ fehler: 'Das Fenster würde eine Tür überdecken (bei 2,20 m von links) – bitte Abstand oder Brüstung ändern.' })
    r = setzeOeffnung(r.step2, 0, F('t', 2.5, { art: 'tuer', breiteM: 1, hoeheM: 2.1, bruestungM: 0 }), 12, 6)
    expect('step2' in r).toBe(true)
  })
})
