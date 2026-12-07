import { describe, it, expect } from 'vitest'
import { setzeFassade, neueFassade, entferneFassade, pruefeMass } from '../aufmass-fassaden'
import { cockpitAus } from '../aufmass-cockpit'

const S2 = {
  laenge: '18,40', hoehe: '6,50', dachform: 'Satteldach', lastklasse: 3,
  abschnitte: [{ bezeichnung: 'Rückseite', laenge: '18,40', hoehe: '6,50' }, { bezeichnung: 'Linke Seite', laenge: '', hoehe: '' }, { bezeichnung: 'Rechte Seite', laenge: '9', hoehe: '6,5', geruesttyp: 'fassade' }],
  balkone: [{ abschnitt: '0', bezeichnung: 'A' }, { abschnitt: '2', bezeichnung: 'B' }, { abschnitt: '3', bezeichnung: 'C' }],
}

describe('Maß prüfen', () => {
  it('leer ist erlaubt, Zahl mit Komma oder Punkt, Unsinn wird abgelehnt', () => {
    expect(pruefeMass('')).toEqual({ ok: true, wert: '' })
    expect(pruefeMass(' 12,50 ')).toEqual({ ok: true, wert: '12,50' })
    expect(pruefeMass('12.5')).toEqual({ ok: true, wert: '12.5' })
    for (const t of ['abc', '12 m', '-3', '0', '1,2,3', '9999']) expect(pruefeMass(t).ok, t).toBe(false)
  })
})

describe('Fassade ändern', () => {
  it('Hauptfassade: nur Länge und Höhe, alles andere bleibt', () => {
    const r = setzeFassade(S2, 0, { bezeichnung: 'egal', laenge: '20', hoehe: '7,2' })
    if ('fehler' in r) throw new Error(r.fehler)
    expect(r.step2).toMatchObject({ laenge: '20', hoehe: '7,2', dachform: 'Satteldach', lastklasse: 3 })
    expect(r.step2.abschnitte).toEqual(S2.abschnitte)
    expect(r.step2.balkone).toEqual(S2.balkone)
  })
  it('Abschnitt: Bezeichnung, Länge, Höhe; weitere Felder des Abschnitts bleiben', () => {
    const r = setzeFassade(S2, 3, { bezeichnung: ' Ostseite ', laenge: '9,5', hoehe: '' })
    if ('fehler' in r) throw new Error(r.fehler)
    expect((r.step2.abschnitte as unknown[])[2]).toEqual({ bezeichnung: 'Ostseite', laenge: '9,5', hoehe: '', geruesttyp: 'fassade' })
    expect((r.step2.abschnitte as unknown[]).slice(0, 2)).toEqual(S2.abschnitte.slice(0, 2))
  })
  it('ungültiges Maß oder unbekannte Fassade: Fehler, das Original bleibt unverändert', () => {
    const vorher = JSON.stringify(S2)
    expect(setzeFassade(S2, 1, { bezeichnung: 'x', laenge: 'lang', hoehe: '5' })).toEqual({ fehler: '„lang“ ist kein Maß – bitte eine Zahl in Metern eintragen, z. B. 12,50.' })
    expect('fehler' in setzeFassade(S2, 9, { bezeichnung: 'x', laenge: '1', hoehe: '1' })).toBe(true)
    expect(JSON.stringify(S2)).toBe(vorher)
  })
  it('das Cockpit zeigt die Änderung', () => {
    const r = setzeFassade(S2, 2, { bezeichnung: 'Linke Seite', laenge: '9', hoehe: '6,5' })
    if ('fehler' in r) throw new Error(r.fehler)
    const c = cockpitAus({ data: { step2: r.step2 } })
    expect([c.erfasst, c.fassaden.length]).toEqual([4, 4])
  })
})

describe('Fassade anlegen und entfernen', () => {
  it('neue Fassade hängt hinten an, ohne Maß; gleiche Bezeichnung nicht doppelt', () => {
    const r = neueFassade({ laenge: '10', hoehe: '5' }, 'Rückseite')
    if ('fehler' in r) throw new Error(r.fehler)
    expect(r).toEqual({ step2: { laenge: '10', hoehe: '5', abschnitte: [{ bezeichnung: 'Rückseite', laenge: '', hoehe: '' }] }, index: 1 })
    expect(neueFassade(S2, 'rückseite')).toEqual({ fehler: '„rückseite“ gibt es schon.' })
    expect('step2' in neueFassade(S2, '')).toBe(true)
  })
  it('entfernen: Balkone dieser Fassade entfallen, die Verweise der folgenden rücken nach', () => {
    const r = entferneFassade(S2, 2)
    if ('fehler' in r) throw new Error(r.fehler)
    expect((r.step2.abschnitte as { bezeichnung: string }[]).map((a) => a.bezeichnung)).toEqual(['Rückseite', 'Rechte Seite'])
    expect(r.step2.balkone).toEqual([{ abschnitt: '0', bezeichnung: 'A' }, { abschnitt: '2', bezeichnung: 'C' }])
    expect(r.balkoneEntfernt).toBe(1)
  })
  it('die Hauptfassade bleibt; beschädigte Daten führen nie zu einem Fehler', () => {
    expect('fehler' in entferneFassade(S2, 0)).toBe(true)
    for (const s of [null, 'x', [], { abschnitte: 'x' }, { abschnitte: [null] }]) {
      expect(() => { setzeFassade(s, 0, { bezeichnung: '', laenge: '1', hoehe: '1' }); neueFassade(s, 'A'); entferneFassade(s, 1) }).not.toThrow()
    }
  })
})
