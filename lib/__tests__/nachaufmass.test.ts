import { describe, expect, it } from 'vitest'
import { entscheideNachaufmass, leseNachaufmass, macheErsetzenRueckgaengig, nachaufmassZeilen, neuesNachaufmass, setzeNachMass } from '../nachaufmass'
import { filtereAutosaveData } from '../aufmass-autosave-regeln'
import { abschnitteAusSchritt2, berechneAufmass } from '../aufmassblatt-pdf'

const step2 = { laenge: '20', hoehe: '12', abschnitte: [{ bezeichnung: 'Giebel', laenge: '10', hoehe: '12' }] }
const T = '2026-12-12T18:00:00.000Z'
const fl = (s: Record<string, unknown>) => berechneAufmass(abschnitteAusSchritt2(s)).gesamtM2

describe('Nachaufmaß', () => {
  it('startet als unabhängige Kopie des Angebots-Aufmaßes', () => {
    const na = neuesNachaufmass(step2, T)
    expect(na.stand).toBe('offen')
    expect(na.step2).toEqual(step2)
    const g = setzeNachMass(na, 0, 'laenge', '21,5')
    expect((g.step2 as { laenge: string }).laenge).toBe('21.5')
    expect(step2.laenge).toBe('20')
  })
  it('bearbeitet Abschnitte, lehnt ungültige Eingaben ab und sperrt nach der Entscheidung', () => {
    const na = neuesNachaufmass(step2, T)
    expect(nachaufmassZeilen(na.step2).map((z) => z.name)).toEqual(['Hauptfassade', 'Giebel'])
    const g = setzeNachMass(na, 1, 'hoehe', '11,2')
    expect(nachaufmassZeilen(g.step2)[1].hoehe).toBe('11.2')
    expect(setzeNachMass(na, 0, 'laenge', 'abc')).toBe(na)
    expect(setzeNachMass(na, 9, 'laenge', '5')).toBe(na)
    const d = entscheideNachaufmass(step2, na, 'daneben', T).patch!.nachaufmass
    expect(setzeNachMass(d, 0, 'laenge', '30')).toBe(d)
  })
  it('„ersetzt“ übernimmt das Nachaufmaß als step2 und sichert das Angebots-Aufmaß', () => {
    const na = setzeNachMass(neuesNachaufmass(step2, T), 0, 'laenge', '25')
    const e = entscheideNachaufmass(step2, na, 'ersetzt', T)
    expect(e.fehler).toBeNull()
    expect(fl(e.patch!.step2!)).toBeGreaterThan(fl(step2))
    expect(e.patch!.nachaufmass.vorher).toEqual(step2)
    expect(e.patch!.nachaufmass.stand).toBe('ersetzt')
  })
  it('„daneben“ lässt step2 unverändert', () => {
    const e = entscheideNachaufmass(step2, neuesNachaufmass(step2, T), 'daneben', T)
    expect(e.patch!.step2).toBeUndefined()
    expect(e.patch!.nachaufmass.stand).toBe('daneben')
  })
  it('entscheidet nur einmal und kann das Ersetzen rückgängig machen', () => {
    const na = setzeNachMass(neuesNachaufmass(step2, T), 0, 'laenge', '25')
    const e = entscheideNachaufmass(step2, na, 'ersetzt', T).patch!
    expect(entscheideNachaufmass(e.step2, e.nachaufmass, 'daneben', T).fehler).toBeTruthy()
    const z = macheErsetzenRueckgaengig(e.nachaufmass)
    expect(z.patch!.step2).toEqual(step2)
    expect(z.patch!.nachaufmass.stand).toBe('offen')
    expect(z.patch!.nachaufmass.vorher).toBeUndefined()
    expect(macheErsetzenRueckgaengig(na).fehler).toBeTruthy()
  })
  it('leseNachaufmass verwirft Ungültiges und der Autosave-Filter lässt nur gültige Stände durch', () => {
    expect(leseNachaufmass(null)).toBeNull()
    expect(leseNachaufmass({ stand: 'x', step2: {}, angelegtAm: T })).toBeNull()
    expect(leseNachaufmass({ stand: 'offen', step2: 'a', angelegtAm: T })).toBeNull()
    const gut = neuesNachaufmass(step2, T)
    expect(filtereAutosaveData({ nachaufmass: gut }).nachaufmass).toEqual(gut)
    expect(filtereAutosaveData({ nachaufmass: { stand: 'offen' } }).nachaufmass).toBeUndefined()
  })
})
