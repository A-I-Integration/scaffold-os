import { describe, it, expect } from 'vitest'
import { leseExtra, setzeExtra, zaehleBesonderheiten } from '@/lib/aufmass-besonderheiten'
import { entferneFassade } from '@/lib/aufmass-fassaden'

const s2 = { laenge: '18,40', hoehe: '6,50', balkone: [{ abschnitt: '0', breite: '4,20' }, { abschnitt: '2', breite: '3' }], abschnitte: [{ bezeichnung: 'Rückseite', laenge: '18,40', hoehe: '6,50' }, { bezeichnung: 'Linke Seite', laenge: '9', hoehe: '6,5' }] }

describe('Besonderheiten und Notiz je Fassade', () => {
  it('leer, solange nichts eingetragen ist; Balkone kommen aus Schritt 2', () => {
    expect(leseExtra(s2, 0)).toEqual({ besonderheiten: [], notiz: '', balkone: 1 })
    expect(leseExtra(s2, 1)).toEqual({ besonderheiten: [], notiz: '', balkone: 0 })
    expect(leseExtra(s2, 2).balkone).toBe(1)
    expect(leseExtra(null, 0)).toEqual({ besonderheiten: [], notiz: '', balkone: 0 })
    expect(leseExtra({ abschnitte: 'kaputt' }, 3)).toEqual({ besonderheiten: [], notiz: '', balkone: 0 })
  })
  it('Hauptfassade: speichert in eigenen Schlüsseln, Maße und Abschnitte bleiben', () => {
    const r = setzeExtra(s2, 0, { besonderheiten: ['vordach', 'erker'], notiz: '  Vordach über der Tür, 1,20 m Ausladung. ' })
    if ('fehler' in r) throw new Error(r.fehler)
    expect(r.step2).toMatchObject({ laenge: '18,40', hoehe: '6,50', besonderheitenHaupt: ['erker', 'vordach'], notizHaupt: 'Vordach über der Tür, 1,20 m Ausladung.' })
    expect(r.step2.abschnitte).toEqual(s2.abschnitte)
    expect(leseExtra(r.step2, 0)).toEqual({ besonderheiten: ['erker', 'vordach'], notiz: 'Vordach über der Tür, 1,20 m Ausladung.', balkone: 1 })
  })
  it('weitere Fassade: am Abschnitt gespeichert, die anderen bleiben unberührt', () => {
    const r = setzeExtra(s2, 2, { besonderheiten: ['hindernis'], notiz: 'Stromleitung an der Giebelwand' })
    if ('fehler' in r) throw new Error(r.fehler)
    const ab = r.step2.abschnitte as Record<string, unknown>[]
    expect(ab[0]).toEqual(s2.abschnitte[0])
    expect(ab[1]).toEqual({ bezeichnung: 'Linke Seite', laenge: '9', hoehe: '6,5', besonderheiten: ['hindernis'], notiz: 'Stromleitung an der Giebelwand' })
  })
  it('unbekannte Kennungen fallen weg; zu lange Notiz und fehlende Fassade werden abgelehnt', () => {
    const r = setzeExtra(s2, 0, { besonderheiten: ['vordach', 'unsinn', 'vordach'], notiz: '' })
    expect('step2' in r && r.step2.besonderheitenHaupt).toEqual(['vordach'])
    expect(setzeExtra(s2, 0, { besonderheiten: [], notiz: 'x'.repeat(1001) })).toEqual({ fehler: 'Die Notiz ist zu lang (höchstens 1000 Zeichen).' })
    expect(setzeExtra(s2, 5, { besonderheiten: [], notiz: '' })).toEqual({ fehler: 'Diese Fassade gibt es nicht.' })
  })
  it('zählt Fassaden mit Besonderheit, Notiz oder Balkon', () => {
    expect(zaehleBesonderheiten(s2, 3)).toBe(2) // Balkon an Haupt und linker Seite
    const r = setzeExtra(s2, 1, { besonderheiten: [], notiz: 'Zufahrt nur über den Hof' })
    expect('step2' in r && zaehleBesonderheiten(r.step2, 3)).toBe(3)
    expect(zaehleBesonderheiten({}, 0)).toBe(0)
  })
  it('wird die Fassade entfernt, gehen ihre Besonderheiten mit', () => {
    const r = setzeExtra(s2, 1, { besonderheiten: ['vordach'], notiz: 'n' })
    if ('fehler' in r) throw new Error(r.fehler)
    const e = entferneFassade(r.step2, 1)
    if ('fehler' in e) throw new Error(e.fehler)
    expect(leseExtra(e.step2, 1)).toEqual({ besonderheiten: [], notiz: '', balkone: 1 })
  })
})
