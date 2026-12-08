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

import { setzeDach } from '../aufmass-fassaden'
import { aufmassZuCad } from '@/lib/cad/aufmass-zu-cad'
describe('Dach: Dachform und Firsthöhe', () => {
  const S = { laenge: '12,5', hoehe: '6', lastklasse: 3, abschnitte: [{ bezeichnung: 'Linke Seite', laenge: '9', hoehe: '6' }] }
  it('speichert Dachform und First, alles andere bleibt', () => {
    const r = setzeDach(S, { dachform: 'Satteldach', firsthoehe: '9,40' })
    expect(r).toEqual({ step2: { ...S, dachform: 'Satteldach', firsthoehe: '9,40' } })
  })
  it('leerer First ist erlaubt; First unter der Wandhöhe, First beim Flachdach und Unsinn werden abgelehnt', () => {
    expect('step2' in setzeDach(S, { dachform: 'Satteldach', firsthoehe: '' })).toBe(true)
    expect(setzeDach(S, { dachform: 'Satteldach', firsthoehe: '5' })).toEqual({ fehler: 'Der First (5 m) liegt unter der Wandhöhe der Hauptfassade (6 m) – bitte prüfen.' })
    expect('fehler' in setzeDach(S, { dachform: 'Flachdach', firsthoehe: '7' })).toBe(true)
    expect('fehler' in setzeDach(S, { dachform: 'Satteldach', firsthoehe: 'hoch' })).toBe(true)
    expect('fehler' in setzeDach(S, { dachform: 'Kuppel', firsthoehe: '' })).toBe(true)
  })
  it('im CAD kommt das Dach an: Höhe = First, Traufe = Wandhöhe, Dachhöhe = Differenz – ohne Hinweis „Dachhöhe ergänzen“', () => {
    const r = setzeDach(S, { dachform: 'Satteldach', firsthoehe: '9,40' })
    if ('fehler' in r) throw new Error(r.fehler)
    const c = aufmassZuCad({ step2: r.step2, step3: { system: 'mj-uniconnect' } })
    expect(c.building).toMatchObject({ lengthM: 12.5, widthM: 9, heightM: 9.4, eavesHeightM: 6, roofHeightM: 3.4, roofForm: 'satteldach' })
    expect(c.hinweise.join(' ')).not.toContain('Dachhöhe im CAD auf 0')
  })
  it('ohne First gilt die bisherige Regel (Höhe und Traufhöhe aus Schritt 2)', () => {
    const c = aufmassZuCad({ step2: { laenge: '12', breite: '8', hoehe: '9', traufhoehe: '6', dachform: 'Satteldach' }, step3: { system: 'mj-uniconnect' } })
    expect(c.building).toMatchObject({ heightM: 9, eavesHeightM: 6, roofHeightM: 3 })
  })
})
